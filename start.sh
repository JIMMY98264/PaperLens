#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

# Ensure Homebrew / uv / nvm paths are available even when launched from macOS Finder
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.cargo/bin:$PATH"

echo "========================================"
echo "  Bifolio · macOS / Linux 一键启动"
echo "========================================"

find_python() {
  for candidate in python3.13 python3.12 python3.11 python3.10 python3; do
    if command -v "$candidate" >/dev/null 2>&1; then
      if "$candidate" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)' 2>/dev/null; then
        command -v "$candidate"
        return 0
      fi
    fi
  done
  return 1
}

VENV_PY="$ROOT/.venv/bin/python"

if [ ! -x "$VENV_PY" ]; then
  if PY_BIN="$(find_python)"; then
    echo "[1/4] 检测到可用 Python: $("$PY_BIN" --version)"
    "$PY_BIN" -m venv "$ROOT/.venv"
  else
    echo "[1/4] 检测到系统 Python 版本低于 3.10（macOS 默认自带 3.9），正在自动通过 uv 获取独立 Python 3.11..."
    if ! command -v uv >/dev/null 2>&1; then
      curl -LsSf https://astral.sh/uv/install.sh | sh
      export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
    fi
    uv venv --python 3.11 "$ROOT/.venv"
  fi
fi

if ! "$VENV_PY" -c "import pymupdf, fastapi, uvicorn, httpx, multipart" 2>/dev/null; then
  echo "[2/4] 正在安装后端 Python 依赖..."
  if command -v uv >/dev/null 2>&1; then
    uv pip install --python "$VENV_PY" -r "$ROOT/backend/requirements.txt" -i https://pypi.tuna.tsinghua.edu.cn/simple \
      || uv pip install --python "$VENV_PY" -r "$ROOT/backend/requirements.txt"
  else
    "$VENV_PY" -m pip install -r "$ROOT/backend/requirements.txt" -i https://pypi.tuna.tsinghua.edu.cn/simple \
      || "$VENV_PY" -m pip install -r "$ROOT/backend/requirements.txt"
  fi
else
  echo "[2/4] 后端依赖已就绪。"
fi

if ! command -v npm >/dev/null 2>&1; then
  echo ""
  echo "未检测到 Node.js / npm。请先安装 Node.js (20.19+ 或 22+)："
  echo "  - Homebrew: brew install node"
  echo "  - 官网安装包: https://nodejs.org/"
  echo "安装完成后重新双击 start_mac.command 或运行 ./start.sh 即可。"
  exit 1
fi

if [ ! -x "$ROOT/frontend/node_modules/.bin/vite" ]; then
  echo "[3/4] 正在安装前端依赖（使用国内镜像加速）..."
  (cd "$ROOT/frontend" && (npm ci --registry=https://registry.npmmirror.com || npm ci))
else
  echo "[3/4] 前端依赖已就绪。"
fi

echo "[4/4] 正在启动 Bifolio 后端 (:8000) 与前端 (:5173)..."

cleanup() {
  echo ""
  echo "正在停止 Bifolio 服务..."
  [ -n "${API_PID:-}" ] && kill "$API_PID" 2>/dev/null || true
  [ -n "${WEB_PID:-}" ] && kill "$WEB_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

"$VENV_PY" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 &
API_PID=$!

(cd "$ROOT/frontend" && npm run dev) &
WEB_PID=$!

"$VENV_PY" "$ROOT/scripts/open_local.py" || true

echo ""
echo "Bifolio 已运行：http://127.0.0.1:5173/"
echo "按 Ctrl+C 或关闭本窗口即可退出。"
wait
