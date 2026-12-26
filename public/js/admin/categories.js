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
