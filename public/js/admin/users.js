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
