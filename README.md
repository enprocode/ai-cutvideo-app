# ai-cutvideo

自動で長尺動画からハイライトの切り抜きを生成するCLIツールです。OpenAI WhisperまたはGoogle Cloud Speech-to-Textで文字起こしを行い、簡易的なスコアリングで見どころのセグメントを選定し、MoviePyで動画を切り出します。

## 主な機能

- WhisperまたはGoogle Cloud Speechによる動画音声の文字起こし
- 文字起こし結果からのハイライト候補抽出（キーワード補正あり）
- MoviePyを使ったハイライト動画と個別クリップの書き出し
- 文字起こし結果をJSONで保存

## セットアップ

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e .
```

WhisperはPyTorchを内部で利用します。GPUを利用する場合は[公式ドキュメント](https://github.com/openai/whisper#setup)を参考に、環境に応じたPyTorchを先にインストールしてください。
Google Cloud Speechを利用する場合は`google-cloud-speech`ライブラリとGoogle Cloudの認証情報(サービスアカウントキー)を用意し、`GOOGLE_APPLICATION_CREDENTIALS`環境変数でJSONファイルへのパスを指定してください。

## 使い方

```bash
ai-cutvideo input.mp4 highlight.mp4 \
  --provider google \
  --google-language-code ja-JP \
  --keywords "面白い,やばい" \
  --max-clips 3 \
  --min-duration 15 \
  --padding 1.0 \
  --export-individual \
  --transcript-json transcripts/input.json
```

### Whisperを使う場合の例

```bash
ai-cutvideo input.mp4 highlight.mp4 \
  --provider whisper \
  --model small \
  --language ja \
  --keywords "面白い,やばい" \
  --max-clips 3 \
  --min-duration 15 \
  --padding 1.0 \
  --export-individual \
  --transcript-json transcripts/input.json
```

- `input.mp4` : 元動画
- `highlight.mp4` : ハイライト動画の出力先
- `--provider` : 文字起こしプロバイダを指定します (`whisper` または `google`)
- `--google-language-code` : Google Cloud Speechで使用する言語コード (例: `ja-JP`)
- `--keywords` : 指定した単語を含むセグメントのスコアを上げます
- `--google-sample-rate` / `--google-timeout` : Google利用時の音声抽出サンプルレートと処理待ち時間を調整します
- `--google-disable-punctuation` : Google Cloud Speechの自動句読点付与を無効化します
- `--max-clips` : 抽出する最大クリップ数
- `--export-individual` : 各クリップを個別ファイルとして `clips/clip_01.mp4` のように保存します
- `--transcript-json` : 文字起こしの生データをJSONで保存します

## 注意事項

- このプロジェクトはWhisperとMoviePyに依存しています。初回実行時にモデルのダウンロードが発生するため時間がかかる場合があります。
- スコアリングは簡易的なヒューリスティックであり、必要に応じて `cutvideo/analysis.py` をカスタマイズしてください。
