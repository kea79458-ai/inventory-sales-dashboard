const express = require('express');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { text, fail, serverError } = require('../validate');

const router = express.Router();
router.use(authenticate);

// GET /api/categories  (admin and staff, staff needs it for the product filter)
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.category_id, c.name, COUNT(p.product_id) AS product_count
       FROM categories c LEFT JOIN products p ON p.category_id = c.category_id
       GROUP BY c.category_id, c.name ORDER BY c.name`);
    res.json(rows);
  } catch (e) { serverError(res, e); }
});

router.post('/', requireRole('admin'), async (req, res) => {
  const name = text(req.body.name, 80);
  if (!name) return fail(res, 'Category name is required (max 80 characters)');
  try {
    const [r] = await pool.query('INSERT INTO categories (name) VALUES (?)', [name]);
    res.status(201).json({ category_id: r.insertId, name });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 'This category already exists', 409);
    serverError(res, e);
  }
});

router.put('/:id', requireRole('admin'), async (req, res) => {
  const name = text(req.body.name, 80);
  if (!name) return fail(res, 'Category name is required (max 80 characters)');
  try {
    const [r] = await pool.query('UPDATE categories SET name = ? WHERE category_id = ?', [name, req.params.id]);
    if (!r.affectedRows) return fail(res, 'Category not found', 404);
    res.json({ category_id: Number(req.params.id), name });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 'This category already exists', 409);
    serverError(res, e);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    const [r] = await pool.query('DELETE FROM categories WHERE category_id = ?', [req.params.id]);
    if (!r.affectedRows) return fail(res, 'Category not found', 404);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2') return fail(res, 'Cannot delete: this category still has products', 409);
    serverError(res, e);
  }
});

module.exports = router;
