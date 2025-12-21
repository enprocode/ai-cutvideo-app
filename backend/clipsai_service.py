"""
Clips AIとMoviePyを使用した自動切り抜き動画生成サービス
"""
import os
import logging
from typing import List, Dict, Any, Optional, Tuple, Callable
from pathlib import Path
import asyncio
from enum import Enum
import multiprocessing
import gc
import threading
try:
    from moviepy import VideoFileClip  # type: ignore (moviepy 2.x)
except ImportError:
    from moviepy.editor import VideoFileClip  # type: ignore (moviepy 1.x fallback)

logger = logging.getLogger(__name__)

class ClipsAIErrorType(Enum):
    """Clips AIエラーの種類"""
    FILE_NOT_FOUND = "file_not_found"
    DEPENDENCY_MISSING = "dependency_missing"
    TRANSCRIPTION_ERROR = "transcription_error"
    CLIP_DETECTION_ERROR = "clip_detection_error"
    VIDEO_PROCESSING_ERROR = "video_processing_error"
    PERMISSION_ERROR = "permission_error"
    UNKNOWN_ERROR = "unknown_error"

class ClipsAIError(Exception):
    """Clips AI専用のエラークラス"""
    def __init__(self, error_type: ClipsAIErrorType, message: str, details: Optional[Dict[str, Any]] = None):
        self.error_type = error_type
        self.message = message
        self.details = details or {}
        super().__init__(self.message)
    
    def to_dict(self) -> Dict[str, Any]:
        """エラー情報を辞書形式で返す"""
        return {
            "error_type": self.error_type.value,
            "message": self.message,
            "details": self.details
        }

# Clips AIのインポート（エラーハンドリング付き）
_clipsai_available = False
_clipsai_error = None
ClipFinder = None
Transcriber = None

try:
    # clipsaiがnamespaceパッケージの場合があるため、直接インポートを試す
    try:
        from clipsai import ClipFinder, Transcriber  # type: ignore
    except (ImportError, AttributeError):
        # 直接インポートが失敗した場合、サブモジュールからインポート
        from clipsai.clip.clipfinder import ClipFinder  # type: ignore
        from clipsai.transcribe.transcriber import Transcriber  # type: ignore
    _clipsai_available = True
except (ImportError, AttributeError, Exception) as e:
    _clipsai_error = str(e)
    logger.warning(f"Clips AIのインポートに失敗しました: {e}")
    logger.warning("Clips AI機能を使用するには、以下をインストールしてください:")
    logger.warning("  1. libmagic: brew install libmagic (macOS) または apt-get install libmagic1 (Linux)")
    logger.warning("  2. whisperx: pip install git+https://github.com/m-bain/whisperx.git")
except Exception as e:
    _clipsai_error = str(e)
    logger.error(f"Clips AIの初期化エラー: {e}", exc_info=True)

def check_clipsai_dependencies() -> Dict[str, Any]:
    """
    Clips AIの依存関係をチェック
    
    Returns:
        依存関係の状態を表す辞書
    """
    result = {
        "clipsai_available": _clipsai_available,
        "clipsai_error": _clipsai_error,
        "libmagic_available": False,
        "whisperx_available": False,
        "errors": []
    }
    
    if not _clipsai_available:
        result["errors"].append(f"Clips AIがインポートできません: {_clipsai_error}")
        # clipsaiがインポートできなくても、他の依存関係はチェックする
    
    # libmagicのチェック
    try:
        import magic
        result["libmagic_available"] = True
    except ImportError as e:
        result["errors"].append(f"libmagicがインストールされていません: {e}")
        result["errors"].append("インストール方法: brew install libmagic (macOS) または apt-get install libmagic1 (Linux)")
    except Exception as e:
        if "libmagic" in str(e).lower():
            result["errors"].append(f"libmagicの読み込みエラー: {e}")
        else:
            result["libmagic_available"] = True
    
    # whisperxのチェック
    try:
        import whisperx
        result["whisperx_available"] = True
    except ImportError:
        result["errors"].append("whisperxがインストールされていません")
        result["errors"].append("インストール方法: pip install git+https://github.com/m-bain/whisperx.git")
    except Exception as e:
        result["errors"].append(f"whisperxの読み込みエラー: {e}")
    
    return result

class ClipsAIService:
    """Clips AIを使用した自動クリップ検出と動画切り抜きサービス"""
    
    def __init__(self):
        if not _clipsai_available:
            deps = check_clipsai_dependencies()
            error_msg = "Clips AIが使用できません。"
            if deps["errors"]:
                error_msg += "\n" + "\n".join(deps["errors"])
            raise ImportError(error_msg)
        
        # Transcriberは遅延読み込み（使用時に初期化）でメモリ問題を回避
        self._transcriber = None
        # ClipFinderはfind_clipsメソッド内でmin/max_durationを指定して初期化する
    
    def _get_transcriber(self):
        """Transcriberを取得（遅延読み込み、安全な初期化）"""
        if self._transcriber is None:
            try:
                logger.info("Clips AI Transcriberを初期化中...")
                
                # 環境変数を設定してクラッシュを回避しつつパフォーマンスを最適化
                import os
                import platform
                
                # システムアーキテクチャを検出
                system = platform.system()
                machine = platform.machine()
                
                # プラットフォームとアーキテクチャの組み合わせで判定
                is_intel_mac = system == 'Darwin' and machine == 'x86_64'
                is_apple_silicon = system == 'Darwin' and machine == 'arm64'
                is_windows_x86_64 = system == 'Windows' and machine in ['AMD64', 'x86_64']
                is_linux_x86_64 = system == 'Linux' and machine == 'x86_64'
                is_arm64 = machine in ['arm64', 'aarch64']  # ARM64（全プラットフォーム）
                
                # speechbrainのクォーク設定（SB_DISABLE_QUIRKSは無効化するクォーク名のカンマ区切りリスト）
                # セグメンテーションフォルト対策として、jit_profilingを無効化
                if 'SB_DISABLE_QUIRKS' not in os.environ:
                    os.environ['SB_DISABLE_QUIRKS'] = 'disable_jit_profiling'
                
                # x86_64アーキテクチャ（Intel Mac、Windows x86_64、Linux x86_64）では
                # マルチスレッディングを1に制限（セグメンテーションフォルト対策）
                if is_intel_mac or is_windows_x86_64 or is_linux_x86_64:
                    # x86_64では1スレッドに制限（セグメンテーションフォルトを回避）
                    os.environ.setdefault('OMP_NUM_THREADS', '1')
                    os.environ.setdefault('MKL_NUM_THREADS', '1')
                    os.environ.setdefault('NUMEXPR_NUM_THREADS', '1')
                    os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
                    # 追加設定
                    os.environ.setdefault('KMP_DUPLICATE_LIB_OK', 'TRUE')
                    if system == 'Darwin':  # macOSのみ
                        os.environ.setdefault('KMP_INIT_AT_FORK', 'FALSE')
                        # Intel Mac向けの追加設定
                        os.environ.setdefault('KMP_BLOCKTIME', '0')
                        os.environ.setdefault('KMP_SETTINGS', '0')
                        os.environ.setdefault('KMP_AFFINITY', 'disabled')
                    # torchの設定（Intel Mac向け）
                    try:
                        import torch
                        # torchのスレッド数を1に制限
                        torch.set_num_threads(1)
                        torch.set_num_interop_threads(1)
                        # JITコンパイルを無効化（セグメンテーションフォルト対策）
                        torch.jit.set_fusion_strategy([])
                        logger.info("torchのスレッド数を1に制限、JITコンパイルを無効化")
                    except Exception as e:
                        logger.warning(f"torch設定の適用に失敗: {e}")
                    platform_name = "Intel Mac" if is_intel_mac else ("Windows x86_64" if is_windows_x86_64 else "Linux x86_64")
                    logger.info(f"{platform_name}検出: スレッド数を1に制限（セグメンテーションフォルト対策）")
                elif is_arm64 or is_apple_silicon:
                    # ARM64アーキテクチャ（Apple Silicon、Linux ARM64、Windows ARM64）では適度な並列化を許可
                    cpu_count = multiprocessing.cpu_count()
                    optimal_threads = max(1, min(cpu_count // 2, 4))
                    os.environ.setdefault('OMP_NUM_THREADS', str(optimal_threads))
                    os.environ.setdefault('MKL_NUM_THREADS', str(optimal_threads))
                    platform_name = "Apple Silicon" if is_apple_silicon else f"{system} ARM64"
                    logger.info(f"{platform_name}検出: スレッド数を設定: OMP_NUM_THREADS={optimal_threads}, MKL_NUM_THREADS={optimal_threads}")
                else:
                    # その他のプラットフォーム（デフォルト設定）
                    cpu_count = multiprocessing.cpu_count()
                    optimal_threads = max(1, min(cpu_count // 2, 4))
                    os.environ.setdefault('OMP_NUM_THREADS', str(optimal_threads))
                    os.environ.setdefault('MKL_NUM_THREADS', str(optimal_threads))
                    logger.info(f"{system} {machine}検出: スレッド数を設定: OMP_NUM_THREADS={optimal_threads}, MKL_NUM_THREADS={optimal_threads}")
                
                # メモリをクリーンアップしてから初期化
                gc.collect()
                
                # タイムアウト付きで初期化を試行
                import signal
                import threading
                
                transcriber_result = [None]
                transcriber_error = [None]
                
                def init_transcriber():
                    try:
                        # x86_64アーキテクチャでは追加の環境変数を設定
                        if is_intel_mac or is_windows_x86_64 or is_linux_x86_64:
                            import os
                            # x86_64向けの追加設定
                            os.environ.setdefault('OMP_NUM_THREADS', '1')
                            os.environ.setdefault('MKL_NUM_THREADS', '1')
                            os.environ.setdefault('NUMEXPR_NUM_THREADS', '1')
                            os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
                            if system == 'Darwin':  # macOSのみ
                                os.environ.setdefault('KMP_BLOCKTIME', '0')
                                os.environ.setdefault('KMP_SETTINGS', '0')
                                os.environ.setdefault('KMP_AFFINITY', 'disabled')
                            # torchの設定（初期化スレッド内でも設定）
                            try:
                                import torch
                                torch.set_num_threads(1)
                                torch.set_num_interop_threads(1)
                                torch.jit.set_fusion_strategy([])
                            except Exception:
                                pass  # torchが利用できない場合は無視
                        transcriber_result[0] = Transcriber()
                    except Exception as e:
                        transcriber_error[0] = e
                
                # 別スレッドで初期化（メインスレッドを保護）
                # x86_64アーキテクチャではタイムアウトを延長（初期化に時間がかかる可能性があるため）
                needs_extended_timeout = is_intel_mac or is_windows_x86_64 or is_linux_x86_64
                timeout = 60 if needs_extended_timeout else 30
                init_thread = threading.Thread(target=init_transcriber, daemon=True)
                init_thread.start()
                init_thread.join(timeout=timeout)
                
                if init_thread.is_alive():
                    logger.error(f"Transcriberの初期化がタイムアウトしました（{timeout}秒以内に完了しませんでした）")
                    gc.collect()
                    raise RuntimeError(f"Clips AI Transcriberの初期化がタイムアウトしました（{timeout}秒以内に完了しませんでした）")
                
                if transcriber_error[0]:
                    raise transcriber_error[0]
                
                if transcriber_result[0] is None:
                    raise RuntimeError("Transcriberの初期化に失敗しました（結果がNone）")
                
                self._transcriber = transcriber_result[0]
                logger.info("Clips AI Transcriberの初期化が完了しました")
                
            except MemoryError as e:
                logger.error(f"メモリ不足によりTranscriberの初期化に失敗: {e}", exc_info=True)
                gc.collect()
                raise RuntimeError(f"メモリ不足によりClips AI Transcriberの初期化に失敗しました: {e}")
            except RuntimeError as e:
                # 既にRuntimeErrorの場合はそのまま再発生
                raise
            except Exception as e:
                logger.error(f"Transcriberの初期化エラー: {e}", exc_info=True)
                gc.collect()
                raise RuntimeError(f"Clips AI Transcriberの初期化に失敗しました: {e}")
        return self._transcriber
    
    async def find_clips(
        self,
        video_path: str,
        min_clip_duration: float = 5.0,
        max_clip_duration: float = 60.0,
        progress_callback: Optional[Callable[[Dict[str, Any]], Any]] = None
    ) -> Dict[str, Any]:
        """
        動画から自動的にクリップを検出
        
        Args:
            video_path: 動画ファイルのパス
            min_clip_duration: 最小クリップ長（秒）
            max_clip_duration: 最大クリップ長（秒）
        
        Returns:
            辞書形式でクリップ情報と文字起こし結果を返す
            {
                "clips": [{"id": int, "start_time": float, "end_time": float, "duration": float, "text": str}, ...],
                "transcription": [{"text": str, "start": float, "end": float}, ...]
            }
        """
        if not os.path.exists(video_path):
            raise ClipsAIError(
                ClipsAIErrorType.FILE_NOT_FOUND,
                f"動画ファイルが見つかりません: {video_path}",
                {"video_path": video_path}
            )
        
        logger.info(f"Clips AIでクリップ検出を開始: {video_path}")
        
        # 進捗通知を送信
        if progress_callback:
            await progress_callback({"percent": 0, "message": "クリップ検出を開始しています..."})
        
        # 非同期で実行（重い処理のため）
        loop = asyncio.get_event_loop()
        
        # 1. 文字起こし
        logger.info("文字起こしを実行中...")
        if progress_callback:
            await progress_callback({"percent": 10, "message": "文字起こしを実行中..."})
        
        transcription = None
        try:
            # Transcriberを取得（遅延読み込み）
            transcriber = self._get_transcriber()
            
            # 文字起こしを実行（明示的な関数として定義してメモリ管理を改善）
            def transcribe_video():
                try:
                    # システムアーキテクチャを検出
                    import os
                    import platform
                    system = platform.system()
                    machine = platform.machine()
                    
                    is_intel_mac = system == 'Darwin' and machine == 'x86_64'
                    is_windows_x86_64 = system == 'Windows' and machine in ['AMD64', 'x86_64']
                    is_linux_x86_64 = system == 'Linux' and machine == 'x86_64'
                    is_arm64 = machine in ['arm64', 'aarch64']
                    
                    # x86_64アーキテクチャではマルチスレッディングを1に制限（セグメンテーションフォルト対策）
                    if is_intel_mac or is_windows_x86_64 or is_linux_x86_64:
                        os.environ.setdefault('OMP_NUM_THREADS', '1')
                        os.environ.setdefault('MKL_NUM_THREADS', '1')
                        os.environ.setdefault('NUMEXPR_NUM_THREADS', '1')
                        os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
                        if system == 'Darwin':  # macOSのみ
                            os.environ.setdefault('KMP_BLOCKTIME', '0')
                            os.environ.setdefault('KMP_SETTINGS', '0')
                            os.environ.setdefault('KMP_AFFINITY', 'disabled')
                        # torchの設定
                        try:
                            import torch
                            torch.set_num_threads(1)
                            torch.set_num_interop_threads(1)
                            torch.jit.set_fusion_strategy([])
                        except Exception:
                            pass
                        platform_name = "Intel Mac" if is_intel_mac else ("Windows x86_64" if is_windows_x86_64 else "Linux x86_64")
                        logger.info(f"{platform_name}検出: 文字起こし実行時にスレッド数を1に制限")
                    elif is_arm64:
                        # ARM64アーキテクチャでは適度な並列化を許可
                        cpu_count = multiprocessing.cpu_count()
                        optimal_threads = max(1, min(cpu_count // 2, 4))
                        os.environ.setdefault('OMP_NUM_THREADS', str(optimal_threads))
                        os.environ.setdefault('MKL_NUM_THREADS', str(optimal_threads))
                    else:
                        # その他のプラットフォーム
                        cpu_count = multiprocessing.cpu_count()
                        optimal_threads = max(1, min(cpu_count // 2, 4))
                        os.environ.setdefault('OMP_NUM_THREADS', str(optimal_threads))
                        os.environ.setdefault('MKL_NUM_THREADS', str(optimal_threads))
                    
                    return transcriber.transcribe(audio_file_path=video_path)
                except Exception as e:
                    logger.error(f"文字起こし実行エラー: {e}", exc_info=True)
                    raise
            
            # タイムアウト付きで実行
            # x86_64アーキテクチャではタイムアウトを延長（処理に時間がかかる可能性があるため）
            # Intel Macでは特に長めのタイムアウトを設定（セグメンテーションフォルト対策）
            import platform
            system = platform.system()
            machine = platform.machine()
            is_intel_mac = system == 'Darwin' and machine == 'x86_64'
            is_windows_x86_64 = system == 'Windows' and machine in ['AMD64', 'x86_64']
            is_linux_x86_64 = system == 'Linux' and machine == 'x86_64'
            needs_extended_timeout = is_intel_mac or is_windows_x86_64 or is_linux_x86_64
            timeout = 1200.0 if is_intel_mac else (900.0 if needs_extended_timeout else 600.0)  # Intel Mac: 20分、その他x86_64: 15分、その他: 10分
            
            transcription = await asyncio.wait_for(
                loop.run_in_executor(None, transcribe_video),
                timeout=timeout
            )
            
        except asyncio.TimeoutError:
            logger.error("文字起こしがタイムアウトしました（10分以内に完了しませんでした）")
            gc.collect()
            raise ClipsAIError(
                ClipsAIErrorType.TRANSCRIPTION_ERROR,
                "文字起こしがタイムアウトしました。動画が大きすぎる可能性があります。",
                {"video_path": video_path}
            )
        except MemoryError as e:
            logger.error(f"メモリ不足エラー: {e}", exc_info=True)
            # メモリをクリーンアップ
            gc.collect()
            raise ClipsAIError(
                ClipsAIErrorType.TRANSCRIPTION_ERROR,
                f"メモリ不足により文字起こしに失敗しました。動画が大きすぎる可能性があります。",
                {"video_path": video_path, "original_error": str(e)}
            )
        except Exception as e:
            logger.error(f"文字起こしエラー: {e}", exc_info=True)
            # メモリをクリーンアップ
            gc.collect()
            raise ClipsAIError(
                ClipsAIErrorType.TRANSCRIPTION_ERROR,
                f"文字起こしに失敗しました: {str(e)}",
                {"video_path": video_path, "original_error": str(e)}
            )
        # Transcriptionオブジェクトからセンテンス情報を取得
        sentence_count = len(transcription.get_sentence_info()) if hasattr(transcription, 'get_sentence_info') else 0
        logger.info(f"文字起こし完了: {sentence_count}センテンス")
        
        if progress_callback:
            await progress_callback({"percent": 60, "message": f"文字起こし完了: {sentence_count}センテンス"})
        
        # 2. クリップ検出（ClipFinderの初期化時にmin/max_durationを設定）
        logger.info("クリップを検出中...")
        if progress_callback:
            await progress_callback({"percent": 65, "message": "クリップを検出中..."})
        
        # ClipFinderを初期化時にmin/max_durationを設定
        clipfinder = ClipFinder(
            min_clip_duration=int(min_clip_duration),
            max_clip_duration=int(max_clip_duration)
        )
        try:
            clips = await loop.run_in_executor(
                None,
                lambda: clipfinder.find_clips(transcription=transcription)
            )
        except Exception as e:
            logger.error(f"クリップ検出エラー: {e}", exc_info=True)
            raise ClipsAIError(
                ClipsAIErrorType.CLIP_DETECTION_ERROR,
                f"クリップ検出に失敗しました: {str(e)}",
                {"original_error": str(e)}
            )
        logger.info(f"クリップ検出完了: {len(clips)}クリップ")
        
        if progress_callback:
            await progress_callback({"percent": 85, "message": f"クリップ検出完了: {len(clips)}クリップ"})
        
        # 3. クリップ情報を整形
        clip_list = []
        for i, clip in enumerate(clips):
            start_time = clip.start_time
            end_time = clip.end_time
            duration = end_time - start_time
            
            # クリップ内のテキストを取得（Transcriptionオブジェクトから）
            clip_text = ""
            try:
                # get_sentence_infoメソッドを使用してクリップ範囲のセンテンスを取得
                sentence_info = transcription.get_sentence_info(
                    start_time=start_time,
                    end_time=end_time
                )
                # センテンス情報からテキストを結合
                clip_text = " ".join([s.get("sentence", "") for s in sentence_info])
            except Exception as e:
                logger.warning(f"クリップ{i+1}のテキスト取得エラー: {e}")
                # フォールバック: 全文から範囲を抽出
                try:
                    clip_text = transcription.text
                except:
                    clip_text = ""
            
            clip_list.append({
                "id": i + 1,
                "start_time": start_time,
                "end_time": end_time,
                "duration": duration,
                "text": clip_text.strip()
            })
        
        logger.info(f"フィルタリング後: {len(clip_list)}クリップ")
        
        # 4. 文字起こし結果をTranscriptionSegment形式に変換
        transcription_segments = []
        try:
            sentence_info = transcription.get_sentence_info()
            for sentence in sentence_info:
                transcription_segments.append({
                    "text": sentence.get("sentence", ""),
                    "start": sentence.get("start", 0.0),
                    "end": sentence.get("end", 0.0)
                })
            logger.info(f"文字起こし結果を変換: {len(transcription_segments)}セグメント")
        except Exception as e:
            logger.warning(f"文字起こし結果の変換エラー: {e}")
            # フォールバック: 全文を1つのセグメントとして返す
            try:
                if hasattr(transcription, 'text') and transcription.text:
                    transcription_segments.append({
                        "text": transcription.text,
                        "start": 0.0,
                        "end": 0.0
                    })
            except:
                pass
        
        if progress_callback:
            await progress_callback({"percent": 100, "message": f"完了: {len(clip_list)}クリップを検出しました"})
        
        # メモリをクリーンアップ（セグメンテーションフォルト対策）
        gc.collect()
        
        return {
            "clips": clip_list,
            "transcription": transcription_segments
        }
    
    async def create_clip(
        self,
        video_path: str,
        start_time: float,
        end_time: float,
        output_path: str,
        aspect_ratio: Optional[Tuple[int, int]] = None
    ) -> str:
        """
        MoviePyを使用してクリップを作成
        
        Args:
            video_path: 元の動画ファイルのパス
            start_time: 開始時間（秒）
            end_time: 終了時間（秒）
            output_path: 出力ファイルのパス
            aspect_ratio: アスペクト比 (width, height) 例: (9, 16) で縦動画
        
        Returns:
            出力ファイルのパス
        """
        if not os.path.exists(video_path):
            raise ClipsAIError(
                ClipsAIErrorType.FILE_NOT_FOUND,
                f"動画ファイルが見つかりません: {video_path}",
                {"video_path": video_path}
            )
        
        # 出力ディレクトリを作成
        output_dir = os.path.dirname(output_path)
        if output_dir:
            try:
                os.makedirs(output_dir, exist_ok=True)
            except PermissionError as e:
                raise ClipsAIError(
                    ClipsAIErrorType.PERMISSION_ERROR,
                    f"出力ディレクトリの作成に失敗しました: {output_dir}",
                    {"output_dir": output_dir, "original_error": str(e)}
                )
        
        logger.info(f"クリップ作成中: {start_time:.1f}秒 ～ {end_time:.1f}秒 → {output_path}")
        
        # 非同期で実行
        loop = asyncio.get_event_loop()
        
        def process_clip():
            video = None
            clip = None
            try:
                # MoviePyで動画を読み込み
                video = VideoFileClip(video_path)
                
                # クリップを切り抜き
                clip = video.subclip(start_time, end_time)
                
                # アスペクト比を変更（指定されている場合）
                if aspect_ratio:
                    target_width, target_height = aspect_ratio
                    # クロップしてアスペクト比を変更
                    clip = clip.crop(
                        x_center=clip.w / 2,
                        y_center=clip.h / 2,
                        width=min(clip.w, clip.h * target_width / target_height),
                        height=min(clip.h, clip.w * target_height / target_width)
                    )
                    # リサイズ
                    clip = clip.resize((target_width, target_height))
                
                # 出力（H.264/AAC形式）
                clip.write_videofile(
                    output_path,
                    codec='libx264',
                    audio_codec='aac',
                    preset='fast',  # エンコード速度を優先（mediumより高速）
                    bitrate=None,  # CRFを使用
                    audio_bitrate='128k',
                    fps=video.fps,
                    logger=None,  # ログを抑制
                    threads=multiprocessing.cpu_count()  # マルチスレッドでエンコード
                )
            except Exception as e:
                logger.error(f"動画処理エラー: {e}", exc_info=True)
                raise ClipsAIError(
                    ClipsAIErrorType.VIDEO_PROCESSING_ERROR,
                    f"動画処理に失敗しました: {str(e)}",
                    {"video_path": video_path, "output_path": output_path, "original_error": str(e)}
                )
            finally:
                # リソースを解放
                if clip:
                    try:
                        clip.close()
                    except:
                        pass
                if video:
                    try:
                        video.close()
                    except:
                        pass
                # ガベージコレクションを実行してメモリを解放
                gc.collect()
        
        try:
            await loop.run_in_executor(None, process_clip)
        except ClipsAIError:
            raise
        except Exception as e:
            logger.error(f"クリップ作成エラー: {e}", exc_info=True)
            raise ClipsAIError(
                ClipsAIErrorType.VIDEO_PROCESSING_ERROR,
                f"クリップ作成に失敗しました: {str(e)}",
                {"video_path": video_path, "output_path": output_path, "original_error": str(e)}
            )
        
        logger.info(f"クリップ作成完了: {output_path}")
        return output_path
    
    async def batch_create_clips(
        self,
        video_path: str,
        clips: List[Dict[str, Any]],
        output_dir: str,
        aspect_ratio: Optional[Tuple[int, int]] = None,
        filename_template: str = "clip_{id:03d}_{start:.1f}s-{end:.1f}s.mp4",
        progress_callback: Optional[Callable[[Dict[str, Any]], Any]] = None
    ) -> List[str]:
        """
        複数のクリップを一括で作成
        
        Args:
            video_path: 元の動画ファイルのパス
            clips: クリップ情報のリスト
            output_dir: 出力ディレクトリ
            aspect_ratio: アスペクト比 (width, height)
            filename_template: ファイル名テンプレート（{id}, {start}, {end}が使用可能）
        
        Returns:
            作成されたファイルのパスのリスト
        """
        if not os.path.exists(video_path):
            raise ClipsAIError(
                ClipsAIErrorType.FILE_NOT_FOUND,
                f"動画ファイルが見つかりません: {video_path}",
                {"video_path": video_path}
            )
        
        # 出力ディレクトリを作成
        try:
            os.makedirs(output_dir, exist_ok=True)
        except PermissionError as e:
            raise ClipsAIError(
                ClipsAIErrorType.PERMISSION_ERROR,
                f"出力ディレクトリの作成に失敗しました: {output_dir}",
                {"output_dir": output_dir, "original_error": str(e)}
            )
        
        logger.info(f"バッチクリップ作成を開始: {len(clips)}クリップ")
        
        if progress_callback:
            await progress_callback({
                "percent": 0,
                "message": f"バッチエクスポートを開始: {len(clips)}クリップ",
                "completed": 0,
                "total": len(clips),
                "current": ""
            })
        
        # 並列処理数の決定（CPUコア数に応じて最適化）
        # MoviePyはメモリを多く使用するため、CPUコア数に応じて調整
        cpu_count = multiprocessing.cpu_count()
        # CPUコア数が多い場合はより多くの並列処理を許可（最大8つ）
        if cpu_count >= 8:
            max_workers = min(cpu_count // 2, 8)
        elif cpu_count >= 4:
            max_workers = min(cpu_count - 1, 6)
        else:
            max_workers = max(1, cpu_count - 1)
        logger.info(f"並列処理数: {max_workers} (CPUコア数: {cpu_count})")
        
        # 各クリップを並列処理
        semaphore = asyncio.Semaphore(max_workers)
        output_paths = []
        completed_count = 0
        
        async def create_single_clip(clip_info: Dict[str, Any], index: int):
            nonlocal completed_count
            async with semaphore:
                try:
                    clip_id = clip_info.get('id', index + 1)
                    start_time = clip_info['start_time']
                    end_time = clip_info['end_time']
                    
                    # ファイル名を生成
                    filename = filename_template.format(
                        id=clip_id,
                        start=start_time,
                        end=end_time
                    )
                    output_path = os.path.join(output_dir, filename)
                    
                    # 進捗通知（開始）
                    if progress_callback:
                        await progress_callback({
                            "percent": int((index / len(clips)) * 100),
                            "message": f"クリップ {clip_id}/{len(clips)} を作成中...",
                            "completed": completed_count,
                            "total": len(clips),
                            "current": filename
                        })
                    
                    # クリップを作成
                    result_path = await self.create_clip(
                        video_path,
                        start_time,
                        end_time,
                        output_path,
                        aspect_ratio
                    )
                    
                    output_paths.append(result_path)
                    completed_count += 1
                    logger.info(f"クリップ {clip_id}/{len(clips)} 作成完了: {result_path}")
                    
                    # 定期的にガベージコレクションを実行（メモリ使用量を抑制）
                    # 並列処理数が多い場合は頻度を下げる（パフォーマンス向上）
                    gc_interval = max(3, 10 // max_workers)
                    if completed_count % gc_interval == 0:
                        gc.collect()
                    
                    # 進捗通知（完了）
                    if progress_callback:
                        await progress_callback({
                            "percent": int((completed_count / len(clips)) * 100),
                            "message": f"クリップ {clip_id}/{len(clips)} 作成完了",
                            "completed": completed_count,
                            "total": len(clips),
                            "current": filename
                        })
                    
                except ClipsAIError:
                    # ClipsAIErrorはそのまま再発生
                    completed_count += 1
                    if progress_callback:
                        await progress_callback({
                            "percent": int((completed_count / len(clips)) * 100),
                            "message": f"クリップ {index+1} の作成に失敗",
                            "completed": completed_count,
                            "total": len(clips),
                            "current": "エラー"
                        })
                    raise
                except Exception as e:
                    logger.error(f"クリップ作成エラー (clip {index+1}): {e}", exc_info=True)
                    completed_count += 1
                    if progress_callback:
                        await progress_callback({
                            "percent": int((completed_count / len(clips)) * 100),
                            "message": f"クリップ {index+1} の作成に失敗: {str(e)}",
                            "completed": completed_count,
                            "total": len(clips),
                            "current": f"エラー: {str(e)}"
                        })
                    # エラーをClipsAIErrorに変換
                    raise ClipsAIError(
                        ClipsAIErrorType.VIDEO_PROCESSING_ERROR,
                        f"クリップ {index+1} の作成に失敗しました: {str(e)}",
                        {"clip_index": index + 1, "clip_info": clip_info, "original_error": str(e)}
                    )
        
        # すべてのクリップを並列処理
        tasks = [
            create_single_clip(clip, i)
            for i, clip in enumerate(clips)
        ]
        
        # エラーを収集して処理
        results = await asyncio.gather(*tasks, return_exceptions=True)
        
        # エラーをログに記録
        error_count = 0
        for i, result in enumerate(results):
            if isinstance(result, Exception):
                error_count += 1
                logger.error(f"クリップ {i+1} の処理でエラーが発生しました: {result}")
        
        if error_count > 0:
            logger.warning(f"バッチクリップ作成で {error_count} 個のエラーが発生しました")
        
        logger.info(f"バッチクリップ作成完了: {len(output_paths)}/{len(clips)}ファイル (エラー: {error_count})")
        
        if progress_callback:
            await progress_callback({
                "percent": 100,
                "message": f"バッチエクスポート完了: {len(output_paths)}/{len(clips)}クリップ",
                "completed": len(output_paths),
                "total": len(clips),
                "current": "完了"
            })
        
        return output_paths

# グローバルインスタンス
_clipsai_service: Optional[ClipsAIService] = None

def get_clipsai_service() -> ClipsAIService:
    """ClipsAIServiceのシングルトンインスタンスを取得"""
    global _clipsai_service
    if _clipsai_service is None:
        try:
            _clipsai_service = ClipsAIService()
        except (ImportError, RuntimeError) as e:
            logger.error(f"ClipsAIServiceの作成に失敗: {e}")
            raise
    return _clipsai_service

