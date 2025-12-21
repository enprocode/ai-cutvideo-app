"""
動画処理サービス
FFmpegを使用した動画の切り抜き、音声抽出、テキストオーバーレイ
"""
import os
import subprocess
import logging
from typing import Optional
import asyncio

logger = logging.getLogger(__name__)

def check_ffmpeg():
    """FFmpegが利用可能か確認"""
    try:
        subprocess.run(['ffmpeg', '-version'], 
                      capture_output=True, 
                      check=True)
        return True
    except (subprocess.CalledProcessError, FileNotFoundError):
        return False

async def cut_video(
    input_path: str,
    output_path: str,
    start_time: float,
    end_time: float
) -> str:
    """動画を切り抜き"""
    if not os.path.exists(input_path):
        raise FileNotFoundError(f"入力ファイルが見つかりません: {input_path}")
    
    if not check_ffmpeg():
        raise RuntimeError("FFmpegがインストールされていません")
    
    duration = end_time - start_time
    
    # 出力ディレクトリが存在しない場合は作成
    output_dir = os.path.dirname(output_path)
    if output_dir and not os.path.exists(output_dir):
        os.makedirs(output_dir, exist_ok=True)
    
    cmd = [
        'ffmpeg',
        '-i', input_path,
        '-ss', str(start_time),
        '-t', str(duration),
        '-c', 'copy',  # 再エンコードを避ける
        '-avoid_negative_ts', 'make_zero',
        '-y',  # 上書き許可
        output_path
    ]
    
    try:
        loop = asyncio.get_event_loop()
        process = await loop.run_in_executor(
            None,
            lambda: subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                check=True
            )
        )
        logger.info(f"動画切り抜き完了: {output_path}")
        return output_path
    except subprocess.CalledProcessError as e:
        logger.error(f"FFmpegエラー: {e.stderr}")
        raise RuntimeError(f"動画処理に失敗しました: {e.stderr}")

async def extract_audio(video_path: str, audio_path: str) -> str:
    """動画から音声を抽出"""
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"動画ファイルが見つかりません: {video_path}")
    
    if not check_ffmpeg():
        raise RuntimeError("FFmpegがインストールされていません")
    
    # 出力ディレクトリが存在しない場合は作成
    output_dir = os.path.dirname(audio_path)
    if output_dir and not os.path.exists(output_dir):
        os.makedirs(output_dir, exist_ok=True)
    
    cmd = [
        'ffmpeg',
        '-i', video_path,
        '-vn',  # ビデオストリームを無効化
        '-acodec', 'pcm_s16le',  # WAV形式
        '-ar', '16000',  # サンプリングレート（Whisper推奨）
        '-y',  # 上書き許可
        audio_path
    ]
    
    try:
        loop = asyncio.get_event_loop()
        process = await loop.run_in_executor(
            None,
            lambda: subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                check=True
            )
        )
        logger.info(f"音声抽出完了: {audio_path}")
        return audio_path
    except subprocess.CalledProcessError as e:
        logger.error(f"FFmpegエラー: {e.stderr}")
        raise RuntimeError(f"音声抽出に失敗しました: {e.stderr}")

async def add_text_overlay(
    input_path: str,
    output_path: str,
    text: str,
    start_time: float,
    end_time: float,
    font_size: int = 24,
    font_color: str = "white",
    position: str = "bottom"
) -> str:
    """テキストオーバーレイを追加"""
    if not os.path.exists(input_path):
        raise FileNotFoundError(f"入力ファイルが見つかりません: {input_path}")
    
    if not check_ffmpeg():
        raise RuntimeError("FFmpegがインストールされていません")
    
    duration = end_time - start_time
    
    # 位置の設定
    position_map = {
        "top": "10",
        "center": "(h-text_h)/2",
        "bottom": "h-th-10"
    }
    y_position = position_map.get(position, "h-th-10")
    
    # エスケープ処理
    text_escaped = text.replace("'", "\\'").replace(":", "\\:")
    
    # フォントファイルのパス（システムに応じて変更が必要）
    # macOS: /System/Library/Fonts/Helvetica.ttc
    # Windows: C:/Windows/Fonts/arial.ttf
    font_path = "/System/Library/Fonts/Helvetica.ttc"  # macOS用
    
    filter_complex = (
        f"drawtext=text='{text_escaped}':"
        f"fontfile={font_path}:"
        f"fontsize={font_size}:"
        f"fontcolor={font_color}:"
        f"x=(w-text_w)/2:y={y_position}:"
        f"enable='between(t,{start_time},{end_time})'"
    )
    
    cmd = [
        'ffmpeg',
        '-i', input_path,
        '-vf', filter_complex,
        '-c:a', 'copy',
        '-y',
        output_path
    ]
    
    try:
        loop = asyncio.get_event_loop()
        process = await loop.run_in_executor(
            None,
            lambda: subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                check=True
            )
        )
        logger.info(f"テキストオーバーレイ完了: {output_path}")
        return output_path
    except subprocess.CalledProcessError as e:
        logger.error(f"FFmpegエラー: {e.stderr}")
        raise RuntimeError(f"テキストオーバーレイに失敗しました: {e.stderr}")

