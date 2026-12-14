// Small input helpers shared by the routes
const isInt = (v, min = 0) => Number.isInteger(v) && v >= min;
const toInt = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
const isMoney = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 99999999 && Math.round(v * 100) === Math.round(v * 100);
const text = (v, max) => {
  const s = String(v == null ? '' : v).trim();
  return s && s.length <= max ? s : null;
};
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });
const serverError = (res, e) => { console.error(e); return res.status(500).json({ error: 'Server error' }); };
module.exports = { isInt, toInt, isMoney, text, fail, serverError };
