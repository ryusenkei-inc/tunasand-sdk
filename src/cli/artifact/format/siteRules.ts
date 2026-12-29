/* サイトの経路の規則: 成果物の索引の rules に宣言し、振り分けの入口が全部のサイトに同じ形で当てる
   - ヘッダー: パスごとに、許す一覧のヘッダーだけを付ける。Cache-Control は静的ファイルとメディアの応答だけに当てる
   - 転送: パスから、サイトの中のパスか https の URL へ。状態は301、302、307、308
   - メディア: パスを、環境のレコードのファイルの項目が指す公開中のファイルにする（参照はコレクション、レコード、項目で、ファイルの ID でない）
   パスは索引の静的ファイルと同じ正規の形（siteRequestPathOf の結果）で比べる。型は文書 app.json の生成 */

import type { SiteHeaderRule, SiteMediaRule, SiteRedirectRule, SiteRuleHeader, SiteRuleProblem, SiteRules, SiteRulesResult } from '../../../gen/app/types.gen.ts';

/** 規則で付けられるヘッダー（小文字）。応答の意味、Cookie、CORS、中継、基盤のヘッダーは含めない */
const SITE_RULE_HEADERS = [
  'cache-control',
  'content-disposition',
  'content-language',
  'content-security-policy',
  'content-security-policy-report-only',
  'cross-origin-embedder-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'link',
  'permissions-policy',
  'referrer-policy',
  'strict-transport-security',
  'x-content-type-options',
  'x-frame-options',
  'x-robots-tag',
] as const;

const SITE_REDIRECT_STATUSES = [301, 302, 307, 308] as const;

/** 上限（値の長さは文字数） */
const SITE_RULES_MAX = {
  headerRules: 100,
  headersPerRule: 16,
  headerValueLength: 2048,
  redirects: 1000,
  redirectToLength: 2048,
  media: 100,
} as const satisfies Record<string, number>;

/** 末尾の区間の全部に当たるパスの印（`/downloads/*`。当たった残りを転送の先の :splat に入れる） */
const SITE_RULE_SPLAT = '*';
/** 転送の先に、当たった残りを入れる印 */
const SITE_REDIRECT_SPLAT = ':splat';



/** 印字できる ASCII（CR、LF、制御文字、非 ASCII を含まない） */
const PRINTABLE = /^[\x20-\x7e]+$/;
const COLLECTION = /^[a-z][a-z0-9_]{0,63}$/;
const RECORD = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/;
const FIELD = /^[a-z][a-zA-Z0-9_-]{0,63}$/;

class Refused extends Error {
  readonly problem: SiteRuleProblem;
  readonly at: string;
  constructor(problem: SiteRuleProblem, at: string) { super(problem); this.problem = problem; this.at = at; }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function recordOf(value: unknown, keys: readonly string[], at: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Refused('invalid_rule', at);
  const unknown = Object.keys(value).find((k) => !keys.includes(k));
  if (unknown !== undefined) throw new Refused('invalid_rule', `${at}.${unknown}`);
  return value;
}

function listOf(value: unknown, max: number, at: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Refused('invalid_rule', at);
  if (value.length > max) throw new Refused('too_many_rules', at);
  return value;
}

/** 規則のパス（splat は末尾の `/*` を許すか。isPath は索引の静的ファイルのパスの判定） */
function pathOf(value: unknown, splat: boolean, isPath: (path: string) => boolean, at: string): string {
  if (typeof value !== 'string') throw new Refused('invalid_rule_path', at);
  const suffix = `/${SITE_RULE_SPLAT}`;
  const base = splat && value.endsWith(suffix) ? value.slice(0, -suffix.length) : value;
  // 印だけの区間は末尾の1つだけ（ファイルの名前の * と取り違えない）
  if (base.split('/').includes(SITE_RULE_SPLAT)) throw new Refused('invalid_rule_path', at);
  if ((base === '' && base !== value) || isPath(base)) return value;
  throw new Refused('invalid_rule_path', at);
}


function headerRulesOf(value: unknown, isPath: (path: string) => boolean): SiteHeaderRule[] {
  return listOf(value, SITE_RULES_MAX.headerRules, 'headers').map((given, i): SiteHeaderRule => {
    const at = `headers[${i}]`;
    const item = recordOf(given, ['path', 'headers'], at);
    const path = pathOf(item.path, true, isPath, `${at}.path`);
    if (!isRecord(item.headers)) throw new Refused('invalid_rule', `${at}.headers`);
    const entries = Object.entries(item.headers);
    if (entries.length === 0) throw new Refused('invalid_rule', `${at}.headers`);
    if (entries.length > SITE_RULES_MAX.headersPerRule) throw new Refused('too_many_rules', `${at}.headers`);
    const headers: Partial<Record<SiteRuleHeader, string>> = {};
    for (const [given, v] of entries) {
      const name = SITE_RULE_HEADERS.find((h) => h === given);
      if (!name) throw new Refused('header_not_allowed', `${at}.headers.${given}`);
      const valid = typeof v === 'string' && v.length <= SITE_RULES_MAX.headerValueLength && PRINTABLE.test(v) && v.trim() === v
        && (name !== 'x-content-type-options' || v === 'nosniff');
      if (!valid) throw new Refused('invalid_header_value', `${at}.headers.${given}`);
      headers[name] = v;
    }
    return { path, headers };
  });
}

/** 転送の先の誤り（`/` で始まるサイトの中のパスか、https の URL。:splat はパスの部分だけ） */
function redirectTargetValid(to: string, splat: boolean): boolean {
  if (to.length > SITE_RULES_MAX.redirectToLength || !PRINTABLE.test(to) || /[\s\\#]/.test(to)) return false;
  const marks = to.split(SITE_REDIRECT_SPLAT).length - 1;
  if (marks > 1 || (marks === 1 && !splat)) return false;
  const query = to.indexOf('?');
  const mark = to.indexOf(SITE_REDIRECT_SPLAT);
  if (mark >= 0 && query >= 0 && mark > query) return false;
  if (to.startsWith('/')) return !to.startsWith('//') && (mark < 0 || mark >= 1);
  if (!to.startsWith('https://')) return false;
  let url: URL;
  try {
    url = new URL(to.replace(SITE_REDIRECT_SPLAT, 'x'));
  } catch {
    return false;
  }
  if (url.username !== '' || url.password !== '' || url.hostname === '') return false;
  // :splat はオリジンの後のパスの中だけ（ホスト名を作らせない）
  const pathStart = to.indexOf('/', 'https://'.length);
  return mark < 0 || (pathStart >= 0 && mark > pathStart);
}

function redirectsOf(value: unknown, isPath: (path: string) => boolean): SiteRedirectRule[] {
  return listOf(value, SITE_RULES_MAX.redirects, 'redirects').map((given, i): SiteRedirectRule => {
    const at = `redirects[${i}]`;
    const item = recordOf(given, ['path', 'to', 'status'], at);
    const path = pathOf(item.path, true, isPath, `${at}.path`);
    const status = SITE_REDIRECT_STATUSES.find((s) => s === item.status);
    if (!status) throw new Refused('invalid_redirect', `${at}.status`);
    const { to } = item;
    if (typeof to !== 'string' || !redirectTargetValid(to, path.endsWith(`/${SITE_RULE_SPLAT}`)) || to === path) throw new Refused('invalid_redirect', `${at}.to`);
    return { path, to, status };
  });
}

function mediaOf(value: unknown, isPath: (path: string) => boolean): SiteMediaRule[] {
  const taken = new Set<string>();
  return listOf(value, SITE_RULES_MAX.media, 'media').map((given, i): SiteMediaRule => {
    const at = `media[${i}]`;
    const item = recordOf(given, ['path', 'collection', 'record', 'field'], at);
    const path = pathOf(item.path, false, isPath, `${at}.path`);
    if (taken.has(path)) throw new Refused('duplicate_path', `${at}.path`);
    taken.add(path);
    const { collection, record, field } = item;
    if (typeof collection !== 'string' || !COLLECTION.test(collection)) throw new Refused('invalid_rule', `${at}.collection`);
    if (typeof record !== 'string' || !RECORD.test(record)) throw new Refused('invalid_rule', `${at}.record`);
    if (typeof field !== 'string' || !FIELD.test(field)) throw new Refused('invalid_rule', `${at}.field`);
    return { path, collection, record, field };
  });
}

/** 規則の値を確かめる（isPath は静的ファイルのパスの正規の形の判定。順は宣言のまま） */
export function checkSiteRules(value: unknown, isPath: (path: string) => boolean): SiteRulesResult {
  try {
    const given = recordOf(value, ['headers', 'redirects', 'media'], 'rules');
    return { ok: true, rules: { headers: headerRulesOf(given.headers, isPath), redirects: redirectsOf(given.redirects, isPath), media: mediaOf(given.media, isPath) } };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, problem: e.problem, at: e.at.startsWith('rules') ? e.at : `rules.${e.at}` };
    throw e;
  }
}

export const isEmptySiteRules = ({ headers, redirects, media }: SiteRules): boolean => headers.length + redirects.length + media.length === 0;

/** 正規形の値（キーは名前の順、規則は宣言の順） */
export const siteRulesValue = ({ headers, redirects, media }: SiteRules) => ({
  headers: headers.map(({ path, headers: h }) => ({ headers: Object.fromEntries(Object.entries(h).sort(([a], [b]) => (a < b ? -1 : 1))), path })),
  media: media.map(({ path, collection, record, field }) => ({ collection, field, path, record })),
  redirects: redirects.map(({ path, to, status }) => ({ path, status, to })),
});
