import { describe, expect, it } from 'vitest';
import { isSafeHref } from './href.ts';

describe('isSafeHref', () => {
  it('https・http・mailto・サイト内のパス・ページ内のリンクは通す', () => {
    for (const href of ['https://example.com/a?b=1', 'http://example.com', 'HTTPS://example.com', 'mailto:info@example.com', '/contribute', '/', '#cite-1']) expect(isSafeHref(href)).toBe(true);
  });

  it('スクリプト・データの URL、別のホストになる // と /\\、相対のパス、先頭の空白は拒否', () => {
    for (const href of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>', 'vbscript:x', '//example.com', '/\\example.com', 'example.com', 'ftp://example.com', ' https://example.com']) expect(isSafeHref(href)).toBe(false);
  });
});
