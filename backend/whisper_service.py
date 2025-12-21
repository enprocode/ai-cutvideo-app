"""
Whisper文字起こしサービス
openai-whisperを使用（Qiita記事を参考に実装）
参考: https://qiita.com/YuukiYoshida/items/12e3e13a242b42e1293d
"""
import os
import logging
from typing import List, Dict, Any
import asyncio

logger = logging.getLogger(__name__)

# Whisperモデルの初期化（遅延読み込み）
_whisper_model = None
_model_name = "medium"  # tiny, base, small, medium, large
# medium: 精度と速度のバランスが良い（推奨）
# small: 実用ラインギリギリ
# large: 精度最高だがCPUだと現実的に厳しい（GPU推奨）

def get_whisper_model():
    """Whisperモデルを取得（遅延読み込み）"""
    global _whisper_model
    
    if _whisper_model is None:
        try:
            # openai-whisperを使用
            import whisper
            logger.info(f"Whisperモデルを読み込み中: {_model_name}")
            logger.info("初回起動時はモデルのダウンロードに時間がかかる場合があります")
            
            # デバイスを自動検出（GPUがあれば使用、なければCPU）
            import torch
            device = "cuda" if torch.cuda.is_available() else "cpu"
            logger.info(f"使用デバイス: {device}")
            
            _whisper_model = whisper.load_model(_model_name, device=device)
            logger.info(f"Whisperモデル ({_model_name}) の読み込みが完了しました")
        except ImportError:
            logger.error("openai-whisperがインストールされていません。pip install openai-whisper を実行してください。")
            raise
        except Exception as e:
            logger.error(f"Whisperモデルの読み込みエラー: {e}")
            raise
    
    return _whisper_model

async def transcribe(audio_path: str, language: str = "ja") -> List[Dict[str, Any]]:
    """
    音声ファイルを文字起こし
    
    Args:
        audio_path: 音声ファイルのパス
        language: 言語コード（デフォルト: "ja"）
    
    Returns:
        タイムスタンプ付きセグメントのリスト
    """
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"音声ファイルが見つかりません: {audio_path}")
    
    logger.info(f"文字起こしを開始: {audio_path}")
    logger.info(f"言語: {language}, モデル: {_model_name}")
    
    model = get_whisper_model()
    loop = asyncio.get_event_loop()
    
    try:
        # openai-whisperのAPIを使用
        # 記事の内容に基づいて、languageとtaskを明示的に指定
        logger.info("文字起こしを実行しています（時間がかかる場合があります）...")
        
        result = await loop.run_in_executor(
            None,
            lambda: model.transcribe(
                audio_path,
                language=language,  # 言語を明示的に指定（自動検出の誤判定を避ける）
                task="transcribe",  # 文字起こしタスク（translateではなく）
                verbose=False  # ログを簡潔に
            )
        )
        
        # タイムスタンプ付きセグメントに変換
        segments = []
        for segment in result.get("segments", []):
            segments.append({
                "start": segment.get("start", 0.0),
                "end": segment.get("end", 0.0),
                "text": segment.get("text", "").strip()
            })
        
        logger.info(f"文字起こしが完了しました: {len(segments)}セグメント")
        return segments
            
    except Exception as e:
        logger.error(f"文字起こしエラー: {e}")
        raise

def set_model(model_name: str):
    """
    使用するWhisperモデルを設定
    
    Args:
        model_name: モデル名 (tiny, base, small, medium, large)
    """
    global _model_name, _whisper_model
    
    valid_models = ["tiny", "base", "small", "medium", "large"]
    if model_name not in valid_models:
        raise ValueError(f"無効なモデル名: {model_name}. 有効な値: {valid_models}")
    
    _model_name = model_name
    _whisper_model = None  # リセットして次回読み込み時に新しいモデルを使用
    logger.info(f"Whisperモデルを {model_name} に設定しました（次回読み込み時に適用されます）")

def get_model_info() -> Dict[str, Any]:
    """現在のモデル情報を取得"""
    return {
        "model_name": _model_name,
        "loaded": _whisper_model is not None
    }
