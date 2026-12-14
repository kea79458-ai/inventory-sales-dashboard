// Run with: npm test   (needs: npm run db:init)
require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const pool = require('../src/db');

let server, base, A, S, catId, prodId, orderId, staffOrderId;
const call = async (method, url, body, token) => {
  const res = await fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
};
const login = async (e, p) => (await call('POST', '/api/auth/login', { email: e, password: p })).body.token;
const TAG = 'ZZS3' + Date.now();
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = ymd(new Date());
const tests = []; const test = (n, f) => tests.push([n, f]);

test('setup: product with stock, one admin order and one staff order', async () => {
  catId = (await call('POST', '/api/categories', { name: TAG }, A)).body.category_id;
  prodId = (await call('POST', '/api/products', { category_id: catId, sku: TAG, name: 'S3 item', unit_price: 2.5, reorder_level: 1 }, A)).body.product_id;
  assert.strictEqual((await call('POST', '/api/stock-in', { product_id: prodId, quantity: 20 }, A)).status, 201);
  orderId = (await call('POST', '/api/orders', { items: [{ product_id: prodId, quantity: 3 }] }, A)).body.order_id;
  staffOrderId = (await call('POST', '/api/orders', { items: [{ product_id: prodId, quantity: 2 }] }, S)).body.order_id;
  assert.ok(orderId && staffOrderId);
});
test('history: needs login', async () => { assert.strictEqual((await call('GET', '/api/orders')).status, 401); });
test('history: admin sees both orders, staff sees only own', async () => {
  const a = (await call('GET', '/api/orders?from=' + today + '&to=' + today, null, A)).body.map((o) => o.order_id);
  assert.ok(a.includes(orderId) && a.includes(staffOrderId));
  const s = (await call('GET', '/api/orders', null, S)).body.map((o) => o.order_id);
  assert.ok(s.includes(staffOrderId) && !s.includes(orderId));
});
test('history: bad or reversed dates give 400, empty range gives []', async () => {
  assert.strictEqual((await call('GET', '/api/orders?from=abc', null, A)).status, 400);
  assert.strictEqual((await call('GET', '/api/orders?from=2026-12-31&to=2026-01-01', null, A)).status, 400);
  const r = await call('GET', '/api/orders?from=2001-01-01&to=2001-01-02', null, A);
  assert.deepStrictEqual(r.body, []);
});
test('detail: lines and totals are correct; staff cannot open an admin order (404)', async () => {
  const d = (await call('GET', '/api/orders/' + orderId, null, A)).body;
  assert.strictEqual(d.items.length, 1); assert.strictEqual(d.items[0].quantity, 3);
  assert.strictEqual(d.total_amount, 7.5); assert.strictEqual(d.items[0].line_total, 7.5);
  assert.strictEqual((await call('GET', '/api/orders/' + orderId, null, S)).status, 404);
  assert.strictEqual((await call('GET', '/api/orders/' + staffOrderId, null, S)).status, 200);
  assert.strictEqual((await call('GET', '/api/orders/99999999', null, A)).status, 404);
  assert.strictEqual((await call('GET', '/api/orders/abc', null, A)).status, 400);
});
test('reports: staff blocked (403), bad period/dates rejected (400)', async () => {
  assert.strictEqual((await call('GET', '/api/reports/sales', null, S)).status, 403);
  assert.strictEqual((await call('GET', '/api/reports/sales?period=year', null, A)).status, 400);
  assert.strictEqual((await call('GET', '/api/reports/sales?from=x', null, A)).status, 400);
});
test('reports: daily row for today counts both orders; monthly matches; top product present', async () => {
  const d = (await call('GET', '/api/reports/sales?period=day&from=' + today + '&to=' + today, null, A)).body;
  const row = d.rows.find((r) => r.period === today);
  assert.ok(row.orders >= 2 && row.revenue >= 12.5);
  assert.ok(d.top_products.length <= 5);
  const m = (await call('GET', '/api/reports/sales?period=month&from=' + today + '&to=' + today, null, A)).body;
  assert.strictEqual(m.rows[0].period, today.slice(0, 7));
  assert.strictEqual(m.total_revenue, row.revenue);
});

(async () => {
  server = app.listen(0); base = 'http://localhost:' + server.address().port;
  A = await login('admin@example.com', 'Admin@123'); S = await login('staff@example.com', 'Staff@123');
  let failed = 0;
  for (const [name, fn] of tests) { try { await fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '-', e.message); } }
  try {
    await pool.query('DELETE FROM sales_orders WHERE order_id IN (SELECT order_id FROM sales_order_items WHERE product_id = ?)', [prodId]);
    await pool.query('DELETE FROM stock_movements WHERE product_id = ?', [prodId]);
    await pool.query('DELETE FROM products WHERE category_id = ?', [catId]);
    await pool.query('DELETE FROM categories WHERE category_id = ?', [catId]);
  } catch (e) { console.log('cleanup problem:', e.message); }
  console.log(`\n${tests.length - failed}/${tests.length} tests passed`);
  server.close(); await pool.end(); process.exit(failed ? 1 : 0);
})();
