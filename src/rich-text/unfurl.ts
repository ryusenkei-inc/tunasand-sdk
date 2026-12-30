/** 外のページの要約を取得したリンクのカードの要約の項目（取り込みのときに取得する） */
const UNFURL_KEYS = ['title', 'desc', 'site', 'image', 'fetchedAt'];

/** 取得したリンクのカードの要約の項目を外し、題を URL に戻した値（取得の前の形。照合で取得の差を比べないため） */
export function withoutUnfurl(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUnfurl);
  if (typeof value !== 'object' || value === null) return value;
  const v = value as Record<string, unknown>;
  const props = v.props as Record<string, unknown> | undefined;
  if (v.type === 'component' && v.name === 'link-card' && props?.fetchedAt) return { ...v, props: { ...Object.fromEntries(Object.entries(props).filter(([k]) => !UNFURL_KEYS.includes(k))), title: props.href } };
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withoutUnfurl(x)]));
}
