/* エンドユーザーの画面の共通の部品（同梱のアプリの画面のスクリプトに関数の文字列で埋める。screen-runtime.ts と同じく関数の外の値を参照しない）
   - END_USER_SCREEN_STYLE: 画面の HTML の style に置く共通の見た目（色、角の丸み、ボタン、表、お知らせ、読み込み中）
   - END_USER_SCREEN_SUMMARY_STYLE: 項目と値の表だけの見た目（END_USER_SCREEN_STYLE に含む。共通の見た目を使わない画面が表だけを揃えるとき）
   - screenKit: 要素の組み立て、サーバーが描いた本文の HTML の要素、表示の入れ替え、中身の高さの知らせ（大きさが変わるたび）、ローダーの見た目（色、角の丸み）の反映
   見た目の規則: コントラスト比が4.5:1に満たない組は既定の色に戻す */

/** 画面の部品が使う要素の部分（サーバーの型の検査に DOM の型を持ち込まないため、使う部分だけ） */
export type ScreenKitElement = {
  setAttribute(name: string, value: string): void;
  append(...nodes: (ScreenKitElement | string)[]): void;
  replaceChildren(...nodes: (ScreenKitElement | string)[]): void;
  addEventListener(type: 'click', listener: () => void): void;
  focus(): void;
  disabled?: boolean;
};

/** 画面の部品が使う window の部分 */
export type ScreenKitWindow = {
  document: {
    documentElement: { lang: string; style: { setProperty(name: string, value: string): void }; getBoundingClientRect(): { height: number } };
    body: object;
    getElementById(id: string): ScreenKitElement | null;
    createElement(tag: string): ScreenKitElement & { innerHTML: string };
  };
  ResizeObserver?: new (callback: () => void) => { observe(target: object): void };
};

/** ローダーの見た目の引数（色は `#rrggbb`、角の丸みは none、small、large） */
export type ScreenKitAppearance = { accent?: string; text?: string; background?: string; radius?: string };

/** 画面の共通の部品 */
export type ScreenKit = Readonly<{
  el: (tag: string, props?: Partial<Record<string, string>>, ...children: (ScreenKitElement | string | null)[]) => ScreenKitElement;
  button: (label: string, onClick: () => void, kind?: string) => ScreenKitElement;
  /** 画面の中身を入れ替える（高さは中身の大きさが変わるたびにローダーに知らせる） */
  show: (...nodes: (ScreenKitElement | null)[]) => void;
  alertOf: (message: string | null) => ScreenKitElement | null;
  statusOf: (message: string) => ScreenKitElement;
  loadingOf: (label: string) => ScreenKitElement;
  actions: (...nodes: (ScreenKitElement | null)[]) => ScreenKitElement;
  /**
   * 本文の要素（div.body）に HTML を入れる
   * - html はアプリのサーバーが richTextToHtml で allowHtml なしに描いた値だけ（文字と属性はエスケープ済み、リンク先は許可する形だけ、HTML のブロックは描かない）
   * - エンドユーザーの入力や外から受けた HTML は渡さない（画面のオリジンで動く）
   */
  bodyOf: (html: string) => ScreenKitElement;
  /** 項目と値の表（値が null の行は出さない） */
  summary: (rows: readonly (readonly [string, string | ScreenKitElement | null])[]) => ScreenKitElement;
  /** `{name}` の差し込み */
  text: (template: string, values?: Record<string, string | number>) => string;
  applyAppearance: (appearance: ScreenKitAppearance) => void;
}>;

/** 画面の共通の部品を作る（rootId は中身を置く要素、resize は高さの知らせ（中身の高さ、px）。関数の外の値を参照しない） */
export function screenKit(win: ScreenKitWindow, rootId: string, resize: (height: number) => void): ScreenKit {
  const { document } = win;
  const DEFAULT = { text: '#1f2328', background: '#ffffff', accent: '#e5006f', dark: '#111111', light: '#ffffff' };
  const RADII: Record<string, string> = { none: '0px', small: '6px', large: '14px' };
  const el = (tag: string, props: Partial<Record<string, string>> = {}, ...children: (ScreenKitElement | string | null)[]): ScreenKitElement => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) if (v !== undefined) node.setAttribute(k, v);
    for (const c of children) if (c !== null) node.append(c);
    return node;
  };
  const bodyOf = (html: string) => {
    const node = document.createElement('div');
    node.setAttribute('class', 'body');
    node.innerHTML = html;
    return node;
  };
  const button = (label: string, onClick: () => void, kind = 'secondary') => {
    const b = el('button', { type: 'button', class: kind }, label);
    b.addEventListener('click', onClick);
    return b;
  };
  // 測るのは文書の中身の高さ（scrollHeight は iframe の高さを下回らず、縮まない）
  // iframe の大きさが届く前の文書は0を返す。0を知らせると iframe が0になり、測り直せない
  const report = () => {
    const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (height > 0) resize(height);
  };
  const Observer = win.ResizeObserver;
  if (Observer) new Observer(report).observe(document.body);
  const show = (...nodes: (ScreenKitElement | null)[]) => {
    document.getElementById(rootId)!.replaceChildren(...nodes.filter((n): n is ScreenKitElement => n !== null));
    if (!Observer) report();
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x! + 0.05) / (y! + 0.05);
  };
  const applyAppearance = (appearance: ScreenKitAppearance) => {
    const enough = (a: string, b: string) => contrast(a, b) >= 4.5;
    const pair = appearance.text || appearance.background ? { text: appearance.text ?? DEFAULT.text, background: appearance.background ?? DEFAULT.background } : null;
    const { text: ink, background } = pair && enough(pair.text, pair.background) ? pair : DEFAULT;
    const accent = [appearance.accent, DEFAULT.accent].find((c): c is string => !!c && enough(c, background)) ?? ink;
    const style = document.documentElement.style;
    style.setProperty('--text', ink);
    style.setProperty('--bg', background);
    style.setProperty('--accent', accent);
    style.setProperty('--on-accent', enough(DEFAULT.light, accent) ? DEFAULT.light : DEFAULT.dark);
    style.setProperty('--radius', RADII[appearance.radius ?? ''] ?? RADII.small!);
    style.setProperty('color-scheme', luminance(background) < 0.2 ? 'dark' : 'light');
  };
  return {
    el,
    button,
    show,
    alertOf: (message) => (message ? el('p', { role: 'alert', class: 'alert' }, message) : null),
    statusOf: (message) => el('p', { role: 'status', class: 'notice' }, message),
    loadingOf: (label) => el('p', { role: 'status', class: 'status loading' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), label),
    actions: (...nodes) => el('div', { class: 'actions' }, ...nodes.filter((n): n is ScreenKitElement => n !== null)),
    bodyOf,
    summary: (rows) => el('dl', { class: 'summary' }, ...rows.flatMap(([label, value]) => (value === null ? [] : [el('dt', {}, label), el('dd', {}, value)]))),
    text: (template, values = {}) => template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? '')),
    applyAppearance,
  };
}

/** 項目と値の表（summary の dl）の見た目。480px 未満の幅では、項目の名前を小さく上に、値をその下に積む */
export const END_USER_SCREEN_SUMMARY_STYLE = `
.summary { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 10px 16px; margin: 16px 0 0; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius); }
.summary dt { color: var(--muted); font-size: .875rem; }
.summary dd { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
@media (max-width: 479.98px) { .summary { grid-template-columns: minmax(0, 1fr); gap: 0; } .summary dt { font-size: .8125rem; } .summary dd { margin-top: 2px; } .summary dd + dt { margin-top: 12px; } }
`;

/* 既定は中立の色（文字、背景、線は文字の色の混ぜ）。基調の色は主な操作のボタンだけに使う */
export const END_USER_SCREEN_STYLE = `
:root { --text: #1f2328; --bg: #ffffff; --accent: #e5006f; --on-accent: #ffffff; --radius: 6px;
  --muted: color-mix(in srgb, var(--text) 64%, var(--bg)); --line: color-mix(in srgb, var(--text) 16%, var(--bg)); --line-strong: color-mix(in srgb, var(--text) 32%, var(--bg));
  --soft: color-mix(in srgb, var(--text) 6%, var(--bg)); --danger: #b42318;
  color-scheme: light; font-family: system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", sans-serif; line-height: 1.6; color: var(--text); background: var(--bg); -webkit-text-size-adjust: 100%; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); }
main { max-width: 640px; margin: 0 auto; padding: 20px 16px 28px; }
h1 { font-size: 1.25rem; line-height: 1.4; margin: 0 0 16px; }
h2 { font-size: 1rem; margin: 24px 0 8px; }
p { margin: 0 0 8px; }
.muted { color: var(--muted); }
.small { font-size: .8125rem; }
.amount { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 8px 16px; font: inherit; font-weight: 500; line-height: 1.3;
  border-radius: var(--radius); border: 1px solid var(--line-strong); background: var(--bg); color: var(--text); cursor: pointer; }
button:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
button:disabled { cursor: default; opacity: .6; }
button.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 600; }
button.link { min-height: 32px; padding: 4px 0; border: 0; background: none; color: var(--text); text-decoration: underline; text-underline-offset: 3px; justify-content: flex-start; }
.actions { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; }
@media (min-width: 720px) { .actions { flex-direction: row; flex-wrap: wrap; } }
.card { border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 16px; margin-bottom: 12px; }
.card h3 { font-size: 1rem; margin: 0 0 4px; }
${END_USER_SCREEN_SUMMARY_STYLE}
.alert { border-left: 4px solid var(--danger); background: color-mix(in srgb, var(--danger) 8%, var(--bg)); padding: 10px 12px; margin-bottom: 16px; border-radius: var(--radius); font-weight: 600; }
.notice { border-left: 4px solid var(--text); background: var(--soft); padding: 10px 12px; margin-bottom: 16px; border-radius: var(--radius); font-weight: 600; }
.status { color: var(--muted); padding: 12px 0; }
.loading { display: flex; align-items: center; gap: 10px; }
.spinner { width: 16px; height: 16px; border: 2px solid var(--line); border-top-color: var(--text); border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
.empty { padding: 24px 16px; text-align: center; color: var(--muted); background: var(--soft); border-radius: var(--radius); }
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: .8125rem; font-weight: 600; border: 1px solid var(--line-strong); }
.body { overflow-wrap: anywhere; }
.body img { max-width: 100%; height: auto; }
`;
