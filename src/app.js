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

module.exports = app;
