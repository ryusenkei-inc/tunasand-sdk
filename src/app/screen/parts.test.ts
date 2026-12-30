import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REMOTE_COMPONENT_NAMES } from '../bridge/remote.ts';

const source = readFileSync(new URL('../screen.ts', import.meta.url), 'utf8');
const exported = [...source.matchAll(/^export const (\w+) = remoteComponent\('(\w+)'\);$/gm)];

describe('画面のコードの部品の書き出し', () => {
  it('部品の表の名前ごとに同じ名前の部品を1つずつ書き出すこと', () => {
    expect(exported.every(([, name, given]) => name === given)).toBe(true);
    expect(exported.map(([, name]) => name).sort()).toEqual([...REMOTE_COMPONENT_NAMES].sort());
  });
});
