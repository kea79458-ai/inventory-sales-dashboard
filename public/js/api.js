// Small helper for calling the API with the saved token
const Auth = {
  save(token, user) { try { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); } catch (e) {} },
  token() { try { return localStorage.getItem('token'); } catch (e) { return null; } },
  user() { try { return JSON.parse(localStorage.getItem('user')); } catch (e) { return null; } },
  clear() { try { localStorage.removeItem('token'); localStorage.removeItem('user'); } catch (e) {} },
};

async function api(method, url, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (Auth.token()) headers.Authorization = 'Bearer ' + Auth.token();
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return data;
}
