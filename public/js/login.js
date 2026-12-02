// If a token is already saved and still valid, skip the login page
(async () => {
  if (!Auth.token()) return;
  try { await api('GET', '/api/auth/me'); location.replace('app.html'); } catch (e) { Auth.clear(); }
})();

const form = document.getElementById('loginForm');
const errorBox = document.getElementById('error');
const btn = document.getElementById('submitBtn');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.textContent = '';
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  if (!email || !password) { errorBox.textContent = 'Please enter email and password'; return; }
  btn.disabled = true;
  try {
    const data = await api('POST', '/api/auth/login', { email, password });
    Auth.save(data.token, data.user);
    location.replace('app.html');
  } catch (err) {
    errorBox.textContent = err.message;
    btn.disabled = false;
  }
});
