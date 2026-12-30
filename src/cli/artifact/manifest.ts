/** マニフェストのファイル（tunasand-app.json）の `$schema`（エディターの補完と検査の指し先）を外す。送る前と読む前に通す */
export const manifestWithoutSchema = (manifest: unknown): unknown =>
  typeof manifest === 'object' && manifest !== null && !Array.isArray(manifest) ? Object.fromEntries(Object.entries(manifest).filter(([key]) => key !== '$schema')) : manifest;
