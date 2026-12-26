// If a token is already saved and still valid, skip the login page
(async () => {
  if (!Auth.token()) return;
  try { await api('GET', '/api/auth/me'); location.replace('app.html'); } catch (e) { Auth.clear(); }
})();

const form = document.getElementById('loginForm');
const errorBox = document.getElementById('error');
const btn = document.getElementById('submitBtn');
const passwordInput = document.getElementById('password');
const passwordToggle = document.getElementById('passwordToggle');

passwordToggle.addEventListener('click', () => {
  const showPassword = passwordInput.type === 'password';
  passwordInput.type = showPassword ? 'text' : 'password';
  passwordToggle.textContent = showPassword ? 'Hide' : 'Show';
  passwordToggle.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
  passwordToggle.setAttribute('aria-pressed', String(showPassword));
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.textContent = '';
  const email = document.getElementById('email').value.trim();
  const password = passwordInput.value;
  if (!email || !password) { errorBox.textContent = 'Please enter email and password'; return; }
  btn.disabled = true;
  btn.textContent = 'Signing in...';
  try {
    const data = await api('POST', '/api/auth/login', { email, password });
    Auth.save(data.token, data.user);
    location.replace('app.html');
  } catch (err) {
    errorBox.textContent = err.message;
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
});
