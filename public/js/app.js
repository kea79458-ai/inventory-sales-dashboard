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

const MENU_ICON_PATHS = {
  dashboard: 'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  products: 'M4 7h16v14H4z M4 7l2-4h12l2 4 M8 11h8 M8 15h8',
  categories: 'M3 6h7l2 2h9v12H3z M3 8h18',
  'stock-in': 'M4 10l8-5 8 5v10l-8 4-8-4z M12 5v19 M4 10l8 5 8-5 M16 4h5 M18.5 1.5v5',
  'new-order': 'M3 4h2l2.5 11H18l3-8H6 M9 19a1 1 0 1 0 0 2 1 1 0 0 0 0-2 M17 19a1 1 0 1 0 0 2 1 1 0 0 0 0-2',
  'sales-history': 'M4 5h9 M4 9h8 M4 13h5 M4 17h5 M16 15v3l2 1 M22 16a6 6 0 1 1-12 0 6 6 0 0 1 12 0z',
  alerts: 'M12 3 2.5 20h19L12 3z M12 9v4 M12 17h.01',
  reports: 'M4 20V4 M4 20h17 M8 16v-4 M13 16V8 M18 16V5',
  users: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
};

const user = Auth.user();
if (!Auth.token() || !user) { location.replace('index.html'); }

function createMenuIcon(id) {
  const pathData = MENU_ICON_PATHS[id];
  if (!pathData) return null;

  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('class', 'sidebar-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', pathData);
  svg.appendChild(path);
  return svg;
}

function createMenuLink(page, activeId) {
  const link = document.createElement('a');
  link.href = '#' + page.id;
  const icon = user.role === 'admin' ? createMenuIcon(page.id) : null;
  if (icon) link.append(icon);
  link.append(document.createTextNode(page.label));
  if (page.id === activeId) {
    link.className = 'active';
    link.setAttribute('aria-current', 'page');
  }
  return link;
}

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
  if (user.role === 'admin') {
    [
      { label: 'Overview', pages: allowed.filter((p) => p.id === 'dashboard') },
      { label: 'Management', pages: allowed.filter((p) => p.id !== 'dashboard') },
    ].forEach((section) => {
      if (!section.pages.length) return;
      const group = document.createElement('div');
      group.className = 'sidebar-group';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', section.label);
      const heading = document.createElement('span');
      heading.className = 'sidebar-group-label';
      heading.textContent = section.label;
      group.appendChild(heading);
      section.pages.forEach((p) => group.appendChild(createMenuLink(p, id)));
      menu.appendChild(group);
    });
  } else {
    allowed.forEach((p) => menu.appendChild(createMenuLink(p, id)));
  }

  const el = document.getElementById('page');
  el.textContent = '';
  const h2 = document.createElement('h2'); h2.textContent = page.label;
  if (Pages[page.id] && Pages[page.id].headingIcon) {
    h2.className = 'page-title';
    h2.appendChild(Pages[page.id].headingIcon());
  }
  el.appendChild(h2);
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
