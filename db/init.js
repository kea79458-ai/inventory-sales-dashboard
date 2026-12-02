// Creates the database, tables and two demo accounts. Safe to run more than once.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

(async () => {
  const dbName = process.env.DB_NAME || 'inventory_sales';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8')
    .replace(/inventory_sales/g, dbName);
  await conn.query(schema);

  const demo = [
    ['Admin', 'admin@example.com', 'Admin@123', 'admin'],
    ['Staff', 'staff@example.com', 'Staff@123', 'staff'],
  ];
  for (const [name, email, pw, role] of demo) {
    const hash = await bcrypt.hash(pw, 10);
    await conn.query(
      'INSERT IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, hash, role]
    );
  }
  console.log(`Database "${dbName}" is ready with demo accounts.`);
  await conn.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
