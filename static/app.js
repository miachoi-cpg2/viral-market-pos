// 탭 전환
document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.tab;
        document.getElementById(target).classList.add('active');

        if (target === 'scan') {
            document.getElementById('barcode-input').focus();
            loadRecent();
        } else if (target === 'dashboard') {
            loadDashboard();
        } else if (target === 'inventory') {
            loadInventory();
        } else if (target === 'products') {
            loadProducts();
        }
    });
});

// 금액 포맷
function formatPrice(n) {
    return Number(n).toLocaleString('ko-KR') + '원';
}

// 시간 포맷
function formatTime(iso) {
    const d = new Date(iso);
    return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// 토스트 알림
function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2000);
}

// 장바구니
let cart = [];

const barcodeInput = document.getElementById('barcode-input');
const notFound = document.getElementById('not-found');
const cartArea = document.getElementById('cart-area');

barcodeInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        const barcode = barcodeInput.value.trim();
        if (!barcode) return;

        try {
            const res = await fetch(`/api/scan/${barcode}`);
            const data = await res.json();

            if (data.found) {
                cart.push({
                    ml_code: data.ml_code,
                    brand: data.brand,
                    name: data.name,
                    price: data.price,
                });
                renderCart();
                notFound.classList.add('hidden');
                toast(`${data.name} 추가`);
            } else {
                document.getElementById('unknown-barcode').textContent = barcode;
                notFound.classList.remove('hidden');
            }
        } catch (err) {
            toast('서버 연결 오류');
        }

        barcodeInput.value = '';
        barcodeInput.focus();
    }
});

function renderCart() {
    const tbody = document.querySelector('#cart-table tbody');
    tbody.innerHTML = '';
    if (cart.length === 0) {
        cartArea.classList.add('hidden');
        return;
    }
    cartArea.classList.remove('hidden');
    let total = 0;
    cart.forEach((item, i) => {
        total += item.price;
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${i + 1}</td>
            <td>${item.brand}</td>
            <td>${item.name}</td>
            <td>${formatPrice(item.price)}</td>
            <td><button class="btn btn-danger" onclick="removeFromCart(${i})">X</button></td>
        `;
        tbody.appendChild(tr);
    });
    document.getElementById('cart-count').textContent = `총 ${cart.length}개`;
    document.getElementById('cart-total').textContent = `합계 ${formatPrice(total)}`;
}

function removeFromCart(index) {
    cart.splice(index, 1);
    renderCart();
    barcodeInput.focus();
}

// 결제 완료
document.getElementById('btn-checkout').addEventListener('click', async () => {
    if (cart.length === 0) return;
    try {
        const res = await fetch('/api/sell-batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: cart })
        });
        const data = await res.json();
        if (data.success) {
            toast(`${data.count}건 판매 완료`);
            cart = [];
            renderCart();
            loadRecent();
        }
    } catch (err) {
        toast('판매 기록 실패');
    }
    barcodeInput.focus();
});

// 전체 취소
document.getElementById('btn-clear-cart').addEventListener('click', () => {
    if (cart.length === 0) return;
    if (!confirm('장바구니를 비우시겠습니까?')) return;
    cart = [];
    renderCart();
    barcodeInput.focus();
});

// not-found 닫기
document.getElementById('btn-dismiss').addEventListener('click', () => {
    notFound.classList.add('hidden');
    barcodeInput.value = '';
    barcodeInput.focus();
});

// === 환불/교환 ===
let refundProduct = null;
let exchangeNewProduct = null;

const refundToggle = document.getElementById('refund-toggle');
const refundBody = document.getElementById('refund-body');
const refundInput = document.getElementById('refund-input');
const refundProductEl = document.getElementById('refund-product');
const refundActions = document.getElementById('refund-actions');
const refundStep1 = document.getElementById('refund-step1');
const refundStep2 = document.getElementById('refund-step2');
const exchangeInput = document.getElementById('exchange-input');
const exchangeProductEl = document.getElementById('exchange-product');
const exchangeActions = document.getElementById('exchange-actions');

refundToggle.addEventListener('click', () => {
    refundBody.classList.toggle('hidden');
    refundToggle.querySelector('.refund-toggle-icon').textContent =
        refundBody.classList.contains('hidden') ? '\u25BE' : '\u25B4';
    if (!refundBody.classList.contains('hidden')) refundInput.focus();
});

refundInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = refundInput.value.trim();
    if (!code) return;
    try {
        const res = await fetch(`/api/scan/${code}`);
        const data = await res.json();
        if (data.found) {
            refundProduct = data;
            refundProductEl.textContent = `${data.brand} / ${data.name} / ${formatPrice(data.price)}`;
            refundProductEl.classList.remove('hidden');
            refundActions.classList.remove('hidden');
        } else {
            toast('등록되지 않은 제품입니다');
            refundProduct = null;
        }
    } catch (err) {
        toast('서버 연결 오류');
    }
    refundInput.value = '';
});

document.getElementById('btn-refund').addEventListener('click', async () => {
    if (!refundProduct) return;
    try {
        const res = await fetch('/api/refund', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ml_code: refundProduct.ml_code })
        });
        const data = await res.json();
        if (data.success) {
            toast(`${refundProduct.name} 환불 완료 (잔여재고 ${data.remaining}개)`);
            resetRefund();
            loadRecent();
        } else {
            toast(data.error);
        }
    } catch (err) {
        toast('환불 처리 실패');
    }
});

document.getElementById('btn-exchange').addEventListener('click', () => {
    if (!refundProduct) return;
    refundStep1.classList.add('hidden');
    refundStep2.classList.remove('hidden');
    exchangeInput.focus();
});

exchangeInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = exchangeInput.value.trim();
    if (!code) return;
    try {
        const res = await fetch(`/api/scan/${code}`);
        const data = await res.json();
        if (data.found) {
            exchangeNewProduct = data;
            exchangeProductEl.textContent = `${data.brand} / ${data.name} / ${formatPrice(data.price)}`;
            exchangeProductEl.classList.remove('hidden');
            exchangeActions.classList.remove('hidden');
        } else {
            toast('등록되지 않은 제품입니다');
        }
    } catch (err) {
        toast('서버 연결 오류');
    }
    exchangeInput.value = '';
});

document.getElementById('btn-exchange-confirm').addEventListener('click', async () => {
    if (!refundProduct || !exchangeNewProduct) return;
    try {
        const res = await fetch('/api/exchange', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                return_ml_code: refundProduct.ml_code,
                new_item: {
                    ml_code: exchangeNewProduct.ml_code,
                    brand: exchangeNewProduct.brand,
                    name: exchangeNewProduct.name,
                    price: exchangeNewProduct.price,
                }
            })
        });
        const data = await res.json();
        if (data.success) {
            toast(`교환 완료: ${refundProduct.name} → ${exchangeNewProduct.name}`);
            resetRefund();
            loadRecent();
        } else {
            toast(data.error);
        }
    } catch (err) {
        toast('교환 처리 실패');
    }
});

document.getElementById('btn-refund-cancel').addEventListener('click', resetRefund);
document.getElementById('btn-exchange-cancel').addEventListener('click', resetRefund);

function resetRefund() {
    refundProduct = null;
    exchangeNewProduct = null;
    refundProductEl.classList.add('hidden');
    refundActions.classList.add('hidden');
    exchangeProductEl.classList.add('hidden');
    exchangeActions.classList.add('hidden');
    refundStep1.classList.remove('hidden');
    refundStep2.classList.add('hidden');
    refundInput.value = '';
    exchangeInput.value = '';
}

// 최근 판매 내역
async function loadRecent() {
    try {
        const res = await fetch('/api/recent');
        const sales = await res.json();
        const tbody = document.querySelector('#recent-table tbody');
        tbody.innerHTML = '';

        if (sales.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#a1a1a6;padding:24px;">판매 내역이 없습니다</td></tr>';
            return;
        }

        sales.forEach(s => {
            const tr = document.createElement('tr');
            if (s.canceled) tr.className = 'canceled';
            tr.innerHTML = `
                <td>${formatTime(s.sold_at)}</td>
                <td>${s.brand}</td>
                <td>${s.name}</td>
                <td>${formatPrice(s.price)}</td>
                <td>${s.canceled ? '취소' : '완료'}</td>
                <td>${!s.canceled ? `<button class="btn btn-danger" onclick="cancelSale(${s.id})">취소</button>` : ''}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        console.error('최근 판매 로드 실패', err);
    }
}

// 판매 취소
async function cancelSale(id) {
    if (!confirm('이 판매를 취소하시겠습니까?')) return;

    try {
        const res = await fetch(`/api/cancel/${id}`, { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            toast('판매 취소됨');
            loadRecent();
        }
    } catch (err) {
        toast('취소 실패');
    }
}

// 대시보드
const dashboardDate = document.getElementById('dashboard-date');
dashboardDate.value = new Date().toISOString().split('T')[0];

dashboardDate.addEventListener('change', loadDashboard);

async function loadDashboard() {
    const dateVal = dashboardDate.value;
    try {
        const res = await fetch(`/api/dashboard?date=${dateVal}`);
        const data = await res.json();

        document.getElementById('today-revenue').textContent = formatPrice(data.today.total_revenue);
        document.getElementById('today-count').textContent = data.today.total_count + '건';
        document.getElementById('total-revenue').textContent = formatPrice(data.total.total_revenue);
        document.getElementById('total-count').textContent = data.total.total_count + '건';

        // 브랜드별
        const brandTbody = document.querySelector('#brand-table tbody');
        brandTbody.innerHTML = '';
        data.brands.forEach(b => {
            brandTbody.innerHTML += `<tr><td>${b.brand}</td><td>${b.count}건</td><td>${formatPrice(b.revenue)}</td></tr>`;
        });
        if (data.brands.length === 0) {
            brandTbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#a1a1a6;">데이터 없음</td></tr>';
        }

        // SKU별
        const skuTbody = document.querySelector('#sku-table tbody');
        skuTbody.innerHTML = '';
        data.skus.forEach(s => {
            skuTbody.innerHTML += `<tr><td style="font-family:monospace;font-size:12px">${s.ml_code}</td><td>${s.brand}</td><td>${s.name}</td><td>${formatPrice(s.price)}</td><td>${s.count}건</td><td>${formatPrice(s.revenue)}</td></tr>`;
        });
        if (data.skus.length === 0) {
            skuTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#a1a1a6;">데이터 없음</td></tr>';
        }

        // 일자별
        const dailyTbody = document.querySelector('#daily-table tbody');
        dailyTbody.innerHTML = '';
        data.daily.forEach(d => {
            dailyTbody.innerHTML += `<tr><td>${d.sale_date}</td><td>${d.count}건</td><td>${formatPrice(d.revenue)}</td></tr>`;
        });
        if (data.daily.length === 0) {
            dailyTbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#a1a1a6;">데이터 없음</td></tr>';
        }
    } catch (err) {
        console.error('대시보드 로드 실패', err);
    }
}

// 제품 목록
async function loadProducts() {
    try {
        const res = await fetch('/api/products');
        const products = await res.json();
        document.getElementById('product-count').textContent = products.length;

        const tbody = document.querySelector('#products-table tbody');
        tbody.innerHTML = '';
        products.forEach(p => {
            tbody.innerHTML += `<tr>
                <td style="font-family:monospace;font-size:12px">${p.ml_code}</td>
                <td style="font-family:monospace;font-size:12px;color:${p.barcode ? '#1d1d1f' : '#d2d2d7'}">${p.barcode || '미등록'}</td>
                <td>${p.brand}</td>
                <td>${p.name}</td>
                <td>${formatPrice(p.price)}</td>
                <td><button class="btn btn-danger" onclick="deleteProduct('${p.ml_code}')">삭제</button></td>
            </tr>`;
        });
    } catch (err) {
        console.error('제품 목록 로드 실패', err);
    }
}

// 제품 삭제
async function deleteProduct(ml_code) {
    if (!confirm('이 제품을 삭제하시겠습니까?')) return;
    try {
        const res = await fetch(`/api/products/${ml_code}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            toast('제품 삭제됨');
            loadProducts();
        }
    } catch (err) {
        toast('삭제 실패');
    }
}

// CSV 업로드
document.getElementById('btn-upload-csv').addEventListener('click', async () => {
    const fileInput = document.getElementById('csv-file');
    const resultEl = document.getElementById('upload-result');

    if (!fileInput.files.length) {
        toast('파일을 선택하세요');
        return;
    }

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);

    try {
        const res = await fetch('/api/products/upload', { method: 'POST', body: formData });
        const data = await res.json();

        resultEl.classList.remove('hidden', 'success', 'error');
        if (data.success) {
            resultEl.textContent = `${data.count}개 제품이 등록/수정되었습니다.`;
            resultEl.classList.add('success');
            fileInput.value = '';
            loadProducts();
        } else {
            resultEl.textContent = data.error;
            resultEl.classList.add('error');
        }
    } catch (err) {
        resultEl.classList.remove('hidden', 'success', 'error');
        resultEl.textContent = '업로드 실패';
        resultEl.classList.add('error');
    }
});

// 전체 초기화
document.getElementById('btn-reset-products').addEventListener('click', async () => {
    if (!confirm('모든 제품을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.')) return;
    if (!confirm('정말 전체 초기화하시겠습니까?')) return;

    try {
        const res = await fetch('/api/products/reset', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            toast('전체 제품 초기화됨');
            loadProducts();
        }
    } catch (err) {
        toast('초기화 실패');
    }
});

// === 재고 관리 ===

const invBarcodeInput = document.getElementById('inv-barcode');
const invQuantityInput = document.getElementById('inv-quantity');
const invMemoInput = document.getElementById('inv-memo');
const invPreview = document.getElementById('inv-product-preview');
const invBrandFilter = document.getElementById('inv-brand-filter');

// 입고 바코드 입력 시 제품 미리보기
invBarcodeInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        const barcode = invBarcodeInput.value.trim();
        if (!barcode) return;
        try {
            const res = await fetch(`/api/scan/${barcode}`);
            const data = await res.json();
            if (data.found) {
                invPreview.textContent = `${data.brand} / ${data.name} / ${formatPrice(data.price)} (현재 잔여: ${data.remaining}개)`;
                invPreview.classList.remove('hidden');
                invQuantityInput.focus();
            } else {
                invPreview.textContent = '등록되지 않은 바코드입니다';
                invPreview.classList.remove('hidden');
            }
        } catch (err) {
            toast('서버 연결 오류');
        }
    }
});

// 입고 등록 버튼
document.getElementById('btn-add-inventory').addEventListener('click', async () => {
    const barcode = invBarcodeInput.value.trim();
    const quantity = parseInt(invQuantityInput.value);
    const memo = invMemoInput.value.trim();

    if (!barcode) { toast('제품코드를 입력하세요'); return; }
    if (!quantity || quantity < 1) { toast('수량을 1 이상 입력하세요'); return; }

    try {
        const res = await fetch('/api/inventory', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ml_code: barcode, quantity, memo })
        });
        const data = await res.json();
        if (data.success) {
            toast(`입고 완료 (잔여: ${data.remaining}개)`);
            invBarcodeInput.value = '';
            invQuantityInput.value = '1';
            invMemoInput.value = '';
            invPreview.classList.add('hidden');
            invBarcodeInput.focus();
            loadInventory();
        } else {
            toast(data.error || '입고 실패');
        }
    } catch (err) {
        toast('입고 기록 실패');
    }
});

// CSV 일괄 입고 업로드
document.getElementById('btn-upload-inv-csv').addEventListener('click', async () => {
    const fileInput = document.getElementById('inv-csv-file');
    const resultEl = document.getElementById('inv-upload-result');

    if (!fileInput.files.length) {
        toast('파일을 선택하세요');
        return;
    }

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);

    try {
        const res = await fetch('/api/inventory/upload', { method: 'POST', body: formData });
        const data = await res.json();

        resultEl.classList.remove('hidden', 'success', 'error');
        if (data.success) {
            resultEl.textContent = data.message;
            resultEl.classList.add('success');
            fileInput.value = '';
            loadInventory();
        } else {
            resultEl.textContent = data.error;
            resultEl.classList.add('error');
        }
    } catch (err) {
        resultEl.classList.remove('hidden', 'success', 'error');
        resultEl.textContent = '업로드 실패';
        resultEl.classList.add('error');
    }
});

// 브랜드 필터
invBrandFilter.addEventListener('change', loadInventory);

// 재고 현황 로드
async function loadInventory() {
    const brand = invBrandFilter.value;
    try {
        const [invRes, logRes] = await Promise.all([
            fetch(`/api/inventory?brand=${encodeURIComponent(brand)}`),
            fetch('/api/inventory/log')
        ]);
        const invData = await invRes.json();
        const logData = await logRes.json();

        // 브랜드 필터 옵션 업데이트 (전체 데이터에서)
        const allRes = await fetch('/api/inventory?brand=');
        const allData = await allRes.json();
        const currentFilter = invBrandFilter.value;
        const brands = [...new Set(allData.items.map(i => i.brand))];
        invBrandFilter.innerHTML = '<option value="">전체</option>';
        brands.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b;
            opt.textContent = b;
            if (b === currentFilter) opt.selected = true;
            invBrandFilter.appendChild(opt);
        });

        // SKU별 현황
        const skuTbody = document.querySelector('#inv-sku-table tbody');
        skuTbody.innerHTML = '';
        invData.items.forEach(i => {
            if (i.stocked === 0 && i.sold === 0) return;
            const cls = i.remaining < 0 ? 'stock-negative' : i.remaining === 0 ? 'stock-zero' : '';
            skuTbody.innerHTML += `<tr>
                <td style="font-family:monospace;font-size:12px">${i.ml_code}</td>
                <td>${i.brand}</td>
                <td>${i.name}</td>
                <td>${formatPrice(i.price)}</td>
                <td>${i.stocked}개</td>
                <td>${i.sold}개</td>
                <td class="${cls}">${i.remaining}개</td>
            </tr>`;
        });
        if (skuTbody.innerHTML === '') {
            skuTbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#a1a1a6;">입고 또는 판매 기록이 없습니다</td></tr>';
        }

        // 입고 이력
        const logTbody = document.querySelector('#inv-log-table tbody');
        logTbody.innerHTML = '';
        logData.forEach(l => {
            logTbody.innerHTML += `<tr>
                <td>${formatTime(l.created_at)}</td>
                <td>${l.brand}</td>
                <td>${l.name}</td>
                <td>${l.quantity}개</td>
                <td>${l.memo || '-'}</td>
                <td><button class="btn btn-danger" onclick="deleteInventory(${l.id})">삭제</button></td>
            </tr>`;
        });
        if (logData.length === 0) {
            logTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#a1a1a6;">입고 이력이 없습니다</td></tr>';
        }
    } catch (err) {
        console.error('재고 로드 실패', err);
    }
}

// 입고 이력 삭제
async function deleteInventory(id) {
    if (!confirm('이 입고 기록을 삭제하시겠습니까?')) return;
    try {
        const res = await fetch(`/api/inventory/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            toast('입고 기록 삭제됨');
            loadInventory();
        }
    } catch (err) {
        toast('삭제 실패');
    }
}

// 초기 로드
loadRecent();

// 항상 바코드 입력에 포커스 유지 (스캔 탭일 때)
document.addEventListener('click', (e) => {
    if (document.getElementById('scan').classList.contains('active') &&
        !e.target.closest('button') && !e.target.closest('a') && !e.target.closest('input') && !e.target.closest('select')) {
        barcodeInput.focus();
    }
});
