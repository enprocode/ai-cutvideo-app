#!/bin/bash
# Pythonライブラリのインストールスクリプト

set -e

echo "Pythonライブラリのインストールを開始します..."

# Pythonバージョンを指定（デフォルトはpython3.12、引数で変更可能）
PYTHON_CMD=${1:-python3.12}
PIP_CMD=${PYTHON_CMD/python/pip}

# Pythonコマンドが存在するか確認
if ! command -v "$PYTHON_CMD" &> /dev/null; then
    echo "エラー: $PYTHON_CMD が見つかりません"
    echo "Python 3.12をインストールするか、別のPythonバージョンを指定してください"
    echo "使用例: ./install-python.sh python3.11"
    exit 1
fi

# OSを検出
OS="$(uname -s)"
case "${OS}" in
    Linux*)     OS_TYPE="linux";;
    Darwin*)    OS_TYPE="macos";;
    CYGWIN*)    OS_TYPE="windows";;
    MINGW*)     OS_TYPE="windows";;
    *)          OS_TYPE="unknown"
esac

# Pythonのバージョンを確認
python_version=$($PYTHON_CMD --version 2>&1 | awk '{print $2}')
echo "OS: $OS_TYPE"
echo "使用するPython: $PYTHON_CMD"
echo "Pythonバージョン: $python_version"

# torchのインストール方法を決定
if [ "$OS_TYPE" = "macos" ]; then
    echo ""
    echo "macOSを検出しました。torchをインストール中..."
    $PIP_CMD install torch torchvision
elif [ "$OS_TYPE" = "linux" ] || [ "$OS_TYPE" = "windows" ]; then
    # 第2引数でCUDAバージョンを指定可能
    CUDA_VERSION=${2:-cpu}
    
    if [ "$CUDA_VERSION" = "cpu" ]; then
        echo ""
        echo "CPU版のtorchをインストール中..."
        $PIP_CMD install torch --index-url https://download.pytorch.org/whl/cpu
    elif [ "$CUDA_VERSION" = "cu118" ]; then
        echo ""
        echo "CUDA 11.8版のtorchをインストール中..."
        $PIP_CMD install torch --index-url https://download.pytorch.org/whl/cu118
    elif [ "$CUDA_VERSION" = "cu126" ]; then
        echo ""
        echo "CUDA 12.6版のtorchをインストール中..."
        $PIP_CMD install torch --index-url https://download.pytorch.org/whl/cu126
    else
        echo "エラー: 無効なCUDAバージョン: $CUDA_VERSION"
        echo "使用可能な値: cpu, cu118, cu126"
        exit 1
    fi
else
    echo "警告: 不明なOSタイプ: $OS_TYPE"
    echo "CPU版のtorchをインストールします..."
    $PIP_CMD install torch --index-url https://download.pytorch.org/whl/cpu
fi

# その他のパッケージをインストール
echo ""
echo "その他のパッケージをインストール中..."
$PIP_CMD install -r requirements.txt

echo ""
echo "インストールが完了しました！"
echo ""
echo "インストールされたパッケージを確認:"
$PIP_CMD list | grep -E "fastapi|uvicorn|whisper|torch|yt-dlp|google-generativeai" || true
