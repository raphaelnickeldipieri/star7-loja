// Etiquetas SuperFrete (painel do dono). Variável na Vercel: SUPERFRETE_TOKEN.
import { ler, salvar, temDB } from './_db.js';
const SF = 'https://api.superfrete.com/api/v0';
const REM = { name: 'STAR7 Produtos Digitais', address: 'Rua Henrique Hunzicker', number: '4-69', district: 'Centro', city: 'Bauru', state_abbr: 'SP', postal_code: '17032340' };
// caixa e peso aproximados por quantidade de placas (~70 g cada)
export function pacote(qtd) {
  if (qtd <= 1) return { height: 3, width: 11, length: 16, weight: 0.1 };
  if (qtd <= 3) return { height: 5, width: 12, length: 17, weight: +(qtd * 0.07 + 0.05).toFixed(2) };
  if (qtd <= 10) return { height: 10, width: 16, length: 22, weight: +(qtd * 0.07 + 0.1).toFixed(2) };
  return { height: Math.min(60, Math.ceil(qtd / 10) * 5 + 5), width: 22, length: 30, weight: +(qtd * 0.07 + 0.3).toFixed(2) };
}
const sf = async (path, body, method = 'POST') => {
  const r = await fetch(SF + path, { method, headers: { Authorization: `Bearer ${process.env.SUPERFRETE_TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'STAR7 Loja' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = { raw: t }; }
  if (!r.ok) throw new Error(((j.message || j.error || 'Erro SuperFrete') + ' ' + JSON.stringify(j.errors || j.error_details || '')).slice(0, 600));
  return j;
};
export default async function handler(req, res) {
  const senha = process.env.ADMIN_SENHA;
  if (!senha || req.headers['x-senha'] !== senha) return res.status(401).json({ error: 'Senha incorreta' });
  if (!process.env.SUPERFRETE_TOKEN) return res.status(500).json({ error: 'Token SuperFrete não configurado' });
  if (!temDB()) return res.status(500).json({ error: 'Banco não conectado' });
  try {
    const { id, acao = 'gerar', servico = 1, doc } = req.body || {};
    if (acao === 'cotar') {
      const { cep, qtd = 1, pkg } = req.body;
      const p = pkg || pacote(+qtd);
      const j = await sf('/calculator', { from: { postal_code: REM.postal_code }, to: { postal_code: String(cep).replace(/\D/g, '') }, services: '1,2,17', options: { own_hand: false, receipt: false, insurance_value: 0, use_insurance_value: false }, package: p });
      return res.status(200).json({ pacote: p, cotacao: j });
    }
    if (acao === 'imprimirLote') {
      const ids = [];
      for (const pid of (req.body.ids || []).slice(0, 50)) { const p = await ler(pid); if (p?.sf?.id) ids.push(p.sf.id); }
      if (!ids.length) return res.status(400).json({ error: 'Nenhuma etiqueta gerada nos pedidos escolhidos' });
      const j = await sf('/tag/print', { orders: ids });
      return res.status(200).json({ url: j.url || j.link || j.data?.url, sf: j });
    }
    const o = await ler(id); if (!o) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (acao === 'gerar') {
      const qtd = o.itens.filter(i => i.id !== 'starsite').reduce((a, i) => a + i.qtd, 0);
      const pk = pacote(qtd);
      const e = o.end || {};
      // escolhe automaticamente o serviço mais barato (PAC, SEDEX ou Mini Envios)
      let melhor = Number(servico) || 1;
      try {
        const cot = await sf('/calculator', { from: { postal_code: REM.postal_code }, to: { postal_code: String(e.cep || '').replace(/\D/g, '') }, services: '1,2,17', options: { own_hand: false, receipt: false, insurance_value: 0, use_insurance_value: false }, package: pk });
        const ok = (Array.isArray(cot) ? cot : []).filter(s => s.price && !s.error).sort((x, y) => +x.price - +y.price);
        if (ok[0]) melhor = +ok[0].id;
      } catch {}
      const body = {
        from: REM,
        to: { name: o.cliente.nome, address: e.rua, number: e.num || 'S/N', complement: e.comp || '', district: e.bairro || 'Centro', city: e.cidade, state_abbr: (e.uf || '').toUpperCase(), postal_code: String(e.cep || '').replace(/\D/g, ''), email: o.cliente.email || undefined, document: String(o.cliente.doc || doc || '').replace(/\D/g, '') },
        service: melhor,
        products: o.itens.filter(i => i.id !== 'starsite').map(i => ({ name: i.titulo.slice(0, 60), quantity: i.qtd, unitary_value: i.unit })),
        volumes: pk,
        options: { insurance_value: 0, receipt: false, own_hand: false, non_commercial: true },
        platform: 'STAR7 Loja', tag: o.id
      };
      const j = await sf('/cart', body);
      o.sf = { id: j.id || j.order?.id, status: j.status || 'pending', servico: body.service, valor: +(j.price ?? j.order?.price ?? 0) || null };
      await salvar(o);
      return res.status(200).json({ pedido: o, sf: j });
    }
    if (!o.sf?.id) return res.status(400).json({ error: 'Gere a etiqueta primeiro' });
    if (acao === 'imprimir') {
      const j = await sf('/tag/print', { orders: [o.sf.id] });
      return res.status(200).json({ url: j.url || j.link || j.data?.url, sf: j });
    }
    if (acao === 'status') {
      const j = await sf(`/order/info/${encodeURIComponent(o.sf.id)}`, null, 'GET');
      o.sf.status = j.status || o.sf.status; if (j.price) o.sf.valor = +j.price;
      const rastreio = j.tracking || j.tracking_code;
      if (rastreio) o.rastreio = rastreio;
      await salvar(o);
      return res.status(200).json({ pedido: o, sf: j });
    }
    return res.status(400).json({ error: 'Ação inválida' });
  } catch (e) { return res.status(502).json({ error: e.message }); }
}
