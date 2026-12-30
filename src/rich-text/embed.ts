/* 外のサービスの埋め込み: 元の URL からサービスとサービスの中の ID を決める（取り込み・ワークスペースの貼り付け・描画で共通）
   iframe の HTML は持たない: 描画はサービスと ID から決まった https の URL を組み立てる（embedSrcOf）
   Spotify の ID: 種類つき（例: episode/xxxx、track/xxxx） */

/** 埋め込めるサービス */
export const EMBED_PROVIDERS = ['youtube', 'vimeo', 'x', 'instagram', 'spotify', 'apple-podcasts'] as const;

/** 埋め込めるサービス */
export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];

/** URL から決めた埋め込み（start は開始の秒） */
export type EmbedTarget = Readonly<{ provider: EmbedProvider; id: string; start?: number }>;

const ID = /^[\w-]{1,64}$/;

/** 開始の秒（YouTube の t=1m30s・t=90・start=90） */
function startOf(params: URLSearchParams): number | undefined {
  const raw = params.get('t') ?? params.get('start');
  if (!raw) return undefined;
  const m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!m) return undefined;
  const sec = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return sec > 0 ? sec : undefined;
}

/** URL から埋め込み（埋め込めるサービスでなければ null） */
export function embedOfUrl(raw: string): EmbedTarget | null {
  const url = URL.parse(raw);
  if (!url || url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^(www|m)\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  const pick = (provider: EmbedProvider, id: string | undefined, start?: number): EmbedTarget | null => (id && ID.test(id) ? { provider, id, ...(start ? { start } : {}) } : null);
  switch (host) {
    case 'youtube.com':
    case 'youtube-nocookie.com':
      if (path[0] === 'watch') return pick('youtube', url.searchParams.get('v') ?? undefined, startOf(url.searchParams));
      if (path[0] === 'embed' || path[0] === 'shorts' || path[0] === 'live') return pick('youtube', path[1], startOf(url.searchParams));
      return null;
    case 'youtu.be':
      return pick('youtube', path[0], startOf(url.searchParams));
    case 'vimeo.com':
      return pick('vimeo', path.find((p) => /^\d+$/.test(p)));
    case 'player.vimeo.com':
      return path[0] === 'video' ? pick('vimeo', path[1]) : null;
    case 'twitter.com':
    case 'x.com':
      return path[1] === 'status' ? pick('x', path[2]) : null;
    case 'instagram.com':
      return path[0] === 'p' || path[0] === 'reel' ? pick('instagram', path[1]) : null;
    case 'open.spotify.com': {
      const parts = path[0] === 'embed' ? path.slice(1) : path;
      const [kind, id] = parts.filter((p) => !p.startsWith('intl-'));
      return kind && ['track', 'album', 'playlist', 'episode', 'show'].includes(kind) && id && ID.test(id) ? { provider: 'spotify', id: `${kind}/${id}` } : null;
    }
    case 'podcasts.apple.com': {
      const show = path.find((p) => /^id\d+$/.test(p));
      const episode = url.searchParams.get('i');
      return show ? pick('apple-podcasts', episode ? `${show}-${episode}` : show) : null;
    }
    default:
      return null;
  }
}

/** 描画の iframe のオリジン（embedSrcOf が組み立てる URL のオリジン、ワークスペースの CSP の frame-src） */
export const EMBED_FRAME_ORIGINS = ['https://www.youtube-nocookie.com', 'https://player.vimeo.com', 'https://platform.twitter.com', 'https://www.instagram.com', 'https://open.spotify.com', 'https://embed.podcasts.apple.com'] as const;

/** 描画の iframe の URL（サービスと ID から組み立てる、X と Instagram は埋め込みのページ） */
export function embedSrcOf(target: EmbedTarget): `https://${string}` {
  const id = encodeURIComponent(target.id).replaceAll('%2F', '/');
  switch (target.provider) {
    case 'youtube':
      return `https://www.youtube-nocookie.com/embed/${id}${target.start ? `?start=${target.start}` : ''}`;
    case 'vimeo':
      return `https://player.vimeo.com/video/${id}${target.start ? `#t=${target.start}s` : ''}`;
    case 'x':
      return `https://platform.twitter.com/embed/Tweet.html?id=${id}`;
    case 'instagram':
      return `https://www.instagram.com/p/${id}/embed`;
    case 'spotify':
      return `https://open.spotify.com/embed/${id}`;
    case 'apple-podcasts': {
      const [show, episode] = target.id.split('-');
      return `https://embed.podcasts.apple.com/podcast/${encodeURIComponent(show ?? '')}${episode ? `?i=${encodeURIComponent(episode)}` : ''}`;
    }
  }
}
