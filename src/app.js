const path = require('path');
const express = require('express');
const authRoutes = require('./routes/auth');
const { authenticate, requireRole } = require('./middleware/auth');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/auth', authRoutes);
app.use('/api/categories', require('./routes/categories'));
app.use('/api/products', require('./routes/products'));
app.use('/api/users', require('./routes/users'));
app.use('/api/stock-in', require('./routes/stock'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/dashboard', require('./routes/dashboard'));

// Role check demo endpoint used by tests (Admin only)
app.get('/api/admin-check', authenticate, requireRole('admin'), (req, res) => {
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Bad JSON body or other errors: always answer with JSON, never an HTML page
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON in request' });
  console.error(err);
  res.status(err && err.status ? err.status : 500).json({ error: 'Server error' });
});

module.exports = app;
