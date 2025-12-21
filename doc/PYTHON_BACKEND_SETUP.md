# Pythonバックエンド

AI切り抜き動画アプリのPythonバックエンドサーバーです。

## セットアップ

### 1. Python環境の準備

Python 3.8以上が必要です。

```bash
python3 --version
```

### 2. 依存関係のインストール

```bash
pip install -r requirements.txt
```

または、仮想環境を使用する場合：

```bash
python3 -m venv venv
source venv/bin/activate  # macOS/Linux
# または
venv\Scripts\activate  # Windows

pip install -r requirements.txt
```

**注意**: `requirements.txt`はプロジェクトのルートディレクトリに配置されています。

### 3. サーバーの起動

```bash
python main.py
```

または

```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

サーバーは `http://127.0.0.1:8000` で起動します。

## APIエンドポイント

### ヘルスチェック
- `GET /health` - サーバーの状態確認

### YouTube
- `POST /api/youtube/download` - 動画をダウンロード
- `POST /api/youtube/info` - 動画情報を取得

### 文字起こし
- `POST /api/transcribe` - 音声ファイルを文字起こし
  - リクエストボディ: `{ "audio_path": "path/to/audio.wav", "language": "ja" }`
  - レスポンス: `{ "status": "success", "segments": [...] }`
- `GET /api/whisper/model-info` - Whisperモデル情報を取得

### 動画処理
- `POST /api/video/process` - 動画を切り抜き
- `POST /api/video/extract-audio` - 音声を抽出
- `POST /api/video/text-overlay` - テキストオーバーレイを追加

## 必要なシステムツール

- **FFmpeg**: 動画処理に必要
  - macOS: `brew install ffmpeg`
  - Windows: [FFmpeg公式サイト](https://ffmpeg.org/download.html)からダウンロード

## 注意事項

- **Whisperモデル**: 初回実行時に自動的にダウンロードされます
  - デフォルトモデル: `medium`（精度と速度のバランスが良い）
  - モデルサイズによっては数GBの容量が必要です
  - モデルサイズの選択:
    - `tiny`: 速いが日本語の誤認識が多い
    - `small`: 実用ラインギリギリ
    - `medium`: **推奨** - 精度と速度のバランスが良い
    - `large`: 精度最高だがCPUだと現実的に厳しい（GPU推奨）

- **処理時間**: 
  - CPU環境では長時間の音声ファイルの処理に時間がかかります
  - 数十分の音声を`medium`モデルで処理すると3〜4時間かかる場合があります
  - GPU環境があると大幅に高速化されます

- **言語指定**: 日本語の場合は`language="ja"`を明示的に指定することを推奨します（自動検出の誤判定を避けるため）

参考: [Whisperで音声文字起こしを試したら精度が想像以上に良かった話](https://qiita.com/YuukiYoshida/items/12e3e13a242b42e1293d)

