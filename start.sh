#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
cd "$DIR"

if [ -f ".venv/bin/python" ]; then
    PYTHON=".venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then
    PYTHON="python3"
else
    PYTHON="python"
fi

echo "=========================================================="
echo "  🚀 VentureOps 로컬 사업관리 AI 에이전트 실행기"
echo "  파이썬: $($PYTHON --version)"
echo "  서비스 주소: http://127.0.0.1:8000"
echo "=========================================================="

exec $PYTHON run.py
