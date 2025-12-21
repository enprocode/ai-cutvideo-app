# Pythonライブラリのインストール手順

## 前提条件

- Python 3.10以上がインストールされていること（推奨: **Python 3.12**）
- pipが利用可能であること

**参考**: [PyTorch公式ドキュメント](https://pytorch.org/get-started/locally/)

### Python 3.12を使用する場合

Python 3.12を使用する場合は、`python3.12`コマンドを使用してください：

```bash
# Python 3.12がインストールされているか確認
python3.12 --version

# インストールスクリプトでPython 3.12を指定（デフォルトで使用されます）
./install-python.sh

# または、手動でインストール
pip3.12 install torch torchvision  # macOS
pip3.12 install -r requirements.txt
```

## インストール方法

### 方法1: OS別のインストール手順（推奨）

#### macOS

**Python 3.12を使用する場合（推奨）**:
```bash
# torchとtorchvisionをインストール
pip3.12 install torch torchvision

# その後、その他のパッケージをインストール
pip3.12 install -r requirements.txt
```

**その他のPythonバージョンを使用する場合**:
```bash
# torchとtorchvisionをインストール
pip3 install torch torchvision

# その後、その他のパッケージをインストール
pip install -r requirements.txt
```

#### Linux / Windows

**CPU版の場合**:
```bash
# torchを先にインストール（CPU版）
pip install torch --index-url https://download.pytorch.org/whl/cpu

# その後、その他のパッケージをインストール
pip install -r requirements.txt
```

**GPU版（CUDA）が必要な場合**:
```bash
# CUDA 11.8対応版
pip install torch --index-url https://download.pytorch.org/whl/cu118

# CUDA 12.6対応版
pip install torch --index-url https://download.pytorch.org/whl/cu126

# その後、その他のパッケージをインストール
pip install -r requirements.txt
```

### 方法2: 仮想環境を使用（推奨）

**Python 3.12を使用する場合**:
```bash
# Python 3.12で仮想環境を作成
python3.12 -m venv venv

# 仮想環境を有効化
# macOS/Linux:
source venv/bin/activate
# Windows:
venv\Scripts\activate

# OSに応じてtorchをインストール
# macOS:
pip install torch torchvision

# Linux/Windows (CPU版):
pip install torch --index-url https://download.pytorch.org/whl/cpu

# その後、その他のライブラリをインストール
pip install -r requirements.txt
```

**その他のPythonバージョンを使用する場合**:
```bash
# 仮想環境を作成
python3 -m venv venv

# 仮想環境を有効化
# macOS/Linux:
source venv/bin/activate
# Windows:
venv\Scripts\activate

# OSに応じてtorchをインストール
# macOS:
pip install torch torchvision

# Linux/Windows (CPU版):
pip install torch --index-url https://download.pytorch.org/whl/cpu

# その後、その他のライブラリをインストール
pip install -r requirements.txt
```

### 方法3: インストールスクリプトを使用

```bash
# Python 3.12を使用する場合（デフォルト）
./install-python.sh

# 別のPythonバージョンを使用する場合
./install-python.sh python3.11

# Linux/Windowsの場合（CPU版）
./install-python.sh python3.12 cpu

# Linux/Windowsの場合（GPU版、CUDA 11.8）
./install-python.sh python3.12 cu118

# Linux/Windowsの場合（GPU版、CUDA 12.6）
./install-python.sh python3.12 cu126
```

## インストール確認

インストールが完了したら、以下のコマンドで確認できます：

```bash
pip list | grep -E "fastapi|uvicorn|whisper|torch|yt-dlp"
```

### PyTorchの動作確認

```python
import torch
x = torch.rand(5, 3)
print(x)

# GPUが利用可能か確認（CUDA版をインストールした場合）
torch.cuda.is_available()
```

## トラブルシューティング

### Python 3.13を使用している場合

**macOS**: 通常の`pip3 install torch torchvision`でインストールできます。

**Linux/Windows**: PyTorchの公式インデックスを使用してください：
```bash
pip install torch --index-url https://download.pytorch.org/whl/cpu
```

### torchのインストールエラー

**macOS**:
```bash
# 通常のpipでインストール
pip3 install torch torchvision
```

**Linux/Windows**:
```bash
# CPU版のみが必要な場合
pip install torch --index-url https://download.pytorch.org/whl/cpu

# GPU版が必要な場合（CUDA 11.8対応）
pip install torch --index-url https://download.pytorch.org/whl/cu118

# GPU版が必要な場合（CUDA 12.6対応）
pip install torch --index-url https://download.pytorch.org/whl/cu126
```

### openai-whisper / faster-whisperのインストールエラー

**llvmliteのビルドエラーが発生する場合**:

`openai-whisper`は`numba`に依存しており、`numba`は`llvmlite`を必要とします。`llvmlite`のビルドにはLLVMが必要です。

**解決策1: faster-whisperを使用（推奨）**

`faster-whisper`は`numba`に依存せず、より高速です。`requirements.txt`では既に`faster-whisper`を使用しています。

```bash
pip install faster-whisper
```

**解決策2: LLVMをインストールしてopenai-whisperを使用**

macOSの場合：
```bash
# LLVMをインストール
brew install llvm

# 環境変数を設定
export LLVM_CONFIG=/opt/homebrew/opt/llvm/bin/llvm-config
# または（Intel Macの場合）
export LLVM_CONFIG=/usr/local/opt/llvm/bin/llvm-config

# openai-whisperをインストール
pip install openai-whisper
```

**解決策3: ビルド済みのllvmliteを使用**

```bash
# 最新のビルド済みllvmliteをインストール
pip install --upgrade llvmlite

# その後、openai-whisperをインストール
pip install openai-whisper
```

### FFmpegがインストールされていない場合

`ffmpeg-python`はFFmpegのラッパーです。FFmpeg本体もシステムにインストールされている必要があります：

**macOS**:
```bash
brew install ffmpeg
```

**Windows**:
[FFmpeg公式サイト](https://ffmpeg.org/download.html)からダウンロード

**Linux**:
```bash
sudo apt-get install ffmpeg  # Debian/Ubuntu
sudo yum install ffmpeg      # CentOS/RHEL
```

## インストール時間の目安

- 小さいパッケージ（fastapi, uvicorn等）: 数秒〜数十秒
- 中程度のパッケージ（yt-dlp, moviepy等）: 1〜2分
- 大きいパッケージ（torch, openai-whisper）: 5〜10分（ネットワーク速度による）

合計で約10〜15分程度かかる場合があります。

## 参考リンク

- [PyTorch公式ドキュメント - ローカルインストール](https://pytorch.org/get-started/locally/)
- [PyTorch公式ドキュメント - macOS](https://pytorch.org/get-started/locally/#installing-on-macos)
- [PyTorch公式ドキュメント - Linux](https://pytorch.org/get-started/locally/#installing-on-linux)
- [PyTorch公式ドキュメント - Windows](https://pytorch.org/get-started/locally/#installing-on-windows)
