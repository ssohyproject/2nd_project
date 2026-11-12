import sys
import os
from pathlib import Path

# Add project root to path
ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import uvicorn

def main():
    port = int(os.environ.get('PORT', 8000))
    print("=" * 60)
    print("  🚀 VentureOps 로컬 사업관리 AI 에이전트 시스템")
    print(f"  👉 브라우저 주소: http://127.0.0.1:{port}")
    print(f"  • 회의실: http://127.0.0.1:{port}/chamber")
    print(f"  • 서류대조: http://127.0.0.1:{port}/runs")
    print(f"  • 전체 문서검색함: http://127.0.0.1:{port}/search")
    print("=" * 60)
    uvicorn.run('ventureops.app:app', host='127.0.0.1', port=port, reload=True)

if __name__ == '__main__':
    main()
