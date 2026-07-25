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

async def transcribe(audio_path: str, language: str = "ja", progress_queue: asyncio.Queue = None) -> List[Dict[str, Any]]:
    """
    音声ファイルを文字起こし
    
    Args:
        audio_path: 音声ファイルのパス
        language: 言語コード（デフォルト: "ja"）
        progress_queue: 進捗情報を送信するキュー（オプション）
    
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
        # 音声ファイルの長さを取得（進捗計算用）
        import subprocess
        try:
            result = subprocess.run(
                ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', audio_path],
                capture_output=True,
                text=True,
                timeout=10
            )
            total_duration = float(result.stdout.strip()) if result.stdout.strip() else None
        except:
            total_duration = None
        
        # faster-whisperのAPIを使用
        logger.info("文字起こしを実行しています（時間がかかる場合があります）...")
        
        # 進捗送信関数
        async def send_progress(percent: float, message: str):
            if progress_queue:
                try:
                    await progress_queue.put({
                        "status": "transcribing",
                        "percent": percent,
                        "percent_str": f"{int(percent)}%",
                        "message": message
                    })
                except Exception as e:
                    logger.error(f"進捗送信エラー: {e}")
        
        # モデル読み込み完了
        await send_progress(10, "モデル読み込み完了")
        
        # 文字起こし実行（同期的に実行）
        def transcribe_sync():
            segments_generator, info = model.transcribe(
                audio_path,
                language=language,
                task="transcribe",
                beam_size=5,
                vad_filter=True,
            )
            return list(segments_generator), info
        
        # 非同期で実行し、セグメントごとに進捗を報告
        segments_list = []
        info = None
        
        def process_segments():
            nonlocal segments_list, info
            segments_generator, info_result = model.transcribe(
                audio_path,
                language=language,
                task="transcribe",
                beam_size=5,
                vad_filter=True,
            )
            info = info_result
            
            # セグメントをリストに変換（進捗計算のため）
            segments_list = list(segments_generator)
            return segments_list, info
        
        # 進捗をシミュレート（実際の進捗は取得できないため、時間ベースで推定）
        await send_progress(20, "文字起こし処理中...")
        
        # 実際の文字起こしを実行
        segments, info = await loop.run_in_executor(None, process_segments)
        
        # タイムスタンプ付きセグメントに変換
        result_segments = []
        total_segments = len(segments)
        
        for idx, segment in enumerate(segments):
            result_segments.append({
                "start": segment.start,
                "end": segment.end,
                "text": segment.text.strip()
            })
            
            # 進捗を報告（20%から90%まで）
            if progress_queue and total_segments > 0:
                progress_percent = 20 + (idx + 1) / total_segments * 70
                await send_progress(progress_percent, f"セグメント処理中: {idx + 1}/{total_segments}")
        
        await send_progress(95, "文字起こしデータを整理中...")
        
        logger.info(f"文字起こしが完了しました: {len(result_segments)}セグメント")
        logger.info(f"検出された言語: {info.language} (確信度: {info.language_probability:.2f})")
        
        await send_progress(100, "文字起こし完了")
        
        return result_segments
            
    except Exception as e:
        logger.error(f"文字起こしエラー: {e}")
        if progress_queue:
            try:
                await progress_queue.put({
                    "status": "error",
                    "error": str(e)
                })
            except:
                pass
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
