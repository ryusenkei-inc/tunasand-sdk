import { describe, expect, it } from 'vitest';
import { REMOTE_COMPONENT_NAMES, REMOTE_STACK_DEPTH, REMOTE_TREE_LIMIT, remoteComponentOf, remoteElementOf, remoteRootsOf, remoteTreeProblem, type RemoteTreeRules, type RemoteValue } from './remote.ts';

const RULES: RemoteTreeRules = { images: ['https://img.example.com'], roots: remoteRootsOf('list.action', true) };
const PAGE: RemoteTreeRules = { images: [], roots: remoteRootsOf('page', false) };
const node = (type: string, props: Record<string, unknown> = {}, children: unknown[] = []) => ({ type, props, children });
const form = (...children: unknown[]) => node('Form', {}, children);
const toPage = (path: string) => ({ kind: 'page', embed: 'e1', path });

describe('部品のカスタム要素の名前', () => {
  it('部品の名前とカスタム要素の名前が1対1で戻ること', () => {
    expect(remoteElementOf('ListScreen')).toBe('tunasand-list-screen');
    for (const name of REMOTE_COMPONENT_NAMES) expect(remoteComponentOf(remoteElementOf(name))).toBe(name);
    expect(remoteComponentOf('div')).toBeNull();
  });
});

describe('部品の木の検査（remoteTreeProblem）', () => {
  it('一覧の部品と型の合う属性の木を通すこと', () => {
    const tree = form(node('Text', { kind: 'note' }, ['説明']), node('Select', { label: '状態', value: 'a', options: [{ value: 'a', label: 'A' }], onChange: '1.onChange' }), node('Button', { label: '記録する', onPress: '2.onPress' }), node('Image', { src: 'https://img.example.com/a.png', label: '画像' }));
    expect(remoteTreeProblem(tree, RULES)).toBeNull();
  });

  it('置き場所の根に置けない部品を根にした木を拒むこと', () => {
    expect(remoteTreeProblem(node('ListScreen', { label: 'x', empty: { label: 'なし' } }), RULES)).toEqual({ code: 'invalid', path: 'type' });
  });

  it('一覧にない部品、定義にない属性、型の合わない値、必須の属性の欠けを拒むこと', () => {
    expect(remoteTreeProblem(form(node('div')), RULES)).toEqual({ code: 'invalid', path: '.children.0' });
    expect(remoteTreeProblem(form(node('Button', { label: 'x', onPress: 'e', style: 'color:red' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props.style' });
    expect(remoteTreeProblem(form(node('State', { label: 400 })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props.label' });
    expect(remoteTreeProblem(form(node('Button', { onPress: 'e' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props' });
  });

  it('操作は onPress か to のどちらか1つを持ち、両方もどちらもないものを拒むこと', () => {
    const to = { kind: 'list', collection: 'c1' };
    expect(remoteTreeProblem(form(node('Button', { label: '開く', to })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Button', { label: '開く', to, onPress: 'e' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props' });
    expect(remoteTreeProblem(form(node('Button', { label: '開く' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props' });
    const edit = (primary: unknown) => remoteTreeProblem(node('EditScreen', { label: 'x', primary }), PAGE);
    expect(edit({ label: '開く', to })).toBeNull();
    expect(edit({ label: '開く', to, onPress: 'e' })?.path).toBe('.props.primary');
  });

  it('行とカードは onPress と to を同時に持てないが、どちらもなくてよいこと', () => {
    const to = { kind: 'list', collection: 'c1' };
    const row = (props: Record<string, unknown>) => remoteTreeProblem(form(node('Table', { label: '表', columns: [{ id: 'a', label: 'A' }] }, [node('Row', { id: 'r1', ...props }, [node('Cell', {}, ['a'])])])), RULES);
    expect(row({})).toBeNull();
    expect(row({ to })).toBeNull();
    expect(row({ onPress: 'e' })).toBeNull();
    expect(row({ to, onPress: 'e' })).toEqual({ code: 'invalid', path: '.children.0.children.0.props' });
    const card = (props: Record<string, unknown>) => remoteTreeProblem(form(node('CardGroup', {}, [node('Card', { label: '次', ...props })])), RULES);
    expect(card({ to })).toBeNull();
    expect(card({ to, onPress: 'e' })?.code).toBe('invalid');
  });

  it('ボタンと操作は要る領域を橋渡しの can の語で持てること', () => {
    expect(remoteTreeProblem(form(node('Button', { label: '公開', onPress: 'e', requires: 'settings:content' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Button', { label: '公開', onPress: 'e', requires: 'owner' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props.requires' });
    expect(remoteTreeProblem(node('Section', { label: '設定', actions: [{ label: '削除', onPress: 'e', requires: 'admin' }] }), { ...RULES, roots: ['Section'] })).toBeNull();
  });

  it('要る領域にスキーマの管理など管理の権限の語を書けること', () => {
    expect(remoteTreeProblem(form(node('Button', { label: '作成', onPress: 'e', requires: 'manage:schema' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Button', { label: '作成', onPress: 'e', requires: 'manage:domains' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props.requires' });
  });

  it('入力の値は REMOTE_TREE_LIMIT.input まで、表示の文字は REMOTE_TREE_LIMIT.text まで通すこと', () => {
    const area = (value: string) => remoteTreeProblem(form(node('LongTextField', { label: '文体', value, maxLength: REMOTE_TREE_LIMIT.input, readOnly: true, onChange: 'e' })), RULES);
    expect(area('あ'.repeat(REMOTE_TREE_LIMIT.input))).toBeNull();
    expect(area('あ'.repeat(REMOTE_TREE_LIMIT.input + 1))?.path).toBe('.children.0.props.value');
    expect(remoteTreeProblem(form(node('LongTextField', { label: 'あ'.repeat(REMOTE_TREE_LIMIT.text + 1), onChange: 'e' })), RULES)?.path).toBe('.children.0.props.label');
  });

  it('一覧と詳細は表示の切り替え、行の時刻とチャネル、詳細の相手を持てること', () => {
    const views = { label: '表示', value: 'open', options: [{ value: 'open', label: '未対応' }], onChange: 'v' };
    const detail = node('ListDetailContent', { label: '山田', person: { kind: 'end_user', id: 'u1' }, channel: 'line' }, []);
    const screen = node('ListDetailScreen', { label: '会話', empty: { label: 'なし' }, views }, [node('ListDetailItem', { id: 'c1', to: toPage('c1'), label: '山田', at: '2026-12-27T01:30:00Z', channel: 'line' }), detail]);
    expect(remoteTreeProblem(screen, PAGE)).toBeNull();
  });

  it('人の表示と選択の候補は人の参照を持てること', () => {
    const tree = form(node('Identity', { person: { kind: 'end_user', id: 'u1' }, description: 'LINE', link: true }), node('Select', { label: '担当', options: [{ value: 'a1', label: '佐藤', person: { kind: 'account', id: 'a1' } }], onChange: 'e' }));
    expect(remoteTreeProblem(tree, RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Identity', { person: { kind: 'group', id: 'g1' } })), RULES)?.code).toBe('invalid');
  });

  it('節は読み込みの状態と見出しの操作を持てること', () => {
    const panel = node('Section', { label: '配信', status: 'loading', actions: [{ label: '更新', onPress: 'r' }] }, [node('Section', { label: '内訳', status: 'error' }, [])]);
    expect(remoteTreeProblem(panel, { images: [], roots: remoteRootsOf('record.panel', false) })).toBeNull();
  });

  it('表は並べ替えられる列と今の並べ替えを持てること', () => {
    const table = node('Table', { label: '配信', columns: [{ id: 'name', label: '名前', sortable: true }, { id: 'sent', label: '送信数', numeric: true, sortable: true }], sort: { id: 'sent', desc: true }, onSort: 's' }, [node('Row', { id: 'r1' }, [node('Cell', {}, ['a']), node('Cell', {}, ['1'])])]);
    expect(remoteTreeProblem(form(table), RULES)).toBeNull();
  });

  it('ダッシュボードは絞り込みと見出しの表示の切り替えを持てること', () => {
    const views = { label: '表示', value: 'search', options: [{ value: 'search', label: '検索' }, { value: 'pages', label: 'ページ' }], onChange: 'v' };
    const filters = [{ id: 'period', label: '期間', options: [{ value: '28d', label: '28日' }], onChange: 'f' }];
    expect(remoteTreeProblem(node('DashboardScreen', { label: 'SEO', empty: { label: 'なし' }, filters, views }, []), PAGE)).toBeNull();
  });

  it('ダッシュボードは見出しの主の操作と副の操作を持ち、節は幅いっぱいにできること', () => {
    const screen = node('DashboardScreen', { label: 'ファネル', empty: { label: 'なし' }, primary: { label: '新しいファネル', onPress: 'c' }, actions: [{ label: '編集', onPress: 'e' }, { label: '削除', onPress: 'd', danger: true }] }, [node('DashboardSection', { label: 'ステージ', wide: true }, [])]);
    expect(remoteTreeProblem(screen, PAGE)).toBeNull();
  });

  it('予定の時刻、分類の印、カレンダーの空の状態を持てること', () => {
    const calendar = node('CalendarView', { label: '予定', mode: 'list', date: '2026-12-27', items: [], empty: { label: '予定はありません' }, onDateChange: 'd', onModeChange: 'm' });
    const tree = form(node('Section', { label: '社内', category: 'c1' }, [node('Time', { at: '2026-12-27T01:30:00Z', scheduled: true }), node('List', {}, [node('ListItem', { id: 'i1', label: '朝会', category: 'c2' })])]), calendar);
    expect(remoteTreeProblem(tree, RULES)).toBeNull();
  });

  it('画像の上の領域は画像のファイルと割合の領域を持てること', () => {
    const regions = node('ImageRegions', { label: 'メニュー', file: 'f1', items: [{ id: 'a', label: 'A', x: 0, y: 0, width: 0.5, height: 1 }], selected: 'a', onSelect: 's' });
    expect(remoteTreeProblem(form(regions), RULES)).toBeNull();
  });

  it('画像の上の領域は画像の登録の前に ratio の枠で持て、選択の候補は領域の図を持てること', () => {
    const items = [{ id: 'a', label: 'A', x: 0, y: 0, width: 0.5, height: 1 }];
    expect(remoteTreeProblem(form(node('ImageRegions', { label: 'メニュー', ratio: '3:1', items, onSelect: 's' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('ImageRegions', { label: 'メニュー', ratio: '2:1', items, onSelect: 's' })), RULES)).toEqual({ code: 'invalid', path: '.children.0.props.ratio' });
    const option = { value: 't1', label: '2分割', ratio: '3:2', regions: [{ x: 0, y: 0, width: 0.5, height: 1 }, { x: 0.5, y: 0, width: 0.5, height: 1 }] };
    expect(remoteTreeProblem(form(node('Select', { label: '雛形', options: [option], onChange: 'e' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Select', { label: '雛形', options: [{ ...option, regions: [{ x: 0, y: 0 }] }], onChange: 'e' })), RULES)?.code).toBe('invalid');
  });

  it('手順は段ごとの状態を、節は見出しの札を持てること', () => {
    const steps = node('Steps', { label: '設定', items: [{ id: 'a', label: '接続', state: 'done' }, { id: 'b', label: 'DNS', state: 'checking', note: '反映を待っています' }, { id: 'c', label: '確認', state: 'error' }] });
    expect(remoteTreeProblem(form(node('Section', { label: '設定', state: { label: '確認中', tone: 'info' } }, [steps])), RULES)).toBeNull();
  });

  it('文字の入力は差し込みの候補を持てること', () => {
    const inserts = { items: [{ value: '{{name}}', label: '名前' }] };
    expect(remoteTreeProblem(form(node('LongTextField', { label: '本文', inserts, onChange: 'e' }), node('TextField', { label: '件名', inserts, onChange: 'e' })), RULES)).toBeNull();
  });

  it('時刻の入力は HH:MM の値だけを持てること', () => {
    expect(remoteTreeProblem(form(node('TimeField', { label: '配信の時刻', value: '09:30', onChange: 'e' })), RULES)).toBeNull();
    for (const value of ['9:30', '24:00', '09:30:00']) expect(remoteTreeProblem(form(node('TimeField', { label: '配信の時刻', value, onChange: 'e' })), RULES)?.code).toBe('invalid');
  });

  it('数の入力は数の値と形を持ち、数でない値を拒むこと', () => {
    expect(remoteTreeProblem(form(node('NumberField', { label: '金額', value: 1200, min: 0, format: 'money', onChange: 'e' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('NumberField', { label: '件数', value: '3', onChange: 'e' })), RULES)?.path).toBe('.children.0.props.value');
  });

  it('真偽の入力と表示の切り替えは1つの部品で、値は真偽と選んだキーであること', () => {
    expect(remoteTreeProblem(form(node('BooleanField', { label: '配信する', description: '期間中だけ', value: true, onChange: 'e' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('BooleanField', { label: '配信する', value: 'yes', onChange: 'e' })), RULES)?.path).toBe('.children.0.props.value');
    expect(remoteTreeProblem(form(node('ViewSwitch', { label: '表示', value: 'a', options: [{ value: 'a', label: 'A', count: 2 }], onChange: 'e' })), RULES)).toBeNull();
  });

  it('値のリストの行は札、日時、リンク、写しを持てること', () => {
    const items = [{ label: '状態', state: { label: '配信中', tone: 'success' } }, { label: '作成', at: '2026-12-27T01:30:00Z' }, { label: '送り先', value: '顧客', to: { kind: 'record', collection: 'c1', id: 'r1' } }, { label: 'ID', value: 'U123', copy: true }];
    expect(remoteTreeProblem(form(node('DescriptionList', { items })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('DescriptionList', { items: [{ label: '作成', at: '2026-12-27' }] })), RULES)?.code).toBe('invalid');
  });

  it('レコードの画面のタブは Section、DetailScreen、EditScreen を根にできること', () => {
    const roots = remoteRootsOf('record.tab', false);
    for (const root of [node('Section', { label: '配信' }, []), node('DetailScreen', { label: '配信', status: 'ready' }, []), node('EditScreen', { label: '配信', status: 'ready', save: { dirty: false, onSave: 's', onDiscard: 'd' } }, [])]) expect(remoteTreeProblem(root, { images: [], roots })).toBeNull();
    expect(remoteTreeProblem(node('ListScreen', { label: '配信', status: 'ready' }, []), { images: [], roots })?.path).toBe('type');
  });

  it('ダイアログで開くスロットは Form か Dialog を根にできること', () => {
    const dialog = node('Dialog', { label: '作成', progress: '1/3', back: { label: '戻る', onPress: 'b' }, actions: [{ label: '下書き', onPress: 'd' }], submit: { label: '次へ', onPress: 's' }, onClose: 'c' }, [form(node('Text', {}, ['x']))]);
    for (const slot of ['list.action', 'record.create', 'record.delete', 'channel.create', 'channel.delete'] as const) expect(remoteTreeProblem(dialog, { images: [], roots: remoteRootsOf(slot, false) })).toBeNull();
    expect(remoteTreeProblem(dialog, { images: [], roots: remoteRootsOf('page', true) })).toBeNull();
  });

  it('設定のページの節は SettingsSection を根に、保存と読み込みの状態を持てること', () => {
    const section = node('SettingsSection', { id: 'style', label: '文体', status: 'ready', save: { dirty: true, onSave: 's', onDiscard: 'd' } }, [node('Text', { kind: 'code' }, ['x'])]);
    expect(remoteTreeProblem(section, { images: [], roots: remoteRootsOf('settings', false, true) })).toBeNull();
    expect(remoteTreeProblem(section, { images: [], roots: remoteRootsOf('settings', false) })).toEqual({ code: 'invalid', path: 'type' });
  });

  it('外した属性（値が undefined）を属性のない木と同じに通すこと', () => {
    expect(remoteTreeProblem(form(node('Text', { kind: undefined }, ['x'])), RULES)).toBeNull();
  });

  it('許すオリジンのほかの画像、http と https のほかのリンクを拒むこと', () => {
    expect(remoteTreeProblem(form(node('Image', { src: 'https://evil.example.com/a.png', label: 'x' })), RULES)?.path).toBe('.children.0.props.src');
    expect(remoteTreeProblem(form(node('Image', { src: 'data:image/png;base64,AAAA', label: 'x' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Image', { src: 'data:image/svg+xml;base64,AAAA', label: 'x' })), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('Link', { label: 'x', href: 'javascript:alert(1)' })), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('Link', { label: 'x', href: 'https://example.com/' })), RULES)).toBeNull();
  });

  it('日付は暦にある YYYY-MM-DD、日時は UTC の時刻だけを通すこと', () => {
    const date = (value: unknown) => remoteTreeProblem(form(node('DateField', { label: '日付', value, onChange: 'e' })), RULES);
    const instant = (value: unknown) => remoteTreeProblem(form(node('DateTimeField', { label: '期限', value, onChange: 'e' })), RULES);
    expect(date('2026-02-28')).toBeNull();
    for (const v of ['2026-02-30', '2026/02/28', '2026-2-28', '', '2026-02-28T00:00:00Z']) expect(date(v)?.code).toBe('invalid');
    for (const v of ['2026-12-27T01:30Z', '2026-12-27T01:30:00Z', '2026-12-27T01:30:00.000Z']) expect(instant(v)).toBeNull();
    for (const v of ['2026-12-27T01:30', '2026-12-27T01:30:00+09:00', '2026-02-30T00:00Z', '2026-12-27T24:00Z', '2026-12-27']) expect(instant(v)?.code).toBe('invalid');
  });

  it('ファイルの入力は受ける種類と見せる範囲を持ち、値はファイルの ID だけを通すこと', () => {
    const file = (props: Record<string, unknown>) => remoteTreeProblem(form(node('FileField', { label: '領収書', accept: ['image', 'pdf'], audience: 'self', onChange: 'e', ...props })), RULES);
    expect(file({ value: 'f_1' })).toBeNull();
    expect(file({ accept: ['exe'] })?.path).toBe('.children.0.props.accept');
    expect(file({ value: { id: 'f_1', name: 'a.pdf' } })?.path).toBe('.children.0.props.value');
    expect(remoteTreeProblem(form(node('FileField', { accept: ['pdf'], onChange: 'e' })), RULES)?.path).toBe('.children.0.props');
  });

  it('ファイルの入力は動画と音声、受ける大きさの上限、複数のファイル、送信の状態のイベントを通すこと', () => {
    const file = (props: Record<string, unknown>) => remoteTreeProblem(form(node('FileField', { label: '動画', accept: ['video', 'audio'], audience: 'self', onChange: 'e', ...props })), RULES);
    expect(file({ maxBytes: 5 * 1024 ** 3, onUpload: 'u' })).toBeNull();
    expect(file({ multiple: true, values: ['f_1', 'f_2'] })).toBeNull();
    expect(file({ maxBytes: '5GB' })?.path).toBe('.children.0.props.maxBytes');
    expect(file({ multiple: 'yes' })?.path).toBe('.children.0.props.multiple');
    expect(file({ values: [{ id: 'f_1' }] })?.path).toBe('.children.0.props.values');
    expect(file({ onUpload: 3 })?.path).toBe('.children.0.props.onUpload');
  });

  it('推移のグラフは系列ごとの点の数と系列の数の上限まで通し、値のない点を許すこと', () => {
    const points = (n: number) => Array.from({ length: n }, (_, i) => ({ x: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, ...(i % 7 && { value: i }) }));
    const chart = (series: unknown) => remoteTreeProblem(form(node('TrendChart', { label: '推移', x: 'day', series })), RULES);
    expect(chart([{ id: 'a', label: 'A', points: points(REMOTE_TREE_LIMIT.points) }])).toBeNull();
    expect(chart([{ id: 'a', label: 'A', points: points(REMOTE_TREE_LIMIT.points + 1) }])?.code).toBe('invalid');
    expect(chart(Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, label: 'S', points: [] })))?.code).toBe('invalid');
  });

  it('割合、比較、段階のグラフは項目と系列の形だけを通すこと', () => {
    const items = [{ id: 'a', label: 'A', value: 3 }, { id: 'b', label: 'B', value: 1 }];
    expect(remoteTreeProblem(form(node('ShareChart', { label: '内訳', items, format: 'percent' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('StagesChart', { label: 'ファネル', items, unit: '人' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('StagesChart', { label: 'ファネル', items: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, label: 'S', value: i })) })), RULES)?.path).toBe('.children.0.props.items');
    expect(remoteTreeProblem(form(node('ShareChart', { label: '内訳', items: [{ key: 'a', label: 'A', value: 3 }] })), RULES)?.path).toBe('.children.0.props.items');
    expect(remoteTreeProblem(form(node('ComparisonChart', { label: '比較', series: [{ id: 'a', label: 'A', points: [{ x: '東京', value: 2 }] }], additive: true })), RULES)).toBeNull();
    expect(remoteTreeProblem(node('StatGroup', {}, [node('Stat', { label: '件数', value: '12', description: '先月比', delta: 3, deltaFormat: 'percent' })]), { images: [], roots: remoteRootsOf('dashboard', false) })).toBeNull();
  });

  it('選択は補足と見出しのある候補、サーバーで探すイベント、空にできる印、複数の選択を通すこと', () => {
    const options = Array.from({ length: REMOTE_TREE_LIMIT.options }, (_, i) => ({ value: `v${i}`, label: `候補${i}`, description: '補足', group: '見出し' }));
    expect(remoteTreeProblem(form(node('Select', { label: '元', options, placeholder: '選択', clearable: true, onChange: 'e1', onQuery: 'e2', onMore: 'e3' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Select', { label: '元', options, multiple: true, values: ['v1', 'v2'], onChange: 'e1' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Select', { options: [...options, { value: 'x', label: 'x' }], onChange: 'e1' })), RULES)?.code).toBe('invalid');
  });

  it('一覧は行の選択と場所を持ち、行はメニューと開く操作を持てること', () => {
    const list = remoteTreeProblem(
      node('ListScreen', { label: '経費', empty: { label: 'なし' }, collection: 'expense', selection: { values: ['r1'], onChange: 'e1', actions: [{ label: '承認', onPress: 'e2' }], onActionDone: 'e3' } }, [
        node('Table', { label: '経費', columns: [{ id: 'title', label: '件名' }] }, [node('Row', { id: 'r1', label: '交通費', onPress: 'e4', menu: [{ label: '削除', onPress: 'e5', danger: true }] }, [node('Cell', {}, ['交通費'])])]),
      ]),
      PAGE,
    );
    expect(list).toBeNull();
  });

  it('一覧は表示の切り替えと見出しの操作を持ち、明細の表の行は選んだ印を持てること', () => {
    const views = { label: 'ビュー', value: 'mine', options: [{ value: 'mine', label: '自分' }, { value: 'approval', label: '承認待ち', count: 2 }], onChange: 'e1' };
    const list = (props: Record<string, unknown>) => remoteTreeProblem(node('ListScreen', { label: '休暇', empty: { label: 'なし' }, ...props }), PAGE);
    expect(list({ views, actions: [{ label: '月を提出', onPress: 'e2', reason: '月の終わりの後に提出できます' }] })).toBeNull();
    expect(list({ views: { ...views, onChange: undefined } })?.path).toBe('.props.views');
    expect(list({ actions: Array.from({ length: 4 }, (_, i) => ({ label: `操作${i}`, onPress: `e${i}` })) })?.path).toBe('.props.actions');
    const lines = node('Table', { label: '明細', columns: [{ id: 'payee', label: '支払先' }] }, [node('Row', { id: 'l1', current: true, onPress: 'e3' }, [node('Cell', {}, ['駅'])])]);
    expect(remoteTreeProblem(form(lines), RULES)).toBeNull();
  });

  it('編集は状態の札と状態を進める主の操作を持てること', () => {
    const edit = (props: Record<string, unknown>) => remoteTreeProblem(node('EditScreen', { label: '交通費', save: { dirty: false, onSave: 'e1', onDiscard: 'e2' }, ...props }), PAGE);
    expect(edit({ state: { label: '下書き', tone: 'neutral' }, primary: { label: '申請', onPress: 'e3', disabled: true, reason: '保存してから申請します' } })).toBeNull();
    expect(edit({ state: { tone: 'info' } })?.path).toBe('.props.state');
    expect(edit({ primary: { label: '申請' } })?.path).toBe('.props.primary');
  });

  it('編集の副の操作はレコードの編集の帯と同じ6つまで持てること', () => {
    const actions = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `操作${i}`, onPress: `e${i}` }));
    const edit = (n: number) => remoteTreeProblem(node('EditScreen', { label: '請求書', actions: actions(n) }), PAGE);
    expect(edit(6)).toBeNull();
    expect(edit(7)?.path).toBe('.props.actions');
  });

  it('日時の表示は暦の日か UTC の時刻を持ち、どちらもない値も通すこと', () => {
    const time = (props: Record<string, unknown>) => remoteTreeProblem(form(node('Time', props)), RULES);
    expect(time({ date: '2026-12-27' })).toBeNull();
    expect(time({ at: '2026-12-27T01:30:00Z' })).toBeNull();
    expect(time({})).toBeNull();
    expect(time({ date: '2026-12-27T01:30:00Z' })?.path).toBe('.children.0.props.date');
    expect(time({ at: '2026-12-27' })?.path).toBe('.children.0.props.at');
    expect(time({ date: '2026-12-27', weekday: true })?.path).toBe('.children.0.props.weekday');
    expect(remoteTreeProblem(form(node('Time', { date: '2026-12-27' }, ['子'])), RULES)?.code).toBe('invalid');
  });

  it('ダイアログはパターンと record.panel の直下に1つだけ、編集の列は編集のパターンの直下だけに置けること', () => {
    const dialog = (label = '名前') => node('Dialog', { label, onClose: 'e1', submit: { label: '適用', onPress: 'e2' } }, [form(node('TextField', { label: '名前', onChange: 'e3' }))]);
    const edit = (...children: unknown[]) => node('EditScreen', { label: '編集', actions: [{ label: '削除', onPress: 'e4', danger: true }], notices: [{ id: 'n', tone: 'info', label: '知らせ' }] }, children);
    expect(remoteTreeProblem(edit(node('EditAttributes', {}, [node('Text', {}, ['項目'])]), node('Text', {}, ['本文']), dialog()), PAGE)).toBeNull();
    expect(remoteTreeProblem(node('Section', { label: 'パネル' }, [dialog()]), { images: [], roots: remoteRootsOf('record.panel', false) })).toBeNull();
    expect(remoteTreeProblem(edit(dialog(), dialog('別')), PAGE)?.code).toBe('invalid');
    expect(remoteTreeProblem(edit(form(dialog())), PAGE)?.code).toBe('invalid');
    expect(remoteTreeProblem(node('ListScreen', { label: 'x', empty: { label: 'なし' } }, [node('EditContext', { label: 'x' })]), PAGE)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(dialog()), RULES)?.code).toBe('invalid');
  });

  it('並び、割り当て、項目の一覧は並びの ID と移動のイベントを持ち、項目の数の上限を超えた役を拒むこと', () => {
    const chip = (id: string) => ({ id, label: id, accepts: ['rows', 'columns'], menu: [{ label: '集計を変える', onPress: `${id}.menu` }] });
    const group = (items: unknown[]) => ({ id: 'rows', label: '行', empty: { label: 'ここに項目を置く' }, max: 3, reason: '3つまで', items, actions: [{ label: '足す', onPress: 'e1' }] });
    const picker = node('FieldPicker', { label: '項目を探す', id: 'fields', groups: [{ id: 'g', label: '経費', items: [{ id: 'f1', label: '金額', group: '数値', placed: ['行'], accepts: ['rows'] }, { id: 'f2', label: '画像', reason: '集計できません' }] }], onMove: 'e2' });
    const assignment = (items: unknown[]) => node('FieldAssignment', { groups: [group(items)], description: 'ドラッグで並べ替える', onMove: 'e3', onRemove: 'e4' });
    expect(remoteTreeProblem(form(picker, assignment([chip('c1')]), node('List', { id: 'order', label: '順番', onMove: 'e5' }, [node('ListItem', { id: 's1', label: '項目', menu: [{ label: '外す', onPress: 'e6' }] })])), RULES)).toBeNull();
    expect(remoteTreeProblem(form(assignment(Array.from({ length: 51 }, (_, i) => chip(`c${i}`)))), RULES)?.path).toBe('.children.0.props.groups');
  });

  it('一覧と詳細は行のリンクと詳細を持ち、リンクのパスは橋渡しの history と同じ形だけを通すこと', () => {
    const item = (path: string) => node('ListDetailItem', { id: 'r1', to: toPage(path), label: '回答', description: '山田', meta: '12/27', state: { label: '新規', tone: 'info' }, current: true });
    const split = (...children: unknown[]) => node('ListDetailScreen', { label: '回答', empty: { label: 'なし' }, filters: [{ id: 'status', label: '状態', all: 'すべて', value: 'open', options: [{ value: 'open', label: '受付', count: 2 }], onChange: 'e1' }] }, children);
    const detail = node('ListDetailContent', { label: '回答', views: { label: 'タブ', value: 'a', options: [{ value: 'a', label: '内容' }], onChange: 'e2' } }, [node('DescriptionList', { items: [{ label: '問い', value: '答え' }] })]);
    expect(remoteTreeProblem(split(item('responses/r1'), detail), PAGE)).toBeNull();
    for (const path of ['/responses/r1', '../x', 'a#b']) expect(remoteTreeProblem(split(item(path)), PAGE)?.path).toBe('.children.0.props.to');
    expect(remoteTreeProblem(node('ListScreen', { label: 'x', empty: { label: 'なし' } }, [item('a')]), PAGE)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(detail), RULES)?.code).toBe('invalid');
  });

  it('一覧と詳細は行の人と未読、詳細の記録と送信欄を持ち、記録と送信欄は詳細の直下だけに置けること', () => {
    const item = node('ListDetailItem', { id: 'c1', to: toPage('c1'), label: '山田', person: { kind: 'end_user', id: 'u1' }, unread: true });
    const log = node('MessageLog', {
      label: '会話',
      empty: { label: 'まだ記録がありません' },
      onOlder: 'e5',
      items: [
        { id: 'm1', kind: 'message', at: '2026-12-28T01:00:00Z', person: { kind: 'end_user', id: 'u1' }, text: '予約したい', files: [{ kind: 'image', status: 'ready', file: 'f1' }, { kind: 'sticker', status: 'ready' }] },
        { id: 'm2', kind: 'message', at: '2026-12-28T01:05:00Z', person: { kind: 'account', id: 'a1' }, auto: true, meta: 'LINE', text: '承りました', card: { label: '予約', description: 'https://example.com/r', items: [{ label: '日時', value: '1月5日' }], link: { label: '開く', to: { kind: 'record', collection: 'c1', id: 'r1' } } } },
        { id: 's1', kind: 'change', at: '2026-12-28T01:06:00Z', text: '対応済みにしました' },
        { id: 'n1', kind: 'note', at: '2026-12-28T01:07:00Z', name: '佐藤', text: '折り返す' },
      ],
    });
    const composer = node('MessageComposer', { label: '返信', value: '', onChange: 'e1', submit: { label: '送信', onPress: 'e2' }, channel: { label: '送信先', value: 'line', options: [{ value: 'line', label: 'LINE' }], onChange: 'e3' }, actions: [{ label: '画像', onPress: 'e4' }] });
    const split = (...detail: unknown[]) => remoteTreeProblem(node('ListDetailScreen', { label: '会話', empty: { label: 'なし' } }, [item, node('ListDetailContent', { label: '山田' }, detail)]), PAGE);
    expect(split(log, composer)).toBeNull();
    expect(split(node('MessageLog', { label: '会話', items: [{ id: 'x', kind: 'call', at: '2026-12-28T01:00:00Z' }] }))?.path).toBe('.children.1.children.0.props.items');
    expect(split(node('MessageLog', { label: '会話', items: [{ id: 'x', kind: 'message', at: '2026-12-28T01:00:00Z', person: { kind: 'bot', id: 'b1' } }] }))?.path).toBe('.children.1.children.0.props.items');
    expect(remoteTreeProblem(form(composer), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(node('ListScreen', { label: 'x', empty: { label: 'なし' } }, [log]), PAGE)?.code).toBe('invalid');
  });

  it('絞り込みは1つの選択と複数の選択を持ち、6つを超えると拒むこと', () => {
    const filter = (id: string) => ({ id, label: '出所', all: 'すべて', multiple: true, values: ['a'], options: [{ value: 'a', label: 'A', count: 1 }], onChange: 'e1' });
    const list = (filters: unknown[]) => remoteTreeProblem(node('ListScreen', { label: 'x', empty: { label: 'なし' }, filters }), PAGE);
    expect(list([filter('a')])).toBeNull();
    expect(list(Array.from({ length: 7 }, (_, i) => filter(`f${i}`)))?.path).toBe('.props.filters');
  });

  it('入れ子の並びは段の上限まで通し、超えた木を too_large で拒むこと', () => {
    const nested = (depth: number): unknown => node('List', { id: `l${depth}`, onMove: 'e' }, [node('ListItem', { id: `i${depth}`, label: 'x', accepts: [`l${depth}`] }, depth > 1 ? [nested(depth - 1)] : [])]);
    expect(remoteTreeProblem(form(nested(REMOTE_STACK_DEPTH)), RULES)).toBeNull();
    expect(remoteTreeProblem(form(nested(REMOTE_STACK_DEPTH + 1)), RULES)?.code).toBe('too_large');
  });

  it('カレンダーは終日と時刻つきの予定、分類、日の表示の列を持てること', () => {
    const items = [
      { id: 'a', category: 'p', label: '公開', date: '2026-12-27', endDate: '2026-12-28' },
      { id: 'b', category: 'q', label: '予約', at: '2026-12-27T01:00:00Z', endAt: '2026-12-27T02:00:00Z', description: '山田', group: 'acc1', to: { kind: 'record', collection: 'booking', id: 'r1' } },
    ];
    const calendar = (props: Record<string, unknown>) => remoteTreeProblem(node('ListScreen', { label: 'カレンダー', empty: { label: 'なし' } }, [node('CalendarView', { label: 'カレンダー', mode: 'week', modes: ['day', 'week'], date: '2026-12-27', items, categories: [{ id: 'p', label: '公開', count: 1 }], groups: [{ id: 'acc1', label: '山田' }], onDateChange: 'e1', onModeChange: 'e2', ...props })]), PAGE);
    expect(calendar({})).toBeNull();
    expect(calendar({ mode: 'year' })?.path).toBe('.children.0.props.mode');
    expect(calendar({ items: [{ id: 'c', category: 'p', label: 'x', at: '2026-12-27' }] })?.path).toBe('.children.0.props.items');
  });

  it('流れは段と分岐と道の入れ子だけを受け、段と道を本文に直に置けないこと', () => {
    const flow = (children: unknown[]) => form(node('Flow', { label: 'シナリオ', selected: 's1', onSelect: 'e.s', insert: { label: '足す', options: [{ value: 'message', label: 'メッセージ' }], onInsert: 'e.i' } }, children));
    const path = node('FlowPath', { id: 'p1', label: '当てはまる' }, [node('FlowStep', { id: 's2', label: '送る' }), node('FlowStep', { id: 'end', kind: 'terminal', label: '終了' })]);
    expect(remoteTreeProblem(flow([node('FlowStep', { id: 's1', kind: 'terminal', label: '登録' }), node('FlowBranch', { id: 'b1', label: '分岐', problem: '条件がない' }, [path])]), RULES)).toBeNull();
    expect(remoteTreeProblem(flow([node('FlowPath', { id: 'p1', label: '道' })]), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('FlowStep', { id: 's1', label: '段' })), RULES)?.code).toBe('invalid');
  });

  it('条件と参照と出来事の種類の入力は意味の属性だけを受けること', () => {
    expect(remoteTreeProblem(form(node('SegmentConditionField', { label: '条件', value: { op: 'all', items: [] }, onChange: 'e.c' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('SegmentConditionField', { label: '条件', value: { op: 'none', items: [] }, onChange: 'e.c' })), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('ReferenceField', { label: '移る先', to: { kind: 'record', collection: 'c1' }, value: 'r1', except: 'r2', onChange: 'e.r' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('ReferenceField', { label: '送信元', to: { kind: 'channel', channelKind: 'line' }, onChange: 'e.r' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('ReferenceField', { label: '担当', to: { kind: 'account' }, value: 'a1', onChange: 'e.r' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('ReferenceField', { label: '送信元', to: { kind: 'site' }, onChange: 'e.r' })), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('EventTypeSelect', { label: '出来事', value: { type: 'activity.recorded', activity: 'call' }, personal: true, onChange: 'e.t' })), RULES)).toBeNull();
  });

  it('公開の画面の表示はチャネルと道筋、見る人、版の ID、操作だけを受け、エンドユーザーのほかの人と番号の版を断ること', () => {
    const preview = (props: Readonly<Record<string, RemoteValue>>) => remoteTreeProblem(form(node('PublicPreview', { channel: 'ch1', onClose: 'e.c', ...props })), RULES);
    expect(preview({ path: '/news', person: { kind: 'end_user', id: 'u1' } })).toBeNull();
    expect(preview({ version: '0190f5c8-0000-7000-8000-000000000003', action: { label: '公開', onPress: 'e.p' } })).toBeNull();
    expect(preview({ version: 3 })?.code).toBe('invalid');
    expect(preview({ person: { kind: 'account', id: 'a1' } })?.code).toBe('invalid');
    expect(preview({ origin: 'https://example.jp' })?.code).toBe('invalid');
  });

  it('DNS のレコードの案内はドメインと種類、名前、値の並びだけを受け、ほかの種類と属性を断ること', () => {
    const dns = (props: Readonly<Record<string, RemoteValue>>) => remoteTreeProblem(form(node('DnsRecords', { domain: 'example.jp', records: [{ type: 'TXT', name: '_tunasand.example.jp', value: 'v=1' }], ...props })), RULES);
    expect(dns({})).toBeNull();
    expect(dns({ records: [{ type: 'NS', name: 'example.jp', value: 'ns1' }] })?.code).toBe('invalid');
    expect(dns({ records: [{ type: 'A', name: 'example.jp', value: '192.0.2.1', ttl: 300 }] })?.code).toBe('invalid');
    expect(dns({ provider: 'onamae' })?.code).toBe('invalid');
  });

  it('進捗の印、段階、差分、書類のプレビュー、カードの画像のファイルを通すこと', () => {
    const tree = form(
      node('Marks', { label: '教材', items: ['done', 'partial', 'none'], legend: [{ value: 'done', label: '完了' }] }),
      node('Steps', { label: '段階', items: [{ id: 'a', label: '構成' }, { id: 'b', label: '本文' }], current: 'b' }),
      node('Diff', { label: '差分', items: [{ kind: 'removed', text: '前' }, { kind: 'added', text: '後' }] }),
      node('PaperPreview', { label: '請求書' }, [node('DescriptionList', { items: [{ label: '請求先', value: '株式会社A' }] })]),
      node('CardGroup', {}, [node('Card', { label: '次の教材', description: '第2章', meta: '10分', file: 'f_2', action: { label: '開く', onPress: 'e1' } })]),
      node('Text', { kind: 'unnamed' }),
    );
    expect(remoteTreeProblem(tree, RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Marks', { label: '教材', items: ['skipped'] })), RULES)?.code).toBe('invalid');
  });

  it('子を持たない部品の子、根だけの部品の入れ子、文字を拒むこと', () => {
    expect(remoteTreeProblem(form(node('State', { label: 'x' }, ['子'])), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('SettingsSection', { id: 'a', label: 'x' })), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('Text', {}, [{ toString: 1 }])), RULES)?.code).toBe('invalid');
  });

  it('行の上限と深さの上限を超えた木を too_large で拒むこと', () => {
    const rows = Array.from({ length: REMOTE_TREE_LIMIT.rows + 1 }, (_, i) => node('ListItem', { id: `r${i}`, label: 'x' }));
    expect(remoteTreeProblem(form(node('List', {}, rows)), RULES)).toEqual({ code: 'too_large', path: '.children.0.children' });
    let deep: unknown = node('Text', {}, ['x']);
    for (let i = 0; i < REMOTE_TREE_LIMIT.depth + 1; i++) deep = node('Disclosure', { label: 'x' }, [deep]);
    expect(remoteTreeProblem(form(deep), RULES)?.code).toBe('too_large');
  });

  it('タブはパネルと同じ根、編集の画面は公開の帯と横の欄の根だけを通すこと', () => {
    const tab = { images: [], roots: remoteRootsOf('record.tab', false) };
    const edit = { images: [], roots: remoteRootsOf('record.edit', false) };
    expect(remoteTreeProblem(node('Section', { label: '受講' }, [node('Text', {}, ['x'])]), tab)).toBeNull();
    expect(remoteTreeProblem(node('RecordEditActions', { primary: { label: '公開', onPress: 'e' }, actions: [{ label: '差し戻す', onPress: 'f' }], notices: [{ id: 'held', tone: 'warn', label: '編集中' }] }, [node('Dialog', { label: '差し戻し', onClose: 'g' }, [form()])]), edit)).toBeNull();
    expect(remoteTreeProblem(node('EditContext', { label: 'コメント', count: 2 }, [node('Text', {}, ['x'])]), edit)).toBeNull();
    expect(remoteTreeProblem(node('RecordEditActions', {}, [node('Text', {}, ['x'])]), edit)?.code).toBe('invalid');
    expect(remoteTreeProblem(node('Section', { label: 'x' }), edit)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('EditContext', { label: 'x' })), RULES)?.code).toBe('invalid');
  });

  it('詳細の画面の collection はコレクションの ID か @end_users だけを通すこと', () => {
    const detail = (collection: string) => remoteTreeProblem(node('DetailScreen', { label: '回答', collection, record: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b' }), PAGE);
    expect(detail('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeNull();
    expect(detail('@end_users')).toBeNull();
    expect(detail('@other')?.code).toBe('invalid');
    const split = (collection: string) => remoteTreeProblem(node('ListDetailScreen', { label: '回答', empty: { label: 'なし' } }, [node('ListDetailContent', { label: '回答', collection, record: 'r1' })]), PAGE);
    expect(split('@end_users')).toBeNull();
    expect(split('@other')?.code).toBe('invalid');
  });

  it('本文の全体は EditorScreen の根だけを通し、項目の入力とプレビューはその中だけに置けること', () => {
    const editor = { images: [], roots: remoteRootsOf('record.editor', false) };
    const columns = node('EditorScreen', {}, [node('TextField', { label: '題', value: 'a', onChange: 'e' }), node('RecordField', { field: 'body' }), node('EditAttributes', {}, [node('RecordField', { field: 'tags', placeholder: 'タグ' })]), node('EditContext', {}, [node('SitePreview')])]);
    expect(remoteTreeProblem(columns, editor)).toBeNull();
    expect(remoteTreeProblem(node('EditScreen', { label: 'x' }), editor)?.code).toBe('invalid');
    expect(remoteTreeProblem(node('EditorScreen', {}, [node('RecordField', {})]), editor)?.code).toBe('invalid');
    expect(remoteTreeProblem(node('EditScreen', { label: 'x' }, [node('RecordField', { field: 'body' })]), PAGE)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('SitePreview')), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('EditorScreen')), RULES)?.code).toBe('invalid');
  });

  it('秘密値の入力は秘密値の口のあるスロットだけに置け、キーを持つこと', () => {
    const detail = { images: [], roots: remoteRootsOf('channel.detail', false), secrets: true };
    const field = node('SecretField', { label: 'トークン', secret: 'token', onChange: 'e' });
    expect(remoteTreeProblem(node('Section', { label: '接続' }, [field]), detail)).toBeNull();
    expect(remoteTreeProblem(node('Section', { label: '接続' }, [node('SecretField', { label: 'トークン' })]), detail)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(field), RULES)?.code).toBe('invalid');
  });

  it('項目の入力の補助は FieldAidNotes の根だけを通すこと', () => {
    const aid = { images: [], roots: remoteRootsOf('field.aid', false) };
    expect(remoteTreeProblem(node('FieldAidNotes', { items: [{ field: 'description', description: '120字（目安 80〜120字）' }, { field: 'title', description: '70字', tone: 'warn' }] }), aid)).toBeNull();
    expect(remoteTreeProblem(node('FieldAidNotes', { items: [{ field: 'title', description: 'x', tone: 'danger' }] }), aid)?.code).toBe('invalid');
    expect(remoteTreeProblem(node('Section', { label: 'x' }), aid)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('FieldAidNotes', { items: [] })), RULES)?.code).toBe('invalid');
  });

  it('行き先はアプリの短い名前とページの key で指すページを通し、形の違う名前とパスを拒むこと', () => {
    const link = (to: unknown) => remoteTreeProblem(form(node('Link', { label: '受信箱', to })), RULES);
    expect(link({ kind: 'app_page', app: 'conversations', page: 'inbox' })).toBeNull();
    expect(link({ kind: 'app_page', app: 'conversations', page: 'inbox', path: 'c1' })).toBeNull();
    expect(link({ kind: 'app_page', app: 'Conversations', page: 'inbox' })?.code).toBe('invalid');
    expect(link({ kind: 'app_page', app: 'conversations', page: 'inbox', path: '../x' })?.code).toBe('invalid');
  });

  it('行き先はレコードのアプリのタブとチャネルの種類の作成を通し、形の違うタブと種類を拒むこと', () => {
    const link = (to: unknown) => remoteTreeProblem(form(node('Link', { label: 'SEO', to })), RULES);
    const record = { kind: 'record', collection: 'articles', id: '0190c000-0000-7000-8000-000000000001' };
    expect(link({ ...record, tab: { app: 'seo', key: 'search' } })).toBeNull();
    expect(link({ ...record, tab: { app: 'seo' } })?.code).toBe('invalid');
    expect(link({ ...record, tab: 'search' })?.code).toBe('invalid');
    expect(link({ kind: 'channel_create', channel_kind: 'email' })).toBeNull();
    expect(link({ kind: 'channel_create', channel_kind: 'E-mail' })?.code).toBe('invalid');
    expect(link({ kind: 'channel_create', channel_kind: 'email', name: 'x' })?.code).toBe('invalid');
  });

  it('行き先は設定の領域とアプリのインストールを通し、知らない領域と形の違う名前を拒むこと', () => {
    const link = (to: unknown) => remoteTreeProblem(form(node('Link', { label: '設定', to })), RULES);
    expect(link({ kind: 'settings', area: 'integrations' })).toBeNull();
    expect(link({ kind: 'settings', area: 'billing' })?.code).toBe('invalid');
    expect(link({ kind: 'installation', app: 'line' })).toBeNull();
    expect(link({ kind: 'installation', app: 'Line' })?.code).toBe('invalid');
  });

  it('選択の候補は状態の色、空の状態は抜ける操作を持てること', () => {
    expect(remoteTreeProblem(form(node('Select', { label: '状態', value: 'a', options: [{ value: 'a', label: '未対応', tone: 'warn' }, { value: 'b', label: '完了', tone: 'success' }], onChange: 'e1' })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Select', { options: [{ value: 'a', label: 'A', tone: 'red' }], onChange: 'e1' })), RULES)?.code).toBe('invalid');
    expect(remoteTreeProblem(form(node('EmptyState', { label: 'まだありません', action: { label: 'チャネルをつなぐ', onPress: 'e1' } })), RULES)).toBeNull();
    expect(remoteTreeProblem(node('ListDetailScreen', { label: '受信箱', empty: { label: 'まだありません', action: { label: 'チャネルをつなぐ', onPress: 'e1' } } }), PAGE)).toBeNull();
  });

  it('ListDetailScreen は戻る先を持てること', () => {
    const split = (back: unknown) => remoteTreeProblem(node('ListDetailScreen', { label: '回答', back, empty: { label: 'なし' } }), PAGE);
    expect(split({ label: 'フォーム', path: 'forms' })).toBeNull();
    expect(split({ label: 'フォーム', to: { kind: 'settings', area: 'content' } })).toBeNull();
    expect(split({ path: 'forms' })?.code).toBe('invalid');
  });

  it('通知と状態と帯の知らせは label と description を持ち、帯の知らせは id を持つこと', () => {
    expect(remoteTreeProblem(form(node('Notice', { tone: 'warn', label: '注意', description: '期限が近い', action: { label: '開く', onPress: 'e' } })), RULES)).toBeNull();
    expect(remoteTreeProblem(form(node('Notice', { tone: 'warn', label: '注意' })), RULES)?.path).toBe('.children.0.props');
    expect(remoteTreeProblem(node('EditScreen', { label: 'x', notices: [{ tone: 'info', label: '知らせ' }] }), PAGE)?.path).toBe('.props.notices');
  });
});
