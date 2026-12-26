const express = require('express');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { isInt, isQty, toInt, isMoney, text, fail, serverError } = require('../validate');

const router = express.Router();
router.use(authenticate);

// Checks the body and returns { error } or { value }
function parse(body) {
  const category_id = toInt(body.category_id);
  const sku = text(body.sku, 30);
  const name = text(body.name, 150);
  const unit_price = typeof body.unit_price === 'string' ? Number(body.unit_price) : body.unit_price;
  const reorder_level = toInt(body.reorder_level === undefined || body.reorder_level === '' ? 0 : body.reorder_level);
  if (!isInt(category_id, 1)) return { error: 'Please choose a category' };
  if (!sku) return { error: 'SKU is required (max 30 characters)' };
  if (!name) return { error: 'Product name is required (max 150 characters)' };
  if (!isMoney(unit_price)) return { error: 'Price must be a number 0 or more' };
  if (!isQty(reorder_level, 0)) return { error: 'Reorder level must be a whole number 0 or more' };
  return { value: { category_id, sku, name, unit_price, reorder_level } };
}

// GET /api/products?search=&category_id=   (admin and staff)
router.get('/', async (req, res) => {
  const where = [], args = [];
  if (req.query.search) {
    where.push('(p.name LIKE ? OR p.sku LIKE ?)');
    const q = '%' + String(req.query.search).trim() + '%';
    args.push(q, q);
  }
  if (req.query.category_id) {
    const cid = Number(req.query.category_id);
    if (!Number.isInteger(cid) || cid < 1) return fail(res, 'Invalid category');
    where.push('p.category_id = ?'); args.push(cid);
  }
  try {
    const [rows] = await pool.query(
      `SELECT p.product_id, p.category_id, c.name AS category_name, p.sku, p.name,
              p.unit_price, p.stock_qty, p.reorder_level
       FROM products p JOIN categories c ON c.category_id = p.category_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY p.name`, args);
    res.json(rows);
  } catch (e) { serverError(res, e); }
});

// Low stock list: stock_qty <= reorder_level (FR-10)
router.get('/low-stock', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.product_id, p.sku, p.name, c.name AS category_name, p.stock_qty, p.reorder_level
       FROM products p JOIN categories c ON c.category_id = p.category_id
       WHERE p.stock_qty <= p.reorder_level
       ORDER BY (p.stock_qty - p.reorder_level), p.name`);
    res.json(rows);
  } catch (e) { serverError(res, e); }
});

router.post('/', requireRole('admin'), async (req, res) => {
  const r = parse(req.body);
  if (r.error) return fail(res, r.error);
  const v = r.value;
  try {
    const [ins] = await pool.query(
      'INSERT INTO products (category_id, sku, name, unit_price, reorder_level) VALUES (?,?,?,?,?)',
      [v.category_id, v.sku, v.name, v.unit_price, v.reorder_level]);
    res.status(201).json({ product_id: ins.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 'This SKU already exists', 409);
    if (e.code === 'ER_NO_REFERENCED_ROW_2') return fail(res, 'Category not found');
    serverError(res, e);
  }
});

// Stock quantity is NOT edited here. It changes only by Stock In and Sales Orders.
router.put('/:id', requireRole('admin'), async (req, res) => {
  const r = parse(req.body);
  if (r.error) return fail(res, r.error);
  const v = r.value;
  try {
    const [u] = await pool.query(
      'UPDATE products SET category_id=?, sku=?, name=?, unit_price=?, reorder_level=? WHERE product_id=?',
      [v.category_id, v.sku, v.name, v.unit_price, v.reorder_level, req.params.id]);
    if (!u.affectedRows) return fail(res, 'Product not found', 404);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 'This SKU already exists', 409);
    if (e.code === 'ER_NO_REFERENCED_ROW_2') return fail(res, 'Category not found');
    serverError(res, e);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    const [r] = await pool.query('DELETE FROM products WHERE product_id = ?', [req.params.id]);
    if (!r.affectedRows) return fail(res, 'Product not found', 404);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2') return fail(res, 'Cannot delete: this product has stock or sales history', 409);
    serverError(res, e);
  }
});

module.exports = router;
