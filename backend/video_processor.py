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
    end_time: float,
    resolution: Optional[str] = None,
    bitrate: Optional[str] = None,
    framerate: Optional[int] = None,
    audio_quality: Optional[int] = None
) -> str:
    """
    動画を切り抜き（H.264/AAC形式でエンコード）
    HTML5の<video>要素で確実に再生できるようにする
    """
    if not os.path.exists(input_path):
        raise FileNotFoundError(f"入力ファイルが見つかりません: {input_path}")
    
    if not check_ffmpeg():
        raise RuntimeError("FFmpegがインストールされていません")
    
    duration = end_time - start_time
    
    # 出力ディレクトリが存在しない場合は作成
    output_dir = os.path.dirname(output_path)
    if output_dir and not os.path.exists(output_dir):
        os.makedirs(output_dir, exist_ok=True)
    
    # 解像度の設定
    resolution_map = {
        '1080p': '1920:1080',
        '720p': '1280:720',
        '480p': '854:480'
    }
    
    cmd = [
        'ffmpeg',
        '-i', input_path,
        '-ss', str(start_time),
        '-t', str(duration),
        # ビデオコーデック: H.264 (libx264) - HTML5互換性のため
        '-c:v', 'libx264',
        '-preset', 'fast',  # エンコード速度を優先（mediumより高速、品質はほぼ同等）
        '-crf', '23',  # 品質設定（18-28、低いほど高品質）
        # 音声コーデック: AAC - HTML5互換性のため
        '-c:a', 'aac',
        '-b:a', f'{audio_quality or 128}k',  # 音声ビットレート
        '-ar', '44100',  # サンプリングレート
        '-movflags', '+faststart',  # Web最適化（メタデータを先頭に配置）
        '-pix_fmt', 'yuv420p',  # 互換性の高いピクセルフォーマット
        '-avoid_negative_ts', 'make_zero',
        '-y',  # 上書き許可
    ]
    
    # 解像度とフレームレートの設定
    if resolution and resolution in resolution_map:
        cmd.extend(['-vf', f'scale={resolution_map[resolution]}'])
    
    if framerate:
        cmd.extend(['-r', str(framerate)])
    
    # ビットレートの設定（解像度が指定されている場合）
    if bitrate and resolution:
        cmd.extend(['-b:v', bitrate])
        cmd.extend(['-maxrate', bitrate])
        cmd.extend(['-bufsize', f'{int(bitrate.replace("k", "")) * 2}k'])
    
    cmd.append(output_path)
    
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
        logger.info(f"動画切り抜き完了: {output_path} (H.264/AAC)")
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
    """
    テキストオーバーレイを追加（H.264/AAC形式でエンコード）
    HTML5の<video>要素で確実に再生できるようにする
    """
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
    import platform
    if platform.system() == 'Darwin':  # macOS
        font_path = "/System/Library/Fonts/Helvetica.ttc"
    elif platform.system() == 'Windows':
        font_path = "C:/Windows/Fonts/arial.ttf"
    else:  # Linux
        font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    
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
        # ビデオコーデック: H.264 (libx264) - HTML5互換性のため
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '23',
        # 音声コーデック: AAC - HTML5互換性のため
        '-c:a', 'aac',
        '-b:a', '128k',
        '-ar', '44100',
        '-movflags', '+faststart',  # Web最適化
        '-pix_fmt', 'yuv420p',  # 互換性の高いピクセルフォーマット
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
        logger.info(f"テキストオーバーレイ完了: {output_path} (H.264/AAC)")
        return output_path
    except subprocess.CalledProcessError as e:
        logger.error(f"FFmpegエラー: {e.stderr}")
        raise RuntimeError(f"テキストオーバーレイに失敗しました: {e.stderr}")

