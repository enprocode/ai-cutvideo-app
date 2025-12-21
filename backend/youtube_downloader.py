"""
YouTube動画ダウンロード処理
yt-dlpを使用
"""
import yt_dlp
import os
import logging
from pathlib import Path
from typing import Optional, Dict, Any
import asyncio

logger = logging.getLogger(__name__)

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
    """YouTube動画情報を取得"""
    if not validate_youtube_url(url):
        raise ValueError("無効なYouTube URLです")
    
    ydl_opts = {
        'quiet': True,
        'no_warnings': True,
    }
    
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            return {
                "title": info.get('title', 'タイトル不明'),
                "duration": int(info.get('duration', 0)),
                "thumbnail": info.get('thumbnail', ''),
            }
    except Exception as e:
        logger.error(f"動画情報取得エラー: {e}")
        raise

async def download_video(url: str, output_path: Optional[str] = None) -> str:
    """YouTube動画をダウンロード"""
    if not validate_youtube_url(url):
        raise ValueError("無効なYouTube URLです")
    
    # 出力パスが指定されていない場合は一時ディレクトリを使用
    if not output_path:
        import tempfile
        output_path = os.path.join(tempfile.gettempdir(), f"youtube_{os.getpid()}.%(ext)s")
    
    # 出力ディレクトリが存在しない場合は作成
    output_dir = os.path.dirname(output_path)
    if output_dir and not os.path.exists(output_dir):
        os.makedirs(output_dir, exist_ok=True)
    
    ydl_opts = {
        'format': 'bestvideo+bestaudio/best',
        'outtmpl': output_path,
        'merge_output_format': 'mp4',
        'noplaylist': True,
        'quiet': False,
        'progress_hooks': [progress_hook],
    }
    
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            # 非同期で実行
            loop = asyncio.get_event_loop()
            await loop.run_in_executor(None, ydl.download, [url])
            
            # 実際のファイルパスを取得
            # yt-dlpが拡張子を決定するため、パターンマッチングで検索
            base_path = output_path.replace('%(ext)s', '')
            output_dir = os.path.dirname(base_path)
            base_name = os.path.basename(base_path)
            
            if os.path.exists(output_dir):
                files = os.listdir(output_dir)
                downloaded_file = None
                for file in files:
                    if file.startswith(base_name) and file.endswith(('.mp4', '.webm', '.mkv')):
                        downloaded_file = file
                        break
                
                if downloaded_file:
                    full_path = os.path.join(output_dir, downloaded_file)
                    logger.info(f"ダウンロード完了: {full_path}")
                    return full_path
            
            raise FileNotFoundError("ダウンロードしたファイルが見つかりません")
            
    except Exception as e:
        logger.error(f"ダウンロードエラー: {e}")
        raise

def progress_hook(d: Dict[str, Any]):
    """ダウンロード進捗フック"""
    if d['status'] == 'downloading':
        percent = d.get('_percent_str', 'N/A')
        speed = d.get('_speed_str', 'N/A')
        logger.info(f"ダウンロード進捗: {percent} - 速度: {speed}")
    elif d['status'] == 'finished':
        logger.info("ダウンロード完了")

