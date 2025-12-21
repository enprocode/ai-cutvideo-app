"""
Whisper文字起こしサービス
faster-whisperを使用（numbaに依存せず、高速）
参考: https://qiita.com/YuukiYoshida/items/12e3e13a242b42e1293d
"""
import os
import logging
from typing import List, Dict, Any
import asyncio

logger = logging.getLogger(__name__)

# Whisperモデルの初期化（遅延読み込み）
_whisper_model = None
_model_name = "medium"  # tiny, base, small, medium, large-v2, large-v3
# medium: 精度と速度のバランスが良い（推奨）
# small: 実用ラインギリギリ
# large-v2/large-v3: 精度最高だがCPUだと現実的に厳しい（GPU推奨）

def get_whisper_model():
    """Whisperモデルを取得（遅延読み込み）"""
    global _whisper_model
    
    if _whisper_model is None:
        try:
            # faster-whisperを使用（numbaに依存せず、高速）
            from faster_whisper import WhisperModel
            logger.info(f"Whisperモデルを読み込み中: {_model_name}")
            logger.info("初回起動時はモデルのダウンロードに時間がかかる場合があります")
            
            # デバイスを自動検出（GPUがあれば使用、なければCPU）
            import torch
            device = "cuda" if torch.cuda.is_available() else "cpu"
            compute_type = "float16" if device == "cuda" else "int8"  # CPUではint8で高速化
            logger.info(f"使用デバイス: {device}, 計算タイプ: {compute_type}")
            
            _whisper_model = WhisperModel(_model_name, device=device, compute_type=compute_type)
            logger.info(f"Whisperモデル ({_model_name}) の読み込みが完了しました")
        except ImportError:
            logger.error("faster-whisperがインストールされていません。pip install faster-whisper を実行してください。")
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
        # faster-whisperのAPIを使用
        logger.info("文字起こしを実行しています（時間がかかる場合があります）...")
        
        segments, info = await loop.run_in_executor(
            None,
            lambda: model.transcribe(
                audio_path,
                language=language,  # 言語を明示的に指定（自動検出の誤判定を避ける）
                task="transcribe",  # 文字起こしタスク（translateではなく）
                beam_size=5,  # ビームサーチのサイズ（デフォルト: 5）
                vad_filter=True,  # 音声活動検出フィルタを有効化
            )
        )
        
        # タイムスタンプ付きセグメントに変換
        result_segments = []
        for segment in segments:
            result_segments.append({
                "start": segment.start,
                "end": segment.end,
                "text": segment.text.strip()
            })
        
        logger.info(f"文字起こしが完了しました: {len(result_segments)}セグメント")
        logger.info(f"検出された言語: {info.language} (確信度: {info.language_probability:.2f})")
        return result_segments
            
    except Exception as e:
        logger.error(f"文字起こしエラー: {e}")
        raise

def set_model(model_name: str):
    """
    使用するWhisperモデルを設定
    
    Args:
        model_name: モデル名 (tiny, base, small, medium, large-v2, large-v3)
    """
    global _model_name, _whisper_model
    
    valid_models = ["tiny", "base", "small", "medium", "large-v2", "large-v3"]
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
