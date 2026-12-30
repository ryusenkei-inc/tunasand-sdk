import { hasPublication, type Collection, type CollectionSchema } from './collection.ts';
import { isFreezable } from './freeze.ts';
import { kindOf } from './kinds.ts';

/* コレクションの能力: カーネルとコアがコレクションに提供する仕組み（ハンドブックの data.md の能力の表）
   - transactions・history・events: コレクションの表が常に持つ（無効にする宣言はまだない）
   - publication: 公開の管理の宣言 publication
   - trash: 通常の種類 standard のコレクションが常に持つ（時系列と集計は持たない）
   - freeze: 宣言 freeze（既定は無効、freeze.ts）
   能力に頼る宣言は、能力のないコレクションでは宣言の時点（スキーマの保存と導入先の読み込み）で拒む */

export const COLLECTION_CAPABILITIES = ['transactions', 'history', 'events', 'publication', 'trash', 'freeze'] as const;
export type CollectionCapability = (typeof COLLECTION_CAPABILITIES)[number];

/** コレクションが持つ能力 */
export const capabilitiesOf = (collection: Collection): CollectionCapability[] => [
  'transactions',
  'history',
  'events',
  ...(hasPublication(collection) ? (['publication'] as const) : []),
  ...(kindOf(collection) === 'standard' ? (['trash'] as const) : []),
  ...(isFreezable(collection) ? (['freeze'] as const) : []),
];

export const hasCapability = (collection: Collection, capability: CollectionCapability): boolean => capabilitiesOf(collection).includes(capability);

/** 宣言が頼る能力（宣言はコレクションの key） */
export type CapabilityNeed = Readonly<{ capability: CollectionCapability; declaration: keyof Collection }>;

/** コレクションの宣言が頼る能力（公開の前の検査 publish_checks は公開） */
export const requiredCapabilities = (collection: Collection): CapabilityNeed[] => [...(collection.publish_checks?.length ? [{ capability: 'publication', declaration: 'publish_checks' } as const] : [])];

/** 能力のないコレクションに頼る宣言（スキーマの順） */
export type MissingCapability = CapabilityNeed & Readonly<{ collection: Collection }>;

/** 宣言が頼るのにコレクションが持たない能力（なければ空） */
export const missingCapabilities = (schema: CollectionSchema): MissingCapability[] =>
  schema.collections.flatMap((collection) => requiredCapabilities(collection).filter((n) => !hasCapability(collection, n.capability)).map((n) => ({ ...n, collection })));
