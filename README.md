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
- FFmpeg（システムにインストール済み）
- Gemini APIキー

## セットアップ

1. リポジトリをクローン
```bash
git clone <repository-url>
cd ai-cutvideo-app
```

2. 依存関係をインストール
```bash
npm install
```

3. 環境変数を設定
`.env`ファイルを作成し、以下を設定：
```
GEMINI_API_KEY=your_gemini_api_key_here
```

4. 開発モードで起動
```bash
npm run dev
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

## 技術スタック

- **フレームワーク**: Electron 28.x
- **フロントエンド**: React 18 + TypeScript + Vite
- **文字起こし**: @xenova/transformers (Whisper)
- **動画処理**: fluent-ffmpeg
- **AI分析**: Google Gemini API
- **YouTube**: ytdl-core

## ライセンス

MIT
