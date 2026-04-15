# Viral Market POS - 팝업스토어 판매/재고 관리 시스템

## 개요
- 바이럴 마켓 팝업스토어(7일간, 5개 브랜드)에서 사용하는 자체 판매/재고 기록 시스템
- 결제는 백화점 POS로 처리, 이 시스템은 SKU별 판매 집계 + 재고 관리 용도
- 노트북 + USB 바코드 스캐너 + 웹 브라우저로 동작
- 참여 브랜드: 몬스터겔, 브릭글로, 프랑떼, QQRT, 바렌, 카비아

## 기술 스택
- Python + Flask / SQLite / HTML+CSS+JS (단일 페이지, 탭 전환)
- 외부 라이브러리: Flask만 사용 (`pip3 install flask`)
- 외부 접속: ngrok으로 공개 URL 생성

## 프로젝트 구조
```
viral-market-pos/
├── app.py              # Flask 서버 (API + 페이지 서빙)
├── products.json       # 제품 카탈로그 (서버 시작 시 DB로 로드)
├── database.db         # SQLite DB (자동 생성)
├── templates/
│   └── index.html      # 메인 웹 페이지 (5개 탭)
├── static/
│   ├── style.css
│   └── app.js
├── start.sh            # 서버 시작 스크립트
└── README.md
```

## 실행
```bash
cd ~/viral-market-pos && bash start.sh
# http://localhost:5000
# 외부 접속: ngrok http 5000
```

## 제품 식별 체계 (2코드 시스템)
- **ml_code** (PK) — 내부 재고관리용 코드 (예: VM-001). 제품 등록 시 필수.
- **barcode** — USB 바코드 리더기용 물리적 바코드. 선택사항, 나중에 입력 가능.
- 스캔 화면에서 ml_code 또는 barcode 둘 다 입력 가능 → 제품 검색됨

## DB 테이블
- **products**: ml_code(PK), barcode, brand, name, price
- **sales**: id, ml_code, brand, name, price, sold_at, canceled
- **inventory**: id, ml_code, quantity, memo, created_at
- 잔여재고 = SUM(inventory.quantity) - COUNT(sales WHERE canceled=0)

## 주요 기능
1. **스캔 탭**: 바코드/ml코드 입력 → 제품 확인 + 잔여재고 표시 → 판매 완료 → 최근 5건 + 취소
2. **대시보드 탭**: 일자별/브랜드별/SKU별 매출 집계
3. **재고 탭**: 개별 입고 등록 / CSV 일괄 입고 / 브랜드 필터 / SKU별 재고 현황 / 입고 이력
4. **제품 목록 탭**: 전체 제품 확인 / CSV 업로드로 등록·수정 / 개별 삭제 / 전체 초기화 / CSV 다운로드
5. **내보내기 탭**: 판매 기록, 브랜드별, SKU별, 재고 현황 CSV 다운로드

## API 엔드포인트
- `GET /api/scan/<code>` — ml_code 또는 barcode로 제품 조회 + 재고 정보
- `POST /api/sell` — 판매 기록 (body: ml_code, brand, name, price)
- `POST /api/cancel/<id>` — 판매 취소
- `GET /api/recent` — 최근 판매 5건
- `GET /api/dashboard?date=` — 대시보드 집계
- `POST /api/inventory` — 개별 입고 (body: ml_code, quantity, memo)
- `POST /api/inventory/upload` — CSV 일괄 입고 (컬럼: ml코드, 수량)
- `GET /api/inventory?brand=` — 재고 현황
- `GET /api/inventory/log` — 입고 이력
- `DELETE /api/inventory/<id>` — 입고 기록 삭제
- `GET /api/products` — 제품 목록
- `POST /api/products/upload` — CSV로 제품 등록/수정
- `DELETE /api/products/<ml_code>` — 제품 삭제
- `POST /api/products/reset` — 전체 초기화
- `GET /api/export/{sales,brands,skus,inventory,products}` — CSV 다운로드

## 제품 데이터 소스
- Google Sheet: https://docs.google.com/spreadsheets/d/1oqTbKjkrNYNaM6duVZoMVwqj96yoJnEJ_iQgwLe-M6M
- 현재 40개 SKU 등록 (VM-001 ~ VM-040)
- 바코드(리더기)는 미등록 상태 → 나중에 CSV 업로드로 매칭 예정

## 운영 참고
- products.json 수정 후 서버 재시작하면 제품 카탈로그 반영
- database.db 파일이 판매+재고 데이터 원본 → 매일 백업 권장
- ngrok 무료 플랜은 서버 재시작 시 URL 변경됨
