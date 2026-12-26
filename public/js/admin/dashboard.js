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

Pages.dashboard.headingIcon = () => {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  [
    ['3', '3', '8', '8'],
    ['13', '3', '8', '5'],
    ['13', '10', '8', '11'],
    ['3', '13', '8', '8'],
  ].forEach(([x, y, width, height]) => {
    const tile = document.createElementNS(namespace, 'rect');
    tile.setAttribute('x', x);
    tile.setAttribute('y', y);
    tile.setAttribute('width', width);
    tile.setAttribute('height', height);
    tile.setAttribute('rx', '1.5');
    svg.appendChild(tile);
  });
  return svg;
};
