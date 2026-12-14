const express = require('express');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { fail, serverError } = require('../validate');

const router = express.Router();
router.use(authenticate, requireRole('admin'));
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

// GET /api/reports/sales?period=day|month&from=YYYY-MM-DD&to=YYYY-MM-DD   (admin)
// Default range: the last 30 days.
router.get('/sales', async (req, res) => {
  const period = req.query.period || 'day';
  if (!['day', 'month'].includes(period)) return fail(res, 'Period must be "day" or "month"');
  const today = new Date(), start = new Date(Date.now() - 29 * 86400000);
  const from = req.query.from || ymd(start), to = req.query.to || ymd(today);
  if (!isDate(from) || !isDate(to)) return fail(res, 'Dates must look like YYYY-MM-DD');
  if (from > to) return fail(res, '"From" date must not be after "To" date');
  const fmt = period === 'month' ? '%Y-%m' : '%Y-%m-%d';
  const range = 'o.order_date >= ? AND o.order_date < DATE_ADD(?, INTERVAL 1 DAY)';
  try {
    const [rows] = await pool.query(
      `SELECT DATE_FORMAT(o.order_date, ?) AS period, COUNT(*) AS orders, SUM(o.total_amount) AS revenue
       FROM sales_orders o WHERE ${range} GROUP BY period ORDER BY period`, [fmt, from + ' 00:00:00', to]);
    const [top] = await pool.query(
      `SELECT p.sku, p.name, SUM(i.quantity) AS qty_sold, SUM(i.quantity * i.unit_price) AS revenue
       FROM sales_order_items i JOIN sales_orders o ON o.order_id = i.order_id
       JOIN products p ON p.product_id = i.product_id WHERE ${range}
       GROUP BY p.product_id ORDER BY qty_sold DESC, revenue DESC LIMIT 5`, [from + ' 00:00:00', to]);
    const data = rows.map((r) => ({ period: r.period, orders: Number(r.orders), revenue: Number(r.revenue) }));
    res.json({
      period, from, to, rows: data,
      total_orders: data.reduce((a, r) => a + r.orders, 0),
      total_revenue: Math.round(data.reduce((a, r) => a + r.revenue * 100, 0)) / 100,
      top_products: top.map((t) => ({ ...t, qty_sold: Number(t.qty_sold), revenue: Number(t.revenue) })),
    });
  } catch (e) { serverError(res, e); }
});

module.exports = router;
