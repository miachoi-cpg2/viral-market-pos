#!/bin/bash
cd "$(dirname "$0")"

echo "=== Viral Market POS ==="
echo ""

# Flask 설치 확인
if ! python3 -c "import flask" 2>/dev/null; then
    echo "Flask가 설치되어 있지 않습니다. 설치합니다..."
    pip3 install flask
    echo ""
fi

echo "서버를 시작합니다..."
echo "브라우저에서 http://localhost:5000 접속하세요"
echo "종료: Ctrl+C"
echo ""

python3 app.py
