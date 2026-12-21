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

// Estoque por SKU (produto-cor). SKU sem cadastro = estoque livre.
const skus = o => { const m = {}; for (const i of o.itens || []) { if (i.id === 'starsite') continue; if (i.mix) { for (const x of i.mix) m[`${x.p}-${x.c}`] = (m[`${x.p}-${x.c}`] || 0) + x.n; } else { const [p, c] = i.id.split('-'); m[`${p}-${c}`] = (m[`${p}-${c}`] || 0) + i.qtd; } } return m; };
export async function lerEstoque() { const v = await db('HGETALL', 'estoque'); const o = {}; for (let k = 0; k < (v || []).length; k += 2) o[v[k]] = +v[k + 1]; return o; }
export async function moverEstoque(o, sinal) {
  if (sinal < 0 && o.estoqueBaixado) return; if (sinal > 0 && !o.estoqueBaixado) return;
  const est = await lerEstoque();
  for (const [sku, q] of Object.entries(skus(o))) if (sku in est) await db('HINCRBY', 'estoque', sku, Math.round(sinal * q));
  o.estoqueBaixado = sinal < 0;
}
