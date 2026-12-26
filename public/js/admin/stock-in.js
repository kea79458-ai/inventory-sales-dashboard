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
