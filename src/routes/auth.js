const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { authenticate, signToken } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  try {
    const [rows] = await pool.query(
      'SELECT user_id, name, email, password_hash, role, is_active FROM users WHERE email = ?',
      [email]
    );
    const user = rows[0];
    // Same message for unknown email, wrong password and disabled account
    const ok = user && user.is_active && (await bcrypt.compare(password, user.password_hash));
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });

    res.json({
      token: signToken(user),
      user: { user_id: user.user_id, name: user.name, role: user.role },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/logout  (token is stateless, the client deletes it)
router.post('/logout', authenticate, (req, res) => {
  res.json({ message: 'Logged out' });
});

// GET /api/auth/me  (used by the frontend to check the saved token)
router.get('/me', authenticate, (req, res) => {
  const { user_id, name, role } = req.user;
  res.json({ user: { user_id, name, role } });
});

module.exports = router;
