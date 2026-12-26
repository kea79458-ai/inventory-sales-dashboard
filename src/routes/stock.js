const express = require('express');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { isInt, isQty, toInt, fail, serverError } = require('../validate');

const router = express.Router();
router.use(authenticate, requireRole('admin'));

// POST /api/stock-in  { product_id, quantity }  adds stock and keeps a record
router.post('/', async (req, res) => {
  const product_id = toInt(req.body.product_id);
  const quantity = toInt(req.body.quantity);
  if (!isInt(product_id, 1)) return fail(res, 'Please choose a product');
  if (!isQty(quantity, 1)) return fail(res, 'Quantity must be a whole number of 1 or more');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[cur]] = await conn.query('SELECT stock_qty FROM products WHERE product_id = ? FOR UPDATE', [product_id]);
    if (cur && cur.stock_qty + quantity > 2000000000) { await conn.rollback(); return fail(res, 'Stock quantity is too large'); }
    const [u] = await conn.query('UPDATE products SET stock_qty = stock_qty + ? WHERE product_id = ?', [quantity, product_id]);
    if (!u.affectedRows) { await conn.rollback(); return fail(res, 'Product not found', 404); }
    await conn.query('INSERT INTO stock_movements (product_id, user_id, quantity) VALUES (?,?,?)',
      [product_id, req.user.user_id, quantity]);
    await conn.commit();
    const [[p]] = await pool.query('SELECT stock_qty FROM products WHERE product_id = ?', [product_id]);
    res.status(201).json({ ok: true, stock_qty: p.stock_qty });
  } catch (e) { await conn.rollback(); serverError(res, e); }
  finally { conn.release(); }
});

// GET /api/stock-in  latest 50 stock-in records
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT m.movement_id, m.created_at, p.sku, p.name AS product_name, m.quantity, u.name AS user_name
       FROM stock_movements m JOIN products p ON p.product_id = m.product_id
       JOIN users u ON u.user_id = m.user_id
       ORDER BY m.movement_id DESC LIMIT 50`);
    res.json(rows);
  } catch (e) { serverError(res, e); }
});

module.exports = router;
