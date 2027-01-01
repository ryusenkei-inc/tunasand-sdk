import { SiteMigrationFileSchema } from '../../../gen/app/schemas.gen.ts';

/* サイトの資源の宣言とマイグレーションの規則（成果物の索引の検査が使う）
   本体の契約の同じ規則の写し（本体の公開の検査と同じ結果にする。照合する試験はなく、本体の規則を変えたらこの写しも直す） */

/** 資源の bind の名前の形と、資産の bind の名前 */
const SITE_BINDING_NAME = { pattern: /^[A-Z][A-Z0-9_]*$/, maxLength: 32 } as const;
const SITE_ASSETS_BINDING = 'ASSETS';

/** 資源の bind の名前として書けるか（形と長さ、資産の名前でない） */
export const isSiteBindingName = (name: unknown): name is string => typeof name === 'string' && name.length <= SITE_BINDING_NAME.maxLength && SITE_BINDING_NAME.pattern.test(name) && name !== SITE_ASSETS_BINDING;

/** マイグレーション（データベースごとに名前の順で、1つずつ1回だけ適用する。名前は先頭の4桁の番号で並べる） */
export const SITE_MIGRATION = { pattern: new RegExp(SiteMigrationFileSchema.properties.name.pattern), perDatabase: 500, sqlBytes: SiteMigrationFileSchema.properties.bytes.maximum } as const;

/** 文の頭で使えない語（トランザクションはバッチとマイグレーションの単位でカーネルが持つ。ほかのデータベースと設定に触れない） */
const FORBIDDEN_HEADS: ReadonlySet<string> = new Set(['BEGIN', 'COMMIT', 'END', 'ROLLBACK', 'SAVEPOINT', 'RELEASE', 'ATTACH', 'DETACH', 'PRAGMA', 'VACUUM']);

/**
 * SQL の文ごとの頭の語（大文字）。文字列、識別子の引用、注釈を飛ばし、`;` で分ける
 * CREATE TRIGGER の本体の `;` は、END までを1つの文とする。閉じていない引用と注釈は null。語で始まらない文の頭は `?`
 */
function sqlHeadsOf(sql: string): string[] | null {
  const heads: string[] = [];
  let words: string[] = [];
  let word = '';
  let opaque = false;
  const flush = () => {
    if (word) words.push(word.toUpperCase());
    word = '';
  };
  const isTrigger = () => words[0] === 'CREATE' && (words[1] === 'TRIGGER' || (['TEMP', 'TEMPORARY'].includes(words[1] ?? '') && words[2] === 'TRIGGER'));
  const end = () => {
    if (words.length > 0 || opaque) heads.push(opaque ? '?' : (words[0] ?? '?'));
    words = [];
    opaque = false;
  };
  for (let i = 0; i < sql.length;) {
    const c = sql[i] as string;
    if (c === "'" || c === '"' || c === '`' || c === '[') {
      flush();
      const close = c === '[' ? ']' : c;
      let j = i + 1;
      for (;;) {
        const k = sql.indexOf(close, j);
        if (k < 0) return null;
        if (close !== ']' && sql[k + 1] === close) j = k + 2;
        else { j = k + 1; break; }
      }
      if (words.length === 0) opaque = true;
      else words.push('');
      i = j;
    } else if (c === '-' && sql[i + 1] === '-') {
      flush();
      const k = sql.indexOf('\n', i);
      i = k < 0 ? sql.length : k + 1;
    } else if (c === '/' && sql[i + 1] === '*') {
      flush();
      const k = sql.indexOf('*/', i + 2);
      if (k < 0) return null;
      i = k + 2;
    } else if (c === ';') {
      flush();
      if (!isTrigger() || words.at(-1) === 'END') end();
      else words.push(';');
      i += 1;
    } else if (/[A-Za-z_]/.test(c) || (word && /[0-9$]/.test(c))) {
      word += c;
      i += 1;
    } else {
      flush();
      if (!/\s/.test(c)) {
        if (words.length === 0) opaque = true;
        else words.push('');
      }
      i += 1;
    }
  }
  flush();
  if (isTrigger() && words.at(-1) !== 'END') return null;
  end();
  return heads;
}

/** 文の頭が使える語か */
const isSiteSqlHead = (head: string): boolean => head !== '?' && !FORBIDDEN_HEADS.has(head);

/** マイグレーションの SQL の誤り（なければ null）。文が1つ以上あり、どの文の頭も使える語 */
export function siteMigrationSqlProblem(sql: string): 'sql_too_large' | 'statement_invalid' | null {
  if (new TextEncoder().encode(sql).byteLength > SITE_MIGRATION.sqlBytes) return 'sql_too_large';
  const heads = sqlHeadsOf(sql);
  return heads && heads.length > 0 && heads.every(isSiteSqlHead) ? null : 'statement_invalid';
}
