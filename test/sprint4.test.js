// Sprint 4 regression tests: one test per bug fixed (see Bug Log). Run: node test/sprint4.test.js
require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const pool = require('../src/db');

let server, base, A, prodId, catId;
const call = async (method, url, body, token, raw) => {
  const res = await fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: raw !== undefined ? raw : body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await res.json(); } catch (e) { j = null; }
  return { status: res.status, body: j };
};
const TAG = 'ZZS4' + Date.now();
const tests = []; const test = (n, f) => tests.push([n, f]);

test('setup: category and product', async () => {
  catId = (await call('POST', '/api/categories', { name: TAG }, A)).body.category_id;
  prodId = (await call('POST', '/api/products', { category_id: catId, sku: TAG, name: 'S4 item', unit_price: 1.5, reorder_level: 1 }, A)).body.product_id;
  assert.ok(catId && prodId);
});
test('BUG-01: price with 3 decimals is rejected (400)', async () => {
  const r = await call('POST', '/api/products', { category_id: catId, sku: TAG + 'a', name: 'x', unit_price: 1.239, reorder_level: 1 }, A);
  assert.strictEqual(r.status, 400);
  assert.strictEqual((await call('POST', '/api/products', { category_id: catId, sku: TAG + 'b', name: 'x', unit_price: 1.25, reorder_level: 1 }, A)).status, 201);
});
test('BUG-02: huge reorder level gives 400, not 500', async () => {
  const r = await call('POST', '/api/products', { category_id: catId, sku: TAG + 'c', name: 'x', unit_price: 1, reorder_level: 99999999999 }, A);
  assert.strictEqual(r.status, 400);
});
test('BUG-03: product filter with category_id=abc gives 400, not 500', async () => {
  assert.strictEqual((await call('GET', '/api/products?category_id=abc', null, A)).status, 400);
  assert.strictEqual((await call('GET', '/api/products?category_id=' + catId, null, A)).status, 200);
});
test('BUG-04: huge stock-in gives 400, not 500; normal stock-in still works', async () => {
  assert.strictEqual((await call('POST', '/api/stock-in', { product_id: prodId, quantity: 99999999999 }, A)).status, 400);
  assert.strictEqual((await call('POST', '/api/stock-in', { product_id: prodId, quantity: 10 }, A)).status, 201);
});
test('BUG-05: broken JSON body gives a JSON 400 answer', async () => {
  const r = await call('POST', '/api/auth/login', null, null, '{bad');
  assert.strictEqual(r.status, 400);
  assert.ok(r.body && r.body.error);
});
test('cleanup', async () => {
  await pool.query('DELETE FROM stock_movements WHERE product_id IN (SELECT product_id FROM products WHERE category_id = ?)', [catId]);
  await pool.query('DELETE FROM products WHERE category_id = ?', [catId]);
  await pool.query('DELETE FROM categories WHERE category_id = ?', [catId]);
});

(async () => {
  server = app.listen(0); base = 'http://localhost:' + server.address().port;
  A = (await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'Admin@123' })).body.token;
  let pass = 0;
  for (const [name, fn] of tests) {
    try { await fn(); pass++; console.log('PASS ' + name); }
    catch (e) { console.log('FAIL ' + name + ' - ' + e.message); }
  }
  console.log(`${pass}/${tests.length} tests passed`);
  server.close(); await pool.end();
  process.exit(pass === tests.length ? 0 : 1);
})();
