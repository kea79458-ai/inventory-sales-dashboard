// Run with: npm test   (needs: npm run db:init)
require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const pool = require('../src/db');

let server, base, A, S, catId;
const productIds = [];
const call = async (method, url, body, token) => {
  const isCsv = typeof body === 'string';
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': isCsv ? 'text/csv' : 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body == null ? undefined : isCsv ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const login = async (email, password) => (await call('POST', '/api/auth/login', { email, password })).body.token;
const TAG = 'IM' + Date.now();
const refs = [TAG + '-A', TAG + '-B'];
const ORDER_DATE = '2099-04-05';
const tests = [];
const test = (name, run) => tests.push([name, run]);

test('setup: admin, staff, and products with no stock', async () => {
  catId = (await call('POST', '/api/categories', { name: TAG }, A)).body.category_id;
  for (const [index, sku] of [TAG + 'A', TAG + 'B'].entries()) {
    const result = await call('POST', '/api/products', {
      category_id: catId, sku, name: 'Imported item ' + index, unit_price: 1, reorder_level: 0,
    }, A);
    assert.strictEqual(result.status, 201);
    productIds.push(result.body.product_id);
  }
});

test('import: requires admin access and valid headers', async () => {
  const csv = 'external_order_id,order_date,sku,quantity,unit_price\n';
  assert.strictEqual((await call('POST', '/api/orders/import', csv)).status, 401);
  assert.strictEqual((await call('POST', '/api/orders/import', csv, S)).status, 403);
  assert.strictEqual((await call('POST', '/api/orders/import', 'sku,quantity\nA,1\n', A)).status, 400);
});

test('import: rejects unknown SKUs without partially creating orders', async () => {
  const csv = [
    'external_order_id,order_date,sku,quantity,unit_price',
    `${TAG}-UNKNOWN,${ORDER_DATE},${TAG}A,1,2.00`,
    `${TAG}-UNKNOWN,${ORDER_DATE},MISSING-SKU,1,3.00`,
  ].join('\n');
  const result = await call('POST', '/api/orders/import', csv, A);
  assert.strictEqual(result.status, 400);
  const [[count]] = await pool.query('SELECT COUNT(*) AS count FROM sales_order_import_refs WHERE external_order_id = ?', [TAG + '-UNKNOWN']);
  assert.strictEqual(Number(count.count), 0);
});

test('import: groups items, updates reports, preserves stock, and rejects duplicates', async () => {
  const csv = [
    'external_order_id,order_date,sku,quantity,unit_price',
    `${refs[0]},${ORDER_DATE},${TAG}A,2,12.50`,
    `${refs[0]},${ORDER_DATE},${TAG}B,1,3.00`,
    `${refs[1]},${ORDER_DATE},${TAG}A,1,10.00`,
  ].join('\n');
  const imported = await call('POST', '/api/orders/import', csv, A);
  assert.strictEqual(imported.status, 201);
  assert.deepStrictEqual(imported.body, { orders: 2, lines: 3, from: ORDER_DATE, to: ORDER_DATE });

  const [orders] = await pool.query(
    'SELECT ref.external_order_id, o.order_id, o.total_amount FROM sales_order_import_refs ref JOIN sales_orders o ON o.order_id = ref.order_id WHERE ref.external_order_id IN (?)',
    [refs]);
  assert.strictEqual(orders.length, 2);
  assert.strictEqual(Number(orders.find((order) => order.external_order_id === refs[0]).total_amount), 28);
  const history = await call('GET', `/api/orders?from=${ORDER_DATE}&to=${ORDER_DATE}`, null, A);
  assert.ok(history.body.some((order) => order.order_id === orders[0].order_id));

  const report = await call('GET', `/api/reports/sales?period=day&from=${ORDER_DATE}&to=${ORDER_DATE}`, null, A);
  assert.strictEqual(report.status, 200);
  assert.ok(report.body.total_orders >= 2);
  const top = report.body.top_products.find((product) => product.sku === TAG + 'A');
  assert.ok(top && top.qty_sold >= 3 && top.revenue >= 35);

  const [products] = await pool.query('SELECT stock_qty FROM products WHERE product_id IN (?)', [productIds]);
  assert.ok(products.every((product) => Number(product.stock_qty) === 0));
  assert.strictEqual((await call('POST', '/api/orders/import', csv, A)).status, 409);
});

test('cleanup', async () => {
  await pool.query(
    'DELETE FROM sales_orders WHERE order_id IN (SELECT order_id FROM sales_order_import_refs WHERE external_order_id IN (?))',
    [refs]);
  await pool.query('DELETE FROM products WHERE category_id = ?', [catId]);
  await pool.query('DELETE FROM categories WHERE category_id = ?', [catId]);
});

(async () => {
  server = app.listen(0);
  base = 'http://localhost:' + server.address().port;
  A = await login('admin@example.com', 'Admin@123');
  S = await login('staff@example.com', 'Staff@123');
  let passed = 0;
  for (const [name, run] of tests) {
    try { await run(); passed++; console.log('PASS', name); }
    catch (e) { console.log('FAIL', name, '-', e.message); }
  }
  console.log(`${passed}/${tests.length} tests passed`);
  server.close(); await pool.end();
  process.exit(passed === tests.length ? 0 : 1);
})();
