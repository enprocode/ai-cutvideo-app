"""
Clips AIとMoviePyを使用した自動切り抜き動画生成サービス
"""
import os
import logging
from typing import List, Dict, Any, Optional, Tuple
from pathlib import Path
import asyncio
from moviepy.editor import VideoFileClip  # type: ignore
from clipsai import ClipFinder, Transcriber  # type: ignore

logger = logging.getLogger(__name__)

class ClipsAIService:
    """Clips AIを使用した自動クリップ検出と動画切り抜きサービス"""
    
    def __init__(self):
        self.transcriber = Transcriber()
        self.clipfinder = ClipFinder()
    
    async def find_clips(
        self,
        video_path: str,
        min_clip_duration: float = 5.0,
        max_clip_duration: float = 60.0
    ) -> List[Dict[str, Any]]:
        """
        動画から自動的にクリップを検出
        
        Args:
            video_path: 動画ファイルのパス
            min_clip_duration: 最小クリップ長（秒）
            max_clip_duration: 最大クリップ長（秒）
        
        Returns:
            クリップ情報のリスト [{"start_time": float, "end_time": float, "text": str}, ...]
        """
        if not os.path.exists(video_path):
            raise FileNotFoundError(f"動画ファイルが見つかりません: {video_path}")
        
        logger.info(f"Clips AIでクリップ検出を開始: {video_path}")
        
        # 非同期で実行（重い処理のため）
        loop = asyncio.get_event_loop()
        
        # 1. 文字起こし
        logger.info("文字起こしを実行中...")
        transcription = await loop.run_in_executor(
            None,
            lambda: self.transcriber.transcribe(audio_file_path=video_path)
        )
        logger.info(f"文字起こし完了: {len(transcription.get('segments', []))}セグメント")
        
        # 2. クリップ検出
        logger.info("クリップを検出中...")
        clips = await loop.run_in_executor(
            None,
            lambda: self.clipfinder.find_clips(transcription=transcription)
        )
        logger.info(f"クリップ検出完了: {len(clips)}クリップ")
        
        # 3. クリップ情報を整形
        clip_list = []
        for i, clip in enumerate(clips):
            start_time = clip.start_time
            end_time = clip.end_time
            duration = end_time - start_time
            
            # 長さフィルタリング
            if duration < min_clip_duration or duration > max_clip_duration:
                logger.debug(f"クリップ{i+1}をスキップ（長さ: {duration:.1f}秒）")
                continue
            
            # クリップ内のテキストを取得
            clip_text = ""
            segments = transcription.get('segments', [])
            if isinstance(segments, list):
                for segment in segments:
                    # Clips AIのtranscription形式に合わせる
                    seg_start = segment.get('start', segment.get('start_time', 0))
                    seg_end = segment.get('end', segment.get('end_time', 0))
                    if seg_start >= start_time and seg_end <= end_time:
                        clip_text += segment.get('text', '') + " "
            
            clip_list.append({
                "id": i + 1,
                "start_time": start_time,
                "end_time": end_time,
                "duration": duration,
                "text": clip_text.strip()
            })
        
        logger.info(f"フィルタリング後: {len(clip_list)}クリップ")
        return clip_list
    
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
            raise FileNotFoundError(f"動画ファイルが見つかりません: {video_path}")
        
        # 出力ディレクトリを作成
        output_dir = os.path.dirname(output_path)
        if output_dir and not os.path.exists(output_dir):
            os.makedirs(output_dir, exist_ok=True)
        
        logger.info(f"クリップ作成中: {start_time:.1f}秒 ～ {end_time:.1f}秒 → {output_path}")
        
        # 非同期で実行
        loop = asyncio.get_event_loop()
        
        def process_clip():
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
                preset='medium',
                bitrate=None,  # CRFを使用
                audio_bitrate='128k',
                fps=video.fps,
                logger=None  # ログを抑制
            )
            
            # リソースを解放
            clip.close()
            video.close()
        
        await loop.run_in_executor(None, process_clip)
        
        logger.info(f"クリップ作成完了: {output_path}")
        return output_path
    
    async def batch_create_clips(
        self,
        video_path: str,
        clips: List[Dict[str, Any]],
        output_dir: str,
        aspect_ratio: Optional[Tuple[int, int]] = None,
        filename_template: str = "clip_{id:03d}_{start:.1f}s-{end:.1f}s.mp4"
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
            raise FileNotFoundError(f"動画ファイルが見つかりません: {video_path}")
        
        # 出力ディレクトリを作成
        os.makedirs(output_dir, exist_ok=True)
        
        logger.info(f"バッチクリップ作成を開始: {len(clips)}クリップ")
        
        # 各クリップを並列処理（最大3つまで同時実行）
        semaphore = asyncio.Semaphore(3)
        output_paths = []
        
        async def create_single_clip(clip_info: Dict[str, Any], index: int):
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
                    
                    # クリップを作成
                    result_path = await self.create_clip(
                        video_path,
                        start_time,
                        end_time,
                        output_path,
                        aspect_ratio
                    )
                    
                    output_paths.append(result_path)
                    logger.info(f"クリップ {clip_id}/{len(clips)} 作成完了: {result_path}")
                    
                except Exception as e:
                    logger.error(f"クリップ作成エラー (clip {index+1}): {e}")
                    raise
        
        # すべてのクリップを並列処理
        tasks = [
            create_single_clip(clip, i)
            for i, clip in enumerate(clips)
        ]
        await asyncio.gather(*tasks)
        
        logger.info(f"バッチクリップ作成完了: {len(output_paths)}ファイル")
        return output_paths

# グローバルインスタンス
_clipsai_service: Optional[ClipsAIService] = None

def get_clipsai_service() -> ClipsAIService:
    """ClipsAIServiceのシングルトンインスタンスを取得"""
    global _clipsai_service
    if _clipsai_service is None:
        _clipsai_service = ClipsAIService()
    return _clipsai_service

