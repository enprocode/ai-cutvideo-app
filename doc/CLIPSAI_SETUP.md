# Clips AI機能セットアップガイド

Clips AI機能は、文字起こしデータから自動的にクリップを検出する機能です。

## 概要

Clips AI機能を使用すると、動画の文字起こしデータから自動的にクリップ（切り抜き候補）を検出できます。TextTilingアルゴリズムを使用して、意味的な区切りを検出します。

## 必要な追加依存関係

Clips AI機能を使用する場合、以下の追加セットアップが必要です：

### 1. システム依存関係のインストール

#### macOS

```bash
brew install libmagic
```

#### Linux

```bash
sudo apt-get install libmagic1
```

### 2. whisperxのインストール

**重要**: `whisperx 3.7.4`は`torch~=2.8.0`を要求しますが、`torch 2.8.0`はまだリリースされていません。また、Python 3.13では`torch`が利用できない場合があります。

#### Python 3.12を使用する場合（推奨）

```bash
source venv/bin/activate  # 仮想環境をアクティベート
pip install git+https://github.com/m-bain/whisperx.git
```

#### Python 3.13を使用する場合

Python 3.13では`torch`が利用できないため、以下のいずれかの方法を使用してください：

**方法1: 依存関係を無視してインストール（推奨）**

```bash
source venv/bin/activate  # 仮想環境をアクティベート
# whisperxを--no-depsでインストール（依存関係チェックをスキップ）
pip install git+https://github.com/m-bain/whisperx.git --no-deps
# 必要な依存関係を手動でインストール
pip install torch torchaudio transformers
```

**方法2: Python 3.12の仮想環境を使用**

```bash
# Python 3.12で新しい仮想環境を作成
python3.12 -m venv venv312
source venv312/bin/activate
pip install -r requirements.txt
pip install git+https://github.com/m-bain/whisperx.git
```

### 3. clipsaiのセットアップ

clipsaiはサブモジュールとして含まれています。

```bash
# サブモジュールが初期化されていることを確認
# （クローン時に --recursive オプションを使用した場合は自動的に初期化されます）
git submodule update --init --recursive

# 開発モードでインストール
pip install -e ./clipsai

# インストール確認
pip list | grep clipsai
```

**注意**: 
- clipsaiはサブモジュールとして管理されています
- 別の環境でクローンした場合、`git submodule update --init --recursive`を実行することで同じclipsaiディレクトリが取得できます
- clipsai内のNumPyバージョン制約の変更（`numpy>=1.24.0`）が含まれています

## 依存関係の互換性

- `whisperx`はNumPy 2.xを要求しますが、既存のパッケージとの互換性を考慮して`numpy>=1.24.0`に設定されています
- Clips AI機能を使用しない場合は、これらの依存関係は不要です
- 依存関係のインストール状況は、アプリ起動時に自動的にチェックされます

## 使い方

詳細な使い方は[ユーザーガイド](USER_GUIDE.md)の「Clips AI機能の使い方」セクションを参照してください。

### 基本的な流れ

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

## トラブルシューティング

### 依存関係の確認

アプリ起動時に依存関係が自動的にチェックされます。問題がある場合は、以下を確認してください：

```bash
# 依存関係チェックAPIを使用
curl http://localhost:8000/api/clipsai/check-dependencies
```

### よくある問題

1. **libmagicが見つからない**
   - macOS: `brew install libmagic`
   - Linux: `sudo apt-get install libmagic1`

2. **whisperxのインポートエラー**
   - `pip install git+https://github.com/m-bain/whisperx.git`を実行

3. **clipsaiのインポートエラー**
   - `pip install -e ./clipsai`を実行
   - サブモジュールが初期化されているか確認: `git submodule status`

