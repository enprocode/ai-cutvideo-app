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
    # google.genaiパッケージを使用（google.generativeaiの後継）
    import google.genai as genai
except ImportError:
    # フォールバック: 旧パッケージ（google.generativeai）を試す
    try:
        import warnings
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", category=FutureWarning, message=".*google.generativeai.*")
            import google.generativeai as genai
    except ImportError:
        genai = None
        logging.warning("google-genaiパッケージが見つかりません。REST APIを使用します。")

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
    - Gemini 2.5 Flash 無料枠の実際の制限値（公式ダッシュボードに基づく）:
      * RPM: 5リクエスト/分
      * TPM: 250,000トークン/分（250K）
      * RPD: 20リクエスト/日
    
    注意: 実際の制限はプロジェクトのティア（Free, Tier 1, Tier 2, Tier 3）によって異なります。
    詳細は https://ai.google.dev/gemini-api/docs/rate-limits?hl=ja を参照してください。
    """
    def __init__(self):
        # 無料枠の制限（公式ダッシュボードに基づく実際の値）
        # Gemini 2.5 Flash 無料枠の制限値
        # 参考: https://ai.google.dev/gemini-api/docs/rate-limits?hl=ja
        self.MAX_RPM = 5  # 1分あたりのリクエスト数（無料枠）
        self.MAX_TPM = 250000  # 1分あたりのトークン数（無料枠: 250K）
        self.MAX_RPD = 20  # 1日あたりのリクエスト数（無料枠）
        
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
        
        # 1分のウィンドウから古いエントリを削除（RPM用）
        # 60秒より古いリクエストを削除
        cutoff = now - timedelta(seconds=60)
        while self.minute_window and self.minute_window[0] < cutoff:
            self.minute_window.popleft()
        
        # TPM用のウィンドウからも古いエントリを削除
        while self.token_window and self.token_window[0][0] < cutoff:
            self.token_window.popleft()
        
        # 1日のウィンドウから古いエントリを削除（RPD用）
        day_cutoff = now - timedelta(days=1)
        while self.day_window and self.day_window[0] < day_cutoff:
            self.day_window.popleft()
        
        # RPM制限チェック（1分あたりのリクエスト数）
        # 現在のウィンドウ内のリクエスト数をチェック
        current_rpm = len(self.minute_window)
        if current_rpm >= self.MAX_RPM:
            # 最も古いリクエストが60秒以内であれば、待機時間を計算
            if self.minute_window:
                oldest_request = self.minute_window[0]
                wait_seconds = max(0, 60 - (now - oldest_request).total_seconds())
                return {
                    "allowed": False,
                    "reason": f"1分あたりのリクエスト制限に達しました（{self.MAX_RPM}リクエスト/分）。{int(wait_seconds)}秒後に再試行してください。",
                    "wait_time": wait_seconds,
                    "limit_type": "RPM"
                }
            else:
                return {
                    "allowed": False,
                    "reason": f"1分あたりのリクエスト制限に達しました（{self.MAX_RPM}リクエスト/分）。",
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
        now = datetime.now()
        
        # 古いエントリを削除してから統計を取得
        cutoff = now - timedelta(seconds=60)
        while self.minute_window and self.minute_window[0] < cutoff:
            self.minute_window.popleft()
        
        while self.token_window and self.token_window[0][0] < cutoff:
            self.token_window.popleft()
        
        day_cutoff = now - timedelta(days=1)
        while self.day_window and self.day_window[0] < day_cutoff:
            self.day_window.popleft()
        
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
        # Gemini 2.5 Flashの無料枠TPM制限（250,000）を考慮して、余裕を持たせる
        MAX_TOKENS_PER_REQUEST = 240000  # 安全マージンを考慮（250Kの約96%）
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
    
    # google.genaiパッケージが利用可能な場合
    if genai is not None:
        try:
            # google.genaiとgoogle.generativeaiの両方に対応
            # google.genaiの場合: genai.Client(api_key=api_key)
            # google.generativeaiの場合: genai.configure(api_key=api_key)
            if hasattr(genai, 'Client'):
                # google.genaiの新しいAPI
                client = genai.Client(api_key=api_key)
                model = client.models.generate_content(
                    model='gemini-2.5-flash',
                    contents=prompt,
                    config={
                        "temperature": 0.7,
                        "top_k": 40,
                        "top_p": 0.95,
                        "max_output_tokens": 2048,
                    }
                )
                text = model.text
            else:
                # google.generativeaiの旧API（フォールバック）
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

def summarize_subtitle(
    text: str,
    api_key: str,
    max_length: int = 50
) -> str:
    """
    字幕テキストをAIで要約・短縮
    
    Args:
        text: 元の字幕テキスト
        api_key: Gemini APIキー
        max_length: 最大文字数（日本語の場合）
    
    Returns:
        要約された字幕テキスト
    """
    if not api_key:
        raise ValueError("Gemini APIキーが設定されていません")
    
    # 既に短い場合はそのまま返す
    if len(text) <= max_length:
        return text
    
    # レート制限チェック
    estimated_tokens = len(text) / 4 + 100  # プロンプト分も考慮
    can_request = rate_limiter.can_make_request(int(estimated_tokens))
    if not can_request.get("allowed"):
        raise ValueError(can_request.get("reason", "レート制限に達しました"))
    
    prompt = f"""
以下の字幕テキストを、動画の字幕として表示するために要約してください。

元のテキスト:
{text}

要件:
- 最大{max_length}文字以内に収めてください（日本語の場合）
- 元の意味を保持してください
- 自然な日本語で要約してください
- 不要な修飾語や冗長な表現を削除してください
- 重要な情報は残してください

要約されたテキストのみを返してください（説明や補足は不要です）。
"""
    
    try:
        # google.genaiパッケージが利用可能な場合
        if genai is not None:
            try:
                # google.genaiとgoogle.generativeaiの両方に対応
                if hasattr(genai, 'Client'):
                    # google.genaiの新しいAPI
                    client = genai.Client(api_key=api_key)
                    model = client.models.generate_content(
                        model='gemini-2.5-flash',
                        contents=prompt,
                        config={
                            "temperature": 0.3,  # 要約なので低めの温度
                            "top_k": 40,
                            "top_p": 0.95,
                            "max_output_tokens": 256,
                        }
                    )
                    summarized_text = model.text.strip()
                else:
                    # google.generativeaiの旧API（フォールバック）
                    genai.configure(api_key=api_key)
                    model = genai.GenerativeModel('gemini-2.5-flash')
                    
                    response = model.generate_content(
                        prompt,
                        generation_config={
                            "temperature": 0.3,  # 要約なので低めの温度
                            "top_k": 40,
                            "top_p": 0.95,
                            "max_output_tokens": 256,
                        }
                    )
                    
                    summarized_text = response.text.strip()
                
                # リクエストを記録
                input_tokens = len(prompt) / 4
                output_tokens = len(summarized_text) / 4
                total_tokens = int(input_tokens + output_tokens)
                rate_limiter.record_request(total_tokens)
                
                # 最大文字数を超えている場合は切り詰め
                if len(summarized_text) > max_length:
                    summarized_text = summarized_text[:max_length - 3] + "..."
                
                return summarized_text
            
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
                    "temperature": 0.3,
                    "topK": 40,
                    "topP": 0.95,
                    "maxOutputTokens": 256,
                }
            },
            timeout=60  # 1分のタイムアウト
        )
        
        if response.status_code != 200:
            error_data = response.json() if response.text else {}
            raise ValueError(f"Gemini API error: {response.status_code} {response.text}. {error_data}")
        
        data = response.json()
        
        # リクエストを記録
        usage_metadata = data.get("usageMetadata", {})
        total_tokens = usage_metadata.get("totalTokenCount", 0)
        
        if total_tokens == 0:
            input_tokens = len(prompt) / 4
            output_tokens = 100  # 概算
            total_tokens = int(input_tokens + output_tokens)
        
        rate_limiter.record_request(total_tokens)
        
        # レスポンスからテキストを抽出
        summarized_text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
        if not summarized_text:
            raise ValueError("Gemini API response does not contain text")
        
        # 最大文字数を超えている場合は切り詰め
        if len(summarized_text) > max_length:
            summarized_text = summarized_text[:max_length - 3] + "..."
        
        return summarized_text
    
    except Exception as e:
        # APIエラーの場合、レート制限エラーかチェック
        error_str = str(e)
        if "429" in error_str or "quota" in error_str.lower():
            rate_limiter.record_request()  # エラーでもカウント
            raise ValueError("APIのレート制限に達しました。しばらく待ってから再試行してください。")
        logger.error(f"Gemini API error: {e}", exc_info=True)
        raise

def split_subtitle_text(
    text: str,
    api_key: str,
    max_length: int = 50
) -> List[str]:
    """
    字幕テキストを適切な長さに分割（元のテキストは保持）
    
    Args:
        text: 元の字幕テキスト
        api_key: Gemini APIキー
        max_length: 各字幕の最大文字数（日本語の場合）
    
    Returns:
        分割された字幕テキストのリスト
    """
    if not api_key:
        raise ValueError("Gemini APIキーが設定されていません")
    
    # 既に短い場合はそのまま返す
    if len(text) <= max_length:
        return [text]
    
    # レート制限チェック
    estimated_tokens = len(text) / 4 + 200  # プロンプト分も考慮
    can_request = rate_limiter.can_make_request(int(estimated_tokens))
    if not can_request.get("allowed"):
        raise ValueError(can_request.get("reason", "レート制限に達しました"))
    
    prompt = f"""
以下の字幕テキストを、動画の字幕として表示しやすいように適切な長さに分割してください。

元のテキスト:
{text}

要件:
- 各字幕は最大{max_length}文字以内にしてください（日本語の場合）
- 元のテキストの内容を一切変更・要約・省略しないでください
- 文の途中で切れないように、自然な区切り位置（句点、読点、接続詞の前後など）で分割してください
- 意味のまとまりを保持してください
- 分割された各字幕は、元のテキストの順序を保持してください

以下のJSON形式で返してください:
{{
  "segments": [
    "最初の字幕テキスト",
    "2番目の字幕テキスト",
    "3番目の字幕テキスト"
  ]
}}

説明や補足は不要です。JSONのみを返してください。
"""
    
    try:
        # google.genaiパッケージが利用可能な場合
        if genai is not None:
            try:
                # google.genaiとgoogle.generativeaiの両方に対応
                if hasattr(genai, 'Client'):
                    # google.genaiの新しいAPI
                    client = genai.Client(api_key=api_key)
                    model = client.models.generate_content(
                        model='gemini-2.5-flash',
                        contents=prompt,
                        config={
                            "temperature": 0.3,  # 一貫性を保つため低めの温度
                            "top_k": 40,
                            "top_p": 0.95,
                            "max_output_tokens": 1024,
                        }
                    )
                    result_text = model.text.strip()
                else:
                    # google.generativeaiの旧API（フォールバック）
                    genai.configure(api_key=api_key)
                    model = genai.GenerativeModel('gemini-2.5-flash')
                    
                    response = model.generate_content(
                        prompt,
                        generation_config={
                            "temperature": 0.3,  # 一貫性を保つため低めの温度
                            "top_k": 40,
                            "top_p": 0.95,
                            "max_output_tokens": 1024,
                        }
                    )
                    
                    result_text = response.text.strip()
                
                # リクエストを記録
                input_tokens = len(prompt) / 4
                output_tokens = len(result_text) / 4
                total_tokens = int(input_tokens + output_tokens)
                rate_limiter.record_request(total_tokens)
                
                # JSONを抽出
                json_match = re.search(r'\{[\s\S]*\}', result_text)
                if json_match:
                    result_json = json.loads(json_match.group(0))
                    segments = result_json.get("segments", [])
                    if segments:
                        return segments
                
                # JSONが取得できない場合は、元のテキストをそのまま返す
                logger.warning("字幕分割の結果が取得できませんでした。元のテキストをそのまま返します。")
                return [text]
            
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
                    "temperature": 0.3,
                    "topK": 40,
                    "topP": 0.95,
                    "maxOutputTokens": 1024,
                }
            },
            timeout=60  # 1分のタイムアウト
        )
        
        if response.status_code != 200:
            error_data = response.json() if response.text else {}
            raise ValueError(f"Gemini API error: {response.status_code} {response.text}. {error_data}")
        
        data = response.json()
        
        # リクエストを記録
        usage_metadata = data.get("usageMetadata", {})
        total_tokens = usage_metadata.get("totalTokenCount", 0)
        
        if total_tokens == 0:
            input_tokens = len(prompt) / 4
            output_tokens = 200  # 概算
            total_tokens = int(input_tokens + output_tokens)
        
        rate_limiter.record_request(total_tokens)
        
        # レスポンスからテキストを抽出
        result_text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
        if not result_text:
            raise ValueError("Gemini API response does not contain text")
        
        # JSONを抽出
        json_match = re.search(r'\{[\s\S]*\}', result_text)
        if json_match:
            result_json = json.loads(json_match.group(0))
            segments = result_json.get("segments", [])
            if segments:
                return segments
        
        # JSONが取得できない場合は、元のテキストをそのまま返す
        logger.warning("字幕分割の結果が取得できませんでした。元のテキストをそのまま返します。")
        return [text]
    
    except Exception as e:
        # APIエラーの場合、レート制限エラーかチェック
        error_str = str(e)
        if "429" in error_str or "quota" in error_str.lower():
            rate_limiter.record_request()  # エラーでもカウント
            raise ValueError("APIのレート制限に達しました。しばらく待ってから再試行してください。")
        logger.error(f"Gemini API error: {e}", exc_info=True)
        raise

def get_rate_limit_stats() -> Dict[str, Any]:
    """レート制限の統計情報を取得"""
    return rate_limiter.get_stats()

