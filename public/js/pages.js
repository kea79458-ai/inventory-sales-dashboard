// Sprint 2 pages. Everything is built with textContent (no innerHTML) so user data cannot inject HTML.
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  kids.flat().forEach((c) => { if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
}
const money = (n) => '$' + Number(n).toFixed(2);
const fmtDate = (s) => new Date(s).toLocaleString();

function msgBox() {
  const box = h('div', { class: 'msg', role: 'status' });
  box.show = (text, ok) => { box.textContent = text; box.className = 'msg ' + (ok ? 'ok' : 'bad'); };
  box.clear = () => { box.textContent = ''; box.className = 'msg'; };
  return box;
}
function table(headers, rows, empty) {
  if (!rows.length) return h('p', { class: 'empty' }, empty || 'No data yet.');
  return h('div', { class: 'tablewrap' }, h('table', {},
    h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
    h('tbody', {}, rows)));
}
function field(label, input) { return h('label', { class: 'field' }, h('span', {}, label), input); }
function btn(text, onclick, cls) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick }, text); }

const Pages = {};

// ---------- Dashboard (admin) ----------
Pages.dashboard = async (el) => {
  const d = await api('GET', '/api/dashboard');
  const card = (label, value, cls) => h('div', { class: 'card ' + (cls || '') }, h('div', { class: 'card-label' }, label), h('div', { class: 'card-value' }, value));
  el.append(
    h('div', { class: 'cards' },
      card('Total revenue', money(d.total_revenue)),
      card("Today's revenue", money(d.today_revenue)),
      card('Orders', d.order_count),
      card('Products', d.product_count),
      card('Low stock', d.low_stock_count, d.low_stock_count ? 'warn' : '')),
    h('h3', {}, 'Low-stock products'),
    table(['SKU', 'Product', 'In stock', 'Reorder level'],
      d.low_stock.map((p) => h('tr', {}, h('td', {}, p.sku), h('td', {}, p.name), h('td', { class: 'num low' }, p.stock_qty), h('td', { class: 'num' }, p.reorder_level))),
      'All products have enough stock.'));
};

// ---------- Categories (admin) ----------
Pages.categories = async (el) => {
  const msg = msgBox();
  const name = h('input', { type: 'text', maxlength: 80, required: true });
  let editId = null;
  const save = h('button', { type: 'submit', class: 'btn primary' }, 'Add');
  const cancel = btn('Cancel', () => reset(), 'hidden');
  const reset = () => { editId = null; name.value = ''; save.textContent = 'Add'; cancel.classList.add('hidden'); };
  const form = h('form', { class: 'inline-form', onsubmit: async (e) => {
    e.preventDefault(); msg.clear();
    try {
      await (editId ? api('PUT', '/api/categories/' + editId, { name: name.value }) : api('POST', '/api/categories', { name: name.value }));
      msg.show(editId ? 'Category updated' : 'Category added', true); reset(); load();
    } catch (err) { msg.show(err.message); }
  } }, field('Category name', name), save, cancel);
  const list = h('div');
  async function load() {
    const rows = await api('GET', '/api/categories');
    list.textContent = '';
    list.append(table(['Category', 'Products', ''], rows.map((c) => h('tr', {},
      h('td', {}, c.name), h('td', { class: 'num' }, c.product_count),
      h('td', { class: 'actions' },
        btn('Edit', () => { editId = c.category_id; name.value = c.name; save.textContent = 'Save'; cancel.classList.remove('hidden'); name.focus(); }),
        btn('Delete', async () => {
          if (!confirm('Delete category "' + c.name + '"?')) return;
          try { await api('DELETE', '/api/categories/' + c.category_id); msg.show('Category deleted', true); load(); } catch (err) { msg.show(err.message); }
        }, 'danger')))), 'No categories yet. Add the first one above.'));
  }
  el.append(form, msg, list); await load();
};

// ---------- Products ----------
Pages.products = async (el) => {
  const isAdmin = Auth.user().role === 'admin';
  const cats = await api('GET', '/api/categories');
  const msg = msgBox();
  const search = h('input', { type: 'search', placeholder: 'Search name or SKU' });
  const catFilter = h('select', {}, h('option', { value: '' }, 'All categories'), cats.map((c) => h('option', { value: c.category_id }, c.name)));
  const list = h('div'), formBox = h('div');

  async function load() {
    const q = new URLSearchParams();
    if (search.value.trim()) q.set('search', search.value.trim());
    if (catFilter.value) q.set('category_id', catFilter.value);
    const rows = await api('GET', '/api/products?' + q);
    list.textContent = '';
    list.append(table(['SKU', 'Product', 'Category', 'Price', 'In stock', 'Reorder'].concat(isAdmin ? [''] : []),
      rows.map((p) => h('tr', {},
        h('td', {}, p.sku), h('td', {}, p.name), h('td', {}, p.category_name), h('td', { class: 'num' }, money(p.unit_price)),
        h('td', { class: 'num' + (p.stock_qty <= p.reorder_level ? ' low' : '') }, p.stock_qty), h('td', { class: 'num' }, p.reorder_level),
        isAdmin ? h('td', { class: 'actions' },
          btn('Edit', () => openForm(p)),
          btn('Delete', async () => {
            if (!confirm('Delete product "' + p.name + '"?')) return;
            try { await api('DELETE', '/api/products/' + p.product_id); msg.show('Product deleted', true); load(); } catch (err) { msg.show(err.message); }
          }, 'danger')) : null)),
      'No products found.'));
  }

  function openForm(p) {
    if (!cats.length) { msg.show('Create a category first (menu: Categories).'); return; }
    msg.clear(); formBox.textContent = '';
    const f = {
      sku: h('input', { type: 'text', maxlength: 30, required: true, value: p ? p.sku : '' }),
      name: h('input', { type: 'text', maxlength: 150, required: true, value: p ? p.name : '' }),
      cat: h('select', { required: true }, cats.map((c) => h('option', { value: c.category_id, selected: p && p.category_id === c.category_id }, c.name))),
      price: h('input', { type: 'number', min: 0, step: '0.01', required: true, value: p ? p.unit_price : '' }),
      reorder: h('input', { type: 'number', min: 0, step: 1, value: p ? p.reorder_level : 0 }),
    };
    formBox.append(h('form', { class: 'panel', onsubmit: async (e) => {
      e.preventDefault();
      const body = { sku: f.sku.value, name: f.name.value, category_id: Number(f.cat.value), unit_price: Number(f.price.value), reorder_level: Number(f.reorder.value) };
      try {
        await (p ? api('PUT', '/api/products/' + p.product_id, body) : api('POST', '/api/products', body));
        formBox.textContent = ''; msg.show(p ? 'Product updated' : 'Product added', true); load();
      } catch (err) { msg.show(err.message); }
    } },
      h('h3', {}, p ? 'Edit product' : 'Add product'),
      h('div', { class: 'grid' }, field('SKU', f.sku), field('Product name', f.name), field('Category', f.cat), field('Price ($)', f.price), field('Reorder level', f.reorder)),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary' }, 'Save'), btn('Cancel', () => { formBox.textContent = ''; }))));
    f.sku.focus();
  }

  let t; search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  catFilter.addEventListener('change', load);
  el.append(h('div', { class: 'toolbar' }, search, catFilter, isAdmin ? btn('+ Add product', () => openForm(null), 'primary') : null), msg, formBox, list);
  await load();
};

// ---------- Stock In (admin) ----------
Pages['stock-in'] = async (el) => {
  const msg = msgBox();
  const products = await api('GET', '/api/products');
  const sel = h('select', { required: true }, h('option', { value: '' }, '-- choose product --'),
    products.map((p) => h('option', { value: p.product_id }, p.sku + ' - ' + p.name + ' (in stock: ' + p.stock_qty + ')')));
  const qty = h('input', { type: 'number', min: 1, step: 1, required: true });
  const hist = h('div');
  async function loadHist() {
    const rows = await api('GET', '/api/stock-in');
    hist.textContent = '';
    hist.append(h('h3', {}, 'Latest stock-in records'), table(['Date', 'SKU', 'Product', 'Quantity', 'By'],
      rows.map((m) => h('tr', {}, h('td', {}, fmtDate(m.created_at)), h('td', {}, m.sku), h('td', {}, m.product_name), h('td', { class: 'num' }, m.quantity), h('td', {}, m.user_name))),
      'No stock-in records yet.'));
  }
  el.append(h('form', { class: 'inline-form', onsubmit: async (e) => {
    e.preventDefault(); msg.clear();
    try {
      const r = await api('POST', '/api/stock-in', { product_id: Number(sel.value), quantity: Number(qty.value) });
      msg.show('Stock added. New quantity: ' + r.stock_qty, true);
      const opt = sel.selectedOptions[0]; opt.textContent = opt.textContent.replace(/in stock: \d+/, 'in stock: ' + r.stock_qty);
      qty.value = ''; loadHist();
    } catch (err) { msg.show(err.message); }
  } }, field('Product', sel), field('Quantity received', qty), h('button', { type: 'submit', class: 'btn primary' }, 'Add stock')), msg, hist);
  await loadHist();
};

// ---------- New Order (admin + staff) ----------
Pages['new-order'] = async (el) => {
  const msg = msgBox();
  const products = (await api('GET', '/api/products')).filter((p) => p.stock_qty > 0);
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const cart = new Map();   // product_id -> qty
  const sel = h('select', {}, h('option', { value: '' }, '-- choose product --'),
    products.map((p) => h('option', { value: p.product_id }, p.name + ' - ' + money(p.unit_price) + ' (in stock: ' + p.stock_qty + ')')));
  const qty = h('input', { type: 'number', min: 1, step: 1, value: 1 });
  const lines = h('div'), totalEl = h('div', { class: 'total' });

  function draw() {
    lines.textContent = '';
    let total = 0;
    const rows = [...cart].map(([id, q]) => {
      const p = byId.get(id); const sub = p.unit_price * q; total += sub;
      return h('tr', {}, h('td', {}, p.name), h('td', { class: 'num' }, money(p.unit_price)), h('td', { class: 'num' }, q), h('td', { class: 'num' }, money(sub)),
        h('td', { class: 'actions' }, btn('Remove', () => { cart.delete(id); draw(); }, 'danger')));
    });
    lines.append(table(['Product', 'Price', 'Qty', 'Subtotal', ''], rows, 'No products added yet.'));
    totalEl.textContent = 'Total: ' + money(total);
  }
  const add = () => {
    msg.clear(); const id = Number(sel.value), q = Number(qty.value);
    if (!id) return msg.show('Please choose a product');
    if (!Number.isInteger(q) || q < 1) return msg.show('Quantity must be a whole number of 1 or more');
    const p = byId.get(id), have = (cart.get(id) || 0) + q;
    if (have > p.stock_qty) return msg.show('Only ' + p.stock_qty + ' of "' + p.name + '" in stock');
    cart.set(id, have); qty.value = 1; sel.value = ''; draw();
  };
  const submit = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
    msg.clear();
    if (!cart.size) return msg.show('Add at least one product');
    submit.disabled = true;
    try {
      const r = await api('POST', '/api/orders', { items: [...cart].map(([product_id, quantity]) => ({ product_id, quantity })) });
      msg.show('Order #' + r.order_id + ' saved. Total ' + money(r.total_amount), true);
      cart.clear(); el.textContent = ''; el.append(msg); await Pages['new-order'](el, true);
      msg.show('Order #' + r.order_id + ' saved. Total ' + money(r.total_amount), true);
    } catch (err) { msg.show(err.message); }
    submit.disabled = false;
  } }, 'Save order');

  if (!products.length) { el.append(h('p', { class: 'empty' }, 'No products with stock. Ask the admin to add products and record Stock In.')); return; }
  el.append(h('div', { class: 'inline-form' }, field('Product', sel), field('Quantity', qty), btn('Add to order', add)), msg, lines, totalEl, submit);
  draw();
};

// ---------- Alerts (admin + staff) ----------
Pages.alerts = async (el) => {
  const rows = await api('GET', '/api/products/low-stock');
  el.append(h('p', {}, 'Products with stock at or below their reorder level: ', h('strong', {}, rows.length)),
    table(['SKU', 'Product', 'Category', 'In stock', 'Reorder level'],
      rows.map((p) => h('tr', {}, h('td', {}, p.sku), h('td', {}, p.name), h('td', {}, p.category_name), h('td', { class: 'num low' }, p.stock_qty), h('td', { class: 'num' }, p.reorder_level))),
      'All products have enough stock.'));
};

// ---------- Users (admin) ----------
Pages.users = async (el) => {
  const msg = msgBox(), formBox = h('div'), list = h('div');
  const me = Auth.user().user_id;
  async function load() {
    const rows = await api('GET', '/api/users');
    list.textContent = '';
    list.append(table(['Name', 'Email', 'Role', 'Status', ''], rows.map((u) => h('tr', {},
      h('td', {}, u.name), h('td', {}, u.email), h('td', {}, u.role),
      h('td', {}, h('span', { class: 'pill ' + (u.is_active ? 'on' : 'off') }, u.is_active ? 'Active' : 'Disabled')),
      h('td', { class: 'actions' }, btn('Edit', () => openForm(u)),
        u.user_id === me ? null : btn(u.is_active ? 'Disable' : 'Enable', async () => {
          try { await api('PUT', '/api/users/' + u.user_id, { name: u.name, role: u.role, is_active: !u.is_active }); msg.show('User updated', true); load(); } catch (err) { msg.show(err.message); }
        }, u.is_active ? 'danger' : '')))), 'No users.'));
  }
  function openForm(u) {
    msg.clear(); formBox.textContent = '';
    const f = {
      name: h('input', { type: 'text', maxlength: 100, required: true, value: u ? u.name : '' }),
      email: h('input', { type: 'email', maxlength: 100, required: true, value: u ? u.email : '', disabled: !!u }),
      role: h('select', {}, ['staff', 'admin'].map((r) => h('option', { value: r, selected: u && u.role === r }, r))),
      pw: h('input', { type: 'password', minlength: 8, autocomplete: 'new-password', required: !u, placeholder: u ? 'Leave empty to keep the old password' : '' }),
    };
    formBox.append(h('form', { class: 'panel', onsubmit: async (e) => {
      e.preventDefault();
      try {
        if (u) await api('PUT', '/api/users/' + u.user_id, { name: f.name.value, role: f.role.value, is_active: u.is_active, password: f.pw.value });
        else await api('POST', '/api/users', { name: f.name.value, email: f.email.value, role: f.role.value, password: f.pw.value });
        formBox.textContent = ''; msg.show(u ? 'User updated' : 'User created', true); load();
      } catch (err) { msg.show(err.message); }
    } }, h('h3', {}, u ? 'Edit user' : 'Add user'),
      h('div', { class: 'grid' }, field('Name', f.name), field('Email', f.email), field('Role', f.role), field('Password (min 8)', f.pw)),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary' }, 'Save'), btn('Cancel', () => { formBox.textContent = ''; }))));
    f.name.focus();
  }
  el.append(h('div', { class: 'toolbar' }, btn('+ Add user', () => openForm(null), 'primary')), msg, formBox, list);
  await load();
};

// ---------- Sales History (admin and staff) ----------
const localDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const showDate = (s) => String(s).replace('T', ' ').slice(0, 16);

Pages['sales-history'] = async (el) => {
  const msg = msgBox();
  const isAdmin = Auth.user().role === 'admin';
  const from = h('input', { type: 'date' }), to = h('input', { type: 'date' });
  const list = h('div'), detail = h('div');

  async function openDetail(id) {
    detail.textContent = '';
    try {
      const d = await api('GET', '/api/orders/' + id);
      detail.append(h('div', { class: 'panel' },
        h('h3', {}, 'Order #' + d.order_id),
        h('p', {}, showDate(d.order_date) + ' · Sold by ' + d.seller),
        table(['SKU', 'Product', 'Qty', 'Unit price', 'Line total'],
          d.items.map((i) => h('tr', {}, h('td', {}, i.sku), h('td', {}, i.name), h('td', { class: 'num' }, i.quantity), h('td', { class: 'num' }, money(i.unit_price)), h('td', { class: 'num' }, money(i.line_total))))),
        h('div', { class: 'total' }, 'Total: ' + money(d.total_amount)),
        btn('Close', () => { detail.textContent = ''; })));
      detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) { msg.show(err.message); }
  }

  async function load() {
    msg.clear(); detail.textContent = '';
    const q = new URLSearchParams();
    if (from.value) q.set('from', from.value);
    if (to.value) q.set('to', to.value);
    try {
      const rows = await api('GET', '/api/orders' + (q.toString() ? '?' + q : ''));
      const sum = rows.reduce((a, r) => a + r.total_amount, 0);
      list.textContent = '';
      list.append(h('p', {}, rows.length + ' order(s) · Total ' + money(sum) + (rows.length === 200 ? ' (showing the latest 200, narrow the dates)' : '')),
        table(['Order', 'Date', 'Sold by', 'Items', 'Total', ''],
          rows.map((r) => h('tr', {}, h('td', {}, '#' + r.order_id), h('td', {}, showDate(r.order_date)), h('td', {}, r.seller),
            h('td', { class: 'num' }, r.item_count), h('td', { class: 'num' }, money(r.total_amount)),
            h('td', { class: 'actions' }, btn('Details', () => openDetail(r.order_id))))),
          'No orders in this period.'));
    } catch (err) { msg.show(err.message); }
  }

  if (!isAdmin) el.append(h('p', { class: 'empty' }, 'You see only the orders you created.'));
  el.append(
    h('form', { class: 'inline-form', onsubmit: (e) => { e.preventDefault(); load(); } },
      field('From', from), field('To', to), h('button', { type: 'submit', class: 'btn primary' }, 'Filter'),
      btn('Today', () => { from.value = to.value = localDate(new Date()); load(); }),
      btn('Clear', () => { from.value = to.value = ''; load(); })),
    msg, list, detail);
  await load();
};

// ---------- Reports (admin) ----------
Pages.reports = async (el) => {
  const msg = msgBox();
  const period = h('select', {}, h('option', { value: 'day' }, 'By day'), h('option', { value: 'month' }, 'By month'));
  const now = new Date(), start = new Date(Date.now() - 29 * 86400000);
  const from = h('input', { type: 'date', value: localDate(start) }), to = h('input', { type: 'date', value: localDate(now) });
  const out = h('div');

  async function run() {
    msg.clear(); out.textContent = '';
    try {
      const q = new URLSearchParams({ period: period.value, from: from.value, to: to.value });
      const r = await api('GET', '/api/reports/sales?' + q);
      const max = Math.max(1, ...r.rows.map((x) => x.revenue));
      const card = (label, value) => h('div', { class: 'card' }, h('div', { class: 'card-label' }, label), h('div', { class: 'card-value' }, value));
      out.append(
        h('div', { class: 'cards' }, card('Revenue', money(r.total_revenue)), card('Orders', r.total_orders),
          card('Average order', money(r.total_orders ? r.total_revenue / r.total_orders : 0))),
        h('h3', {}, 'Revenue ' + (r.period === 'month' ? 'per month' : 'per day')),
        r.rows.length ? h('div', { class: 'bars', role: 'img', 'aria-label': 'Revenue bar chart' },
          r.rows.map((x) => h('div', { class: 'bar-row' }, h('span', { class: 'bar-label' }, x.period),
            h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: 'width:' + Math.max(2, Math.round(x.revenue / max * 100)) + '%' })),
            h('span', { class: 'bar-value' }, money(x.revenue))))) : null,
        table(['Period', 'Orders', 'Revenue'],
          r.rows.map((x) => h('tr', {}, h('td', {}, x.period), h('td', { class: 'num' }, x.orders), h('td', { class: 'num' }, money(x.revenue)))),
          'No sales in this period.'),
        h('h3', {}, 'Top 5 products'),
        table(['SKU', 'Product', 'Qty sold', 'Revenue'],
          r.top_products.map((t) => h('tr', {}, h('td', {}, t.sku), h('td', {}, t.name), h('td', { class: 'num' }, t.qty_sold), h('td', { class: 'num' }, money(t.revenue)))),
          'No products sold in this period.'));
    } catch (err) { msg.show(err.message); }
  }

  el.append(h('form', { class: 'inline-form', onsubmit: (e) => { e.preventDefault(); run(); } },
    field('Group', period), field('From', from), field('To', to), h('button', { type: 'submit', class: 'btn primary' }, 'Show report')), msg, out);
  await run();
};
