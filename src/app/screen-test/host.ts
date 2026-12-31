import { RemoteReceiver } from '@remote-dom/core/receivers';
import { remoteComponentOf, remoteRootsOf, remoteTreeProblem } from '../bridge/remote.ts';
import { BRIDGE_NAMESPACE as ns, BRIDGE_VERSION as v, type EmbedSlot } from '../bridge/protocol.ts';
import { DEFAULT_CURRENCY } from '@tunasand/spec/tax';

/* 画面の確かめの試験のホスト（app/screen-test の文書が読む。SDK のビルドが束ね、画面の確かめが文字で返す）
   - window.openScreen で画面を開き、window.press でボタンを押し、window.select で流れの段を選ぶ（押す瞬間の木で引き、描き直しで消えていたら押さず false）。記録は window.screenLog
   - 依頼の応答: 確認は承諾、API の依頼は200で、本文は window.screenFixtures の fixtures（'<メソッド> <パス>' から本文の表）、ほかは空 */

type Json = Record<string, unknown>;
type TreeNode = string | Readonly<{ type: string; props: Json; children: readonly TreeNode[] }>;
type ReceivedNode = Readonly<{ type: number; element: string; data: string; properties: Json; children: readonly ReceivedNode[] }>;
type ScreenLog = { sessions: boolean; requests: { kind: string; payload: unknown }[]; problems: unknown[]; tree: TreeNode | null; renders: number; previews: number; preview: string | null };
type HostWindow = Window & {
  screenFixtures?: Readonly<{ fixtures?: Readonly<Record<string, unknown>>; paths?: Readonly<Record<string, string>> }>;
  screenLog?: ScreenLog;
  openScreen?: (screen: string, slot: string, dialog: boolean, id: string | null, section: boolean) => Promise<void>;
  buttons?: () => string[];
  steps?: () => string[];
  select?: (id: string) => boolean;
  press?: (label: string) => boolean;
};

const host = window as HostWindow;
const FIXTURES = host.screenFixtures?.fixtures ?? {};
const PATHS = host.screenFixtures?.paths ?? {};
// 画面のホストのオリジンとバージョン（文書の html の data-ui と data-version）
const { ui: UI, version: VERSION } = document.documentElement.dataset;

const frame = document.createElement('iframe');
frame.setAttribute('sandbox', 'allow-scripts');
frame.src = `${UI}/${VERSION}/screen/`;
document.body.append(frame);
let hello: Readonly<{ nonce: string; sessions?: boolean }> | null = null;
const waiters: (() => void)[] = [];
window.addEventListener('message', (e) => {
  const data = e.data as { kind?: string; nonce: string; sessions?: boolean } | null;
  if (e.source !== frame.contentWindow || data?.kind !== 'hello') return;
  hello = data;
  waiters.splice(0).forEach((f) => f());
});

const nodeOf = (n: ReceivedNode): TreeNode => (n.type === 3 ? n.data : { type: remoteComponentOf(n.element) ?? n.element, props: n.properties, children: n.children.filter((c) => c.type === 1 || c.type === 3).map(nodeOf) });
const RESULTS: Readonly<Record<string, unknown>> = {
  confirm: { confirmed: true },
  open: { opened: false },
  setValues: { applied: [] },
  openDialog: { result: null },
  displayNames: { names: {} },
  can: { allowed: ['admin', 'project', 'settings:general', 'settings:content', 'settings:apps', 'settings:integrations', 'settings:data', 'settings:end_users', 'settings:kpi'] },
  sessionToken: { token: 't' },
};
// 編集の画面の状態（公開中で未公開の変更があり、公開できる人の保存したレコード）
const EDIT_RECORD = { state: 'saved', managed: true, actions: ['save', 'publish', 'unpublish', 'reject', 'discard'], live: { state: 'published' }, published: true, hasDraft: true, scheduled: false, others: false, canPublish: true, canPublishNow: true, submitter: false, publishedAt: '' };
const RECORD_SLOTS = ['record.panel', 'record.field', 'record.tab', 'record.edit', 'record.create', 'record.delete', 'record.editor', 'field.aid'];
const CHANNEL_SLOTS = ['channel.detail', 'channel.tab', 'channel.delete'];

// 公開の画面の表示（PublicPreview）の属性。ホストが開くので依頼は送らない
const previewOf = (n: TreeNode): string | null => (typeof n === 'string' ? null : n.type === 'PublicPreview' ? JSON.stringify(n.props) : (n.children.map(previewOf).find((p) => p !== null) ?? null));
const buttonsOf = (n: TreeNode): Json[] => (typeof n === 'string' ? [] : [...(n.type === 'Button' && !n.props.disabled && typeof n.props.label === 'string' && n.props.onPress !== undefined ? [n.props] : []), ...n.children.flatMap(buttonsOf)]);
const flowOf = (n: TreeNode): Exclude<TreeNode, string> | null => (typeof n === 'string' ? null : n.type === 'Flow' ? n : (n.children.map(flowOf).find(Boolean) ?? null));
const stepIdsOf = (n: TreeNode): string[] => (typeof n === 'string' ? [] : [...(n.type === 'FlowStep' || n.type === 'FlowBranch' ? [String(n.props.id)] : []), ...n.children.flatMap(stepIdsOf)]);

let current: Readonly<{ port: MessagePort; log: ScreenLog }> | null = null;

host.openScreen = async (screen, slot, dialog, id, section) => {
  if (!hello) await new Promise<void>((r) => waiters.push(r));
  const greeted = hello!;
  current?.port.postMessage({ ns, v, kind: 'event', name: 'end', data: {} });
  const receiver = new RemoteReceiver();
  const channel = new MessageChannel();
  const log: ScreenLog = { sessions: greeted.sessions === true, requests: [], problems: [], tree: null, renders: 0, previews: 0, preview: null };
  const port = channel.port1;
  port.onmessage = (e) => {
    const m = e.data as { id?: unknown; kind: string; payload: { records: unknown; method: string; path: string } };
    if (typeof m.id !== 'number') return;
    if (m.kind === 'render') {
      receiver.connection.mutate(m.payload.records as Parameters<typeof receiver.connection.mutate>[0]);
      const roots = (receiver.root.children as unknown as readonly ReceivedNode[]).filter((c) => c.type === 1);
      log.tree = roots.length === 1 ? nodeOf(roots[0]!) : null;
      const problem = log.tree ? remoteTreeProblem(log.tree, { images: [], roots: remoteRootsOf(slot as EmbedSlot, dialog, section), secrets: slot === 'channel.detail' && !dialog }) : { code: 'invalid', path: 'roots' };
      if (problem) log.problems.push(problem);
      log.renders++;
      const preview = log.tree ? previewOf(log.tree) : null;
      if (preview !== null && preview !== log.preview) log.previews++;
      log.preview = preview;
    } else log.requests.push({ kind: m.kind, payload: m.payload });
    const result = m.kind === 'request' ? { status: 200, body: FIXTURES[`${m.payload.method} ${m.payload.path.split('?')[0]}`] ?? {} } : (RESULTS[m.kind] ?? null);
    port.postMessage({ ns, v, id: m.id, ok: true, result });
  };
  const deleting = slot === 'record.delete' || slot === 'channel.delete';
  const context = {
    version: v,
    project: 'p1',
    embed: { id: 'e1', label: 'app' },
    slot,
    collection: [...RECORD_SLOTS, 'list.action'].includes(slot) ? 'c1' : null,
    record: RECORD_SLOTS.includes(slot) ? id : null,
    ...(CHANNEL_SLOTS.includes(slot) && { channel: 'ch1' }),
    ...(slot === 'record.field' && { field: 'f1' }),
    path: PATHS[screen] ?? '',
    records: slot === 'list.action' ? ['r1'] : [],
    account: { id: 'a1' },
    locale: 'ja',
    region: { currency: DEFAULT_CURRENCY, timeZone: 'Asia/Tokyo' },
    theme: { scheme: 'light', tokens: {} },
    dialog: deleting ? { data: { label: 'sample' } } : dialog || slot === 'record.create' ? { data: null } : null,
    remote: { screen, formats: ['remote-dom-1'], images: [] },
  };
  frame.contentWindow!.postMessage({ ns, v, kind: 'init', nonce: greeted.nonce, context }, '*', [channel.port2]);
  port.postMessage({ ns, v, kind: 'event', name: 'values', data: { values: {}, ...(['record.edit', 'record.editor'].includes(slot) && { record: EDIT_RECORD }) } });
  current = { port, log };
  host.screenLog = log;
};

const tree = () => host.screenLog?.tree ?? null;
host.buttons = () => {
  const t = tree();
  return t ? buttonsOf(t).map((b) => String(b.label)) : [];
};
host.steps = () => {
  const t = tree();
  const flow = t && flowOf(t);
  return flow ? stepIdsOf(flow) : [];
};
// 押す対象は、押す瞬間の木から引く。描き直しで消えていたら押さずに false を返す
host.select = (id) => {
  const t = tree();
  const flow = t && flowOf(t);
  if (!flow) return false;
  current!.port.postMessage({ ns, v, kind: 'event', name: 'invoke', data: { handler: flow.props.onSelect, value: id } });
  return true;
};
host.press = (label) => {
  const t = tree();
  const button = t && buttonsOf(t).find((b) => b.label === label);
  if (!button) return false;
  current!.port.postMessage({ ns, v, kind: 'event', name: 'invoke', data: { handler: button.onPress, value: null } });
  return true;
};
