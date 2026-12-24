// Cotação pública do frete mais barato (SuperFrete), usada pela loja e pelo painel.
import { pacote } from './etiqueta.js';
export default async function handler(req, res) {
  const cep = String(req.query.cep || '').replace(/\D/g, ''), qtd = Math.max(1, Math.min(500, parseInt(req.query.qtd) || 1));
  if (cep.length !== 8) return res.status(400).json({ error: 'CEP inválido' });
  try {
    const r = await fetch('https://api.superfrete.com/api/v0/calculator', { method: 'POST', headers: { Authorization: `Bearer ${process.env.SUPERFRETE_TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'STAR7 Loja' },
      body: JSON.stringify({ from: { postal_code: '17032340' }, to: { postal_code: cep }, services: '1,2,3,17,31', options: { own_hand: false, receipt: false, insurance_value: 0, use_insurance_value: false }, package: req.query.h ? { height: +req.query.h, width: +req.query.w, length: +req.query.l, weight: +req.query.kg } : pacote(qtd), ...(req.query.fmt ? { format: req.query.fmt } : {}) }) });
    const j = await r.json();
    const ops = (Array.isArray(j) ? j : []).filter(s => s.price && !s.error).map(s => ({ id: +s.id, nome: s.name, preco: +s.price, prazo: s.delivery_time })).sort((a, b) => a.preco - b.preco);
    res.setHeader('Cache-Control', 's-maxage=60');
    return res.status(200).json({ cep, qtd, pacote: pacote(qtd), opcoes: ops, maisBarato: ops[0] || null });
  } catch (e) { return res.status(502).json({ error: 'Falha na cotação' }); }
}
