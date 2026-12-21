import { entrarGoogle } from './conta.js';
const ck = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(p => p[0]));
export default async function handler(req, res) {
  const b = req.body || {};
  let ok = false;
  try { if (req.method === 'POST' && b.credential && b.g_csrf_token && ck(req).g_csrf_token === b.g_csrf_token) ok = !!(await entrarGoogle(res, b.credential)); } catch (e) {}
  res.statusCode = 303; res.setHeader('Location', ok ? '/#conta' : '/?erro=google#conta'); res.end();
}
