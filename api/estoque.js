// Estoque: leitura pública (para a loja) e edição pelo dono.
import { db, lerEstoque, temDB } from './_db.js';
export default async function handler(req, res) {
  if (!temDB()) return res.status(200).json({ estoque: {} });
  if (req.method === 'GET') { res.setHeader('Cache-Control', 's-maxage=30'); return res.status(200).json({ estoque: await lerEstoque() }); }
  const senha = process.env.ADMIN_SENHA;
  if (!senha || req.headers['x-senha'] !== senha) return res.status(401).json({ error: 'Senha incorreta' });
  const e = (req.body || {}).estoque || {};
  for (const [k, v] of Object.entries(e)) {
    if (!/^[a-z]+-[a-z]+$/.test(k)) continue;
    if (v === '' || v === null) await db('HDEL', 'estoque', k); else await db('HSET', 'estoque', k, Math.max(0, parseInt(v) || 0));
  }
  return res.status(200).json({ estoque: await lerEstoque() });
}
