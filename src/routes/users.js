const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { text, fail, serverError } = require('../validate');

const router = express.Router();
router.use(authenticate, requireRole('admin'));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const roleOk = (r) => r === 'admin' || r === 'staff';

router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT user_id, name, email, role, is_active FROM users ORDER BY name');
    res.json(rows.map((u) => ({ ...u, is_active: !!u.is_active })));
  } catch (e) { serverError(res, e); }
});

router.post('/', async (req, res) => {
  const name = text(req.body.name, 100);
  const email = text(req.body.email, 100);
  const password = String(req.body.password || '');
  if (!name) return fail(res, 'Name is required');
  if (!email || !EMAIL.test(email)) return fail(res, 'A valid email is required');
  if (password.length < 8) return fail(res, 'Password must be at least 8 characters');
  if (!roleOk(req.body.role)) return fail(res, 'Role must be admin or staff');
  try {
    const hash = await bcrypt.hash(password, 10);
    const [r] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)',
      [name, email.toLowerCase(), hash, req.body.role]);
    res.status(201).json({ user_id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 'This email is already used', 409);
    serverError(res, e);
  }
});

// Edit name, role, active flag, and optionally a new password
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const name = text(req.body.name, 100);
  if (!name) return fail(res, 'Name is required');
  if (!roleOk(req.body.role)) return fail(res, 'Role must be admin or staff');
  const active = req.body.is_active === false || req.body.is_active === 0 ? 0 : 1;
  const password = req.body.password ? String(req.body.password) : '';
  if (password && password.length < 8) return fail(res, 'Password must be at least 8 characters');
  // Admin must not lock himself out
  if (id === req.user.user_id && (!active || req.body.role !== 'admin')) {
    return fail(res, 'You cannot disable or demote your own account', 409);
  }
  try {
    const sets = ['name=?', 'role=?', 'is_active=?'], args = [name, req.body.role, active];
    if (password) { sets.push('password_hash=?'); args.push(await bcrypt.hash(password, 10)); }
    args.push(id);
    const [r] = await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE user_id=?`, args);
    if (!r.affectedRows) return fail(res, 'User not found', 404);
    res.json({ ok: true });
  } catch (e) { serverError(res, e); }
});

module.exports = router;
