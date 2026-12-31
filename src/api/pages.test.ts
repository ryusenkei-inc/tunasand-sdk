import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { LIST_START, listCursorOf, type ListPage, listPagingOf, type ListPosition } from './pages.ts';

const pageOf = (rows: number, next: string | null): ListPage<number> => ({ data: Array.from({ length: rows }, (_, i) => i), next_cursor: next });

/** 位置から送りを1回押した後の位置 */
const moved = (position: ListPosition, page: ListPage<number>, press: 'onPrevious' | 'onNext'): ListPosition => {
  let next: ListPosition = position;
  listPagingOf(position, page, (p) => (next = p))[press]?.();
  return next;
};

describe('一覧の送り', () => {
  it('始めのページはcursorなしで読み、前へはなく、次のページのcursorがあれば次へがあること', () => {
    expect(listCursorOf(LIST_START)).toBeNull();
    const paging = listPagingOf(LIST_START, pageOf(20, 'c2'), () => undefined);
    expect(paging).toMatchObject({ start: 1, end: 20 });
    expect(paging.onPrevious).toBeUndefined();
    expect(paging.onNext).toBeTypeOf('function');
  });

  it('最後の短いページの位置が前のページの行の数から決まり、前へ戻ると前のページの位置になること', () => {
    const second = moved(LIST_START, pageOf(20, 'c2'), 'onNext');
    const last = moved(second, pageOf(20, 'c3'), 'onNext');
    expect(listCursorOf(last)).toBe('c3');
    const paging = listPagingOf(last, pageOf(5, null), () => undefined);
    expect(paging).toMatchObject({ start: 41, end: 45 });
    expect(paging.onNext).toBeUndefined();
    const back = moved(last, pageOf(5, null), 'onPrevious');
    expect(listCursorOf(back)).toBe('c2');
    expect(listPagingOf(back, pageOf(20, 'c3'), () => undefined)).toMatchObject({ start: 21, end: 40 });
  });

  it('空のページと読む前の位置は0であること', () => {
    expect(listPagingOf(LIST_START, pageOf(0, null), () => undefined)).toEqual({ start: 0, end: 0 });
    expect(listPagingOf(LIST_START, undefined, () => undefined)).toEqual({ start: 0, end: 0 });
  });
});

describe('ListPage と生成した一覧の応答', () => {
  it('next_cursorを持つ公開のAPIの応答がどれもListPageに代入できること', { tags: ['slow'] }, () => {
    const checkFile = new URL('./pages.check.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const generated = new URL('../gen/workspace/types.gen.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const options: ts.CompilerOptions = { allowImportingTsExtensions: true, noEmit: true, strict: true, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, skipLibCheck: true };
    const host = ts.createCompilerHost(options);
    const source = "import type { ListPage } from './pages.ts';\nexport type AnyPage = ListPage<unknown>;\n";
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, version) => (name === checkFile ? ts.createSourceFile(name, source, version) : getSourceFile(name, version));
    host.fileExists = ((exists) => (name: string) => name === checkFile || exists(name))(host.fileExists.bind(host));
    const program = ts.createProgram([checkFile, generated], options, host);
    const checker = program.getTypeChecker();
    const exportsOf = (file: string) => checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)!)!);
    const anyPage = checker.getDeclaredTypeOfSymbol(exportsOf(checkFile).find((s) => s.name === 'AnyPage')!);
    const pages = exportsOf(generated)
      .filter((s) => s.name.endsWith('Response'))
      .flatMap((s) => {
        const type = checker.getDeclaredTypeOfSymbol(s);
        return (type.isUnion() ? type.types : [type]).filter((t) => t.getProperty('next_cursor')).map((t) => [s.name, t] as const);
      });
    expect(pages.length).toBeGreaterThan(50);
    expect(pages.filter(([, t]) => !checker.isTypeAssignableTo(t, anyPage)).map(([name]) => name)).toEqual([]);
  });
});
