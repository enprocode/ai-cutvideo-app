# API仕様書

## Electron IPC API

### メインプロセス → レンダラープロセス

#### process-video
動画を切り抜きます。

**パラメータ:**
- `inputPath: string` - 入力動画ファイルパス
- `outputPath: string` - 出力ファイルパス
- `startTime: number` - 開始時間（秒）
- `endTime: number` - 終了時間（秒）

**戻り値:** `Promise<string>` - 出力ファイルパス

#### extract-audio
動画から音声を抽出します。

**パラメータ:**
- `videoPath: string` - 動画ファイルパス
- `audioPath: string` - 出力音声ファイルパス

**戻り値:** `Promise<string>` - 出力ファイルパス

#### download-youtube
YouTube動画をダウンロードします。

**パラメータ:**
- `url: string` - YouTube URL

**戻り値:** `Promise<string>` - ダウンロードしたファイルパス

#### get-youtube-info
YouTube動画の情報を取得します。

**パラメータ:**
- `url: string` - YouTube URL

**戻り値:** `Promise<{title: string, duration: number, thumbnail: string}>`

#### select-video-file
動画ファイル選択ダイアログを表示します。

**戻り値:** `Promise<string | null>` - 選択されたファイルパス

#### process-text-overlay
テキストオーバーレイを適用します。

**パラメータ:**
- `inputPath: string` - 入力動画ファイルパス
- `outputPath: string` - 出力ファイルパス
- `textOverlayConfig: TextOverlayConfig` - テキストオーバーレイ設定

**戻り値:** `Promise<string>` - 出力ファイルパス

#### batch-export-add
バッチエクスポートキューにタスクを追加します。

**パラメータ:**
- `tasks: BatchExportTask[]` - エクスポートタスクの配列

**戻り値:** `Promise<void>`

#### batch-export-start
バッチエクスポートを開始します。

**戻り値:** `Promise<void>`

#### batch-export-stop
バッチエクスポートを停止します。

**戻り値:** `Promise<void>`

#### batch-export-get-status
バッチエクスポートの状態を取得します。

**戻り値:** `Promise<{isProcessing: boolean, queueLength: number, completed: number, failed: number, currentTask: BatchExportTask | null}>`

### レンダラープロセス → メインプロセス（イベント）

#### batch-export-progress
バッチエクスポートの進捗を通知します。

**データ:**
```typescript
{
  completed: number;
  failed: number;
  total: number;
  current: string;
}
```

#### batch-export-complete
バッチエクスポートの完了を通知します。

**データ:**
```typescript
{
  completed: number;
  failed: number;
  total: number;
}
```

#### batch-export-error
バッチエクスポートのエラーを通知します。

**データ:**
```typescript
{
  task: BatchExportTask;
  error: string;
}
```

## 型定義

### TranscriptionSegment
```typescript
interface TranscriptionSegment {
  text: string;
  start: number;
  end: number;
}
```

### VideoCut
```typescript
interface VideoCut {
  id: string;
  start: number;
  end: number;
  label?: string;
}
```

### TextOverlayConfig
```typescript
interface TextOverlayConfig {
  text: TextOverlayItem[];
  style: TextStyle;
}
```

### ExportSettings
```typescript
interface ExportSettings {
  resolution: '1080p' | '720p' | '480p';
  bitrate: string;
  framerate: number;
  audioQuality: number;
}
```

