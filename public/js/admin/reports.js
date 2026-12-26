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
