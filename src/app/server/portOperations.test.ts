import { describe, expect, it } from 'vitest';
import { CALENDAR_PORT, MESSAGE_PORT, TEXT_TO_SPEECH_PORT } from './values.ts';
import { portArgsOf, PORT_OPERATIONS } from './portOperations.ts';

describe('PORT_OPERATIONS', () => {
  it('引数を要求の本文の required の順で持つこと', () => {
    expect(portArgsOf(CALENDAR_PORT, 'upsertEvent')).toEqual(['channel', 'key', 'event']);
    expect(portArgsOf(TEXT_TO_SPEECH_PORT, 'voices')).toEqual([]);
  });

  it('202 の応答を持つ操作を job にすること', () => {
    expect(PORT_OPERATIONS[MESSAGE_PORT]).toEqual({ send: { args: ['request', 'channel'], mode: 'sync' }, fetchContent: { args: ['request', 'channel'], mode: 'job' }, markRead: { args: ['read_mark', 'channel'], mode: 'sync' } });
  });

  it('文書にない組は null を返すこと', () => {
    expect(portArgsOf(MESSAGE_PORT, 'unknown')).toBeNull();
    expect(portArgsOf('unknown', 'send')).toBeNull();
  });
});
