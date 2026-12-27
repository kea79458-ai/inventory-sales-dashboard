Pages.reports = async (el) => {
  const msg = msgBox();
  const importMsg = msgBox();
  const period = h('select', {}, h('option', { value: 'day' }, 'By day'), h('option', { value: 'month' }, 'By month'));
  const now = new Date(), start = new Date(Date.now() - 29 * 86400000);
  const from = h('input', { type: 'date', value: localDate(start) }), to = h('input', { type: 'date', value: localDate(now) });
  const out = h('div');
  const csvFile = h('input', { type: 'file', accept: '.csv,text/csv' });
  const importButton = h('button', { type: 'submit', class: 'btn primary' }, 'Upload sales CSV');
  const template = h('a', {
    href: 'data:text/csv;charset=utf-8,' + encodeURIComponent('external_order_id,order_date,sku,quantity,unit_price\r\n'),
    download: 'sales-import-template.csv',
  }, 'Download CSV template');
  const importForm = h('form', { class: 'panel', onsubmit: async (e) => {
    e.preventDefault(); importMsg.clear();
    const file = csvFile.files[0];
    if (!file) { importMsg.show('Choose a CSV file first'); return; }
    if (!file.name.toLowerCase().endsWith('.csv')) { importMsg.show('Choose a .csv file'); return; }
    if (file.size > 5 * 1024 * 1024) { importMsg.show('CSV files must be 5 MB or smaller'); return; }
    importButton.disabled = true;
    try {
      const result = await api('POST', '/api/orders/import', await file.text());
      csvFile.value = '';
      from.value = result.from;
      to.value = result.to;
      await run();
      importMsg.show(`Imported ${result.orders} order(s) with ${result.lines} item row(s).`, true);
    } catch (err) { importMsg.show(err.message); }
    finally { importButton.disabled = false; }
  } },
    h('h3', {}, 'Import sales from CSV'),
    h('p', {}, 'Use existing product SKUs. Add one row per item and repeat external_order_id for items in the same order. Imported history appears in reports and sales history under your account without changing current stock.'),
    h('p', {}, 'Required columns: external_order_id, order_date (YYYY-MM-DD), sku, quantity, unit_price. Duplicate external order IDs are rejected.'),
    h('div', { class: 'row' }, field('CSV file', csvFile), template, importButton),
    importMsg);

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

  el.append(importForm, h('form', { class: 'inline-form', onsubmit: (e) => { e.preventDefault(); run(); } },
    field('Group', period), field('From', from), field('To', to), h('button', { type: 'submit', class: 'btn primary' }, 'Show report')), msg, out);
  await run();
};
