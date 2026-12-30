import consoleDocument from '@tunasand/openapi/openapi/console.json' with { type: 'json' };
import workspaceDocument from '@tunasand/openapi/openapi/workspace.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { API_BASE } from './apiBase.ts';

describe('公開の API の基点', () => {
  it('本体が書き出す文書の版のあるパスの頭と同じであること', () => {
    for (const document of [workspaceDocument, consoleDocument]) {
      const versioned = Object.keys(document.paths).filter((path) => /^\/v[0-9]+\//.test(path));
      expect(versioned.length).toBeGreaterThan(0);
      for (const path of versioned) expect(path.startsWith(`${API_BASE}/`), path).toBe(true);
    }
  });
});
