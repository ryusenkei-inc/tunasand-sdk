/* 公開の SDK のエントリポイント app/screen: ホスティングするアプリの画面（remote DOM）を書く SDK
   画面のコードはワークスペースの見えない iframe の中で React で部品を描き、ワークスペースが同じ名前の部品を描く
   - 部品は REMOTE_COMPONENTS（bridge/remote.ts、入口は app/bridge）の名前と属性だけ（このファイルの部品）。HTML の要素と style は描かれない
   - 運び: @remote-dom/core の RemoteMutationObserver の変更の記録を、REMOTE_FRAME_MS ごとにまとめて橋渡しの依頼 render で送る
     属性の中の関数は `<要素の ID>.<属性のパス>` のイベントの名前に置き換え、ワークスペースの知らせ invoke で呼ぶ
   - API の依頼、知らせ、確認、移動は橋渡し（bridge）の依頼。iframe は外へ通信できない（CSP）
   - 画面のセッション: ワークスペースは1つの iframe に画面ごとの init を送る。init のたびに画面を描き、知らせ end で外す
   - 読みは useApiRead、useApiReads、useRead、押した時の読みは useApiFetch、書き込みは useApiWrite（成功の後に読み直す）。名前と権限は useDisplayNames と useCan。結果の status は部品の status に渡す。複数の読みの status は readsStatusOf でまとめる
     一覧のページの型と送り（ListPage、listPagingOf）は api と同じもの
   - 編集中のレコードの値は useValues（握手の直後の値を描画の前に受けても、最初の描画で読める）
   - 編集と設定の下書きは useDraft（save を EditScreen と SettingsScreen の save に渡す）
   - メニューのページとアプリの設定の下のパスは usePath（ワークスペースの側の移動と ListDetailItem のリンクで変わる。移すと URL に写す）
   - 編集の画面（スロット record.edit）の編集中のレコードの状態は useRecordEdit、公開などの操作は橋渡しの recordEdit
   - 本文の全体（スロット record.editor）の値は useValues と useRecordEdit で読み、値の変更は橋渡しの setValues
   - frame の画面（マニフェストの ui の frame）: 文書の data-frame の画面だけを、見える iframe の自分の DOM に描く。高さは橋渡しが送る */
import { BatchingRemoteConnection, createRemoteElement, RemoteMutationObserver } from '@remote-dom/core/elements';
import type { RemoteConnection } from '@remote-dom/core';
import { type ComponentType, createElement, type ReactNode, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { BridgeTarget } from './bridge/protocol.ts';
import { REMOTE_COMPONENT_NAMES, REMOTE_COMPONENTS, REMOTE_FORMATS, REMOTE_FRAME_MS, type RemoteComponentName, type RemoteCondition, type RemoteEventValue, remoteElementOf } from './bridge/remote.ts';
import { type Bridge, BridgeConnectError, connectBridgePort, type PortBridge } from './bridge/port.ts';
import { screenElement } from './screen/bridge.ts';
import { screenQueryClient } from './screen/query.ts';
import { encodeRecords, type RemoteHandlers } from './screen/records.ts';

export type { RemoteComponentName, RemoteCondition, RemoteEventType, RemoteEventValue, RemoteInsert, RemoteMove, RemoteSort, RemoteUpload } from './bridge/remote.ts';
export { useBridge, usePath, useRecordEdit, useValues } from './screen/bridge.ts';
export { type Draft, type DraftSave, useDraft } from './screen/draft.ts';
export { type ApiFetch, type ApiFetchOptions, type ApiQuery, type ApiReadOptions, type ApiWriteOptions, type Read, type ReadOptions, readsStatusOf, type ScreenStatus, useApiFetch, useApiRead, useApiReads, useApiWrite, useCan, useDisplayNames, useRead, type Write } from './screen/query.ts';
export { DataApiError } from '../internal/apiClient.ts';
export { LIST_START, listCursorOf, type ListPage, type ListPaging, listPagingOf, type ListPosition } from '../api/pages.ts';

type Spec = (typeof REMOTE_COMPONENTS)[RemoteComponentName];

type ValueOf<T> = T extends 'text' | 'input' | 'key' | 'image' | 'href' | 'date' | 'instant' | 'time' | 'path' | 'place'
  ? string
  : T extends 'number'
    ? number
    : T extends 'boolean'
      ? boolean
      : T extends 'event'
        ? (value: RemoteEventValue) => void
        : T extends 'target'
          ? BridgeTarget
          : T extends 'condition'
            ? RemoteCondition
          : T extends Readonly<{ enum: readonly (infer E)[] }>
            ? E
            : T extends Readonly<{ list: infer L }>
              ? readonly ValueOf<L>[]
              : T extends Readonly<{ shape: infer S }>
                ? ShapeOf<S, T extends Readonly<{ required: readonly (infer R)[] }> ? R : never>
                : never;

type ShapeOf<S, R> = { readonly [K in keyof S & R]: ValueOf<S[K]> } & { readonly [K in Exclude<keyof S, R>]?: ValueOf<S[K]> | undefined };

type RequiredOf<C> = C extends Readonly<{ required: readonly (infer R)[] }> ? R : never;

/** 部品の属性（REMOTE_COMPONENTS の定義から。子か直下だけの部品 slots を持つ部品は children） */
export type RemoteProps<N extends RemoteComponentName> = ShapeOf<(typeof REMOTE_COMPONENTS)[N]['props'], RequiredOf<(typeof REMOTE_COMPONENTS)[N]>> &
  ((typeof REMOTE_COMPONENTS)[N] extends Readonly<{ children: 'none' }> ? ((typeof REMOTE_COMPONENTS)[N] extends Readonly<{ slots: readonly string[] }> ? Readonly<{ children?: ReactNode }> : unknown) : Readonly<{ children?: ReactNode }>);

const propNamesOf = (spec: Spec): readonly string[] => Object.keys(spec.props);

/** 部品の React の部品（属性はカスタム要素のプロパティに書き、HTML の属性にしない） */
function remoteComponent<N extends RemoteComponentName>(name: N): ComponentType<RemoteProps<N>>;
// 属性の型 RemoteProps<N> は部品の定義から決まり、描くときはカスタム要素のプロパティに名前ごとに写すだけ
function remoteComponent(name: RemoteComponentName): ComponentType<Readonly<Record<string, unknown>> & Readonly<{ children?: ReactNode }>> {
  const tag = remoteElementOf(name);
  const names = propNamesOf(REMOTE_COMPONENTS[name]);
  const Component = (given: Readonly<Record<string, unknown>> & Readonly<{ children?: ReactNode }>) => {
    const ref = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
      const element = ref.current;
      if (!element) return;
      for (const key of names) if (Reflect.get(element, key) !== given[key]) Reflect.set(element, key, given[key]);
    });
    return createElement(tag, { ref }, given.children);
  };
  Component.displayName = name;
  return Component;
}

/** カスタム要素の登録（同じ文書で1回） */
function defineElements(registry: CustomElementRegistry): void {
  for (const name of REMOTE_COMPONENT_NAMES) {
    const tag = remoteElementOf(name);
    if (registry.get(tag)) continue;
    const properties = Object.fromEntries(propNamesOf(REMOTE_COMPONENTS[name]).map((p) => [p, { type: Object, attribute: false, event: false }]));
    registry.define(tag, createRemoteElement({ properties }));
  }
}

/** 描く画面（キーは `<スロット>:<key>`。マニフェストの ui の宣言と同じ） */
export type RemoteScreens = Readonly<Record<string, ComponentType>>;

/** 自分の DOM を描く frame の画面（キーは `<スロット>:<key>`。root は描く先の要素） */
export type FrameScreens = Readonly<Record<string, (bridge: Bridge, root: HTMLElement) => void>>;

/**
 * 画面のコードの入口（index.js から呼ぶ）。ワークスペースとつなぎ、init のたびに文脈の画面を描いて変更を送る。戻り値は最初の画面の橋渡し
 * - 握手の失敗は BridgeConnectError、最初の画面をワークスペースが運びの形で受けないときと画面がないときも BridgeConnectError
 * - 2つ目からの画面で描けないものは、その画面の橋渡しを閉じる
 * - frame の画面の文書では frames の画面を描く
 */
export async function startRemoteScreens(screens: RemoteScreens, frames: FrameScreens = {}): Promise<Bridge> {
  const frame = document.documentElement.dataset.frame;
  if (frame !== undefined) return startFrameScreen(frames, frame);
  defineElements(customElements);
  const bridge = await connectBridgePort({ autoResize: false }, (next) => void mountScreen(next, screens));
  const problem = mountScreen(bridge, screens);
  if (problem) throw new BridgeConnectError(problem);
  return bridge;
}

async function startFrameScreen(frames: FrameScreens, name: string): Promise<Bridge> {
  const bridge = await connectBridgePort();
  const draw = Object.hasOwn(frames, name) ? frames[name] : undefined;
  if (!draw) {
    bridge.close();
    throw new BridgeConnectError('unknown screen');
  }
  const root = document.createElement('div');
  document.body.append(root);
  draw(bridge, root);
  return bridge;
}

/** 文脈の画面を描いて変更を送り、知らせ end で外す（運びの形を受けないときと画面がないときは閉じて理由を返す） */
function mountScreen(bridge: PortBridge, screens: RemoteScreens): 'unsupported format' | 'unknown screen' | null {
  const remote = bridge.context.remote;
  const format = REMOTE_FORMATS.find((f) => remote?.formats.includes(f));
  const Screen = remote && Object.hasOwn(screens, remote.screen) ? screens[remote.screen] : undefined;
  if (!format || !Screen) {
    bridge.close();
    return !format ? 'unsupported format' : 'unknown screen';
  }
  const handlers: RemoteHandlers = new Map();
  bridge.on('invoke', ({ handler, value }) => handlers.get(handler)?.(value));
  const send: RemoteConnection = {
    mutate: (records) => void bridge.send('render', { format, records: encodeRecords(records, handlers) }).catch(() => undefined),
    call: () => undefined,
  };
  const connection = new BatchingRemoteConnection(send, { batch: (flush) => void setTimeout(flush, REMOTE_FRAME_MS) });
  const container = document.createElement('div');
  document.body.append(container);
  const observer = new RemoteMutationObserver(connection);
  observer.observe(container);
  const queryClient = screenQueryClient();
  const root = createRoot(container);
  root.render(screenElement(bridge, Screen, queryClient));
  bridge.on('end', () => {
    observer.disconnect();
    root.unmount();
    queryClient.clear();
    container.remove();
    bridge.close();
  });
  return null;
}

export const ListScreen = remoteComponent('ListScreen');
export const DetailScreen = remoteComponent('DetailScreen');
export const ListDetailScreen = remoteComponent('ListDetailScreen');
export const ListDetailItem = remoteComponent('ListDetailItem');
export const ListDetailContent = remoteComponent('ListDetailContent');
export const MessageLog = remoteComponent('MessageLog');
export const MessageComposer = remoteComponent('MessageComposer');
export const EditScreen = remoteComponent('EditScreen');
export const EditAttributes = remoteComponent('EditAttributes');
export const EditContext = remoteComponent('EditContext');
export const SettingsScreen = remoteComponent('SettingsScreen');
export const SettingsSection = remoteComponent('SettingsSection');
export const DashboardScreen = remoteComponent('DashboardScreen');
export const DashboardSection = remoteComponent('DashboardSection');
export const RecordEditActions = remoteComponent('RecordEditActions');
export const EditorScreen = remoteComponent('EditorScreen');
export const RecordField = remoteComponent('RecordField');
export const SitePreview = remoteComponent('SitePreview');
export const FieldAidNotes = remoteComponent('FieldAidNotes');
export const Dialog = remoteComponent('Dialog');
export const Button = remoteComponent('Button');
export const TextField = remoteComponent('TextField');
export const LongTextField = remoteComponent('LongTextField');
export const DateField = remoteComponent('DateField');
export const DateTimeField = remoteComponent('DateTimeField');
export const NumberField = remoteComponent('NumberField');
export const TimeField = remoteComponent('TimeField');
export const FileField = remoteComponent('FileField');
export const Select = remoteComponent('Select');
export const BooleanField = remoteComponent('BooleanField');
export const SecretField = remoteComponent('SecretField');
export const SearchField = remoteComponent('SearchField');
export const Form = remoteComponent('Form');
export const ViewSwitch = remoteComponent('ViewSwitch');
export const State = remoteComponent('State');
export const Identity = remoteComponent('Identity');
export const Tag = remoteComponent('Tag');
export const Notice = remoteComponent('Notice');
export const Flow = remoteComponent('Flow');
export const FlowStep = remoteComponent('FlowStep');
export const FlowBranch = remoteComponent('FlowBranch');
export const FlowPath = remoteComponent('FlowPath');
export const SegmentConditionField = remoteComponent('SegmentConditionField');
export const ReferenceField = remoteComponent('ReferenceField');
export const EventTypeSelect = remoteComponent('EventTypeSelect');
export const PublicPreview = remoteComponent('PublicPreview');
export const DnsRecords = remoteComponent('DnsRecords');
export const EmptyState = remoteComponent('EmptyState');
export const Disclosure = remoteComponent('Disclosure');
export const Marks = remoteComponent('Marks');
export const Steps = remoteComponent('Steps');
export const Meter = remoteComponent('Meter');
export const Link = remoteComponent('Link');
export const Time = remoteComponent('Time');
export const Section = remoteComponent('Section');
export const Text = remoteComponent('Text');
export const Image = remoteComponent('Image');
export const CardGroup = remoteComponent('CardGroup');
export const Card = remoteComponent('Card');
export const ImageRegions = remoteComponent('ImageRegions');
export const PaperPreview = remoteComponent('PaperPreview');
export const Stat = remoteComponent('Stat');
export const StatGroup = remoteComponent('StatGroup');
export const ShareChart = remoteComponent('ShareChart');
export const TrendChart = remoteComponent('TrendChart');
export const ComparisonChart = remoteComponent('ComparisonChart');
export const StagesChart = remoteComponent('StagesChart');
export const Table = remoteComponent('Table');
export const Row = remoteComponent('Row');
export const Cell = remoteComponent('Cell');
export const List = remoteComponent('List');
export const ListItem = remoteComponent('ListItem');
export const FieldAssignment = remoteComponent('FieldAssignment');
export const FieldPicker = remoteComponent('FieldPicker');
export const DescriptionList = remoteComponent('DescriptionList');
export const Diff = remoteComponent('Diff');
export const CalendarView = remoteComponent('CalendarView');
export const Timeline = remoteComponent('Timeline');
