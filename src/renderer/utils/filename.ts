/**
 * ファイル名を安全に変換（ファイルシステムで使用できない文字のみを置換）
 * 動画タイトルをできるだけ保持しつつ、ファイルシステムで使用できない文字を安全な文字に置換します
 * 
 * @param filename 元のファイル名（動画タイトルなど）
 * @returns 安全なファイル名
 */
export const sanitizeFilename = (filename: string): string => {
  if (!filename) return 'video';
  
  // ファイルシステムで使用できない文字を安全な文字に置換
  return filename
    .replace(/[<>:"/\\|?*]/g, '_')  // 危険な文字をアンダースコアに置換
    .replace(/\s+/g, ' ')            // 連続する空白を1つに
    .trim()                          // 前後の空白を削除
    .substring(0, 200);              // 長さ制限（ファイルシステムの制限に対応）
};

