import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/* 束に入る入口（アプリとサイトのコードが読む）は、値の読み込みで検証の定義（zod）に届かない */

const LIGHT_ENTRIES = ['app/code', 'app/server', 'site/preview', 'site/resources', 'site/operations', 'site/page-metrics', 'money', 'datetime', 'decimal', 'brand', 'search-text', 'catalog', 'workspace', 'templates'] as const;

/** モジュールが値として読む指定（型だけの import と export を除く） */
function valueSpecifiers(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  return source.statements.flatMap((s) => {
    if (ts.isImportDeclaration(s)) {
      const clause = s.importClause;
      const typeOnly = clause?.isTypeOnly || (clause && !clause.name && clause.namedBindings && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.every((e) => e.isTypeOnly));
      return typeOnly ? [] : [(s.moduleSpecifier as ts.StringLiteral).text];
    }
    if (ts.isExportDeclaration(s) && s.moduleSpecifier) {
      const typeOnly = s.isTypeOnly || (s.exportClause && ts.isNamedExports(s.exportClause) && s.exportClause.elements.every((e) => e.isTypeOnly));
      return typeOnly ? [] : [(s.moduleSpecifier as ts.StringLiteral).text];
    }
    return [];
  });
}

/** 入口から値の読み込みでたどれる外のパッケージ */
function externalsOf(entry: string): Set<string> {
  const seen = new Set<string>();
  const external = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const spec of valueSpecifiers(file)) {
      if (spec.startsWith('.')) visit(resolve(dirname(file), spec));
      else external.add(spec);
    }
  };
  visit(fileURLToPath(new URL(`./${entry}.ts`, import.meta.url)));
  return external;
}

describe('束に入る入口の軽さ', () => {
  it.each(LIGHT_ENTRIES)('入口 %s は検証の定義（zod）を値として読まないこと', (entry) => {
    expect([...externalsOf(entry)].filter((spec) => spec === 'zod' || spec.startsWith('zod/'))).toEqual([]);
  });
});
