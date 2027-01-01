import type { AppScope } from './declarations.ts';

/** 口の呼び出しの scope の値（中身を持たない。呼び出しの値は scope をキーに引く） */
class OpaqueScope implements AppScope {
  get __appScope(): never {
    throw new Error('app_scope_opaque');
  }
}

export const newAppScope = (): AppScope => new OpaqueScope();
