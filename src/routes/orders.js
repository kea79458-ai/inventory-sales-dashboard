const express = require('express');
const { parse } = require('csv-parse/sync');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { isInt, isQty, toInt, fail, serverError, text } = require('../validate');

const router = express.Router();
router.use(authenticate);
const IMPORT_HEADERS = ['external_order_id', 'order_date', 'sku', 'quantity', 'unit_price'];
const MAX_IMPORT_LINES = 5000;
const MAX_ORDER_LINES = 100;
const MAX_ORDER_TOTAL_CENTS = 999999999999;

function isImportDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1000) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function parsePriceCents(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const whole = Number(match[1]);
  if (!Number.isSafeInteger(whole) || whole > 99999999) return null;
  return whole * 100 + Number((match[2] || '').padEnd(2, '0'));
}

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

// POST /api/orders/import   CSV sales history (admin only); imported history does not change stock.
router.post('/import', requireRole('admin'), express.text({ type: 'text/csv', limit: '5mb' }), async (req, res) => {
  if (typeof req.body !== 'string' || !req.body.trim()) return fail(res, 'Upload a non-empty CSV file');

  let records;
  try {
    records = parse(req.body, { bom: true, skip_empty_lines: true, trim: true, relax_column_count: false });
  } catch (e) {
    return fail(res, 'Invalid CSV: ' + e.message);
  }
  if (records.length < 2) return fail(res, 'CSV must contain a header and at least one data row');

  const headers = records.shift().map((value) => String(value).trim().toLowerCase());
  if (headers.length !== IMPORT_HEADERS.length || IMPORT_HEADERS.some((header) => !headers.includes(header))) {
    return fail(res, 'CSV headers must be: ' + IMPORT_HEADERS.join(', '));
  }
  const columns = Object.fromEntries(IMPORT_HEADERS.map((header) => [header, headers.indexOf(header)]));
  if (records.length > MAX_IMPORT_LINES) return fail(res, `CSV cannot contain more than ${MAX_IMPORT_LINES} data rows`);

  const orders = new Map();
  const skuRows = [];
  for (let index = 0; index < records.length; index++) {
    const row = records[index], rowNumber = index + 2;
    const externalOrderId = text(row[columns.external_order_id], 100);
    const orderDate = row[columns.order_date];
    const sku = text(row[columns.sku], 30);
    const quantityText = row[columns.quantity];
    const quantity = /^\d+$/.test(quantityText) ? Number(quantityText) : NaN;
    const unitPriceCents = parsePriceCents(row[columns.unit_price]);
    if (!externalOrderId || /[\r\n]/.test(externalOrderId)) return fail(res, `Invalid external_order_id on CSV row ${rowNumber}`);
    if (!isImportDate(orderDate)) return fail(res, `Invalid order_date on CSV row ${rowNumber}; use YYYY-MM-DD`);
    if (!sku) return fail(res, `Invalid SKU on CSV row ${rowNumber}`);
    if (!isQty(quantity, 1)) return fail(res, `Invalid quantity on CSV row ${rowNumber}`);
    if (unitPriceCents === null) return fail(res, `Invalid unit_price on CSV row ${rowNumber}; use up to 2 decimal places`);

    let order = orders.get(externalOrderId);
    if (!order) {
      order = { externalOrderId, orderDate, items: [], totalCents: 0 };
      orders.set(externalOrderId, order);
    } else if (order.orderDate !== orderDate) {
      return fail(res, `Order ${externalOrderId} has different dates on CSV row ${rowNumber}`);
    }
    if (order.items.length >= MAX_ORDER_LINES) return fail(res, `Order ${externalOrderId} exceeds ${MAX_ORDER_LINES} item rows`);

    const lineTotalCents = unitPriceCents * quantity;
    order.totalCents += lineTotalCents;
    if (!Number.isSafeInteger(order.totalCents) || order.totalCents > MAX_ORDER_TOTAL_CENTS) {
      return fail(res, `Order ${externalOrderId} total exceeds the supported amount`);
    }
    order.items.push({ sku, quantity, unitPriceCents, rowNumber });
    skuRows.push({ sku, rowNumber });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const externalOrderIds = [...orders.keys()];
    const [duplicates] = await conn.query(
      'SELECT external_order_id FROM sales_order_import_refs WHERE external_order_id IN (?) FOR UPDATE',
      [externalOrderIds]);
    if (duplicates.length) {
      await conn.rollback();
      return fail(res, `Order ${duplicates[0].external_order_id} was already imported`, 409);
    }

    const skus = [...new Set(skuRows.map((row) => row.sku))];
    const [products] = await conn.query('SELECT product_id, sku FROM products WHERE sku IN (?)', [skus]);
    const productBySku = new Map(products.map((product) => [product.sku.toLowerCase(), product]));
    const missingSku = skuRows.find((row) => !productBySku.has(row.sku.toLowerCase()));
    if (missingSku) {
      await conn.rollback();
      return fail(res, `Unknown SKU "${missingSku.sku}" on CSV row ${missingSku.rowNumber}`);
    }

    for (const order of orders.values()) {
      const [created] = await conn.query(
        'INSERT INTO sales_orders (user_id, order_date, total_amount) VALUES (?, ?, ?)',
        [req.user.user_id, order.orderDate + ' 00:00:00', (order.totalCents / 100).toFixed(2)]);
      await conn.query('INSERT INTO sales_order_import_refs (external_order_id, order_id) VALUES (?, ?)',
        [order.externalOrderId, created.insertId]);
      const values = order.items.map((item) => [
        created.insertId,
        productBySku.get(item.sku.toLowerCase()).product_id,
        item.quantity,
        (item.unitPriceCents / 100).toFixed(2),
      ]);
      await conn.query(
        'INSERT INTO sales_order_items (order_id, product_id, quantity, unit_price) VALUES ?',
        [values]);
    }
    await conn.commit();
    const dates = [...orders.values()].map((order) => order.orderDate).sort();
    res.status(201).json({ orders: orders.size, lines: skuRows.length, from: dates[0], to: dates[dates.length - 1] });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return fail(res, 'An external order ID was already imported', 409);
    serverError(res, e);
  } finally {
    conn.release();
  }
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
