const express = require('express');
const pool = require('../db');
const { authenticate } = require('../middleware/auth');
const { isInt, isQty, toInt, fail, serverError } = require('../validate');

const router = express.Router();
router.use(authenticate);

// POST /api/orders  { items: [{ product_id, quantity }] }   (admin and staff)
// Price is taken from the database, never from the browser.
router.post('/', async (req, res) => {
  const raw = Array.isArray(req.body.items) ? req.body.items : [];
  if (!raw.length) return fail(res, 'Add at least one product to the order');
  if (raw.length > 100) return fail(res, 'Too many lines in one order');

  // Merge repeated products into one line
  const lines = new Map();
  for (const it of raw) {
    const pid = toInt(it && it.product_id), qty = toInt(it && it.quantity);
    if (!isInt(pid, 1) || !isQty(qty, 1)) return fail(res, 'Each line needs a product and a quantity of 1 or more');
    lines.set(pid, (lines.get(pid) || 0) + qty);
  }

  const ids = [...lines.keys()].sort((a, b) => a - b);   // fixed order avoids deadlocks
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [prods] = await conn.query(
      'SELECT product_id, name, unit_price, stock_qty FROM products WHERE product_id IN (?) ORDER BY product_id FOR UPDATE', [ids]);
    if (prods.length !== ids.length) { await conn.rollback(); return fail(res, 'A product in the order was not found', 404); }

    let total = 0;
    for (const p of prods) {
      const qty = lines.get(p.product_id);
      if (qty > p.stock_qty) {
        await conn.rollback();
        return fail(res, `Not enough stock for "${p.name}" (available ${p.stock_qty})`, 409);
      }
      total += Math.round(Number(p.unit_price) * 100) * qty;
    }
    total = total / 100;

    const [o] = await conn.query('INSERT INTO sales_orders (user_id, total_amount) VALUES (?,?)', [req.user.user_id, total]);
    for (const p of prods) {
      const qty = lines.get(p.product_id);
      await conn.query('INSERT INTO sales_order_items (order_id, product_id, quantity, unit_price) VALUES (?,?,?,?)',
        [o.insertId, p.product_id, qty, p.unit_price]);
      await conn.query('UPDATE products SET stock_qty = stock_qty - ? WHERE product_id = ?', [qty, p.product_id]);
    }
    await conn.commit();
    res.status(201).json({ order_id: o.insertId, total_amount: total });
  } catch (e) { await conn.rollback(); serverError(res, e); }
  finally { conn.release(); }
});

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

// GET /api/orders?from=YYYY-MM-DD&to=YYYY-MM-DD   admin sees all orders, staff sees only their own
router.get('/', async (req, res) => {
  const { from, to } = req.query;
  if (from !== undefined && from !== '' && !isDate(from)) return fail(res, 'Invalid "from" date');
  if (to !== undefined && to !== '' && !isDate(to)) return fail(res, 'Invalid "to" date');
  if (from && to && from > to) return fail(res, '"From" date must not be after "To" date');
  const where = [], args = [];
  if (from) { where.push('o.order_date >= ?'); args.push(from + ' 00:00:00'); }
  if (to) { where.push('o.order_date < DATE_ADD(?, INTERVAL 1 DAY)'); args.push(to); }
  if (req.user.role !== 'admin') { where.push('o.user_id = ?'); args.push(req.user.user_id); }
  try {
    const [rows] = await pool.query(
      `SELECT o.order_id, o.order_date, o.total_amount, u.name AS seller,
              COALESCE(SUM(i.quantity),0) AS item_count
       FROM sales_orders o JOIN users u ON u.user_id = o.user_id
       LEFT JOIN sales_order_items i ON i.order_id = o.order_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       GROUP BY o.order_id ORDER BY o.order_date DESC, o.order_id DESC LIMIT 200`, args);
    res.json(rows.map((r) => ({ ...r, total_amount: Number(r.total_amount), item_count: Number(r.item_count) })));
  } catch (e) { serverError(res, e); }
});

// GET /api/orders/:id   order with its lines (staff: own orders only)
router.get('/:id', async (req, res) => {
  const id = toInt(req.params.id);
  if (!isInt(id, 1)) return fail(res, 'Invalid order id');
  try {
    const [[o]] = await pool.query(
      `SELECT o.order_id, o.order_date, o.total_amount, o.user_id, u.name AS seller
       FROM sales_orders o JOIN users u ON u.user_id = o.user_id WHERE o.order_id = ?`, [id]);
    if (!o || (req.user.role !== 'admin' && o.user_id !== req.user.user_id)) return fail(res, 'Order not found', 404);
    const [items] = await pool.query(
      `SELECT p.sku, p.name, i.quantity, i.unit_price, (i.quantity * i.unit_price) AS line_total
       FROM sales_order_items i JOIN products p ON p.product_id = i.product_id
       WHERE i.order_id = ? ORDER BY i.item_id`, [id]);
    res.json({ order_id: o.order_id, order_date: o.order_date, seller: o.seller, total_amount: Number(o.total_amount),
      items: items.map((x) => ({ ...x, unit_price: Number(x.unit_price), line_total: Number(x.line_total) })) });
  } catch (e) { serverError(res, e); }
});

module.exports = router;
