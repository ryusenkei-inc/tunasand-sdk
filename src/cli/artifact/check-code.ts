import { type AnyNode, type Node, parse } from 'acorn';

/* コードの検査: 実行環境で動かないか、許さないものを、ビルドのときに見つける
   ここは実行の境界ではない（境界は実行環境）。文の形で判断できるものだけを見る */

export type CodeProblem = 'syntax' | 'platform_import' | 'node_import' | 'remote_import' | 'bare_import' | 'missing_module' | 'dynamic_import' | 'eval'
  | 'wasm_compile' | 'context_enter' | 'source_map' | 'no_default_export';
/** code は、見つけた式の文 */
export type CodeFinding = Readonly<{ problem: CodeProblem; line: number; detail: string; code: string }>;

/** 要求の間に通らないことを人が確かめれば、入れてよいもの（読み込みの失敗と、秘密値などの混入は含まない） */
export const REVIEWABLE: readonly CodeProblem[] = ['eval', 'wasm_compile', 'node_import'];

/** SDK が使う、実行環境の組み込み */
const ALLOWED_BUILTINS = ['node:async_hooks'];

const isNode = (v: unknown): v is AnyNode => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string';
const childrenOf = (node: AnyNode): AnyNode[] => Object.values(node).flatMap((v: unknown) => (Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));

const stringOf = (node: AnyNode | null | undefined): string | null => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  return node?.type === 'TemplateLiteral' && node.expressions.length === 0 ? (node.quasis[0]?.value.cooked ?? null) : null;
};

/** 式が指す名前（globalThis.X と self.X は X、X['y'] は X.y） */
function nameOf(node: AnyNode): string | null {
  if (node.type === 'ParenthesizedExpression' || node.type === 'ChainExpression') return nameOf(node.expression);
  // 間接の呼び出し（`(0, eval)(x)`）
  if (node.type === 'SequenceExpression') return nameOf(node.expressions.at(-1)!);
  if (node.type === 'Identifier') return node.name;
  if (node.type !== 'MemberExpression') return null;
  const object = nameOf(node.object);
  const property = node.computed ? stringOf(node.property) : node.property.type === 'Identifier' ? node.property.name : null;
  if (property === null) return null;
  if (object === null) return `?.${property}`;
  return ['globalThis', 'self', 'global', 'window'].includes(object) ? property : `${object}.${property}`;
}

const isFunction = (node: AnyNode) => ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type);

/** 条件が、実行環境の機能を調べているか */
const testsFeature = (node: AnyNode): boolean =>
  (node.type === 'Identifier' && ['WebAssembly', 'Response'].includes(node.name)) || childrenOf(node).some(testsFeature);

/** 通る場所: モジュールの評価の間（関数の外）、失敗を受ける try の中 */
function isSafeEval(path: readonly AnyNode[]): boolean {
  for (let i = path.length - 1; i > 0; i--) {
    const node = path[i]!;
    const parent = path[i - 1]!;
    if (parent.type === 'TryStatement' && parent.block === node && parent.handler) return true;
    if (!isFunction(node)) continue;
    // その場で呼ぶ関数は、外側と同じときに動く
    if (parent.type !== 'CallExpression' || parent.callee !== node) return false;
  }
  return true;
}

/** 通る場所: 上に加えて、機能を調べた条件の中（受けるものが Module のときは通らない枝） */
const isSafeCompile = (path: readonly AnyNode[]): boolean => isSafeEval(path) || path.some((node, i) => {
  const child = path[i + 1];
  if (!child) return false;
  if (node.type === 'IfStatement' || node.type === 'ConditionalExpression') return child !== node.test && testsFeature(node.test);
  return node.type === 'LogicalExpression' && child === node.right && testsFeature(node.left);
});

const EVALS = ['eval', 'Function'];
const COMPILES = ['WebAssembly.compile', 'WebAssembly.compileStreaming', 'WebAssembly.instantiateStreaming'];

/** 相対の指定の先（モジュールのパス。外に出るものは null） */
export function moduleTargetOf(path: string, specifier: string): string | null {
  const parts = path.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '.' || part === '') continue;
    if (part !== '..') parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join('/');
}

function specifierProblem(path: string, specifier: string, modules: ReadonlySet<string>): CodeProblem | null {
  if (ALLOWED_BUILTINS.includes(specifier)) return null;
  if (specifier.startsWith('cloudflare:')) return 'platform_import';
  if (specifier.startsWith('node:')) return 'node_import';
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(specifier)) return 'remote_import';
  if (!/^\.{1,2}\//.test(specifier)) return 'bare_import';
  const target = moduleTargetOf(path, specifier);
  return target !== null && modules.has(target) ? null : 'missing_module';
}

/** 1つのモジュールの検査（modules は成果物のモジュールの全部、isEntry は入口か） */
export function checkCode(file: string, code: string, modules: ReadonlySet<string>, isEntry: boolean): readonly CodeFinding[] {
  const found: CodeFinding[] = [];
  const add = (problem: CodeProblem, node: Node, detail: string) => { found.push({ problem, line: node.loc!.start.line, detail, code: code.slice(node.start, node.end) }); };
  let program;
  try {
    program = parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, onComment: (_block, text, _start, _end, at) => {
      const url = /^\s*[#@]\s*sourceMappingURL=(\S+)/.exec(text)?.[1];
      if (url) found.push({ problem: 'source_map', line: at!.line, detail: url.startsWith('data:') ? 'data:' : url, code: '' });
    } });
  } catch (e) {
    return [{ problem: 'syntax', line: (e as { loc?: { line: number } }).loc?.line ?? 0, detail: (e as Error).message, code: '' }];
  }
  let hasDefault = false;
  const checkSpecifier = (node: AnyNode, source: AnyNode | null | undefined) => {
    const value = stringOf(source);
    const problem = value === null ? null : specifierProblem(file, value, modules);
    if (problem) add(problem, node, value!);
  };
  const path: AnyNode[] = [];
  const visit = (node: AnyNode) => {
    path.push(node);
    switch (node.type) {
      case 'ExportDefaultDeclaration': hasDefault = true; break;
      case 'ExportNamedDeclaration':
        hasDefault ||= node.specifiers.some((s) => (s.exported.type === 'Identifier' ? s.exported.name : s.exported.value) === 'default');
        checkSpecifier(node, node.source);
        break;
      case 'ExportAllDeclaration':
      case 'ImportDeclaration': checkSpecifier(node, node.source); break;
      case 'ImportExpression':
        if (stringOf(node.source) === null) add('dynamic_import', node, code.slice(node.start, node.end).slice(0, 80));
        else checkSpecifier(node, node.source);
        break;
      case 'CallExpression':
      case 'NewExpression': {
        const name = nameOf(node.callee as AnyNode);
        if (name === null) break;
        const isNew = node.type === 'NewExpression';
        if (EVALS.includes(name) && !isSafeEval(path)) add('eval', node, name);
        if ((isNew ? name === 'WebAssembly.Module' : COMPILES.includes(name)) && !isSafeCompile(path)) add('wasm_compile', node, name);
        if (!isNew && name.endsWith('.enterWith')) add('context_enter', node, name);
        break;
      }
    }
    for (const child of childrenOf(node)) visit(child);
    path.pop();
  };
  visit(program as AnyNode);
  if (isEntry && !hasDefault) found.push({ problem: 'no_default_export', line: 1, detail: file, code: '' });
  return found;
}
