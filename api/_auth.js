// Proteções compartilhadas: senha do painel (comparação segura + bloqueio por tentativas) e limite de uso por IP.
import crypto from 'crypto';
import { db, temDB } from './_db.js';
export const ipDe = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '0').split(',')[0].trim();
export async function limite(req, chave, max, seg) {
  if (!temDB()) return true;
  const k = `rl:${chave}:${ipDe(req)}`, n = await db('INCR', k);
  if (n === 1) await db('EXPIRE', k, seg);
  return n <= max;
}
export const igual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export async function admin(req, res) {
  const senha = process.env.ADMIN_SENHA, k = 'rl:adm:' + ipDe(req);
  if (temDB() && +(await db('GET', k) || 0) >= 10) { res.status(429).json({ error: 'Muitas tentativas erradas. Tente em 15 minutos.' }); return false; }
  if (senha && igual(req.headers['x-senha'] || '', senha)) return true;
  if (temDB()) { const n = await db('INCR', k); if (n === 1) await db('EXPIRE', k, 900); }
  res.status(401).json({ error: 'Senha incorreta' }); return false;
}
