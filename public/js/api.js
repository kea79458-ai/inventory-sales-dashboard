// Small helper for calling the API with the saved token
const Auth = {
  save(token, user) { try { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); } catch (e) {} },
  token() { try { return localStorage.getItem('token'); } catch (e) { return null; } },
  user() { try { return JSON.parse(localStorage.getItem('user')); } catch (e) { return null; } },
  clear() { try { localStorage.removeItem('token'); localStorage.removeItem('user'); } catch (e) {} },
};

async function api(method, url, body) {
  const isCsv = typeof body === 'string';
  const headers = { 'Content-Type': isCsv ? 'text/csv' : 'application/json' };
  if (Auth.token()) headers.Authorization = 'Bearer ' + Auth.token();
  const payload = body == null ? undefined : isCsv ? body : JSON.stringify(body);
  const res = await fetch(url, { method, headers, body: payload });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return data;
}
