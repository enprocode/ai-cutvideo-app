# AI切り抜き動画アプリ

Whisperによる文字起こしとGemini APIによるシーン検出を活用した、効率的な切り抜き動画作成デスクトップアプリケーション。

## 特徴

- **自動文字起こし**: Whisperによる高精度な文字起こし
- **AIシーン検出**: Gemini APIによる面白いシーンの自動検出
- **Clips AI自動クリップ検出**: 文字起こしデータから自動的にクリップを検出（TextTilingアルゴリズム）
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

**Clips AI機能を使用する場合（オプション）**:

Clips AI機能は、文字起こしデータから自動的にクリップを検出する機能です。使用する場合は、以下の追加セットアップが必要です：

1. **システム依存関係のインストール**:
   ```bash
   # macOS
   brew install libmagic
   
   # Linux
   sudo apt-get install libmagic1
   ```

2. **whisperxのインストール**:
   ```bash
   source venv/bin/activate  # 仮想環境をアクティベート
   pip install git+https://github.com/m-bain/whisperx.git
   ```

3. **clipsaiのインストール確認**:
   ```bash
   # clipsaiは既にrequirements.txtに含まれていますが、
   # ローカルで開発モードでインストールされていることを確認
   pip list | grep clipsai
   ```

**注意**:
- `whisperx`はNumPy 2.xを要求しますが、既存のパッケージとの互換性を考慮して`numpy>=1.24.0`に設定されています
- Clips AI機能を使用しない場合は、これらの依存関係は不要です
- 依存関係のインストール状況は、アプリ起動時に自動的にチェックされます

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
3. 切り抜き候補の追加（以下のいずれか）:
   - **AIシーン検出**: Gemini APIによる面白いシーンの自動検出
   - **Clips AI自動検出**: 文字起こしデータから自動的にクリップを検出（TextTilingアルゴリズム）
   - **手動選択**: タイムライン上で範囲を手動で選択
4. テキストオーバーレイを設定（オプション）
5. エクスポート

### Clips AI機能の使い方

1. **分析タブ**を開く
2. **Clips AIパネル**で以下を設定:
   - 最小クリップ長（デフォルト: 5秒）
   - 最大クリップ長（デフォルト: 60秒）
3. **「クリップを検出」**ボタンをクリック
   - 文字起こしとクリップ検出が自動的に実行されます
   - 進捗がリアルタイムで表示されます
4. 検出されたクリップから、エクスポートしたいものを選択
5. **「選択したクリップをエクスポート」**ボタンをクリック
   - 選択したクリップが一括でエクスポートされます

## ドキュメント

- [設計仕様書](doc/design-spec.md)
- [API仕様書](doc/api-spec.md)
- [ユーザーガイド](doc/user-guide.md)
- [起動確認チェックリスト](doc/STARTUP_CHECK.md)
- [Python環境セットアップ](doc/INSTALL_PYTHON.md)

## 技術スタック

- **フレームワーク**: Electron 28.x
- **フロントエンド**: React 18 + TypeScript + Vite
  - **文字起こし**: @xenova/transformers (Whisper)
  - **動画処理**: fluent-ffmpeg
  - **AI分析**: Google Gemini API
  - **YouTube**: ytdl-core
- **バックエンド**: Python 3.8+ (FastAPI)
  - **YouTube**: yt-dlp
  - **文字起こし**: openai-whisper / faster-whisper / whisperx (Clips AI用)
  - **Clips AI**: clipsai (TextTilingアルゴリズムによる自動クリップ検出)
  - **動画処理**: FFmpeg (Python経由) / MoviePy
  - **AI分析**: Google Gemini API

## ライセンス

MIT
