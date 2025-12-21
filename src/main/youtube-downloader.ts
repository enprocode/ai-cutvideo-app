// @ts-ignore
import YTDlpWrap from 'yt-dlp-wrap';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
// @ts-ignore - electron-logの型定義が含まれていない場合がある
import log from 'electron-log';

// yt-dlp-wrapのインスタンスを作成
let ytDlpWrap: YTDlpWrap | null = null;

// yt-dlp-wrapを初期化（必要に応じてyt-dlpバイナリをダウンロード）
async function initializeYtDlp(): Promise<YTDlpWrap> {
  if (ytDlpWrap) {
    return ytDlpWrap;
  }

  try {
    // デフォルトでは、yt-dlp-wrapが自動的にバイナリをダウンロードします
    ytDlpWrap = new YTDlpWrap();
    log.info('yt-dlp-wrapを初期化しました');
    return ytDlpWrap;
  } catch (error: any) {
    log.error('yt-dlpの初期化に失敗しました:', error);
    throw new Error('yt-dlpの初期化に失敗しました。yt-dlpがインストールされているか確認してください。');
  }
}

// YouTube URLの検証
function validateYouTubeURL(url: string): boolean {
  const youtubeRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+/;
  return youtubeRegex.test(url);
}

export async function downloadYouTubeVideo(
  url: string,
  outputPath: string
): Promise<string> {
  try {
    log.info('YouTube動画のダウンロードを開始:', url);
    
    // URLの検証
    if (!validateYouTubeURL(url)) {
      throw new Error('無効なYouTube URLです');
    }

    const ytdlp = await initializeYtDlp();

    // 動画情報を先に取得してタイトルを確認
    const info = await getYouTubeInfo(url);
    const title = info.title.replace(/[^\w\s-]/g, '').substring(0, 100); // ファイル名が長すぎないように制限
    const finalPath = outputPath || 
      path.join(os.tmpdir(), `${title}_${Date.now()}.%(ext)s`);

    log.info('ダウンロード先:', finalPath);

    // yt-dlpで動画をダウンロード
    // yt-dlp-wrapのexecPromiseを使用
    await ytdlp.execPromise([
      url,
      '-f', 'bestvideo+bestaudio/best', // 最高品質の動画+音声、または最適な形式
      '--merge-output-format', 'mp4', // MP4形式でマージ
      '-o', finalPath, // 出力パス（%(ext)sはyt-dlpが自動的に拡張子を決定）
      '--no-playlist', // プレイリストではなく単一動画
      '--no-warnings', // 警告を抑制
      '--quiet', // 不要な出力を抑制
      '--no-progress', // プログレスバーを抑制
    ]);

    log.info('yt-dlpのダウンロードコマンドが完了しました');

    // 実際のファイル名を取得（yt-dlpが拡張子を決定するため）
    // 出力パスから拡張子部分を除いたパスで検索
    const basePath = finalPath.replace('%(ext)s', '');
    const dirPath = path.dirname(basePath);
    const baseFileName = path.basename(basePath);
    
    if (!fs.existsSync(dirPath)) {
      throw new Error('出力ディレクトリが存在しません');
    }

    const files = fs.readdirSync(dirPath);
    const downloadedFile = files.find(file => {
      const fileWithoutExt = baseFileName;
      return file.startsWith(fileWithoutExt) && 
        (file.endsWith('.mp4') || file.endsWith('.webm') || file.endsWith('.mkv') || file.endsWith('.m4a'));
    });

    if (!downloadedFile) {
      // 拡張子なしで検索
      const foundFile = files.find(file => file.startsWith(baseFileName));
      if (foundFile) {
        const fullPath = path.join(dirPath, foundFile);
        log.info('ダウンロード完了:', fullPath);
        return fullPath;
      }
      throw new Error('動画のダウンロードに失敗しました。ファイルが生成されませんでした。');
    }

    const fullPath = path.join(dirPath, downloadedFile);
    
    // ファイルが存在するか確認
    if (!fs.existsSync(fullPath)) {
      throw new Error('動画のダウンロードに失敗しました。ファイルが生成されませんでした。');
    }

    log.info('ダウンロード完了:', fullPath);
    return fullPath;
  } catch (error: any) {
    const errorMessage = error.message || String(error);
    log.error('YouTube動画のダウンロードエラー:', errorMessage);
    
    // よくあるエラーパターンをチェック
    if (errorMessage.includes('Video unavailable') || 
        errorMessage.includes('Private video') ||
        errorMessage.includes('This video is not available') ||
        errorMessage.includes('unavailable') ||
        errorMessage.includes('Private video')) {
      throw new Error('この動画は利用できません。動画が削除されたか、非公開の可能性があります。');
    }
    
    if (errorMessage.includes('Invalid URL') || 
        errorMessage.includes('invalid') ||
        errorMessage.includes('ERROR') ||
        errorMessage.includes('ERROR:')) {
      throw new Error('無効なYouTube URLです。正しいURLを入力してください。');
    }

    if (errorMessage.includes('Sign in to confirm') ||
        errorMessage.includes('age-restricted') ||
        errorMessage.includes('age verification')) {
      throw new Error('この動画は年齢確認が必要です。ブラウザでログインしてから再度お試しください。');
    }

    if (errorMessage.includes('HTTP Error 403') ||
        errorMessage.includes('403') ||
        errorMessage.includes('Forbidden')) {
      throw new Error('YouTubeへのアクセスが拒否されました。しばらく時間をおいてから再度お試しください。');
    }

    if (errorMessage.includes('Deno') || errorMessage.includes('JavaScript runtime')) {
      throw new Error('yt-dlpの最新版ではDenoなどのJavaScriptランタイムが必要です。yt-dlp-wrapの更新が必要な可能性があります。');
    }

    throw new Error(`動画のダウンロードに失敗しました: ${errorMessage}`);
  }
}

export async function getYouTubeInfo(url: string) {
  try {
    log.info('YouTube情報の取得を開始:', url);
    
    // URLの検証
    if (!validateYouTubeURL(url)) {
      throw new Error('無効なYouTube URLです');
    }

    const ytdlp = await initializeYtDlp();

    // yt-dlpで動画情報を取得
    // --dump-jsonは非推奨だが、yt-dlp-wrapでは動作する
    // より確実な方法として--dump-jsonを使用
    const infoJsonArray = await ytdlp.execPromise([
      url,
      '--dump-json', // JSON形式で情報を出力
      '--no-playlist', // プレイリストではなく単一動画
      '--no-warnings', // 警告を抑制
      '--quiet', // 不要な出力を抑制
    ]);

    // 文字列配列を結合してJSONをパース
    // yt-dlp-wrapのexecPromiseは文字列配列を返す
    let jsonString: string;
    if (Array.isArray(infoJsonArray)) {
      // 配列の場合は結合（JSONは1行で返されることが多い）
      jsonString = infoJsonArray.join('\n').trim();
    } else {
      jsonString = String(infoJsonArray).trim();
    }
    
    // 空の場合はエラー
    if (!jsonString) {
      throw new Error('動画情報の取得に失敗しました。空のレスポンスが返されました。');
    }

    // JSON文字列をパース
    let info: any;
    try {
      info = JSON.parse(jsonString);
    } catch (parseError) {
      log.error('JSONパースエラー:', parseError);
      log.error('JSON文字列:', jsonString.substring(0, 500));
      throw new Error('動画情報の解析に失敗しました。JSON形式が不正です。');
    }

    if (!info || !info.title) {
      throw new Error('動画情報の取得に失敗しました。動画が存在しないか、非公開の可能性があります。');
    }

    const result = {
      title: info.title || 'タイトル不明',
      duration: Math.floor(info.duration || 0),
      thumbnail: info.thumbnail || info.thumbnails?.[0]?.url || '',
    };

    log.info('YouTube情報の取得が完了:', result.title);
    return result;
  } catch (error: any) {
    const errorMessage = error.message || String(error);
    log.error('YouTube情報の取得エラー:', errorMessage);
    
    // よくあるエラーパターンをチェック
    if (errorMessage.includes('Video unavailable') || 
        errorMessage.includes('Private video') ||
        errorMessage.includes('This video is not available') ||
        errorMessage.includes('unavailable') ||
        errorMessage.includes('Private video')) {
      throw new Error('この動画は利用できません。動画が削除されたか、非公開の可能性があります。');
    }
    
    if (errorMessage.includes('Invalid URL') || 
        errorMessage.includes('invalid') ||
        errorMessage.includes('ERROR') ||
        errorMessage.includes('ERROR:')) {
      throw new Error('無効なYouTube URLです。正しいURLを入力してください。');
    }

    if (errorMessage.includes('Sign in to confirm') ||
        errorMessage.includes('age-restricted') ||
        errorMessage.includes('age verification')) {
      throw new Error('この動画は年齢確認が必要です。ブラウザでログインしてから再度お試しください。');
    }

    if (errorMessage.includes('HTTP Error 403') ||
        errorMessage.includes('403') ||
        errorMessage.includes('Forbidden')) {
      throw new Error('YouTubeへのアクセスが拒否されました。しばらく時間をおいてから再度お試しください。');
    }

    if (errorMessage.includes('Deno') || errorMessage.includes('JavaScript runtime')) {
      throw new Error('yt-dlpの最新版ではDenoなどのJavaScriptランタイムが必要です。yt-dlp-wrapの更新が必要な可能性があります。');
    }

    // JSONパースエラーの場合
    if (errorMessage.includes('JSON') || 
        errorMessage.includes('parse') ||
        errorMessage.includes('Unexpected token') ||
        errorMessage.includes('JSON形式が不正')) {
      throw new Error('動画情報の解析に失敗しました。動画が存在するか確認してください。');
    }
    
    throw new Error(`動画情報の取得に失敗しました: ${errorMessage}`);
  }
}
