/* 公開の SDK のエントリポイント app/artifact: ビルドの出力（tunasand-build.json の場所）を検査して公開する成果物にし、索引のダイジェストを読む（Node）。枠組みのアダプターの試験が、公開の段階と同じ検査と成果物で確かめる */

export { type BuildFinding, type BuildInput, type BuildProblem, type BuildResult, buildArtifact, type ReviewedCode, type SiteArtifact } from '../cli/artifact/artifact.ts';
export { siteDigestOf } from '../cli/artifact/format/siteIndex.ts';
