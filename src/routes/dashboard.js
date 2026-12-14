const express = require('express');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { serverError } = require('../validate');

const router = express.Router();

// GET /api/dashboard  (admin)  summary numbers for FR-09
router.get('/', authenticate, requireRole('admin'), async (req, res) => {
  try {
    const [[s]] = await pool.query(
      `SELECT COALESCE(SUM(total_amount),0) AS total_revenue, COUNT(*) AS order_count,
              COALESCE(SUM(CASE WHEN DATE(order_date) = CURDATE() THEN total_amount END),0) AS today_revenue
       FROM sales_orders`);
    const [[p]] = await pool.query(
      `SELECT COUNT(*) AS product_count, COALESCE(SUM(stock_qty <= reorder_level),0) AS low_stock_count FROM products`);
    const [low] = await pool.query(
      `SELECT product_id, sku, name, stock_qty, reorder_level FROM products
       WHERE stock_qty <= reorder_level ORDER BY (stock_qty - reorder_level), name LIMIT 10`);
    res.json({
      total_revenue: Number(s.total_revenue), today_revenue: Number(s.today_revenue), order_count: s.order_count,
      product_count: p.product_count, low_stock_count: Number(p.low_stock_count), low_stock: low,
    });
  } catch (e) { serverError(res, e); }
});

module.exports = router;
