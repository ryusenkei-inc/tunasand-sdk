import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/* SDK の入口ごとの公開の名前（型と値）は公開の約束。名前を消すか変える変更は SDK の破壊的変更で、記録（__snapshots__）を同じ変更で直す */

const ROOT = new URL('../', import.meta.url);
const { exports: entries } = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8')) as { exports: Record<string, string> };

describe('SDK の入口の公開の名前', () => {
  it('入口ごとの名前が記録と一致する', { tags: ['slow'] }, () => {
    const files = Object.fromEntries(Object.entries(entries).filter(([, path]) => path.endsWith('.ts')).map(([entry, path]) => [entry, new URL(path, ROOT).pathname.replace(/^\/([A-Za-z]:)/, '$1')]));
    const program = ts.createProgram(Object.values(files), { allowImportingTsExtensions: true, noEmit: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, skipLibCheck: true });
    const checker = program.getTypeChecker();
    const names = Object.fromEntries(
      Object.entries(files).map(([entry, file]) => {
        const source = program.getSourceFile(file);
        const symbol = source && checker.getSymbolAtLocation(source);
        return [entry, symbol ? checker.getExportsOfModule(symbol).map((s) => s.name).sort() : null];
      }),
    );
    expect(names).toMatchSnapshot();
  });
});
