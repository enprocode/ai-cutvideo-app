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
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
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

class TextOverlayRequest(BaseModel):
    input_path: str
    output_path: str
    text: str
    start_time: float
    end_time: float
    font_size: int = 24
    font_color: str = "white"
    position: str = "bottom"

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
        from backend.youtube_downloader import download_video
        result = await download_video(request.url, request.output_path)
        return {"status": "success", "path": result}
    except Exception as e:
        logger.error(f"YouTubeダウンロードエラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/youtube/info")
async def get_youtube_info(request: dict):
    """YouTube動画情報を取得"""
    try:
        url = request.get('url') if isinstance(request, dict) else request
        if not url:
            raise HTTPException(status_code=400, detail="URLが必要です")
        from backend.youtube_downloader import get_video_info
        info = await get_video_info(url)
        return {"status": "success", "info": info}
    except Exception as e:
        logger.error(f"YouTube情報取得エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# 文字起こし
@app.post("/api/transcribe")
async def transcribe_audio(request: TranscribeRequest):
    """音声ファイルを文字起こし"""
    try:
        from backend.whisper_service import transcribe, get_model_info
        logger.info(f"文字起こしリクエスト: {request.audio_path}, 言語: {request.language}")
        logger.info(f"使用モデル: {get_model_info()}")
        result = await transcribe(request.audio_path, request.language)
        logger.info(f"文字起こし完了: {len(result)}セグメント")
        return {"status": "success", "segments": result}
    except Exception as e:
        logger.error(f"文字起こしエラー: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/whisper/model-info")
async def get_whisper_model_info():
    """Whisperモデル情報を取得"""
    try:
        from backend.whisper_service import get_model_info
        return {"status": "success", "info": get_model_info()}
    except Exception as e:
        logger.error(f"モデル情報取得エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# 動画処理
@app.post("/api/video/process")
async def process_video(request: ProcessVideoRequest):
    """動画を切り抜き"""
    try:
        from backend.video_processor import cut_video
        result = await cut_video(
            request.input_path,
            request.output_path,
            request.start_time,
            request.end_time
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
        from backend.video_processor import extract_audio as extract_audio_func
        result = await extract_audio_func(video_path, audio_path)
        return {"status": "success", "path": result}
    except Exception as e:
        logger.error(f"音声抽出エラー: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/video/text-overlay")
async def add_text_overlay(request: TextOverlayRequest):
    """テキストオーバーレイを追加"""
    try:
        from backend.video_processor import add_text_overlay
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

