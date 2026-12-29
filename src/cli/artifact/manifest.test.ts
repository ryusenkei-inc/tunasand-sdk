import { describe, expect, it } from 'vitest';
import { manifestWithoutSchema } from './manifest.ts';

describe('マニフェストのファイルの $schema', () => {
  it('最上位の$schemaだけを外し、ほかの項目と順を変えないこと', () => {
    expect(manifestWithoutSchema({ $schema: './node_modules/@tunasand/openapi/schemas/tunasand-app.schema.json', manifest_version: 1, runtime: 'hosted', ja: { label: 'サイト', $schema: 'x' } })).toEqual({ manifest_version: 1, runtime: 'hosted', ja: { label: 'サイト', $schema: 'x' } });
  });

  it('オブジェクトでない値はそのまま返すこと', () => {
    expect(manifestWithoutSchema(null)).toBeNull();
    expect(manifestWithoutSchema([1])).toEqual([1]);
    expect(manifestWithoutSchema('x')).toBe('x');
  });
});
