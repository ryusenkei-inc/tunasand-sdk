import appDocument from '@tunasand/spec/openapi/app.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { PORT_OPERATIONS } from './portOperations.ts';

/* ポートの操作が文書 app.json の webhooks（キーはポートと操作、本文の項目は入力の key、202 の応答は job）と同じであること */

const documented = Object.entries(appDocument.webhooks).map(([key, { post }]) => ({
  key,
  args: Object.keys(post.requestBody.content['application/json'].schema.properties),
  mode: '202' in post.responses ? 'job' : 'sync',
}));

describe('PORT_OPERATIONS', () => {
  it('文書の webhooks と同じ操作と入力の key と応答の形を持つこと', () => {
    const declared = Object.entries(PORT_OPERATIONS).flatMap(([port, methods]) => Object.entries(methods).map(([method, { args, mode }]) => ({ key: `${port}/${method}`, args: [...args], mode })));
    expect(declared.sort((a, b) => a.key.localeCompare(b.key))).toEqual(documented.sort((a, b) => a.key.localeCompare(b.key)));
  });
});
