// Run with: npm test  (needs the database from npm run db:init and the server NOT required)
require('dotenv').config();
const assert = require('assert');
const app = require('../src/app');
const pool = require('../src/db');

let server, base;
const call = async (method, url, body, token) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('login succeeds for admin', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'Admin@123' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.user.role, 'admin');
  assert.ok(r.body.token);
});
test('login fails with wrong password', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'wrong' });
  assert.strictEqual(r.status, 401);
});
test('login fails for unknown email with the same message', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'x' });
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.body.error, 'Invalid email or password');
});
test('login requires email and password', async () => {
  const r = await call('POST', '/api/auth/login', { email: '' });
  assert.strictEqual(r.status, 400);
});
test('disabled account cannot login', async () => {
  await pool.query("UPDATE users SET is_active = 0 WHERE email = 'staff@example.com'");
  try {
    const r = await call('POST', '/api/auth/login', { email: 'staff@example.com', password: 'Staff@123' });
    assert.strictEqual(r.status, 401);
  } finally {
    await pool.query("UPDATE users SET is_active = 1 WHERE email = 'staff@example.com'");
  }
});
test('me requires a token', async () => {
  const r = await call('GET', '/api/auth/me');
  assert.strictEqual(r.status, 401);
});
test('me rejects a bad token', async () => {
  const r = await call('GET', '/api/auth/me', null, 'abc.def.ghi');
  assert.strictEqual(r.status, 401);
});
test('staff is blocked from admin-only route (403), admin allowed', async () => {
  const s = await call('POST', '/api/auth/login', { email: 'staff@example.com', password: 'Staff@123' });
  const a = await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'Admin@123' });
  assert.strictEqual((await call('GET', '/api/admin-check', null, s.body.token)).status, 403);
  assert.strictEqual((await call('GET', '/api/admin-check', null, a.body.token)).status, 200);
});
test('logout works with a valid token', async () => {
  const a = await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'Admin@123' });
  assert.strictEqual((await call('POST', '/api/auth/logout', null, a.body.token)).status, 200);
});

(async () => {
  server = app.listen(0);
  base = 'http://localhost:' + server.address().port;
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('PASS', name); }
    catch (e) { failed++; console.log('FAIL', name, '-', e.message); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} tests passed`);
  server.close(); await pool.end();
  process.exit(failed ? 1 : 0);
})();
