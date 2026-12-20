// Banco de pedidos (Upstash Redis, criado pela aba Storage da Vercel).
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOK = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export async function db(...cmd) {
  const r = await fetch(URL_(), { method: 'POST', headers: { Authorization: `Bearer ${TOK()}` }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
export const temDB = () => !!(URL_() && TOK());
export async function salvar(o) { await db('SET', 'pedido:' + o.id, JSON.stringify(o)); await db('ZADD', 'pedidos', o.criado, o.id); }
export async function ler(id) { const v = await db('GET', 'pedido:' + id); return v ? JSON.parse(v) : null; }
export async function listar(n = 300) {
  const ids = await db('ZREVRANGE', 'pedidos', 0, n - 1);
  if (!ids.length) return [];
  const vs = await db('MGET', ...ids.map(i => 'pedido:' + i));
  return vs.filter(Boolean).map(v => JSON.parse(v));
}
