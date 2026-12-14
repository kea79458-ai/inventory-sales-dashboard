// Navigation shell: menu depends on the user's role. Pages are placeholders until later sprints.
const PAGES = [
  { id: 'dashboard',     label: 'Dashboard',     roles: ['admin'],          note: 'Total revenue, order count, low-stock list and sales chart.',     sprint: 2 },
  { id: 'products',      label: 'Products',      roles: ['admin', 'staff'], note: 'Product list with search, category filter and add/edit/delete.',  sprint: 2 },
  { id: 'categories',    label: 'Categories',    roles: ['admin'],          note: 'Manage product categories.',                                      sprint: 2 },
  { id: 'stock-in',      label: 'Stock In',      roles: ['admin'],          note: 'Record incoming stock.',                                          sprint: 2 },
  { id: 'new-order',     label: 'New Order',     roles: ['admin', 'staff'], note: 'Create a sales order with several products.',                     sprint: 2 },
  { id: 'sales-history', label: 'Sales History', roles: ['admin', 'staff'], note: 'Past orders with date filter and order details.',                 sprint: 3 },
  { id: 'alerts',        label: 'Alerts',        roles: ['admin', 'staff'], note: 'Products at or below their reorder level.',                       sprint: 2 },
  { id: 'reports',       label: 'Reports',       roles: ['admin'],          note: 'Sales reports by day or month.',                                  sprint: 3 },
  { id: 'users',         label: 'Users',         roles: ['admin'],          note: 'Create accounts, set roles, enable or disable users.',            sprint: 2 },
];

const user = Auth.user();
if (!Auth.token() || !user) { location.replace('index.html'); }

function logout() {
  api('POST', '/api/auth/logout').catch(() => {}).finally(() => { Auth.clear(); location.replace('index.html'); });
}

function render() {
  const allowed = PAGES.filter((p) => p.roles.includes(user.role));
  let id = location.hash.slice(1);
  if (!allowed.some((p) => p.id === id)) { id = allowed[0].id; history.replaceState(null, '', '#' + id); }
  const page = allowed.find((p) => p.id === id);

  const menu = document.getElementById('menu');
  menu.textContent = '';
  allowed.forEach((p) => {
    const a = document.createElement('a');
    a.href = '#' + p.id; a.textContent = p.label;
    if (p.id === id) { a.className = 'active'; a.setAttribute('aria-current', 'page'); }
    menu.appendChild(a);
  });

  const el = document.getElementById('page');
  el.textContent = '';
  const h2 = document.createElement('h2'); h2.textContent = page.label; el.appendChild(h2);
  const body = document.createElement('div'); el.appendChild(body);
  if (Pages[page.id]) {
    Pages[page.id](body).catch((e) => {
      if (e.status === 401) { Auth.clear(); location.replace('index.html'); return; }
      const p = document.createElement('p'); p.className = 'msg bad'; p.textContent = e.message; body.appendChild(p);
    });
  } else {
    const box = document.createElement('div'); box.className = 'placeholder';
    const p1 = document.createElement('p'); p1.textContent = page.note;
    const p2 = document.createElement('p'); p2.textContent = 'This page is built in Sprint ' + page.sprint + '.';
    box.append(p1, p2); body.appendChild(box);
  }
  document.title = page.label + ' - Inventory & Sales Dashboard';
}

if (user) {
  const who = document.getElementById('who');
  who.textContent = user.name;
  const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = user.role;
  who.appendChild(badge);
  document.getElementById('logoutBtn').addEventListener('click', logout);
  window.addEventListener('hashchange', render);
  // Verify the saved token is still valid, otherwise go back to login
  api('GET', '/api/auth/me').then(render).catch(() => { Auth.clear(); location.replace('index.html'); });
}
