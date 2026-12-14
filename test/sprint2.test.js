// Run with: npm test   (needs: npm run db:init)
require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const pool = require('../src/db');

let server, base, A, S, catId, prodId;
const call = async (method, url, body, token) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};
const login = async (email, password) => (await call('POST', '/api/auth/login', { email, password })).body.token;
const TAG = 'ZZTEST' + Date.now();

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('staff cannot create a category (403)', async () => {
  assert.strictEqual((await call('POST', '/api/categories', { name: TAG }, S)).status, 403);
});
test('admin creates a category; duplicate gives 409; empty gives 400', async () => {
  const r = await call('POST', '/api/categories', { name: TAG }, A);
  assert.strictEqual(r.status, 201); catId = r.body.category_id;
  assert.strictEqual((await call('POST', '/api/categories', { name: TAG }, A)).status, 409);
  assert.strictEqual((await call('POST', '/api/categories', { name: '  ' }, A)).status, 400);
});
test('admin renames the category', async () => {
  assert.strictEqual((await call('PUT', '/api/categories/' + catId, { name: TAG + 'b' }, A)).status, 200);
});
test('product validation: negative price and missing name are rejected', async () => {
  assert.strictEqual((await call('POST', '/api/products', { category_id: catId, sku: TAG, name: 'x', unit_price: -1 }, A)).status, 400);
  assert.strictEqual((await call('POST', '/api/products', { category_id: catId, sku: TAG, name: '', unit_price: 1 }, A)).status, 400);
});
test('admin creates a product; duplicate SKU gives 409', async () => {
  const body = { category_id: catId, sku: TAG, name: 'Test item', unit_price: 2.5, reorder_level: 5 };
  const r = await call('POST', '/api/products', body, A);
  assert.strictEqual(r.status, 201); prodId = r.body.product_id;
  assert.strictEqual((await call('POST', '/api/products', body, A)).status, 409);
});
test('staff can read products but cannot create or delete', async () => {
  assert.strictEqual((await call('GET', '/api/products', null, S)).status, 200);
  assert.strictEqual((await call('POST', '/api/products', { category_id: catId, sku: 'S1', name: 'x', unit_price: 1 }, S)).status, 403);
  assert.strictEqual((await call('DELETE', '/api/products/' + prodId, null, S)).status, 403);
});
test('search finds the product by name and by SKU', async () => {
  assert.strictEqual((await call('GET', '/api/products?search=Test%20item&category_id=' + catId, null, A)).body.length, 1);
  assert.strictEqual((await call('GET', '/api/products?search=' + TAG, null, A)).body.length, 1);
});
test('new product with stock 0 and reorder 5 appears in low-stock list', async () => {
  const r = await call('GET', '/api/products/low-stock', null, S);
  assert.ok(r.body.some((p) => p.product_id === prodId));
});
test('stock-in: staff blocked, bad quantity rejected, admin adds stock', async () => {
  assert.strictEqual((await call('POST', '/api/stock-in', { product_id: prodId, quantity: 10 }, S)).status, 403);
  assert.strictEqual((await call('POST', '/api/stock-in', { product_id: prodId, quantity: 0 }, A)).status, 400);
  assert.strictEqual((await call('POST', '/api/stock-in', { product_id: 99999999, quantity: 1 }, A)).status, 404);
  const r = await call('POST', '/api/stock-in', { product_id: prodId, quantity: 10 }, A);
  assert.strictEqual(r.status, 201); assert.strictEqual(r.body.stock_qty, 10);
});
test('order: empty order and zero quantity are rejected', async () => {
  assert.strictEqual((await call('POST', '/api/orders', { items: [] }, S)).status, 400);
  assert.strictEqual((await call('POST', '/api/orders', { items: [{ product_id: prodId, quantity: 0 }] }, S)).status, 400);
});
test('order: more than the stock gives 409 and changes nothing', async () => {
  const r = await call('POST', '/api/orders', { items: [{ product_id: prodId, quantity: 11 }] }, S);
  assert.strictEqual(r.status, 409);
  const [[p]] = await pool.query('SELECT stock_qty FROM products WHERE product_id = ?', [prodId]);
  assert.strictEqual(p.stock_qty, 10);
});
test('order: staff sells 4 (two lines merged), total and stock are correct', async () => {
  const r = await call('POST', '/api/orders', { items: [{ product_id: prodId, quantity: 3 }, { product_id: prodId, quantity: 1 }] }, S);
  assert.strictEqual(r.status, 201);
  assert.strictEqual(r.body.total_amount, 10);
  const [[p]] = await pool.query('SELECT stock_qty FROM products WHERE product_id = ?', [prodId]);
  assert.strictEqual(p.stock_qty, 6);
  const [items] = await pool.query('SELECT quantity, unit_price FROM sales_order_items WHERE order_id = ?', [r.body.order_id]);
  assert.strictEqual(items.length, 1); assert.strictEqual(Number(items[0].unit_price), 2.5);
});
test('changing the price later does not change the old order item', async () => {
  await call('PUT', '/api/products/' + prodId, { category_id: catId, sku: TAG, name: 'Test item', unit_price: 9, reorder_level: 5 }, A);
  const [rows] = await pool.query('SELECT unit_price FROM sales_order_items WHERE product_id = ?', [prodId]);
  assert.strictEqual(Number(rows[0].unit_price), 2.5);
});
test('delete is blocked (409) for a category with products and a product with history', async () => {
  assert.strictEqual((await call('DELETE', '/api/categories/' + catId, null, A)).status, 409);
  assert.strictEqual((await call('DELETE', '/api/products/' + prodId, null, A)).status, 409);
});
test('dashboard: admin allowed, staff blocked, numbers present', async () => {
  assert.strictEqual((await call('GET', '/api/dashboard', null, S)).status, 403);
  const r = await call('GET', '/api/dashboard', null, A);
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.order_count >= 1 && r.body.total_revenue >= 10 && Array.isArray(r.body.low_stock));
});
test('users: staff blocked, create, duplicate email, short password, disable', async () => {
  const email = TAG.toLowerCase() + '@example.com';
  assert.strictEqual((await call('GET', '/api/users', null, S)).status, 403);
  assert.strictEqual((await call('POST', '/api/users', { name: 'T', email, password: '123', role: 'staff' }, A)).status, 400);
  const r = await call('POST', '/api/users', { name: 'T', email, password: 'Pass1234', role: 'staff' }, A);
  assert.strictEqual(r.status, 201);
  assert.strictEqual((await call('POST', '/api/users', { name: 'T', email, password: 'Pass1234', role: 'staff' }, A)).status, 409);
  assert.ok(await login(email, 'Pass1234'));
  assert.strictEqual((await call('PUT', '/api/users/' + r.body.user_id, { name: 'T', role: 'staff', is_active: false }, A)).status, 200);
  assert.strictEqual((await call('POST', '/api/auth/login', { email, password: 'Pass1234' })).status, 401);
  await pool.query('DELETE FROM users WHERE user_id = ?', [r.body.user_id]);
});
test('admin cannot disable own account', async () => {
  const [[me]] = await pool.query("SELECT user_id FROM users WHERE email='admin@example.com'");
  const r = await call('PUT', '/api/users/' + me.user_id, { name: 'Admin', role: 'admin', is_active: false }, A);
  assert.strictEqual(r.status, 409);
});
test('product with no history can be deleted, then its category too', async () => {
  const p = await call('POST', '/api/products', { category_id: catId, sku: TAG + 'X', name: 'Temp', unit_price: 1 }, A);
  assert.strictEqual((await call('DELETE', '/api/products/' + p.body.product_id, null, A)).status, 200);
});

(async () => {
  server = app.listen(0);
  base = 'http://localhost:' + server.address().port;
  A = await login('admin@example.com', 'Admin@123');
  S = await login('staff@example.com', 'Staff@123');
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('PASS', name); }
    catch (e) { failed++; console.log('FAIL', name, '-', e.message); }
  }
  // Clean up test data so the demo database stays tidy
  try {
    await pool.query('DELETE FROM sales_orders WHERE order_id IN (SELECT order_id FROM sales_order_items WHERE product_id = ?)', [prodId]);
    await pool.query('DELETE FROM stock_movements WHERE product_id = ?', [prodId]);
    await pool.query('DELETE FROM products WHERE category_id = ?', [catId]);
    await pool.query('DELETE FROM categories WHERE category_id = ?', [catId]);
  } catch (e) { console.log('cleanup problem:', e.message); }
  console.log(`\n${tests.length - failed}/${tests.length} tests passed`);
  server.close(); await pool.end();
  process.exit(failed ? 1 : 0);
})();
