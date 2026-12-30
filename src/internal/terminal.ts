/* CLI の端末への出力（標準出力と標準エラー）
   - 実行のコードは端末に書かず、構造化ログ（@ryusenkei/core の log）に書く。端末に書くのは CLI だけ（eslint.config.ts の log-outputs） */

/** CLI の端末への出力 */
export const terminal = {
  /** 結果を標準出力に書く */
  out: (line: string): void => console.log(line),
  /** 失敗と案内を標準エラーに書く */
  error: (line: string): void => console.error(line),
} as const;
