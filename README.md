# Viral Market POS - 팝업스토어 바코드 판매 기록 시스템

바이럴 마켓 팝업스토어에서 사용하는 자체 판매 기록 시스템입니다.
노트북 + USB 바코드 스캐너 + 웹 브라우저로 동작합니다.

## 실행 방법

```bash
cd ~/viral-market-pos
bash start.sh
```

또는 직접 실행:

```bash
cd ~/viral-market-pos
pip3 install flask
python3 app.py
```

브라우저에서 http://localhost:5000 접속

## 운영 흐름

1. 브라우저에서 스캔 화면을 엽니다
2. USB 바코드 스캐너로 제품을 스캔합니다
3. 화면에 제품명, 브랜드, 가격이 표시됩니다
4. 확인 후 백화점 POS에서 결제 처리합니다
5. 웹 화면에서 **판매 완료** 클릭 → 판매 기록 저장

## 기능

- **스캔**: 바코드 스캔 → 제품 확인 → 판매 기록
- **대시보드**: 오늘/누적 매출, 브랜드별/SKU별 집계
- **제품 목록**: 등록된 전체 제품 확인
- **내보내기**: 판매 기록, 브랜드별/SKU별 요약 CSV 다운로드
- **판매 취소**: 최근 판매 내역에서 잘못된 기록 취소

## 제품 등록

`products.json` 파일에 제품을 등록합니다:

```json
[
  {
    "barcode": "8801234567890",
    "brand": "브릭글로",
    "name": "브릭글로 세럼 30ml",
    "price": 35000
  }
]
```

제품 변경 후 서버를 재시작하면 반영됩니다.

## 파일 구조

```
viral-market-pos/
├── app.py          # Flask 서버
├── products.json   # 제품 카탈로그 (수정 가능)
├── database.db     # 판매 기록 DB (자동 생성)
├── templates/
│   └── index.html  # 웹 페이지
├── static/
│   ├── style.css
│   └── app.js
├── start.sh        # 시작 스크립트
└── README.md
```

## 데이터 백업

판매 데이터는 `database.db` 파일에 저장됩니다.
매일 운영 종료 후 이 파일을 복사해두면 백업됩니다.
CSV 다운로드로도 백업할 수 있습니다.
