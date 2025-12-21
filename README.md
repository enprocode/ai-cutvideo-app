# AI切り抜き動画アプリ

Whisperによる文字起こしとGemini APIによるシーン検出を活用した、効率的な切り抜き動画作成デスクトップアプリケーション。

## 特徴

- **自動文字起こし**: Whisperによる高精度な文字起こし
- **AIシーン検出**: Gemini APIによる面白いシーンの自動検出
- **Clips AI自動クリップ検出**: 文字起こしデータから自動的にクリップを検出（TextTilingアルゴリズム）
- **量産対応**: 複数の切り抜きを一括処理
- **テキストオーバーレイ**: カスタマイズ可能な字幕・テロップ機能
- **長い動画対応**: 2時間以上の動画にも対応（チャンク分割処理）
- **クロスプラットフォーム**: macOS、Windows、Linuxに対応（x86_64、ARM64アーキテクチャ対応）

## クイックスタート

### 必要な環境

- Node.js 18以上
- Python 3.10以上（推奨: Python 3.12）
- FFmpeg（システムにインストール済み）
- Gemini APIキー

### セットアップ

```bash
# リポジトリをクローン
git clone <repository-url>
cd ai-cutvideo-app

# サブモジュール（clipsai）を初期化
git submodule update --init --recursive

# Node.js依存関係をインストール
npm install

# Python依存関係をインストール
./install-python.sh  # または pip install -r requirements.txt

# 開発モードで起動
npm run dev
```

詳細なセットアップ手順は[セットアップガイド](doc/SETUP.md)を参照してください。

## 使い方

1. 動画を読み込む（ローカルファイルまたはYouTube URL）
2. 文字起こしを実行
3. 切り抜き候補の追加（AIシーン検出、Clips AI自動検出、または手動選択）
4. テキストオーバーレイを設定（オプション）
5. エクスポート

詳細な使い方は[ユーザーガイド](doc/USER_GUIDE.md)を参照してください。

## ドキュメント

- [セットアップガイド](doc/SETUP.md) - 詳細なセットアップ手順
- [Clips AI機能セットアップ](doc/CLIPSAI_SETUP.md) - Clips AI機能のセットアップ方法
- [ユーザーガイド](doc/USER_GUIDE.md) - アプリの使い方
- [Python環境セットアップ](doc/INSTALL_PYTHON.md) - Python環境の詳細なセットアップ
- [Pythonバックエンドセットアップ](doc/PYTHON_BACKEND_SETUP.md) - バックエンドサーバーのセットアップとAPI
- [設計仕様書](doc/DESIGN_SPEC.md) - アーキテクチャと設計
- [API仕様書](doc/API_SPEC.md) - バックエンドAPI仕様
- [起動確認チェックリスト](doc/STARTUP_CHECK.md) - 起動前の確認事項

## 対応プラットフォーム

- **macOS**: Intel (x86_64)、Apple Silicon (arm64)
- **Windows**: x86_64 (AMD64)、ARM64
- **Linux**: x86_64、ARM64 (aarch64)

各プラットフォーム・アーキテクチャに最適化された設定が自動的に適用されます。詳細は[Clips AI機能セットアップ](doc/CLIPSAI_SETUP.md)の「対応プラットフォームとアーキテクチャ」セクションを参照してください。

## 技術スタック

- **フレームワーク**: Electron 28.x
- **フロントエンド**: React 18 + TypeScript + Vite
- **バックエンド**: Python 3.8+ (FastAPI)
- **主要ライブラリ**: Whisper, Gemini API, Clips AI, MoviePy, FFmpeg

詳細は[設計仕様書](doc/DESIGN_SPEC.md)を参照してください。

## ライセンス

MIT
