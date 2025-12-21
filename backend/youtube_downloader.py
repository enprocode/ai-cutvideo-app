"""
YouTube動画ダウンロード処理
yt-dlpを使用
"""
import yt_dlp  # type: ignore
import os
import logging
from pathlib import Path
from typing import Optional, Dict, Any, Callable
import asyncio
import json
import threading

logger = logging.getLogger(__name__)

# グローバルな進捗コールバックとイベントループ
_progress_callback: Optional[Callable[[Dict[str, Any]], None]] = None
_event_loop: Optional[asyncio.AbstractEventLoop] = None
_progress_queue: Optional[asyncio.Queue] = None

def set_progress_callback(callback: Optional[Callable[[Dict[str, Any]], None]], loop: Optional[asyncio.AbstractEventLoop] = None, queue: Optional[asyncio.Queue] = None):
    """進捗コールバックを設定"""
    global _progress_callback, _event_loop, _progress_queue
    _progress_callback = callback
    _event_loop = loop
    _progress_queue = queue

def validate_youtube_url(url: str) -> bool:
    """YouTube URLの検証"""
    youtube_patterns = [
        'youtube.com/watch',
        'youtu.be/',
        'youtube.com/embed/',
        'youtube.com/v/'
    ]
    return any(pattern in url for pattern in youtube_patterns)

async def get_video_info(url: str) -> Dict[str, Any]:
    """
    YouTube動画情報を取得
    Qiita記事を参考にした実装
    参考: https://qiita.com/kuro_8193/items/31706b620d69993afd90
    """
    if not validate_youtube_url(url):
        raise ValueError("無効なYouTube URLです")
    
    ydl_opts = {
        'quiet': True,  # 標準出力を抑制
        'no_warnings': False,  # 警告は表示（重要な情報のため）
        'logger': logger,  # カスタムロガーを使用
    }
    
    try:
        # Qiita記事を参考にした実装
        # extract_infoで情報のみ取得（ダウンロードしない）
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            
            if not info:
                raise ValueError("動画情報の取得に失敗しました")
            
            # 必要な情報を抽出
            return {
                "title": info.get('title', 'タイトル不明'),
                "duration": int(info.get('duration', 0)),
                "thumbnail": info.get('thumbnail', ''),
            }
    except yt_dlp.utils.DownloadError as e:
        # yt-dlp固有のエラー
        error_msg = str(e)
        logger.error(f"yt-dlp情報取得エラー: {error_msg}")
        raise ValueError(f"動画情報の取得に失敗しました: {error_msg}")
    except Exception as e:
        # その他のエラー
        logger.error(f"動画情報取得エラー: {e}", exc_info=True)
        raise ValueError(f"動画情報の取得中にエラーが発生しました: {str(e)}")

async def download_video(url: str, output_path: Optional[str] = None, progress_callback: Optional[Callable[[Dict[str, Any]], None]] = None, progress_queue: Optional[asyncio.Queue] = None) -> str:
    """YouTube動画をダウンロード"""
    if not validate_youtube_url(url):
        raise ValueError("無効なYouTube URLです")
    
    # 進捗コールバックを設定
    loop = asyncio.get_event_loop()
    set_progress_callback(progress_callback, loop, progress_queue)
    
    # 出力パスが指定されていない場合は一時ディレクトリを使用
    if not output_path:
        import tempfile
        output_path = os.path.join(tempfile.gettempdir(), f"youtube_{os.getpid()}.%(ext)s")
    
    # 出力ディレクトリが存在しない場合は作成
    output_dir = os.path.dirname(output_path)
    if output_dir and not os.path.exists(output_dir):
        os.makedirs(output_dir, exist_ok=True)
    
    # Qiita記事を参考にしたyt-dlpオプション設定
    # 参考: https://qiita.com/kuro_8193/items/31706b620d69993afd90
    ydl_opts = {
        # フォーマット選択: 最良の動画+音声、なければ最良の単一フォーマット
        # シンプルな指定で確実にダウンロードできるようにする
        'format': 'bestvideo+bestaudio/best',
        'outtmpl': output_path,  # 出力テンプレート
        'merge_output_format': 'mp4',  # マージ後のフォーマット（MP4）
        # 後処理: MP4形式に変換し、H.264/AACでエンコード（HTML5互換性のため）
        'postprocessors': [{
            'key': 'FFmpegVideoConvertor',
            'preferedformat': 'mp4',  # MP4形式に変換
        }],
        # FFmpegのエンコード引数（H.264/AAC形式でエンコード）
        'postprocessor_args': {
            'ffmpeg': [
                '-c:v', 'libx264',  # ビデオコーデック: H.264
                '-c:a', 'aac',  # 音声コーデック: AAC
                '-movflags', '+faststart',  # Web最適化（メタデータを先頭に配置）
                '-pix_fmt', 'yuv420p',  # 互換性の高いピクセルフォーマット
                '-preset', 'medium',  # エンコード速度と品質のバランス
                '-crf', '23'  # 品質設定（18-28、低いほど高品質）
            ]
        },
        'noplaylist': True,  # プレイリストの自動ダウンロードを無効化
        'quiet': True,  # 標準出力を抑制（ログはloggerで管理）
        'no_warnings': False,  # 警告は表示（重要な情報のため）
        'ignoreerrors': False,  # エラーを無視しない（エラーを適切に処理）
        'progress_hooks': [progress_hook],  # 進捗フック
        'logger': logger,  # カスタムロガーを使用
    }
    
    # ダウンロード後のファイルパスを保存する変数
    downloaded_file_path = None
    
    # 出力ディレクトリを事前に取得
    output_dir = os.path.dirname(output_path) if os.path.dirname(output_path) else os.getcwd()
    
    def postprocessor_hook(d):
        """後処理フック（エンコード進捗とファイルパスを取得）"""
        nonlocal downloaded_file_path
        status = d.get('status')
        postprocessor = d.get('postprocessor', '')
        
        # デバッグ: postprocessor_hookが呼ばれたことをログに記録
        logger.info(f"postprocessor_hook呼び出し: status={status}, postprocessor={postprocessor}, keys={list(d.keys())}")
        
        # エンコード開始（postprocessor名で判定）
        if status == 'started':
            # FFmpeg関連のpostprocessorを検出（VideoConvertorのみ）
            postprocessor_name = str(postprocessor) if postprocessor else ''
            if 'VideoConvertor' in postprocessor_name:
                logger.info(f"エンコード処理を開始しています... (postprocessor: {postprocessor_name})")
                # エンコード開始を進捗キューに送信
                if _progress_queue is not None and _event_loop is not None:
                    try:
                        encoding_data = {
                            'status': 'encoding',
                            'percent': 0,
                            'percent_str': '0%',
                            'message': 'エンコード処理中...'
                        }
                        if _event_loop.is_running():
                            asyncio.run_coroutine_threadsafe(
                                _progress_queue.put(encoding_data),
                                _event_loop
                            )
                        else:
                            _event_loop.call_soon_threadsafe(
                                lambda: asyncio.create_task(_progress_queue.put(encoding_data))
                            )
                    except Exception as e:
                        logger.error(f"エンコード進捗送信エラー: {e}")
        
        # エンコード処理中
        elif status == 'processing':
            logger.info("エンコード処理中...")
            # エンコード中であることを示す（詳細な進捗は取得できないため、中間値を送信）
            if _progress_queue is not None and _event_loop is not None:
                try:
                    encoding_data = {
                        'status': 'encoding',
                        'percent': 50,  # 中間値（詳細な進捗は取得できない）
                        'percent_str': 'エンコード中...',
                        'message': 'エンコード処理中...'
                    }
                    if _event_loop.is_running():
                        asyncio.run_coroutine_threadsafe(
                            _progress_queue.put(encoding_data),
                            _event_loop
                        )
                except Exception as e:
                    logger.error(f"エンコード進捗送信エラー: {e}")
        
        # エンコード完了
        elif status == 'finished':
            logger.info(f"postprocessor完了: {postprocessor}")
            # filepathを取得（複数の方法を試す）
            filepath = d.get('filepath') or d.get('filename') or (d.get('info_dict', {}).get('filepath') if d.get('info_dict') else None)
            if filepath:
                # 絶対パスに変換
                if not os.path.isabs(filepath):
                    filepath = os.path.join(output_dir, filepath)
                if os.path.exists(filepath) and downloaded_file_path != filepath:
                    # 重複ログを防ぐ（既に設定されている場合はスキップ）
                    downloaded_file_path = filepath
                    logger.info(f"ダウンロード完了: {downloaded_file_path}")
                    
                    # エンコード完了を進捗キューに送信
                    if _progress_queue is not None and _event_loop is not None:
                        try:
                            encoding_data = {
                                'status': 'encoding_finished',
                                'percent': 100,
                                'percent_str': '100%',
                                'message': 'エンコード完了'
                            }
                            if _event_loop.is_running():
                                asyncio.run_coroutine_threadsafe(
                                    _progress_queue.put(encoding_data),
                                    _event_loop
                                )
                        except Exception as e:
                            logger.error(f"エンコード完了送信エラー: {e}")
    
    # 後処理フックも追加
    ydl_opts['postprocessor_hooks'] = [postprocessor_hook]
    
    try:
        # Qiita記事を参考にした実装
        # 参考: https://qiita.com/kuro_8193/items/31706b620d69993afd90
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            # 非同期で実行（yt-dlpのdownloadメソッドは同期的）
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(None, ydl.download, [url])
            
            # ダウンロード後のファイルパスを取得
            # 1. postprocessor_hookで取得できた場合
            if downloaded_file_path and os.path.exists(downloaded_file_path):
                logger.info(f"ダウンロード完了: {downloaded_file_path}")
                return downloaded_file_path
            
            # 2. 出力パスが既に存在する場合（yt-dlpが直接指定パスに保存した場合）
            if os.path.exists(output_path):
                logger.info(f"ダウンロード完了（直接パス）: {output_path}")
                return output_path
            
            # 3. フォールバック: 出力ディレクトリからファイルを検索
            # yt-dlpが拡張子を決定するため、パターンマッチングで検索
            base_path = output_path.replace('%(ext)s', '').replace('.mp4', '').replace('.webm', '').replace('.mkv', '')
            output_dir_for_search = os.path.dirname(base_path) if os.path.dirname(base_path) else os.path.dirname(output_path)
            base_name = os.path.basename(base_path) if base_path else os.path.basename(output_path)
            
            if output_dir_for_search and os.path.exists(output_dir_for_search):
                files = os.listdir(output_dir_for_search)
                downloaded_file = None
                # ファイル名の先頭部分でマッチング（より柔軟に）
                for file in files:
                    if file.endswith(('.mp4', '.webm', '.mkv')):
                        file_base = os.path.splitext(file)[0]
                        # ベース名が含まれている、またはファイル名の先頭が一致する
                        if base_name in file_base or file_base.startswith(base_name) or file.startswith(base_name):
                            downloaded_file = file
                            break
                
                if downloaded_file:
                    full_path = os.path.join(output_dir_for_search, downloaded_file)
                    logger.info(f"ダウンロード完了（フォールバック）: {full_path}")
                    return full_path
            
            # ファイルが見つからない場合
            raise FileNotFoundError("ダウンロードしたファイルが見つかりません。出力ディレクトリを確認してください。")
            
    except yt_dlp.utils.DownloadError as e:
        # yt-dlp固有のエラー
        error_msg = str(e)
        logger.error(f"yt-dlpダウンロードエラー: {error_msg}")
        raise RuntimeError(f"動画のダウンロードに失敗しました: {error_msg}")
    except Exception as e:
        # その他のエラー
        logger.error(f"ダウンロードエラー: {e}", exc_info=True)
        raise RuntimeError(f"動画のダウンロード中にエラーが発生しました: {str(e)}")
    finally:
        # コールバックをクリア
        set_progress_callback(None, None, None)

# 進捗ログの頻度制御用（前回のパーセンテージを記録）
_last_logged_percent = -1

def progress_hook(d: Dict[str, Any]):
    """ダウンロード進捗フック（スレッドセーフ）"""
    global _last_logged_percent
    
    if d['status'] == 'downloading':
        percent_str = d.get('_percent_str', 'N/A')
        speed = d.get('_speed_str', 'N/A')
        downloaded = d.get('downloaded_bytes', 0)
        total = d.get('total_bytes') or d.get('total_bytes_estimate', 0)
        
        # パーセンテージを数値に変換
        percent = 0
        if percent_str != 'N/A' and percent_str:
            try:
                percent = float(percent_str.replace('%', '').strip())
            except:
                if total > 0:
                    percent = (downloaded / total) * 100
        
        progress_data = {
            'status': 'downloading',
            'percent': percent,
            'percent_str': percent_str,
            'speed': speed,
            'downloaded': downloaded,
            'total': total
        }
        
        # ログ出力の頻度を制限（5%ごと、または重要なマイルストーン）
        should_log = (
            percent - _last_logged_percent >= 5.0 or  # 5%以上変化
            percent >= 100.0 or  # 100%到達
            percent == 0.0 or  # 開始時
            (percent >= 50.0 and _last_logged_percent < 50.0) or  # 50%到達
            (percent >= 90.0 and _last_logged_percent < 90.0)  # 90%到達
        )
        
        if should_log:
            logger.info(f"ダウンロード進捗: {percent_str} - 速度: {speed}")
            _last_logged_percent = percent
        
        # キューが設定されている場合は使用（スレッドセーフ）
        if _progress_queue is not None and _event_loop is not None:
            try:
                # イベントループが実行中か確認
                if _event_loop.is_running():
                    # 実行中の場合はスケジュール
                    asyncio.run_coroutine_threadsafe(
                        _progress_queue.put(progress_data),
                        _event_loop
                    )
                else:
                    # 実行中でない場合は直接実行
                    _event_loop.call_soon_threadsafe(
                        lambda: asyncio.create_task(_progress_queue.put(progress_data))
                    )
            except Exception as e:
                logger.error(f"進捗送信エラー: {e}")
        elif _progress_callback:
            # 直接コールバック（非推奨）
            try:
                _progress_callback(progress_data)
            except Exception as e:
                logger.error(f"進捗コールバックエラー: {e}")
    elif d['status'] == 'finished':
        logger.info("ダウンロード完了")
        _last_logged_percent = -1  # リセット
        finished_data = {
            'status': 'finished',
            'percent': 100
        }
        
        if _progress_queue is not None and _event_loop is not None:
            try:
                if _event_loop.is_running():
                    asyncio.run_coroutine_threadsafe(
                        _progress_queue.put(finished_data),
                        _event_loop
                    )
                else:
                    _event_loop.call_soon_threadsafe(
                        lambda: asyncio.create_task(_progress_queue.put(finished_data))
                    )
            except Exception as e:
                logger.error(f"進捗送信エラー: {e}")
        elif _progress_callback:
            try:
                _progress_callback(finished_data)
            except Exception as e:
                logger.error(f"進捗コールバックエラー: {e}")

