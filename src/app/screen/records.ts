import type { RemoteMutationRecord, RemoteNodeSerialization } from '@remote-dom/core';
import type { RemoteEventValue } from '../bridge/remote.ts';

/** イベントの名前から画面のコードの関数 */
export type RemoteHandlers = Map<string, (value: RemoteEventValue) => void>;

/** 値の中の関数をイベントの名前に置き換える（handlers に名前と関数を記録する） */
function encodeValue(value: unknown, path: string, handlers: RemoteHandlers): unknown {
  if (typeof value === 'function') {
    handlers.set(path, (event: RemoteEventValue) => void Reflect.apply(value, undefined, [event]));
    return path;
  }
  if (Array.isArray(value)) return value.map((v, i) => encodeValue(v, `${path}.${i}`, handlers));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeValue(v, `${path}.${k}`, handlers)]));
  return value;
}

function encodeNode(node: RemoteNodeSerialization, handlers: RemoteHandlers): RemoteNodeSerialization {
  if (!('element' in node)) return node;
  const properties = node.properties && Object.fromEntries(Object.entries(node.properties).map(([k, v]) => [k, encodeValue(v, `${node.id}.${k}`, handlers)]));
  return { id: node.id, type: node.type, element: node.element, ...(properties && { properties }), children: node.children.map((c) => encodeNode(c, handlers)) };
}

/** 変更の記録の属性の中の関数をイベントの名前（`<要素の ID>.<属性のパス>`）に置き換える */
export function encodeRecords(records: readonly RemoteMutationRecord[], handlers: RemoteHandlers): unknown[] {
  return records.map((r): unknown => {
    if (r[0] === 0) return [r[0], r[1], encodeNode(r[2], handlers), r[3]];
    if (r[0] === 3) return [r[0], r[1], r[2], encodeValue(r[3], `${r[1]}.${r[2]}`, handlers), r[4]];
    return r;
  });
}
