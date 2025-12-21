# セットアップガイド

## 必要な環境

- Node.js 18以上
- Python 3.10以上（推奨: **Python 3.12**）
- FFmpeg（システムにインストール済み）
- Gemini APIキー

## セットアップ手順

### 1. リポジトリをクローン

```bash
git clone <repository-url>
cd ai-cutvideo-app

# サブモジュール（clipsai）を初期化
git submodule update --init --recursive
```

**注意**: clipsaiはサブモジュールとして管理されています。NumPyのバージョン制約が調整されたバージョンが含まれています。別の環境でクローンした場合も、`git submodule update --init --recursive`を実行することで同じclipsaiディレクトリが取得できます。

### 2. Node.js依存関係をインストール

```bash
npm install
```

### 3. Python依存関係をインストール

#### macOSの場合（Python 3.12推奨）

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

#### Linux/Windowsの場合

```bash
# 方法1: インストールスクリプトを使用（CPU版）
./install-python.sh cpu

# 方法2: 手動でインストール（CPU版）
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
```

**注意**: 
- インストールに時間がかかる場合があります（特に`torch`と`openai-whisper`）
- GPU版が必要な場合は、[INSTALL_PYTHON.md](INSTALL_PYTHON.md)を参照してください
- 詳細は[INSTALL_PYTHON.md](INSTALL_PYTHON.md)を参照してください
- **clipsaiはローカルリポジトリとして含まれています**。`pip install -r requirements.txt`を実行すると、開発モードで自動的にインストールされます
- **アーキテクチャ対応**: アプリは自動的にプラットフォームとアーキテクチャを検出し、最適な設定を適用します。詳細は[CLIPSAI_SETUP.md](CLIPSAI_SETUP.md)の「対応プラットフォームとアーキテクチャ」セクションを参照してください

### 4. 環境変数を設定（オプション）

`.env`ファイルを作成し、以下を設定：

```
GEMINI_API_KEY=your_gemini_api_key_here
```

**注意**: Gemini APIキーはアプリ内の設定画面からも登録できます。

### 5. 開発モードで起動

```bash
npm run dev
```

Pythonサーバーは自動的に起動します。

手動で起動する場合：

```bash
npm run dev:python
```

## Clips AI機能のセットアップ（オプション）

Clips AI機能を使用する場合は、[CLIPSAI_SETUP.md](CLIPSAI_SETUP.md)を参照してください。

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

