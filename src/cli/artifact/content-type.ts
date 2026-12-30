/* 静的ファイルの Content-Type（索引の値。表にない拡張子は、画面で動かない汎用の値） */

const TEXT: Readonly<Record<string, string>> = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  webmanifest: 'application/manifest+json', xml: 'application/xml', rss: 'application/rss+xml', atom: 'application/atom+xml', svg: 'image/svg+xml',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', vtt: 'text/vtt',
};
const BINARY: Readonly<Record<string, string>> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', pdf: 'application/pdf', mp4: 'video/mp4',
  webm: 'video/webm', mp3: 'audio/mpeg', zip: 'application/zip',
};

export function contentTypeOf(path: string): string {
  const ext = /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
  if (Object.hasOwn(TEXT, ext)) return `${TEXT[ext]}; charset=utf-8`;
  return Object.hasOwn(BINARY, ext) ? BINARY[ext]! : 'application/octet-stream';
}

export const isTextType = (type: string): boolean => type.endsWith('; charset=utf-8');
