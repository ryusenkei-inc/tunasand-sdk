import { describe, expect, it } from 'vitest';
import { richTextToHtml, type RenderOptions } from './render.ts';
import type { Body } from './types.ts';

type Ref = Readonly<{ src: string }>;
const OPTIONS: RenderOptions<Ref> = { image: (m) => ({ url: m.src, width: 1200, height: 630 }), file: (m) => ({ url: m.src }) };
const html = (body: Body<Ref>, options: Partial<RenderOptions<Ref>> = {}) => richTextToHtml(body, { ...OPTIONS, ...options });

describe('本文 → HTML', () => {
  it('段落・見出し・装飾・見た目・リンク', () => {
    expect(
      html([
        { type: 'heading', level: 2, content: ['見出し'], id: 'h1', align: 'center' },
        {
          type: 'paragraph',
          align: 'right',
          content: [
            '前<b>\n',
            { text: '太と下線', marks: ['strong', 'underline'] },
            { text: 'ローズ', style: { color: { name: 'rose', value: '#e11d48' }, styles: ['is-rose'] } },
            { text: '外', link: { href: 'https://example.com/', target: '_blank', rel: 'nofollow' } },
          ],
        },
      ]),
    ).toBe('<h2 id="h1" style="text-align: center">見出し</h2><p style="text-align: right">前&lt;b&gt;<br><strong><u>太と下線</u></strong><span class="is-rose" style="color: #e11d48">ローズ</span><a href="https://example.com/" target="_blank" rel="nofollow noopener">外</a></p>');
  });

  it('名前の対応はサイトが渡し、なければ元の値。危険な値とリンク先は描画しない', () => {
    const body: Body<Ref> = [{ type: 'paragraph', content: [{ text: 'a', style: { color: { name: 'rose', value: '#e11d48' } } }, { text: 'b', style: { color: { value: 'red;background:url(x)' } } }, { text: 'c', link: { href: 'javascript:alert(1)' } }] }];
    expect(html(body, { named: (kind, name) => (kind === 'color' && name === 'rose' ? 'var(--rose)' : undefined) })).toBe('<p>abc</p>');
    expect(html(body)).toBe('<p><span style="color: #e11d48">a</span>bc</p>');
  });

  it('表の結合・画像のリンク・ファイル・埋め込み・HTML のブロックは既定で描画しない', () => {
    const body: Body<Ref> = [
      { type: 'table', rows: [[{ content: [['見出し']], header: true, colspan: 2 }], [['左'], { content: [['1'], ['2']], rowspan: 2, align: 'center' }]] },
      { type: 'image', file: { src: 'https://cdn.example/a.png' }, alt: '画面', caption: '説明', link: { href: 'https://example.com/' }, align: 'left' },
      { type: 'file', file: { src: 'https://cdn.example/f.pdf' }, label: 'file.pdf' },
      { type: 'component', name: 'embed', props: { provider: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://youtu.be/dQw4w9WgXcQ' } },
      { type: 'html', html: '<script>alert(1)</script>' },
    ];
    expect(html(body)).toBe(
      '<table><tbody><tr><th colspan="2">見出し</th></tr><tr><td>左</td><td rowspan="2" style="text-align: center"><p>1</p><p>2</p></td></tr></tbody></table>' +
        '<figure style="text-align: left"><a href="https://example.com/"><img src="https://cdn.example/a.png" width="1200" height="630" alt="画面" loading="lazy"></a><figcaption>説明</figcaption></figure>' +
        '<p class="file"><a href="https://cdn.example/f.pdf">file.pdf</a></p>' +
        '<div class="embed" data-provider="youtube"><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="youtube" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>',
    );
  });

  it('装飾は渡した順によらず外側から内側の順に描画すること', () => {
    const body: Body<Ref> = [{ type: 'paragraph', content: [{ text: 'x', marks: ['code', 'sub', 'sup', 'mark', 'underline', 'strike', 'em', 'strong'] }] }];
    expect(html(body)).toBe('<p><strong><em><s><u><mark><sup><sub><code>x</code></sub></sup></mark></u></s></em></strong></p>');
  });

});
