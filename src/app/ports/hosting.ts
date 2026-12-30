import type { HostingCapability } from './types.ts';
import { allOf } from '../../internal/allOf.ts';

/* ホスティングのポートの値（型は文書 app.json の生成） */

/** 能力の名前 */
export const HOSTING_CAPABILITIES = allOf<HostingCapability>()([
  'hosting.atomic_switch',
  'hosting.rollback',
  'hosting.auto_domain',
  'hosting.preview',
  'hosting.runtime_static',
  'hosting.runtime_workers',
  'hosting.runtime_php',
  'hosting.revalidate',
]);
