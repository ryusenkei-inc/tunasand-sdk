import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drawsCode, drawsFrame, type ManifestUi } from '../internal/screens.ts';
import { DEFAULT_CURRENCY } from '@tunasand/spec/tax';
import { isRecord, isText, isTexts } from '../internal/guards.ts';

/* 公開の SDK のエントリポイント app/screen-test: アプリの画面の確かめ（アプリの src/screens.browser.test.ts が読む。Node の試験の道具）
   tunasand build の dist/ の画面の束（ui/index.js）を、画面のホストと同じ文書と CSP の iframe で読み、試験のホストで画面を開いてボタンを押す
   - 画面のコードの画面: マニフェストの画面のコードで描く画面のすべてを、新しいレコード（id なし）と保存したレコードの2つの文脈で開く
     描いた木はホストの検査（app/bridge の remoteTreeProblem）に通り、ボタンは橋渡しの依頼か公開の画面の表示（PublicPreview）を開く
   - frame の画面: 画面ごとの文書（data-frame つき、マニフェストの screen_sources を足した CSP）を開き、握手のあとに DOM を描き、ボタンを押してもエラーを出さない
   - 依頼の応答: 確認は承諾、API の依頼は200で、本文は fixtures（'<メソッド> <パス>' から本文の表）、ほかは空。paths は画面の key（'<スロット>:<key>'）ごとに開くパス
   - frame の画面の外部のスクリプト（マニフェストの screen_sources）は通信せず、sources（オリジンからスクリプトの本文の表。なければ空）を返す
   - API の依頼は / で始まる相対の経路（/v0/ なし）だけ
   ブラウザーはアプリの試験が起こし（playwright-core）、ここは使う所だけを構造の型で受ける（SDK は playwright を読まない） */

/** 経路の差し替えの要求（playwright の Route の使う所） */
export type ScreenRoute = Readonly<{
  request(): Readonly<{ url(): string }>;
  fulfill(response: Readonly<{ contentType?: string; headers?: Readonly<Record<string, string>>; body?: string }>): Promise<void>;
}>;

/** iframe の中（playwright の Frame の使う所） */
export type ScreenFrame = Readonly<{
  url(): string;
  evaluate<R>(fn: () => R | Promise<R>): Promise<R>;
  locator(selector: string): Readonly<{ count(): Promise<number>; nth(index: number): Readonly<{ click(options?: Readonly<{ timeout?: number }>): Promise<void> }> }>;
}>;

/** ページ（playwright の Page の使う所） */
export type ScreenPage = Readonly<{
  route(url: string, handler: (route: ScreenRoute) => Promise<void>): Promise<unknown>;
  goto(url: string): Promise<unknown>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  on(event: 'pageerror', listener: (error: Error) => void): unknown;
  frames(): readonly ScreenFrame[];
  close(): Promise<void>;
}>;

/** ブラウザー（playwright の Browser の使う所） */
export type ScreenBrowser = Readonly<{ newPage(): Promise<ScreenPage> }>;

/** 依頼の応答の本文（'<メソッド> <パス>' から本文） */
export type ScreenFixtures = Readonly<Record<string, unknown>>;

/** 確かめの入力（dist はアプリの tunasand build の出力のディレクトリ） */
export type ScreenTestInput = Readonly<{ dist: string | URL; fixtures?: ScreenFixtures; paths?: Readonly<Record<string, string>>; sources?: Readonly<Record<string, string>> }>;

/** 画面のコードの画面（screen は '<スロット>:<key>'、section は設定のアプリの節） */
export type CodeScreen = Readonly<{ screen: string; slot: string; dialog: boolean; section: boolean }>;

/** frame の画面（sources はマニフェストの screen_sources） */
export type FrameScreen = Readonly<{ slot: string; key: string; sources: Readonly<{ script?: readonly string[]; frame?: readonly string[] }> }>;

type Manifest = Readonly<{ ui?: readonly ManifestUi[]; screen_sources?: FrameScreen['sources'] }>;

/** マニフェストの画面のコードで描く画面 */
export const screensOf = (manifest: Manifest): readonly CodeScreen[] =>
  (manifest.ui ?? []).filter(drawsCode).map((ui) => ({ screen: `${ui.slot}:${ui.key ?? ''}`, slot: ui.slot, dialog: ui.slot === 'dialog', section: ui.slot === 'settings' && ui.area === 'app' }));

/** マニフェストの frame の画面 */
export const frameScreensOf = (manifest: Manifest): readonly FrameScreen[] =>
  (manifest.ui ?? []).filter(drawsFrame).map((ui) => ({ slot: ui.slot, key: ui.key ?? '', sources: manifest.screen_sources ?? {} }));

const WORKSPACE = 'https://workspace.example';
const UI = 'https://inst1--ui.example.app';
const VERSION = 1;
const WAIT_MS = 10_000;
const POLL_MS = 150;

/** 画面のホストの CSP（frame の画面は screen_sources の送り元を足す） */
const uiCspOf = (sources: FrameScreen['sources'] = {}) =>
  [`default-src 'none'`, `script-src ${[UI, ...(sources.script ?? [])].join(' ')}`, `style-src ${UI}`, `font-src ${UI}`, `img-src ${UI} data: blob:`, `connect-src 'none'`, `frame-src ${(sources.frame ?? []).join(' ') || `'none'`}`, `form-action 'none'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors ${WORKSPACE}`].join('; ');

/** 画面のホストの文書（frame の画面は data-frame つき） */
const uiDocumentOf = (frame?: string) => `<!doctype html><html${frame ? ` data-frame="${frame}"` : ''}><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><script type="module" src="/${VERSION}/index.js"></script></head><body></body></html>`;

/** HTML の script に埋める JSON（</script> を閉じない） */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

/** 試験のホストの文書（fixtures と paths を window.screenFixtures に置き、束 host.js を読む） */
const hostDocumentOf = (input: ScreenTestInput) =>
  `<!doctype html><html data-ui="${UI}" data-version="${VERSION}"><head><meta charset="utf-8"><script>window.screenFixtures = ${scriptJson({ fixtures: input.fixtures ?? {}, paths: input.paths ?? {} })};</script><script type="module" src="/host.js"></script></head><body></body></html>`;

/** frame の画面の試験のホストの文書（握手に init を返し、依頼を window.frameLog に記録する） */
const frameHostOf = (slot: string, fixtures: ScreenFixtures) => `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
const ns = 'tunasand.bridge', v = 2;
const SLOT = ${scriptJson(slot)}, FIXTURES = ${scriptJson(fixtures)}, REGION = ${scriptJson({ currency: DEFAULT_CURRENCY, timeZone: 'Asia/Tokyo' })};
window.frameLog = { requests: [] };
window.addEventListener('message', (e) => {
  if (e.data?.kind !== 'hello') return;
  const channel = new MessageChannel();
  channel.port1.onmessage = (m) => {
    const d = m.data;
    if (typeof d?.id !== 'number') return;
    let result = null;
    if (d.kind === 'request') {
      window.frameLog.requests.push(d.payload);
      result = { status: 200, body: FIXTURES[d.payload.method + ' ' + d.payload.path.split('?')[0]] ?? {} };
    } else if (d.kind === 'confirm') result = { confirmed: true };
    channel.port1.postMessage({ ns, v, id: d.id, ok: true, result });
  };
  const context = { version: v, project: 'p1', embed: { id: 'e1', label: 'app' }, slot: SLOT, collection: SLOT === 'record.tab' ? 'c1' : null, record: SLOT === 'record.tab' ? 'r1' : null, ...(SLOT.startsWith('channel.') && SLOT !== 'channel.create' && { channel: 'ch1' }), path: '', records: [], account: { id: 'a1' }, locale: 'ja', region: REGION, theme: { scheme: 'light', tokens: {} }, dialog: null };
  e.source.postMessage({ ns, v, kind: 'init', nonce: e.data.nonce, context }, '*', [channel.port2]);
});
</script></body></html>`;

/** 試験のホストの束（SDK のビルドが src/app/screen-test/host.ts を束ねた dist/app/screen-test/host.js） */
export const screenTestHost = (): string => readFileSync(new URL('./screen-test/host.js', import.meta.url), 'utf8');

const distFileOf = (dist: string | URL, path: string): string => readFileSync(`${typeof dist === 'string' ? dist : fileURLToPath(dist)}/${path}`, 'utf8');
const isOptional = (v: unknown, type: 'string' | 'boolean') => v === undefined || typeof v === type;
const isUi = (v: unknown): v is ManifestUi =>
  isRecord(v) && isText(v.slot) && ['key', 'url', 'collection', 'area'].every((k) => isOptional(v[k], 'string')) && ['frame', 'list'].every((k) => isOptional(v[k], 'boolean'));
const isSources = (v: unknown): v is FrameScreen['sources'] => isRecord(v) && (v.script === undefined || isTexts(v.script)) && (v.frame === undefined || isTexts(v.frame));
const manifestOf = (dist: string | URL): Manifest => {
  const manifest: unknown = JSON.parse(distFileOf(dist, 'tunasand-app.json'));
  if (!isRecord(manifest)) return {};
  const { ui, screen_sources } = manifest;
  return { ...(Array.isArray(ui) && { ui: ui.filter(isUi) }), ...(isSources(screen_sources) && { screen_sources }) };
};

/** ワークスペースと画面のホストの応答を置き、試験のホストを開く（画面のコードの画面） */
export async function routeScreens(page: ScreenPage, input: ScreenTestInput): Promise<void> {
  const host = screenTestHost();
  const ui = distFileOf(input.dist, 'ui/index.js');
  const headers = { 'content-security-policy': uiCspOf(), 'access-control-allow-origin': '*' };
  await page.route(`${WORKSPACE}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    return path === '/host.js' ? route.fulfill({ contentType: 'text/javascript', body: host }) : route.fulfill({ contentType: 'text/html', body: hostDocumentOf(input) });
  });
  await page.route(`${UI}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    return path === `/${VERSION}/index.js` ? route.fulfill({ contentType: 'text/javascript', headers, body: ui }) : route.fulfill({ contentType: 'text/html', headers, body: uiDocumentOf() });
  });
  await page.goto(`${WORKSPACE}/`);
}

type ScreenLog = Readonly<{ sessions: boolean; previews: number; renders: number; problems: readonly unknown[]; requests: readonly Readonly<{ kind: string; path: unknown }>[] }>;

/** 試験のホストの window の関数を呼んだ値（関数でなければ undefined） */
const hostCall = (page: ScreenPage, name: 'openScreen' | 'buttons' | 'steps' | 'press' | 'select', args: readonly unknown[]): Promise<unknown> =>
  page.evaluate(([n, a]): unknown => {
    const fn: unknown = Reflect.get(window, n);
    return typeof fn === 'function' ? Reflect.apply(fn, window, a) : undefined;
  }, [name, args] as const);

/** 試験のホストの window の値 */
const hostValue = (page: ScreenPage, name: 'screenLog' | 'frameLog'): Promise<unknown> => page.evaluate((n): unknown => Reflect.get(window, n), name);

const EMPTY_LOG: ScreenLog = { sessions: false, previews: 0, renders: 0, problems: [], requests: [] };
const screenLogOf = (v: unknown): ScreenLog => {
  if (!isRecord(v) || typeof v.sessions !== 'boolean' || typeof v.previews !== 'number' || typeof v.renders !== 'number' || !Array.isArray(v.problems) || !Array.isArray(v.requests)) return EMPTY_LOG;
  const requests = v.requests.filter(isRecord).map((r) => ({ kind: String(r.kind), path: isRecord(r.payload) ? r.payload.path : undefined }));
  return { sessions: v.sessions, previews: v.previews, renders: v.renders, problems: v.problems, requests };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 条件が真になるまで待つ（WAIT_MS で偽） */
async function until(check: () => Promise<boolean>): Promise<boolean> {
  for (const started = Date.now(); Date.now() - started < WAIT_MS; await sleep(POLL_MS)) if (await check()) return true;
  return false;
}

/** 今の木の一覧（ボタンのラベル、流れの段）から、まだ操作していない先頭 */
async function nextOf(page: ScreenPage, list: 'buttons' | 'steps', done: ReadonlySet<string>): Promise<string | undefined> {
  const names = await hostCall(page, list, []);
  return (isTexts(names) ? names : []).find((x) => !done.has(x));
}

/** API の依頼の経路の問題（/ で始まる相対の経路で、/v0/ なし） */
const pathProblems = (at: string, paths: readonly unknown[]) => paths.filter((path) => !/^\/(?!v0\/)/.test(String(path))).map((path) => `${at}: request_path ${String(path)}`);

/** 画面のコードの画面の問題（開けない、描き直さない、ホストの検査、ボタンの依頼、依頼の経路） */
async function codeScreenProblems(page: ScreenPage, screens: readonly CodeScreen[]): Promise<string[]> {
  const problems: string[] = [];
  const log = async () => screenLogOf(await hostValue(page, 'screenLog'));
  for (const s of screens) {
    for (const id of [null, 'r1']) {
      const at = `${s.screen} ${String(id)}`;
      await hostCall(page, 'openScreen', [s.screen, s.slot, s.dialog, id, s.section]);
      if (!(await until(async () => (await log()).renders > 0))) {
        problems.push(`${at}: not_rendered`);
        continue;
      }
      // 読み込みの後の描き直しが止まるまで待つ
      let renders = -1;
      await until(async () => {
        const now = (await log()).renders;
        const settled = now === renders;
        renders = now;
        return settled;
      });
      // 一覧は押すたびに取り直す（押した結果の描き直しで、ボタンは増減する）
      const pressed = new Set<string>();
      for (let label = await nextOf(page, 'buttons', pressed); label !== undefined; label = await nextOf(page, 'buttons', pressed)) {
        pressed.add(label);
        const { requests, previews } = await log();
        if ((await hostCall(page, 'press', [label])) !== true) continue;
        if (!(await until(async () => { const now = await log(); return now.requests.length > requests.length || now.previews > previews; }))) problems.push(`${at} ${label}: no_request`);
      }
      const selected = new Set<string>();
      for (let step = await nextOf(page, 'steps', selected); step !== undefined; step = await nextOf(page, 'steps', selected)) {
        selected.add(step);
        const before = (await log()).renders;
        if ((await hostCall(page, 'select', [step])) !== true) continue;
        if (!(await until(async () => (await log()).renders > before))) problems.push(`${at} ${step}: not_rerendered`);
      }
      const done = await log();
      if (!done.sessions) problems.push(`${at}: no_sessions`);
      problems.push(...done.problems.map((p) => `${at}: tree ${JSON.stringify(p)}`));
      problems.push(...pathProblems(at, done.requests.filter((r) => r.kind === 'request').map((r) => r.path)));
    }
  }
  return problems;
}

/** frame の画面の問題（握手のあとに描かない、ボタンのエラー、依頼の経路） */
async function frameScreenProblems(browser: ScreenBrowser, input: ScreenTestInput, screens: readonly FrameScreen[]): Promise<string[]> {
  const problems: string[] = [];
  const ui = distFileOf(input.dist, 'ui/index.js');
  for (const s of screens) {
    const at = `${s.slot}:${s.key}`;
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const headers = { 'content-security-policy': uiCspOf(s.sources), 'access-control-allow-origin': '*' };
    await page.route(`${WORKSPACE}/**`, (route) => route.fulfill({ contentType: 'text/html', body: frameHostOf(s.slot, input.fixtures ?? {}) }));
    await page.route(`${UI}/**`, (route) => {
      const path = new URL(route.request().url()).pathname;
      return path === `/${VERSION}/index.js` ? route.fulfill({ contentType: 'text/javascript', headers, body: ui }) : route.fulfill({ contentType: 'text/html', headers, body: uiDocumentOf(at) });
    });
    for (const origin of [...(s.sources.script ?? []), ...(s.sources.frame ?? [])]) await page.route(`${origin}/**`, (route) => route.fulfill({ contentType: 'text/javascript', body: input.sources?.[origin] ?? '' }));
    await page.goto(`${WORKSPACE}/`);
    await page.evaluate((src) => {
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads');
      frame.setAttribute('src', src);
      document.body.append(frame);
    }, `${UI}/${VERSION}/${s.slot}/${s.key}/frame/`);
    const frame = () => page.frames().find((f) => f.url().startsWith(`${UI}/`));
    const drawn = await until(async () => ((await frame()?.evaluate(() => window.origin)) ?? '') === UI && ((await frame()?.evaluate(() => document.body.textContent?.trim().length ?? 0)) ?? 0) > 0);
    if (!drawn) problems.push(`${at}: not_rendered`);
    else {
      const buttons = frame()!.locator('button:enabled');
      for (let i = 0; i < Math.min(await buttons.count(), 40); i++) {
        await buttons.nth(i).click({ timeout: 5000 });
        await sleep(100);
      }
      const frameLog = await hostValue(page, 'frameLog');
      const requests = isRecord(frameLog) && Array.isArray(frameLog.requests) ? frameLog.requests : [];
      problems.push(...pathProblems(at, requests.map((r: unknown) => (isRecord(r) ? r.path : undefined))));
    }
    problems.push(...errors.map((e) => `${at}: page_error ${e}`));
    await page.close();
  }
  return problems;
}

/** dist/ の画面の確かめ（問題の行。なければ空） */
export async function screenProblems(browser: ScreenBrowser, input: ScreenTestInput): Promise<string[]> {
  const manifest = manifestOf(input.dist);
  const screens = screensOf(manifest);
  const problems: string[] = [];
  if (screens.length) {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await routeScreens(page, input);
    problems.push(...(await codeScreenProblems(page, screens)), ...errors.map((e) => `page_error ${e}`));
    await page.close();
  }
  return [...problems, ...(await frameScreenProblems(browser, input, frameScreensOf(manifest)))];
}
