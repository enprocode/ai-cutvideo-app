"""
Gemini APIサービス
公式ドキュメント: https://ai.google.dev/gemini-api/docs?hl=ja
"""
import os
import json
import re
import logging
from typing import List, Dict, Optional, Any
from datetime import datetime, timedelta
from collections import deque

try:
    import google.generativeai as genai
except ImportError:
    genai = None
    logging.warning("google-generativeaiパッケージが見つかりません。REST APIを使用します。")

logger = logging.getLogger(__name__)

# レート制限管理
# 公式ドキュメント: https://ai.google.dev/gemini-api/docs/rate-limits?hl=ja
# レート制限は3つのディメンションで測定される:
# - RPM (Requests Per Minute): 1分あたりのリクエスト数
# - TPM (Tokens Per Minute): 1分あたりの入力トークン数
# - RPD (Requests Per Day): 1日あたりのリクエスト数
class RateLimiter:
    """Gemini APIのレート制限を管理
    
    公式ドキュメントに基づくレート制限:
    - 無料枠の制限はモデルによって異なる
    - Gemini 2.5 Flashの場合、一般的な無料枠の制限:
      * RPM: 15-60 (モデルによって異なる)
      * TPM: 32,000-1,000,000 (モデルによって異なる)
      * RPD: 1,500 (一般的な無料枠)
    
    注意: 実際の制限はプロジェクトのティア（Free, Tier 1, Tier 2, Tier 3）によって異なります。
    詳細は https://ai.google.dev/gemini-api/docs/rate-limits?hl=ja を参照してください。
    """
    def __init__(self):
        # 無料枠の制限（保守的な値）
        # 実際の制限はプロジェクトのティアによって異なるため、より厳しい値に設定
        self.MAX_RPM = 15  # 1分あたりのリクエスト数（保守的な値）
        self.MAX_TPM = 32000  # 1分あたりのトークン数（無料枠の最小値）
        self.MAX_RPD = 1500  # 1日あたりのリクエスト数
        
        self.minute_window: deque = deque()  # RPM用
        self.day_window: deque = deque()  # RPD用
        self.token_window: deque = deque()  # TPM用（(timestamp, tokens)のタプル）
        self.last_minute_reset = datetime.now()
        self.last_day_reset = datetime.now()
    
    def can_make_request(self, estimated_tokens: int = 0) -> Dict[str, Any]:
        """リクエストが可能かチェック
        
        Args:
            estimated_tokens: 推定トークン数（TPM制限チェック用）
        
        Returns:
            リクエストが可能かどうかと、不可能な場合の理由
        """
        now = datetime.now()
        
        # 1分のウィンドウをリセット（RPM用）
        if (now - self.last_minute_reset).total_seconds() > 60:
            cutoff = now - timedelta(seconds=60)
            while self.minute_window and self.minute_window[0] < cutoff:
                self.minute_window.popleft()
            # TPM用のウィンドウもリセット
            while self.token_window and self.token_window[0][0] < cutoff:
                self.token_window.popleft()
            self.last_minute_reset = now
        
        # 1日のウィンドウをリセット（RPD用）
        if (now - self.last_day_reset).total_seconds() > 86400:
            self.day_window.clear()
            self.last_day_reset = now
        
        # RPM制限チェック（1分あたりのリクエスト数）
        if len(self.minute_window) >= self.MAX_RPM:
            oldest_request = self.minute_window[0]
            wait_seconds = 60 - (now - oldest_request).total_seconds()
            return {
                "allowed": False,
                "reason": f"1分あたりのリクエスト制限に達しました（{self.MAX_RPM}リクエスト/分）。{int(wait_seconds)}秒後に再試行してください。",
                "wait_time": wait_seconds,
                "limit_type": "RPM"
            }
        
        # TPM制限チェック（1分あたりのトークン数）
        current_tpm = sum(tokens for _, tokens in self.token_window)
        if current_tpm + estimated_tokens > self.MAX_TPM:
            # 最も古いトークンエントリを削除して再チェック
            while self.token_window and current_tpm + estimated_tokens > self.MAX_TPM:
                if not self.token_window:
                    break
                removed_tokens = self.token_window[0][1]
                self.token_window.popleft()
                current_tpm -= removed_tokens
            
            if current_tpm + estimated_tokens > self.MAX_TPM:
                return {
                    "allowed": False,
                    "reason": f"1分あたりのトークン制限に達しました（{self.MAX_TPM}トークン/分）。しばらく待ってから再試行してください。",
                    "limit_type": "TPM"
                }
        
        # RPD制限チェック（1日あたりのリクエスト数）
        if len(self.day_window) >= self.MAX_RPD:
            return {
                "allowed": False,
                "reason": f"1日あたりのリクエスト制限に達しました（{self.MAX_RPD}リクエスト/日）。24時間後に再試行してください。",
                "limit_type": "RPD"
            }
        
        return {"allowed": True}
    
    def record_request(self, tokens: int = 0):
        """リクエストを記録
        
        Args:
            tokens: 使用したトークン数（TPM制限管理用）
        """
        now = datetime.now()
        self.minute_window.append(now)
        self.day_window.append(now)
        if tokens > 0:
            self.token_window.append((now, tokens))
    
    def get_stats(self) -> Dict[str, Any]:
        """統計情報を取得"""
        current_tpm = sum(tokens for _, tokens in self.token_window)
        return {
            "requests_this_minute": len(self.minute_window),
            "requests_today": len(self.day_window),
            "tokens_this_minute": current_tpm,
            "max_rpm": self.MAX_RPM,
            "max_tpm": self.MAX_TPM,
            "max_rpd": self.MAX_RPD,
            "remaining_today": self.MAX_RPD - len(self.day_window),
            "remaining_tpm": max(0, self.MAX_TPM - current_tpm)
        }

# グローバルレート制限管理
rate_limiter = RateLimiter()

def get_api_key() -> Optional[str]:
    """APIキーを取得（環境変数から）"""
    return os.getenv("GEMINI_API_KEY")

def analyze_video_with_gemini(
    transcription: List[Dict[str, Any]],
    api_key: str,
    video_description: Optional[str] = None
) -> Dict[str, Any]:
    """
    動画の文字起こしデータをGemini APIで分析
    
    Args:
        transcription: 文字起こしセグメントのリスト [{"start": float, "end": float, "text": str}, ...]
        api_key: Gemini APIキー
        video_description: 動画の説明（オプション）
    
    Returns:
        {
            "summary": str,
            "highlights": [{"start": float, "end": float, "reason": str}, ...]
        }
    """
    if not api_key:
        raise ValueError("Gemini APIキーが設定されていません")
    
    # 文字起こしのトークン数を概算
    estimated_tokens = sum(len(seg.get("text", "")) / 4 for seg in transcription)
    
    # レート制限チェック（TPMも考慮）
    can_request = rate_limiter.can_make_request(int(estimated_tokens))
    if not can_request.get("allowed"):
        raise ValueError(can_request.get("reason", "レート制限に達しました"))
    
    try:
        # 長い文字起こしの場合は分割（TPM制限を考慮）
        # Gemini 2.5 Flashの無料枠TPM制限（32,000）を考慮して、余裕を持たせる
        MAX_TOKENS_PER_REQUEST = 28000  # 安全マージンを考慮
        chunks = split_transcription_for_api(transcription, MAX_TOKENS_PER_REQUEST)
        
        if len(chunks) == 1:
            # 1つのリクエストで処理可能
            return analyze_chunk(chunks[0], api_key, video_description)
        else:
            # 複数のチャンクに分割して処理
            results = []
            for chunk in chunks:
                result = analyze_chunk(chunk, api_key, video_description)
                results.append(result)
            
            # 結果をマージ
            return merge_analysis_results(results)
    
    except Exception as e:
        # APIエラーの場合、レート制限エラーかチェック
        error_str = str(e)
        if "429" in error_str or "quota" in error_str.lower():
            rate_limiter.record_request()  # エラーでもカウント
            raise ValueError("APIのレート制限に達しました。しばらく待ってから再試行してください。")
        logger.error(f"Gemini API error: {e}", exc_info=True)
        raise

def analyze_chunk(
    transcription: List[Dict[str, Any]],
    api_key: str,
    video_description: Optional[str] = None
) -> Dict[str, Any]:
    """1つのチャンクを分析"""
    transcription_text = "\n".join(
        [f"[{seg['start']:.2f}s-{seg['end']:.2f}s] {seg['text']}" for seg in transcription]
    )
    
    prompt = f"""
以下の動画の文字起こしデータを分析してください。

文字起こし:
{transcription_text}

{f'動画の説明: {video_description}' if video_description else ''}

以下の形式でJSONを返してください:
{{
  "summary": "動画の要約（100文字程度）",
  "highlights": [
    {{
      "start": 開始時間（秒）,
      "end": 終了時間（秒）,
      "reason": "このシーンが面白い理由"
    }}
  ]
}}

特に面白いシーンや重要なシーンを3-5個選んで、切り抜き候補として提案してください。
必ず有効なJSON形式で返してください。
"""
    
    # google-generativeaiパッケージが利用可能な場合
    if genai is not None:
        try:
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel('gemini-2.5-flash')
            
            response = model.generate_content(
                prompt,
                generation_config={
                    "temperature": 0.7,
                    "top_k": 40,
                    "top_p": 0.95,
                    "max_output_tokens": 2048,
                }
            )
            
            text = response.text
            
            # リクエストを記録（使用トークン数を概算）
            # 入力トークン数 + 出力トークン数の概算
            input_tokens = len(prompt) / 4
            output_tokens = len(text) / 4
            total_tokens = int(input_tokens + output_tokens)
            rate_limiter.record_request(total_tokens)
            
            # JSONを抽出
            json_match = re.search(r'\{[\s\S]*\}', text)
            if json_match:
                return json.loads(json_match.group(0))
            
            raise ValueError("Failed to extract JSON from Gemini response")
        
        except Exception as e:
            logger.error(f"Gemini API (SDK) error: {e}")
            # SDKでエラーが発生した場合、REST APIにフォールバック
            pass
    
    # REST APIを使用（フォールバックまたはSDKが利用できない場合）
    import requests
    
    api_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    
    response = requests.post(
        api_url,
        json={
            "contents": [
                {
                    "parts": [
                        {"text": prompt}
                    ]
                }
            ],
            "generationConfig": {
                "temperature": 0.7,
                "topK": 40,
                "topP": 0.95,
                "maxOutputTokens": 2048,
            }
        },
        timeout=300  # 5分のタイムアウト
    )
    
    if response.status_code != 200:
        error_data = response.json() if response.text else {}
        raise ValueError(f"Gemini API error: {response.status_code} {response.text}. {error_data}")
    
    data = response.json()
    
    # リクエストを記録（使用トークン数を概算）
    # レスポンスからトークン数を取得（可能な場合）
    usage_metadata = data.get("usageMetadata", {})
    total_tokens = usage_metadata.get("totalTokenCount", 0)
    
    # トークン数が取得できない場合は概算
    if total_tokens == 0:
        input_tokens = len(prompt) / 4
        output_tokens = len(text) / 4 if text else 0
        total_tokens = int(input_tokens + output_tokens)
    
    rate_limiter.record_request(total_tokens)
    
    # レスポンスからテキストを抽出
    text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text", "")
    if not text:
        raise ValueError("Gemini API response does not contain text")
    
    # JSONを抽出
    json_match = re.search(r'\{[\s\S]*\}', text)
    if json_match:
        return json.loads(json_match.group(0))
    
    raise ValueError("Failed to extract JSON from Gemini response")

def split_transcription_for_api(
    transcription: List[Dict[str, Any]],
    max_tokens: int
) -> List[List[Dict[str, Any]]]:
    """文字起こしをAPIのトークン制限に合わせて分割"""
    chunks: List[List[Dict[str, Any]]] = []
    current_chunk: List[Dict[str, Any]] = []
    current_tokens = 0
    
    for segment in transcription:
        # 概算トークン数（文字数 / 4）
        segment_tokens = len(segment.get("text", "")) / 4
        
        if current_tokens + segment_tokens > max_tokens and current_chunk:
            chunks.append(current_chunk)
            current_chunk = [segment]
            current_tokens = segment_tokens
        else:
            current_chunk.append(segment)
            current_tokens += segment_tokens
    
    if current_chunk:
        chunks.append(current_chunk)
    
    return chunks

def merge_analysis_results(
    results: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """複数の分析結果をマージ"""
    all_highlights = []
    summaries = []
    
    for result in results:
        all_highlights.extend(result.get("highlights", []))
        summaries.append(result.get("summary", ""))
    
    return {
        "highlights": all_highlights,
        "summary": " ".join(summaries)[:200]  # 要約を200文字に制限
    }

def get_rate_limit_stats() -> Dict[str, Any]:
    """レート制限の統計情報を取得"""
    return rate_limiter.get_stats()

