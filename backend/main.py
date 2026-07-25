"""
FastAPIバックエンドサーバー
YouTubeダウンロード、文字起こし、動画処理を担当
"""
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
import uvicorn
import os
import sys
import logging
import asyncio
from pathlib import Path

# ロギング設定
logging.basicConfig(
    level=logging.INFO,
    format='[%(asctime)s] [%(levelname)s] %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S'
)
logger = logging.getLogger(__name__)

app = FastAPI(title="AI Cut Video Backend", version="1.0.0")

# CORS設定（Electronアプリからのアクセスを許可）
# Cookie等の認証情報は使用しないため、allow_credentials=Falseとし
# allow_origins=["*"]との組み合わせによるセキュリティ上の問題を回避
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# リクエストモデル
class YouTubeDownloadRequest(BaseModel):
    url: str
    output_path: Optional[str] = None

class TranscribeRequest(BaseModel):
    audio_path: str
    language: str = "ja"

class ProcessVideoRequest(BaseModel):
    input_path: str
    output_path: str
    start_time: float
    end_time: float
    resolution: Optional[str] = None  # '1080p', '720p', '480p'
    bitrate: Optional[str] = None  # 例: '5000k'
    framerate: Optional[int] = None  # 例: 30
    audio_quality: Optional[int] = None  # 例: 128

class TextOverlayRequest(BaseModel):
    input_path: str
    output_path: str
    text: str
    start_time: float
    end_time: float
    font_size: int = 24
    font_color: str = "white"
    position: str = "bottom"

class GeminiAnalyzeRequest(BaseModel):
    transcription: List[dict]  # [{"start": float, "end": float, "text": str}, ...]
    api_key: str
    video_description: Optional[str] = None

class FindClipsRequest(BaseModel):
    video_path: str
    min_clip_duration: float = 5.0
    max_clip_duration: float = 60.0

class CreateClipRequest(BaseModel):
    video_path: str
    start_time: float
    end_time: float
    output_path: str
    aspect_ratio: Optional[List[int]] = None  # [width, height]

class BatchCreateClipsRequest(BaseModel):
    video_path: str
    clips: List[dict]  # [{"start_time": float, "end_time": float, ...}, ...]
    output_dir: str
    aspect_ratio: Optional[List[int]] = None
    filename_template: str = "clip_{id:03d}_{start:.1f}s-{end:.1f}s.mp4"

# ルート
@app.get("/")
async def root():
    return {"status": "ok", "message": "AI Cut Video Backend is running"}

@app.get("/health")
async def health():
    return {"status": "healthy"}

# YouTubeダウンロード
@app.post("/api/youtube/download")
async def download_youtube(request: YouTubeDownloadRequest):
    """YouTube動画をダウンロード"""
    try:
        from youtube_downloader import download_video
        result = await download_video(request.url, request.output_path)
        return {"status": "success", "path": result}
    except Exception as e:
        logger.error(f"YouTubeダウンロードエラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# YouTubeダウンロード（WebSocket経由で進捗通知）
@app.websocket("/ws/youtube/download")
async def download_youtube_websocket(websocket: WebSocket):
    """WebSocket経由でYouTube動画をダウンロード（進捗通知付き）"""
    await websocket.accept()
    try:
        # URLと出力パスを受信
        data = await websocket.receive_json()
        url = data.get('url')
        output_path = data.get('output_path')
        
        if not url:
            await websocket.send_json({"error": "URLが必要です"})
            await websocket.close()
            return
        
        # 進捗データを保存するためのキュー
        progress_queue = asyncio.Queue()
        
        # ダウンロードを別タスクで実行
        from youtube_downloader import download_video
        
        async def download_task():
            try:
                result_path = await download_video(url, output_path, None, progress_queue)
                await progress_queue.put({"status": "complete", "path": result_path})
            except Exception as e:
                logger.error(f"ダウンロードタスクエラー: {e}")
                await progress_queue.put({"status": "error", "error": str(e)})
        
        # ダウンロードタスクを開始
        download_future = asyncio.create_task(download_task())
        
        # 進捗を送信
        result_path = None
        error_message = None
        
        while True:
            try:
                # タイムアウト付きでキューから取得
                progress_data = await asyncio.wait_for(progress_queue.get(), timeout=0.1)
                
                if progress_data.get("status") == "complete":
                    result_path = progress_data.get("path")
                    await websocket.send_json({
                        "type": "complete",
                        "path": result_path
                    })
                    break
                elif progress_data.get("status") == "error":
                    error_message = progress_data.get("error")
                    await websocket.send_json({
                        "type": "error",
                        "error": error_message
                    })
                    break
                else:
                    await websocket.send_json({
                        "type": "progress",
                        "data": progress_data
                    })
            except asyncio.TimeoutError:
                # ダウンロードが完了しているか確認
                if download_future.done():
                    # タスクが完了したが、キューにメッセージがない場合は結果を確認
                    try:
                        exception = download_future.exception()
                        if exception:
                            error_message = str(exception)
                            await websocket.send_json({
                                "type": "error",
                                "error": error_message
                            })
                            break
                    except:
                        pass
                    
                    # 結果がまだキューにない場合は少し待つ
                    await asyncio.sleep(0.1)
                    continue
                continue
        
        # ダウンロードタスクの完了を待つ（エラーハンドリング）
        try:
            await download_future
            if not result_path and not error_message:
                # タスクは完了したが、結果がキューにない場合は例外を発生
                raise Exception("ダウンロードが完了しましたが、結果が取得できませんでした")
        except Exception as e:
            if not error_message:
                error_message = str(e)
                await websocket.send_json({
                    "type": "error",
                    "error": error_message
                })
        
        # 完了通知
        await websocket.send_json({
            "type": "complete",
            "path": result_path
        })
        
    except Exception as e:
        logger.error(f"YouTubeダウンロードエラー: {e}")
        await websocket.send_json({
            "type": "error",
            "error": str(e)
        })
    finally:
        await websocket.close()

@app.websocket("/ws/youtube/download-segment")
async def download_youtube_segment_websocket(websocket: WebSocket):
    """YouTube動画の特定の部分だけをダウンロード（WebSocket経由）"""
    await websocket.accept()
    try:
        data = await websocket.receive_json()
        url = data.get('url')
        start_time = data.get('start_time')
        end_time = data.get('end_time')
        output_path = data.get('output_path')
        
        if not url or start_time is None or end_time is None:
            await websocket.send_json({"type": "error", "error": "url, start_time, end_timeが必要です"})
            await websocket.close()
            return
        
        from youtube_downloader import download_video_segment
        
        # 進捗キューを作成
        progress_queue = asyncio.Queue()
        
        async def download_task():
            try:
                result = await download_video_segment(
                    url,
                    float(start_time),
                    float(end_time),
                    output_path,
                    progress_queue=progress_queue
                )
                await progress_queue.put({"status": "complete", "path": result})
            except Exception as e:
                logger.error(f"ダウンロードタスクエラー: {e}")
                await progress_queue.put({"status": "error", "error": str(e)})
        
        # ダウンロードタスクを開始
        download_future = asyncio.create_task(download_task())
        
        # 進捗を送信
        result_path = None
        error_message = None
        
        while True:
            try:
                progress_data = await asyncio.wait_for(progress_queue.get(), timeout=1.0)
                
                if progress_data.get("status") == "complete":
                    result_path = progress_data.get("path")
                    await websocket.send_json({
                        "type": "complete",
                        "path": result_path
                    })
                    break
                elif progress_data.get("status") == "error":
                    error_message = progress_data.get("error")
                    await websocket.send_json({
                        "type": "error",
                        "error": error_message
                    })
                    break
                else:
                    await websocket.send_json({
                        "type": "progress",
                        "data": progress_data
                    })
            except asyncio.TimeoutError:
                # タイムアウト時は継続
                if download_future.done():
                    try:
                        exception = download_future.exception()
                        if exception:
                            error_message = str(exception)
                            await websocket.send_json({
                                "type": "error",
                                "error": error_message
                            })
                            break
                    except:
                        pass
                continue
        
        await download_future
        await websocket.close()
        
    except Exception as e:
        logger.error(f"YouTubeセグメントダウンロードWebSocketエラー: {e}")
        await websocket.send_json({"type": "error", "error": str(e)})
        await websocket.close()

@app.post("/api/youtube/info")
async def get_youtube_info(request: dict):
    """YouTube動画情報を取得"""
    try:
        url = request.get('url') if isinstance(request, dict) else request
        if not url:
            raise HTTPException(status_code=400, detail="URLが必要です")
        from youtube_downloader import get_video_info
        info = await get_video_info(url)
        return {"status": "success", "info": info}
    except Exception as e:
        logger.error(f"YouTube情報取得エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/youtube/subtitles")
async def get_youtube_subtitles(request: dict):
    """YouTube動画の字幕を取得"""
    try:
        url = request.get('url')
        languages = request.get('languages', ['ja', 'en'])
        
        if not url:
            raise ValueError("URLが必要です")
        
        from youtube_downloader import get_subtitles, parse_subtitles_to_segments
        
        # 字幕を取得
        subtitle_data = await get_subtitles(url, languages)
        
        if not subtitle_data:
            return {"status": "error", "message": "字幕が見つかりませんでした"}
        
        # 日本語字幕を優先、なければ最初の言語を使用
        preferred_lang = 'ja' if 'ja' in subtitle_data else list(subtitle_data.keys())[0]
        subtitle_text = subtitle_data[preferred_lang]
        
        # Whisper形式に変換
        segments = await parse_subtitles_to_segments(subtitle_text, preferred_lang)
        
        return {
            "status": "success",
            "segments": segments,
            "language": preferred_lang,
            "available_languages": list(subtitle_data.keys())
        }
    except Exception as e:
        logger.error(f"YouTube字幕取得エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# 文字起こし
@app.post("/api/transcribe")
async def transcribe_audio(request: TranscribeRequest):
    """音声ファイルを文字起こし"""
    try:
        from whisper_service import transcribe, get_model_info
        logger.info(f"文字起こしリクエスト: {request.audio_path}, 言語: {request.language}")
        logger.info(f"使用モデル: {get_model_info()}")
        result = await transcribe(request.audio_path, request.language)
        logger.info(f"文字起こし完了: {len(result)}セグメント")
        return {"status": "success", "segments": result}
    except Exception as e:
        logger.error(f"文字起こしエラー: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

# 文字起こし（WebSocket経由で進捗通知）
@app.websocket("/ws/transcribe")
async def transcribe_audio_websocket(websocket: WebSocket):
    """WebSocket経由で音声ファイルを文字起こし（進捗通知付き）"""
    await websocket.accept()
    try:
        # リクエストデータを受信
        data = await websocket.receive_json()
        audio_path = data.get('audio_path')
        language = data.get('language', 'ja')
        
        if not audio_path:
            await websocket.send_json({"type": "error", "error": "audio_pathが必要です"})
            await websocket.close()
            return
        
        # 進捗データを保存するためのキュー
        progress_queue = asyncio.Queue()
        
        # 文字起こしを別タスクで実行
        from whisper_service import transcribe
        
        async def transcribe_task():
            try:
                result = await transcribe(audio_path, language, progress_queue)
                await progress_queue.put({"status": "complete", "segments": result})
            except Exception as e:
                logger.error(f"文字起こしタスクエラー: {e}")
                await progress_queue.put({"status": "error", "error": str(e)})
        
        # 文字起こしタスクを開始
        transcribe_future = asyncio.create_task(transcribe_task())
        
        # 進捗を送信
        result_segments = None
        error_message = None
        
        while True:
            try:
                # タイムアウト付きでキューから取得
                progress_data = await asyncio.wait_for(progress_queue.get(), timeout=0.1)
                
                if progress_data.get("status") == "complete":
                    result_segments = progress_data.get("segments")
                    await websocket.send_json({
                        "type": "complete",
                        "segments": result_segments
                    })
                    break
                elif progress_data.get("status") == "error":
                    error_message = progress_data.get("error")
                    await websocket.send_json({
                        "type": "error",
                        "error": error_message
                    })
                    break
                else:
                    await websocket.send_json({
                        "type": "progress",
                        "data": progress_data
                    })
            except asyncio.TimeoutError:
                # タスクが完了しているか確認
                if transcribe_future.done():
                    try:
                        exception = transcribe_future.exception()
                        if exception:
                            error_message = str(exception)
                            await websocket.send_json({
                                "type": "error",
                                "error": error_message
                            })
                            break
                    except:
                        pass
                    
                    # タスクが完了したが、キューにメッセージがない場合は待機
                    continue
                    
    except WebSocketDisconnect:
        logger.info("文字起こしWebSocket接続が切断されました")
    except Exception as e:
        logger.error(f"文字起こしWebSocketエラー: {e}", exc_info=True)
        try:
            await websocket.send_json({
                "type": "error",
                "error": str(e)
            })
        except:
            pass

@app.get("/api/whisper/model-info")
async def get_whisper_model_info():
    """Whisperモデル情報を取得"""
    try:
        from whisper_service import get_model_info
        return {"status": "success", "info": get_model_info()}
    except Exception as e:
        logger.error(f"モデル情報取得エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# 動画処理
@app.post("/api/video/process")
async def process_video(request: ProcessVideoRequest):
    """動画を切り抜き（H.264/AAC形式でエンコード）"""
    try:
        from video_processor import cut_video
        # リクエストからエクスポート設定を取得（オプション）
        resolution = getattr(request, 'resolution', None)
        bitrate = getattr(request, 'bitrate', None)
        framerate = getattr(request, 'framerate', None)
        audio_quality = getattr(request, 'audio_quality', None)
        
        result = await cut_video(
            request.input_path,
            request.output_path,
            request.start_time,
            request.end_time,
            resolution=resolution,
            bitrate=bitrate,
            framerate=framerate,
            audio_quality=audio_quality
        )
        return {"status": "success", "path": result}
    except Exception as e:
        logger.error(f"動画処理エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/video/extract-audio")
async def extract_audio(request: dict):
    """動画から音声を抽出"""
    try:
        video_path = request.get('video_path')
        audio_path = request.get('audio_path')
        from video_processor import extract_audio as extract_audio_func
        result = await extract_audio_func(video_path, audio_path)
        return {"status": "success", "path": result}
    except Exception as e:
        logger.error(f"音声抽出エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/video/text-overlay")
async def add_text_overlay(request: TextOverlayRequest):
    """テキストオーバーレイを追加"""
    try:
        from video_processor import add_text_overlay
        result = await add_text_overlay(
            request.input_path,
            request.output_path,
            request.text,
            request.start_time,
            request.end_time,
            request.font_size,
            request.font_color,
            request.position
        )
        return {"status": "success", "path": result}
    except Exception as e:
        logger.error(f"テキストオーバーレイエラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Gemini API
@app.post("/api/gemini/analyze")
async def analyze_with_gemini(request: GeminiAnalyzeRequest):
    """Gemini APIで動画の文字起こしデータを分析"""
    try:
        from gemini_service import analyze_video_with_gemini
        logger.info(f"Gemini分析リクエスト: {len(request.transcription)}セグメント")
        result = analyze_video_with_gemini(
            request.transcription,
            request.api_key,
            request.video_description
        )
        logger.info(f"Gemini分析完了: {len(result.get('highlights', []))}ハイライト")
        return {"status": "success", "result": result}
    except ValueError as e:
        logger.error(f"Gemini分析エラー: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Gemini分析エラー: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/gemini/rate-limit-stats")
async def get_gemini_rate_limit_stats():
    """Gemini APIのレート制限統計を取得"""
    try:
        from gemini_service import get_rate_limit_stats
        return {"status": "success", "stats": get_rate_limit_stats()}
    except Exception as e:
        logger.error(f"レート制限統計取得エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/gemini/split-subtitle")
async def split_subtitle(request: dict):
    """字幕テキストをAIで適切な長さに分割（元のテキストは保持）"""
    try:
        text = request.get('text')
        api_key = request.get('api_key')
        max_length = request.get('max_length', 50)
        
        if not text:
            raise HTTPException(status_code=400, detail="テキストが必要です")
        if not api_key:
            raise HTTPException(status_code=400, detail="APIキーが必要です")
        
        from gemini_service import split_subtitle_text
        logger.info(f"字幕分割リクエスト: {len(text)}文字 → 最大{max_length}文字/セグメント")
        result = split_subtitle_text(text, api_key, max_length)
        logger.info(f"字幕分割完了: {len(result)}セグメント")
        return {"status": "success", "segments": result}
    except ValueError as e:
        logger.error(f"字幕分割エラー: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"字幕分割エラー: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

# Clips AI API
@app.get("/api/clipsai/check-dependencies")
async def check_clipsai_dependencies():
    """Clips AIの依存関係をチェック"""
    try:
        from clipsai_service import check_clipsai_dependencies
        deps = check_clipsai_dependencies()
        return {
            "status": "success",
            "dependencies": deps,
            "available": deps.get("clipsai_available", False) and 
                        deps.get("libmagic_available", False) and 
                        deps.get("whisperx_available", False)
        }
    except Exception as e:
        logger.error(f"依存関係チェックエラー: {e}", exc_info=True)
        return {
            "status": "error",
            "error": str(e),
            "available": False
        }

@app.post("/api/clipsai/find-clips")
async def find_clips(request: FindClipsRequest):
    """Clips AIで自動的にクリップを検出"""
    try:
        from clipsai_service import get_clipsai_service
        service = get_clipsai_service()
        result = await service.find_clips(
            request.video_path,
            request.min_clip_duration,
            request.max_clip_duration
        )
        return {
            "status": "success",
            "clips": result.get("clips", []),
            "transcription": result.get("transcription", [])
        }
    except Exception as e:
        logger.error(f"クリップ検出エラー: {e}", exc_info=True)
        from clipsai_service import ClipsAIError
        if isinstance(e, ClipsAIError):
            error_detail = e.to_dict()
            raise HTTPException(status_code=500, detail=error_detail)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/clipsai/create-clip")
async def create_clip(request: CreateClipRequest):
    """MoviePyでクリップを作成"""
    try:
        from clipsai_service import get_clipsai_service
        service = get_clipsai_service()
        aspect_ratio = tuple(request.aspect_ratio) if request.aspect_ratio else None
        result_path = await service.create_clip(
            request.video_path,
            request.start_time,
            request.end_time,
            request.output_path,
            aspect_ratio
        )
        return {"status": "success", "path": result_path}
    except Exception as e:
        logger.error(f"クリップ作成エラー: {e}", exc_info=True)
        from clipsai_service import ClipsAIError
        if isinstance(e, ClipsAIError):
            error_detail = e.to_dict()
            raise HTTPException(status_code=500, detail=error_detail)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/clipsai/batch-create-clips")
async def batch_create_clips(request: BatchCreateClipsRequest):
    """複数のクリップを一括で作成"""
    try:
        from clipsai_service import get_clipsai_service
        service = get_clipsai_service()
        aspect_ratio = tuple(request.aspect_ratio) if request.aspect_ratio else None
        output_paths = await service.batch_create_clips(
            request.video_path,
            request.clips,
            request.output_dir,
            aspect_ratio,
            request.filename_template
        )
        return {"status": "success", "paths": output_paths, "count": len(output_paths)}
    except Exception as e:
        logger.error(f"バッチクリップ作成エラー: {e}", exc_info=True)
        from clipsai_service import ClipsAIError
        if isinstance(e, ClipsAIError):
            error_detail = e.to_dict()
            raise HTTPException(status_code=500, detail=error_detail)
        raise HTTPException(status_code=500, detail=str(e))

@app.websocket("/ws/clipsai/batch-create-clips")
async def batch_create_clips_websocket(websocket: WebSocket):
    """WebSocket経由でバッチクリップ作成（進捗通知付き）"""
    await websocket.accept()
    try:
        data = await websocket.receive_json()
        video_path = data.get('video_path')
        clips = data.get('clips', [])
        output_dir = data.get('output_dir')
        aspect_ratio = data.get('aspect_ratio')
        filename_template = data.get('filename_template', "clip_{id:03d}_{start:.1f}s-{end:.1f}s.mp4")
        
        if not video_path or not clips or not output_dir:
            await websocket.send_json({"type": "error", "error": "video_path, clips, output_dirが必要です"})
            await websocket.close()
            return
        
        from clipsai_service import get_clipsai_service
        service = get_clipsai_service()
        
        # 進捗通知コールバック
        async def progress_callback(progress: dict):
            await websocket.send_json({
                "type": "progress",
                "percent": progress.get("percent", 0),
                "message": progress.get("message", ""),
                "completed": progress.get("completed", 0),
                "total": progress.get("total", 0),
                "current": progress.get("current", "")
            })
        
        # 進捗通知を送信しながら処理
        aspect_ratio_tuple = tuple(aspect_ratio) if aspect_ratio else None
        output_paths = await service.batch_create_clips(
            video_path,
            clips,
            output_dir,
            aspect_ratio_tuple,
            filename_template,
            progress_callback=progress_callback
        )
        
        await websocket.send_json({
            "type": "complete",
            "paths": output_paths,
            "count": len(output_paths)
        })
        
    except Exception as e:
        logger.error(f"バッチクリップ作成WebSocketエラー: {e}", exc_info=True)
        await websocket.send_json({"type": "error", "error": str(e)})
    finally:
        await websocket.close()

@app.websocket("/ws/clipsai/find-clips")
async def find_clips_websocket(websocket: WebSocket):
    """WebSocket経由でクリップ検出（進捗通知付き）"""
    await websocket.accept()
    try:
        data = await websocket.receive_json()
        video_path = data.get('video_path')
        min_duration = data.get('min_clip_duration', 5.0)
        max_duration = data.get('max_clip_duration', 60.0)
        
        if not video_path:
            await websocket.send_json({"type": "error", "error": "video_pathが必要です"})
            await websocket.close()
            return
        
        from clipsai_service import get_clipsai_service
        service = get_clipsai_service()
        
        # 進捗通知コールバック
        async def progress_callback(progress: dict):
            await websocket.send_json({
                "type": "progress",
                "percent": progress.get("percent", 0),
                "message": progress.get("message", "")
            })
        
        # 進捗通知を送信しながら処理
        try:
            result = await service.find_clips(
                video_path, 
                min_duration, 
                max_duration,
                progress_callback=progress_callback
            )
            
            await websocket.send_json({
                "type": "complete",
                "clips": result.get("clips", []),
                "transcription": result.get("transcription", [])
            })
        except MemoryError as e:
            logger.error(f"メモリ不足エラー: {e}", exc_info=True)
            await websocket.send_json({
                "type": "error",
                "error": "メモリ不足により処理に失敗しました。動画が大きすぎる可能性があります。"
            })
        except asyncio.TimeoutError:
            logger.error("クリップ検出がタイムアウトしました")
            await websocket.send_json({
                "type": "error",
                "error": "処理がタイムアウトしました。動画が大きすぎる可能性があります。"
            })
        except Exception as e:
            logger.error(f"クリップ検出エラー: {e}", exc_info=True)
            from clipsai_service import ClipsAIError
            if isinstance(e, ClipsAIError):
                await websocket.send_json({"type": "error", "error": e.to_dict()})
            else:
                await websocket.send_json({"type": "error", "error": str(e)})
        
    except Exception as e:
        logger.error(f"クリップ検出WebSocketエラー: {e}", exc_info=True)
        try:
            await websocket.send_json({"type": "error", "error": str(e)})
        except:
            pass
    finally:
        try:
            await websocket.close()
        except:
            pass

# WebSocket（進捗通知用）
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            data = await websocket.receive_text()
            # 進捗通知などの処理
            await websocket.send_text(f"Echo: {data}")
    except WebSocketDisconnect:
        logger.info("WebSocket disconnected")

if __name__ == "__main__":
    port = int(os.getenv("PORT", 8000))
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")

