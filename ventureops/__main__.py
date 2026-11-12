import sys
import os
import uvicorn

def main():
    port = int(os.environ.get('PORT', 8000))
    print(f"\n🚀 VentureOps 시작: http://127.0.0.1:{port}\n")
    uvicorn.run('ventureops.app:app', host='127.0.0.1', port=port, reload=True)

if __name__ == '__main__':
    main()
