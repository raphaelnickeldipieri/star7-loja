// Conta do cliente: cadastro/entrada por e-mail ou WhatsApp + senha, dados e pedidos.
import crypto from 'crypto';
import { db, temDB } from './_db.js';
import { limite, igual } from './_auth.js';
const norm = v => { v = String(v || '').trim().toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? 'email:' + v : null; };
const telN = v => { const d = String(v || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length >= 10 && d.length <= 11 ? d : ''; };
const hash = (s, salt) => crypto.scryptSync(String(s), salt, 32).toString('hex');
const cookie = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=').map(decodeURIComponent)).filter(x => x[0]));
export async function usuarioDaSessao(req) { const t = cookie(req).s; if (!t || !temDB()) return null; const id = await db('GET', 'sess:' + t); if (!id) return null; const u = await db('GET', 'user:' + id); return u ? JSON.parse(u) : null; }
const publico = u => ({ id: u.id, nome: u.nome, email: u.email || '', tel: u.tel || '', doc: u.doc || '', end: u.end || {} });
const sessao = async (res, id) => { const t = crypto.randomBytes(24).toString('hex'); await db('SET', 'sess:' + t, id, 'EX', 60 * 60 * 24 * 30); res.setHeader('Set-Cookie', `s=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`); };
export async function entrarGoogle(res, credential) {
  const cid = process.env.GOOGLE_CLIENT_ID || '120890574421-0mh5dso63ut4l3s44rrn95gb3fdd247v.apps.googleusercontent.com';
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(credential || '')));
  const t = await r.json().catch(() => ({}));
  if (!r.ok || t.aud !== cid || String(t.email_verified) !== 'true' || !t.email) return null;
  const k = 'email:' + t.email.toLowerCase(); let id = await db('GET', 'login:' + k), u;
  if (id) { u = JSON.parse(await db('GET', 'user:' + id)); if (!u.google) { u.google = t.sub; u.hash = ''; u.salt = ''; await db('SET', 'user:' + id, JSON.stringify(u)); } }
  else { id = crypto.randomBytes(8).toString('hex'); u = { id, nome: String(t.name || '').slice(0, 80), email: t.email.toLowerCase(), tel: '', salt: '', hash: '', google: t.sub, criado: Date.now(), end: {} }; await db('SET', 'user:' + id, JSON.stringify(u)); await db('SET', 'login:' + k, id); }
  await sessao(res, id); return u;
}
export default async function handler(req, res) {
  if (!temDB()) return res.status(500).json({ error: 'Indisponível' });
  try {
    const b = req.body || {}, acao = req.method === 'GET' ? 'eu' : b.acao;
    if (acao === 'google') { const u = await entrarGoogle(res, b.credential); return u ? res.status(200).json({ usuario: publico(u) }) : res.status(401).json({ error: 'Não foi possível entrar com o Google' }); }
    if (acao === 'cadastrar' || acao === 'entrar') {
      if (!(await limite(req, 'login', 30, 900))) return res.status(429).json({ error: 'Muitas tentativas. Tente em 15 minutos.' });
      const k = norm(b.login); if (!k) return res.status(400).json({ error: 'Informe um e-mail válido' });
      const tent = await db('INCR', 'rl:' + k); if (tent === 1) await db('EXPIRE', 'rl:' + k, 900); if (tent > 10) return res.status(429).json({ error: 'Muitas tentativas. Tente em 15 minutos.' });
      if (String(b.senha || '').length < 6) return res.status(400).json({ error: 'A senha precisa ter pelo menos 6 caracteres' });
      const existe = await db('GET', 'login:' + k);
      if (acao === 'cadastrar') {
        if (existe) return res.status(409).json({ error: 'Já existe uma conta com esse e-mail. Use Entrar.' });
        const id = crypto.randomBytes(8).toString('hex'), salt = crypto.randomBytes(16).toString('hex');
        const u = { id, nome: String(b.nome || '').slice(0, 80), email: k.startsWith('email:') ? k.slice(6) : '', tel: telN(b.tel), salt, hash: hash(b.senha, salt), criado: Date.now(), end: {} };
        await db('SET', 'user:' + id, JSON.stringify(u)); await db('SET', 'login:' + k, id); await sessao(res, id);
        return res.status(200).json({ usuario: publico(u) });
      }
      if (!existe) return res.status(401).json({ error: 'E-mail ou senha incorretos' });
      const u = JSON.parse(await db('GET', 'user:' + existe));
      if (!u.hash || !igual(hash(b.senha, u.salt), u.hash)) return res.status(401).json({ error: 'E-mail ou senha incorretos' });
      await db('DEL', 'rl:' + k); await sessao(res, u.id); return res.status(200).json({ usuario: publico(u) });
    }
    const u = await usuarioDaSessao(req);
    if (acao === 'sair') { const t = cookie(req).s; if (t) await db('DEL', 'sess:' + t); res.setHeader('Set-Cookie', 's=; Path=/; Max-Age=0'); return res.status(200).json({ ok: true }); }
    if (!u) return res.status(200).json({ usuario: null });
    if (acao === 'eu') {
      const ids = new Set(await db('ZREVRANGE', 'conta:' + u.id, 0, 99));
      for (const k of [u.google && u.email && 'idx:email:' + u.email].filter(Boolean)) (await db('ZREVRANGE', k, 0, 99)).forEach(i => ids.add(i));
      let pedidos = [];
      if (ids.size) pedidos = (await db('MGET', ...[...ids].map(i => 'pedido:' + i))).filter(Boolean).map(v => JSON.parse(v)).sort((a, z) => z.criado - a.criado)
        .map(o => ({ id: o.id, criado: o.criado, status: o.status, metodo: o.metodo, total: o.total, itens: o.itens.map(i => ({ titulo: i.titulo, qtd: i.qtd })), etiqueta: !!o.sf, rastreio: o.rastreio || '', url: o.status === 'aguardando' && o.metodo !== 'pix' ? o.url : undefined }));
      return res.status(200).json({ usuario: publico(u), pedidos });
    }
    if (acao === 'salvar') {
      const d = b.dados || {}, s = (v, n = 120) => String(v || '').slice(0, n);
      u.nome = s(d.nome, 80) || u.nome; u.doc = s(d.doc, 18).replace(/\D/g, ''); u.end = { cep: s(d.end?.cep, 9), rua: s(d.end?.rua), num: s(d.end?.num, 10), comp: s(d.end?.comp, 60), bairro: s(d.end?.bairro, 60), cidade: s(d.end?.cidade, 60), uf: s(d.end?.uf, 2) };
      if (d.tel !== undefined) u.tel = telN(d.tel);
      for (const [campo, pref] of [['email', 'email:']]) {
        const novo = d[campo] ? norm(d[campo]) : null;
        if (novo && novo.startsWith(pref) && novo.slice(pref.length) !== u[campo]) { if (await db('GET', 'login:' + novo)) return res.status(409).json({ error: 'Esse e-mail já está em outra conta' }); if (u[campo]) await db('DEL', 'login:' + pref + u[campo]); u[campo] = novo.slice(pref.length); await db('SET', 'login:' + novo, u.id); }
      }
      await db('SET', 'user:' + u.id, JSON.stringify(u)); return res.status(200).json({ usuario: publico(u) });
    }
    return res.status(400).json({ error: 'Ação inválida' });
  } catch (e) { return res.status(500).json({ error: 'Erro, tente de novo' }); }
}
