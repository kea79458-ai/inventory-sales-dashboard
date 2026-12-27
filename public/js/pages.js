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
    h('thead', {}, h('tr', {}, headers.map((x, i) => h('th',
      rows.every((row) => row.children[i] && row.children[i].classList.contains('num')) ? { class: 'num' } : {}, x)))),
    h('tbody', {}, rows)));
}
function field(label, input) { return h('label', { class: 'field' }, h('span', {}, label), input); }
function btn(text, onclick, cls) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick }, text); }

const Pages = {};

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

// ---------- Sales History (admin and staff) ----------
const localDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const showDate = (s) => String(s).replace('T', ' ').slice(0, 16);

Pages['sales-history'] = async (el) => {
  const msg = msgBox();
  const isAdmin = Auth.user().role === 'admin';
  const from = h('input', { type: 'date' }), to = h('input', { type: 'date' });
  const list = h('div', { class: 'sales-history-list' }), detail = h('div');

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
