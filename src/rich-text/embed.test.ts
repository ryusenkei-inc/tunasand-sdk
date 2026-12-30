import { describe, expect, it } from 'vitest';
import { embedOfUrl, embedSrcOf } from './embed.ts';

describe('外のサービスの埋め込み', () => {
  it('URL からサービスと ID（開始の秒）', () => {
    expect(embedOfUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ', start: 90 });
    expect(embedOfUrl('https://youtu.be/dQw4w9WgXcQ?t=42')).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ', start: 42 });
    expect(embedOfUrl('https://www.youtube.com/shorts/abcDEF12345')).toEqual({ provider: 'youtube', id: 'abcDEF12345' });
    expect(embedOfUrl('https://vimeo.com/channels/staffpicks/76979871')).toEqual({ provider: 'vimeo', id: '76979871' });
    expect(embedOfUrl('https://x.com/user/status/1234567890')).toEqual({ provider: 'x', id: '1234567890' });
    expect(embedOfUrl('https://www.instagram.com/reel/Cabc123/')).toEqual({ provider: 'instagram', id: 'Cabc123' });
    expect(embedOfUrl('https://open.spotify.com/intl-ja/episode/4rOoJ6Egrf8K2IrywzwOMk')).toEqual({ provider: 'spotify', id: 'episode/4rOoJ6Egrf8K2IrywzwOMk' });
    expect(embedOfUrl('https://podcasts.apple.com/jp/podcast/name/id1234567?i=1000600000000')).toEqual({ provider: 'apple-podcasts', id: 'id1234567-1000600000000' });
  });

  it('埋め込めない URL は null', () => {
    expect(embedOfUrl('https://example.com/watch?v=x')).toBeNull();
    expect(embedOfUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(embedOfUrl('https://www.youtube.com/watch?v=<script>')).toBeNull();
  });

  it('描画の URL はサービスと ID から組み立てる', () => {
    expect(embedSrcOf({ provider: 'youtube', id: 'dQw4w9WgXcQ', start: 90 })).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90');
    expect(embedSrcOf({ provider: 'spotify', id: 'episode/4rOoJ6Egrf8K2IrywzwOMk' })).toBe('https://open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk');
  });
});
