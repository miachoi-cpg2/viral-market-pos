from flask import Flask, render_template, request, jsonify, Response
import sqlite3
import json
import csv
import io
import os
from datetime import datetime, date

app = Flask(__name__)
DB_PATH = os.environ.get('DATABASE_PATH', 'database.db')
PRODUCTS_PATH = 'products.json'


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS products (
            ml_code TEXT PRIMARY KEY,
            barcode TEXT,
            brand TEXT NOT NULL,
            name TEXT NOT NULL,
            price INTEGER NOT NULL
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS sales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ml_code TEXT NOT NULL,
            brand TEXT NOT NULL,
            name TEXT NOT NULL,
            price INTEGER NOT NULL,
            sold_at DATETIME NOT NULL,
            canceled BOOLEAN NOT NULL DEFAULT 0
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS inventory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ml_code TEXT NOT NULL,
            quantity INTEGER NOT NULL,
            memo TEXT,
            created_at DATETIME NOT NULL
        )
    ''')
    conn.commit()
    conn.close()


def load_products():
    try:
        with open(PRODUCTS_PATH, 'r', encoding='utf-8') as f:
            products = json.load(f)
    except FileNotFoundError:
        return

    conn = get_db()
    for p in products:
        ml_code = p.get('ml_code', p.get('barcode', ''))
        conn.execute(
            'INSERT OR REPLACE INTO products (ml_code, barcode, brand, name, price) VALUES (?, ?, ?, ?, ?)',
            (ml_code, p.get('barcode_reader', p.get('product_barcode', '')),
             p['brand'], p['name'], p['price'])
        )
    conn.commit()
    conn.close()


@app.route('/')
def index():
    return render_template('index.html')


def get_stock_remaining(conn, ml_code):
    stocked = conn.execute(
        'SELECT COALESCE(SUM(quantity), 0) FROM inventory WHERE ml_code = ?', (ml_code,)
    ).fetchone()[0]
    sold = conn.execute(
        'SELECT COUNT(*) FROM sales WHERE ml_code = ? AND canceled = 0', (ml_code,)
    ).fetchone()[0]
    return stocked, sold, stocked - sold


def find_product(conn, code):
    """ml_code 또는 barcode(리더기)로 제품 검색"""
    row = conn.execute(
        'SELECT * FROM products WHERE ml_code = ?', (code,)
    ).fetchone()
    if row:
        return row
    return conn.execute(
        'SELECT * FROM products WHERE barcode = ? AND barcode != \'\'', (code,)
    ).fetchone()


@app.route('/api/scan/<code>')
def scan(code):
    conn = get_db()
    row = find_product(conn, code)
    if not row:
        conn.close()
        return jsonify({'found': False, 'code': code})
    stocked, sold, remaining = get_stock_remaining(conn, row['ml_code'])
    conn.close()
    return jsonify({
        'found': True,
        'ml_code': row['ml_code'],
        'barcode': row['barcode'] or '',
        'brand': row['brand'],
        'name': row['name'],
        'price': row['price'],
        'stocked': stocked, 'sold': sold, 'remaining': remaining,
    })


@app.route('/api/sell', methods=['POST'])
def sell():
    data = request.json
    conn = get_db()
    cur = conn.execute(
        'INSERT INTO sales (ml_code, brand, name, price, sold_at, canceled) VALUES (?, ?, ?, ?, ?, 0)',
        (data['ml_code'], data['brand'], data['name'], data['price'], datetime.now().isoformat())
    )
    sale_id = cur.lastrowid
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'id': sale_id})


@app.route('/api/sell-batch', methods=['POST'])
def sell_batch():
    data = request.json
    items = data.get('items', [])
    if not items:
        return jsonify({'success': False, 'error': '항목이 없습니다'}), 400
    conn = get_db()
    now = datetime.now().isoformat()
    for item in items:
        conn.execute(
            'INSERT INTO sales (ml_code, brand, name, price, sold_at, canceled) VALUES (?, ?, ?, ?, ?, 0)',
            (item['ml_code'], item['brand'], item['name'], item['price'], now)
        )
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'count': len(items)})


@app.route('/api/refund', methods=['POST'])
def refund():
    data = request.json
    code = data.get('ml_code', '')
    conn = get_db()
    row = find_product(conn, code)
    if not row:
        conn.close()
        return jsonify({'success': False, 'error': '등록되지 않은 제품'}), 404
    ml_code = row['ml_code']
    sale = conn.execute(
        'SELECT id FROM sales WHERE ml_code = ? AND canceled = 0 ORDER BY id DESC LIMIT 1',
        (ml_code,)
    ).fetchone()
    if not sale:
        conn.close()
        return jsonify({'success': False, 'error': '취소할 판매 내역이 없습니다'}), 404
    conn.execute('UPDATE sales SET canceled = 1 WHERE id = ?', (sale['id'],))
    conn.commit()
    _, _, remaining = get_stock_remaining(conn, ml_code)
    conn.close()
    return jsonify({'success': True, 'sale_id': sale['id'], 'remaining': remaining})


@app.route('/api/exchange', methods=['POST'])
def exchange():
    data = request.json
    return_code = data.get('return_ml_code', '')
    new_item = data.get('new_item', {})
    conn = get_db()
    ret_product = find_product(conn, return_code)
    if not ret_product:
        conn.close()
        return jsonify({'success': False, 'error': '반품 제품을 찾을 수 없습니다'}), 404
    sale = conn.execute(
        'SELECT id FROM sales WHERE ml_code = ? AND canceled = 0 ORDER BY id DESC LIMIT 1',
        (ret_product['ml_code'],)
    ).fetchone()
    if not sale:
        conn.close()
        return jsonify({'success': False, 'error': '취소할 판매 내역이 없습니다'}), 404
    conn.execute('UPDATE sales SET canceled = 1 WHERE id = ?', (sale['id'],))
    conn.execute(
        'INSERT INTO sales (ml_code, brand, name, price, sold_at, canceled) VALUES (?, ?, ?, ?, ?, 0)',
        (new_item['ml_code'], new_item['brand'], new_item['name'], new_item['price'],
         datetime.now().isoformat())
    )
    conn.commit()
    conn.close()
    return jsonify({'success': True})


@app.route('/api/cancel/<int:sale_id>', methods=['POST'])
def cancel(sale_id):
    conn = get_db()
    conn.execute('UPDATE sales SET canceled = 1 WHERE id = ?', (sale_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


@app.route('/api/recent')
def recent():
    conn = get_db()
    rows = conn.execute(
        'SELECT * FROM sales ORDER BY id DESC LIMIT 5'
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/dashboard')
def dashboard():
    target_date = request.args.get('date', date.today().isoformat())
    conn = get_db()

    today = conn.execute('''
        SELECT COALESCE(SUM(price), 0) as total_revenue, COUNT(*) as total_count
        FROM sales WHERE canceled = 0 AND DATE(sold_at) = ?
    ''', (target_date,)).fetchone()

    brands = conn.execute('''
        SELECT brand, SUM(price) as revenue, COUNT(*) as count
        FROM sales WHERE canceled = 0 AND DATE(sold_at) = ?
        GROUP BY brand ORDER BY revenue DESC
    ''', (target_date,)).fetchall()

    skus = conn.execute('''
        SELECT ml_code, brand, name, price, COUNT(*) as count, SUM(price) as revenue
        FROM sales WHERE canceled = 0 AND DATE(sold_at) = ?
        GROUP BY ml_code ORDER BY count DESC
    ''', (target_date,)).fetchall()

    daily = conn.execute('''
        SELECT DATE(sold_at) as sale_date, SUM(price) as revenue, COUNT(*) as count
        FROM sales WHERE canceled = 0
        GROUP BY DATE(sold_at) ORDER BY sale_date
    ''').fetchall()

    total = conn.execute('''
        SELECT COALESCE(SUM(price), 0) as total_revenue, COUNT(*) as total_count
        FROM sales WHERE canceled = 0
    ''').fetchone()

    conn.close()
    return jsonify({
        'today': dict(today),
        'brands': [dict(r) for r in brands],
        'skus': [dict(r) for r in skus],
        'daily': [dict(r) for r in daily],
        'total': dict(total),
    })


@app.route('/api/products')
def products_list():
    conn = get_db()
    rows = conn.execute('SELECT * FROM products ORDER BY brand, name').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/products/upload', methods=['POST'])
def upload_products():
    if 'file' not in request.files:
        return jsonify({'success': False, 'error': '파일이 없습니다'}), 400
    file = request.files['file']
    if not file.filename.endswith('.csv'):
        return jsonify({'success': False, 'error': 'CSV 파일만 업로드 가능합니다'}), 400

    try:
        content = file.stream.read().decode('utf-8-sig')
        reader = csv.DictReader(io.StringIO(content))
        products = []
        for row in reader:
            ml_code = row.get('ml_code', row.get('ml코드', row.get('제품코드',
                     row.get('barcode', row.get('바코드', ''))))).strip()
            brand = row.get('brand', row.get('브랜드', '')).strip()
            name = row.get('name', row.get('제품명', '')).strip()
            price_str = row.get('price', row.get('가격', '0')).strip().replace(',', '')
            barcode = row.get('barcode_reader', row.get('바코드(리더기)', '')).strip()
            if not ml_code or not brand or not name:
                continue
            products.append({
                'ml_code': ml_code, 'barcode': barcode,
                'brand': brand, 'name': name, 'price': int(price_str),
            })

        if not products:
            return jsonify({'success': False, 'error': '유효한 제품 데이터가 없습니다'}), 400

        conn = get_db()
        for p in products:
            conn.execute(
                'INSERT OR REPLACE INTO products (ml_code, barcode, brand, name, price) VALUES (?, ?, ?, ?, ?)',
                (p['ml_code'], p['barcode'], p['brand'], p['name'], p['price'])
            )
        conn.commit()
        conn.close()

        sync_products_json()
        return jsonify({'success': True, 'count': len(products)})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/products/<ml_code>', methods=['DELETE'])
def delete_product(ml_code):
    conn = get_db()
    conn.execute('DELETE FROM products WHERE ml_code = ?', (ml_code,))
    conn.commit()
    conn.close()
    sync_products_json()
    return jsonify({'success': True})


@app.route('/api/products/reset', methods=['POST'])
def reset_products():
    conn = get_db()
    conn.execute('DELETE FROM products')
    conn.commit()
    conn.close()
    with open(PRODUCTS_PATH, 'w', encoding='utf-8') as f:
        json.dump([], f)
    return jsonify({'success': True})


@app.route('/api/export/products')
def export_products():
    conn = get_db()
    rows = conn.execute(
        "SELECT ml_code, COALESCE(barcode, '') as barcode, brand, name, price FROM products ORDER BY brand, name"
    ).fetchall()
    conn.close()
    return make_csv_response(
        [tuple(r) for r in rows],
        ['ml코드', '바코드(리더기)', '브랜드', '제품명', '가격'],
        f'viral_market_products_{date.today().isoformat()}.csv'
    )


def sync_products_json():
    conn = get_db()
    rows = conn.execute('SELECT * FROM products ORDER BY brand, name').fetchall()
    conn.close()
    with open(PRODUCTS_PATH, 'w', encoding='utf-8') as f:
        json.dump([dict(r) for r in rows], f, ensure_ascii=False, indent=2)


# === 재고 ===

@app.route('/api/inventory', methods=['POST'])
def add_inventory():
    data = request.json
    code = data.get('ml_code', data.get('barcode', ''))
    conn = get_db()
    row = find_product(conn, code)
    if not row:
        conn.close()
        return jsonify({'success': False, 'error': '등록되지 않은 코드'}), 404
    ml_code = row['ml_code']
    conn.execute(
        'INSERT INTO inventory (ml_code, quantity, memo, created_at) VALUES (?, ?, ?, ?)',
        (ml_code, data['quantity'], data.get('memo', ''), datetime.now().isoformat())
    )
    conn.commit()
    _, _, remaining = get_stock_remaining(conn, ml_code)
    conn.close()
    return jsonify({'success': True, 'remaining': remaining})


@app.route('/api/inventory')
def inventory_status():
    brand_filter = request.args.get('brand', '')
    conn = get_db()
    rows = conn.execute('''
        SELECT p.ml_code, p.barcode, p.brand, p.name, p.price,
               COALESCE(i.stocked, 0) as stocked,
               COALESCE(s.sold, 0) as sold,
               COALESCE(i.stocked, 0) - COALESCE(s.sold, 0) as remaining
        FROM products p
        LEFT JOIN (SELECT ml_code, SUM(quantity) as stocked FROM inventory GROUP BY ml_code) i
            ON p.ml_code = i.ml_code
        LEFT JOIN (SELECT ml_code, COUNT(*) as sold FROM sales WHERE canceled = 0 GROUP BY ml_code) s
            ON p.ml_code = s.ml_code
        WHERE (? = '' OR p.brand = ?)
        ORDER BY p.brand, p.name
    ''', (brand_filter, brand_filter)).fetchall()

    brand_summary = conn.execute('''
        SELECT p.brand,
               COALESCE(SUM(i.stocked), 0) as stocked,
               COALESCE(SUM(s.sold), 0) as sold,
               COALESCE(SUM(i.stocked), 0) - COALESCE(SUM(s.sold), 0) as remaining
        FROM products p
        LEFT JOIN (SELECT ml_code, SUM(quantity) as stocked FROM inventory GROUP BY ml_code) i
            ON p.ml_code = i.ml_code
        LEFT JOIN (SELECT ml_code, COUNT(*) as sold FROM sales WHERE canceled = 0 GROUP BY ml_code) s
            ON p.ml_code = s.ml_code
        GROUP BY p.brand ORDER BY p.brand
    ''').fetchall()

    conn.close()
    return jsonify({
        'items': [dict(r) for r in rows],
        'brands': [dict(r) for r in brand_summary],
    })


@app.route('/api/inventory/upload', methods=['POST'])
def upload_inventory():
    if 'file' not in request.files:
        return jsonify({'success': False, 'error': '파일이 없습니다'}), 400
    file = request.files['file']
    if not file.filename.endswith('.csv'):
        return jsonify({'success': False, 'error': 'CSV 파일만 업로드 가능합니다'}), 400

    try:
        content = file.stream.read().decode('utf-8-sig')
        reader = csv.DictReader(io.StringIO(content))
        conn = get_db()
        added = 0
        skipped = []
        memo = request.form.get('memo', 'CSV 일괄 입고')
        for row in reader:
            code = row.get('ml_code', row.get('ml코드', row.get('제품코드',
                   row.get('barcode', row.get('바코드', ''))))).strip()
            qty_str = row.get('quantity', row.get('수량', '0')).strip().replace(',', '')
            if not code or not qty_str:
                continue
            try:
                qty = int(qty_str)
            except ValueError:
                continue
            if qty <= 0:
                continue
            product = find_product(conn, code)
            if not product:
                skipped.append(code)
                continue
            conn.execute(
                'INSERT INTO inventory (ml_code, quantity, memo, created_at) VALUES (?, ?, ?, ?)',
                (product['ml_code'], qty, memo, datetime.now().isoformat())
            )
            added += 1
        conn.commit()
        conn.close()

        msg = f'{added}개 제품 입고 완료'
        if skipped:
            msg += f' (미등록 코드 {len(skipped)}건 건너뜀: {", ".join(skipped[:5])})'
        return jsonify({'success': True, 'added': added, 'skipped': skipped, 'message': msg})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/inventory/log')
def inventory_log():
    conn = get_db()
    rows = conn.execute('''
        SELECT inv.id, inv.ml_code, p.brand, p.name, inv.quantity, inv.memo, inv.created_at
        FROM inventory inv
        JOIN products p ON inv.ml_code = p.ml_code
        ORDER BY inv.created_at DESC
    ''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/inventory/<int:inv_id>', methods=['DELETE'])
def delete_inventory(inv_id):
    conn = get_db()
    conn.execute('DELETE FROM inventory WHERE id = ?', (inv_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


# === CSV 내보내기 ===

def make_csv_response(rows, headers, filename):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(headers)
    writer.writerows(rows)
    return Response(
        output.getvalue(),
        mimetype='text/csv',
        headers={'Content-Disposition': f'attachment; filename={filename}'}
    )


@app.route('/api/export/sales')
def export_sales():
    conn = get_db()
    rows = conn.execute('''
        SELECT sold_at, ml_code, brand, name, price,
               CASE WHEN canceled THEN '취소' ELSE '완료' END as status
        FROM sales ORDER BY sold_at DESC
    ''').fetchall()
    conn.close()
    return make_csv_response(
        [tuple(r) for r in rows],
        ['판매시각', 'ml코드', '브랜드', '제품명', '가격', '상태'],
        f'viral_market_sales_{date.today().isoformat()}.csv'
    )


@app.route('/api/export/brands')
def export_brands():
    conn = get_db()
    rows = conn.execute('''
        SELECT brand, COUNT(*) as count, SUM(price) as revenue
        FROM sales WHERE canceled = 0
        GROUP BY brand ORDER BY revenue DESC
    ''').fetchall()
    conn.close()
    return make_csv_response(
        [tuple(r) for r in rows],
        ['브랜드', '판매수량', '매출액'],
        f'viral_market_brands_{date.today().isoformat()}.csv'
    )


@app.route('/api/export/skus')
def export_skus():
    conn = get_db()
    rows = conn.execute('''
        SELECT ml_code, brand, name, price, COUNT(*) as count, SUM(price) as revenue
        FROM sales WHERE canceled = 0
        GROUP BY ml_code ORDER BY count DESC
    ''').fetchall()
    conn.close()
    return make_csv_response(
        [tuple(r) for r in rows],
        ['ml코드', '브랜드', '제품명', '단가', '판매수량', '매출액'],
        f'viral_market_skus_{date.today().isoformat()}.csv'
    )


@app.route('/api/export/inventory')
def export_inventory():
    conn = get_db()
    rows = conn.execute('''
        SELECT p.ml_code, COALESCE(p.barcode, '') as barcode, p.brand, p.name, p.price,
               COALESCE(i.stocked, 0) as stocked,
               COALESCE(s.sold, 0) as sold,
               COALESCE(i.stocked, 0) - COALESCE(s.sold, 0) as remaining
        FROM products p
        LEFT JOIN (SELECT ml_code, SUM(quantity) as stocked FROM inventory GROUP BY ml_code) i
            ON p.ml_code = i.ml_code
        LEFT JOIN (SELECT ml_code, COUNT(*) as sold FROM sales WHERE canceled = 0 GROUP BY ml_code) s
            ON p.ml_code = s.ml_code
        ORDER BY p.brand, p.name
    ''').fetchall()
    conn.close()
    return make_csv_response(
        [tuple(r) for r in rows],
        ['ml코드', '바코드(리더기)', '브랜드', '제품명', '단가', '입고수량', '판매수량', '잔여재고'],
        f'viral_market_inventory_{date.today().isoformat()}.csv'
    )


# gunicorn/직접 실행 모두에서 DB 초기화 보장
init_db()
load_products()

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    debug = os.environ.get('FLASK_ENV') != 'production'
    print('=== Viral Market POS ===')
    print(f'http://localhost:{port} 에서 접속하세요')
    app.run(host='0.0.0.0', port=port, debug=debug)
