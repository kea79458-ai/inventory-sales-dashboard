# Inventory & Sales Dashboard (Track A, A-5)

Stack: Node.js (Express), MySQL, HTML/CSS/JavaScript.

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and fill in your MySQL details and a long `JWT_SECRET`.
3. `npm run db:init`  (creates the database, tables and two demo accounts)
4. `npm start`  then open http://localhost:3000

## Demo accounts (change after first login)
| Role  | Email             | Password   |
|-------|-------------------|------------|
| Admin | admin@example.com | Admin@123  |
| Staff | staff@example.com | Staff@123  |

## Sprint 1 scope
Project setup, database schema (6 tables), login/logout with roles, role-based navigation.

## Sprint 2 scope
Categories and products (CRUD, search, SKU), stock-in, sales orders with automatic stock deduction (409 when stock is not enough), low-stock alerts, dashboard summary, user management (admin).
Run all tests: `npm test` (27 tests).

## Sprint 3 scope
Sales History (date filter, order details; staff see only their own orders) and Reports (admin: revenue by day or month, bar chart, top 5 products).
New API: GET /api/orders, GET /api/orders/:id, GET /api/reports/sales. `npm test` now runs 34 tests.

## Frontend structure
The shared application shell and role-based navigation are in `public/app.html` and `public/js/app.js`. Shared screen implementations and UI helpers are in `public/js/pages.js`; admin-only screens are split into `public/js/admin/` by screen.
