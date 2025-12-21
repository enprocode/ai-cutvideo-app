# 起動確認チェックリスト

## `npm run dev`で起動する前に確認すること

### 1. 依存関係のインストール

```bash
# Node.js依存関係
npm install

# Python依存関係（仮想環境を使用する場合）
python3.12 -m venv venv
source venv/bin/activate
pip install faster-whisper torch torchvision
pip install -r requirements.txt
```

### 2. 必要なファイルの確認

以下のファイルが存在することを確認：
- `src/main/main.ts`
- `src/main/preload.ts`
- `src/main/python-server.ts`
- `src/main/batch-export-manager.ts`
- `src/renderer/index.tsx`
- `src/renderer/index.html`
- `src/renderer/loading.html`
- `backend/main.py`
- `backend/whisper_service.py`
- `backend/youtube_downloader.py`
- `backend/video_processor.py`

### 3. 起動コマンド

```bash
npm run dev
```

このコマンドは以下を実行します：
1. `npm run dev:main` - TypeScriptをコンパイルしてElectronを起動
2. `npm run dev:renderer` - Vite開発サーバーを起動（ポート5173）

### 4. 起動時の動作

1. **Electronアプリが起動**
   - ローディング画面が表示される
   - Pythonサーバーが自動的に起動される（ポート8000）

2. **Viteサーバーが起動**
   - `http://localhost:5173`でReactアプリが起動
   - Electronウィンドウが自動的にViteサーバーに接続

3. **Pythonサーバーが起動**
   - `http://127.0.0.1:8000`でFastAPIサーバーが起動
   - ヘルスチェック: `http://127.0.0.1:8000/health`

### 5. トラブルシューティング

#### Pythonサーバーが起動しない場合

- Python 3.12がインストールされているか確認
- 仮想環境が有効化されているか確認
- `backend/main.py`が存在するか確認
- ログを確認: `~/.config/ai-cutvideo-app/logs/main.log`（macOS）

#### Viteサーバーが起動しない場合

- ポート5173が使用されていないか確認
- `node_modules`が正しくインストールされているか確認
- `npm install`を再実行

#### アプリが真っ白な画面になる場合

- 開発者ツールを開いてエラーを確認（`Cmd+Option+I` / `Ctrl+Shift+I`）
- コンソールログを確認
- Viteサーバーが起動しているか確認

### 6. ログの確認

- **Electronログ**: `~/.config/ai-cutvideo-app/logs/main.log`（macOS）
- **Viteログ**: ターミナルに表示
- **Pythonログ**: ターミナルに表示（uvicornの出力）

### 7. 正常に起動した場合の確認

- Electronウィンドウが表示される
- ローディング画面からメインアプリに切り替わる
- 開発者ツールにエラーが表示されない
- Pythonサーバーが`http://127.0.0.1:8000/health`で応答する

