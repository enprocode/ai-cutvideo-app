# AI切り抜き動画アプリ

Whisperによる文字起こしとGemini APIによるシーン検出を活用した、効率的な切り抜き動画作成デスクトップアプリケーション。

## 特徴

- **自動文字起こし**: Whisperによる高精度な文字起こし
- **AIシーン検出**: Gemini APIによる面白いシーンの自動検出
- **量産対応**: 複数の切り抜きを一括処理
- **テキストオーバーレイ**: カスタマイズ可能な字幕・テロップ機能
- **長い動画対応**: 2時間以上の動画にも対応（チャンク分割処理）
- **クロスプラットフォーム**: macOSとWindowsに対応

## 必要な環境

- Node.js 18以上
- Python 3.10以上（推奨: **Python 3.12**）
- FFmpeg（システムにインストール済み）
- Gemini APIキー

## セットアップ

1. リポジトリをクローン
```bash
git clone <repository-url>
cd ai-cutvideo-app
```

2. Node.js依存関係をインストール
```bash
npm install
```

3. Python依存関係をインストール

**macOSの場合（Python 3.12推奨）**:
```bash
# 方法1: インストールスクリプトを使用（推奨、Python 3.12を使用）
./install-python.sh

# 方法2: 手動でインストール（Python 3.12を使用）
pip3.12 install torch torchvision
pip3.12 install -r requirements.txt

# 方法3: その他のPythonバージョンを使用する場合
pip3 install torch torchvision
pip install -r requirements.txt
```

**Linux/Windowsの場合**:
```bash
# 方法1: インストールスクリプトを使用（CPU版）
./install-python.sh cpu

# 方法2: 手動でインストール（CPU版）
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
```

**注意**: 
- インストールに時間がかかる場合があります（特に`torch`と`openai-whisper`）
- GPU版が必要な場合は、[INSTALL_PYTHON.md](doc/INSTALL_PYTHON.md)を参照してください
- 詳細は[INSTALL_PYTHON.md](doc/INSTALL_PYTHON.md)を参照してください

**注意（Clips AI機能使用時）**:
- Clips AI機能を使用する場合、追加のシステム依存関係が必要です：
  - **libmagic**: `brew install libmagic` (macOS) または `apt-get install libmagic1` (Linux)
- `whisperx`は別途インストールが必要です（`pip install git+https://github.com/m-bain/whisperx.git`）
- `whisperx`はNumPy 2.xとtorch 2.8.0を要求しますが、現在のtorch 2.2.2でも動作する可能性があります
- 問題が発生した場合は、whisperxの古いバージョンを使用するか、torchをアップグレードしてください

4. 環境変数を設定（オプション）
`.env`ファイルを作成し、以下を設定：
```
GEMINI_API_KEY=your_gemini_api_key_here
```

**注意**: Gemini APIキーはアプリ内の設定画面からも登録できます。

5. 開発モードで起動
```bash
npm run dev
```

Pythonサーバーは自動的に起動します。
手動で起動する場合：
```bash
npm run dev:python
```

## ビルド

### 開発ビルド
```bash
npm run build
```

### プラットフォーム別ビルド
```bash
# macOS
npm run build:mac

# Windows
npm run build:win

# 両方
npm run build:all
```

## 使い方

詳細な使い方は[ユーザーガイド](doc/user-guide.md)を参照してください。

### 基本的な流れ

1. 動画を読み込む（ローカルファイルまたはYouTube URL）
2. 文字起こしを実行
3. AIシーン検出で自動的に切り抜き候補を追加、または手動で範囲を選択
4. テキストオーバーレイを設定（オプション）
5. エクスポート

## ドキュメント

- [設計仕様書](doc/design-spec.md)
- [API仕様書](doc/api-spec.md)
- [ユーザーガイド](doc/user-guide.md)
- [起動確認チェックリスト](doc/STARTUP_CHECK.md)
- [Python環境セットアップ](doc/INSTALL_PYTHON.md)

## 技術スタック

- **フレームワーク**: Electron 28.x
- **フロントエンド**: React 18 + TypeScript + Vite
- **バックエンド**: Python 3.8+ (FastAPI)
  - **YouTube**: yt-dlp
  - **文字起こし**: openai-whisper / faster-whisper
  - **動画処理**: FFmpeg (Python経由)
- **AI分析**: Google Gemini API
- **文字起こし**: @xenova/transformers (Whisper)
- **動画処理**: fluent-ffmpeg
- **AI分析**: Google Gemini API
- **YouTube**: ytdl-core

## ライセンス

MIT
