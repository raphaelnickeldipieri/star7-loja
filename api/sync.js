// Sincroniza pedidos com Mercado Pago (pagamentos) e SuperFrete (etiquetas e rastreio).
import { listar, salvar, temDB, moverEstoque, lerEstoque } from './_db.js';
const SFH = () => ({ Authorization: `Bearer ${process.env.SUPERFRETE_TOKEN}`, Accept: 'application/json', 'User-Agent': 'STAR7 Loja' });
const MPH = () => ({ Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` });
export default async function handler(req, res) {
  const senha = process.env.ADMIN_SENHA;
  if (!senha || req.headers['x-senha'] !== senha) return res.status(401).json({ error: 'Senha incorreta' });
  if (!temDB()) return res.status(500).json({ error: 'Banco não conectado' });
  const pedidos = await listar(200), log = [];
  const sfStatus = {};
  await Promise.all(pedidos.map(async o => {
    let mudou = false;
    try {
      if (o.metodo !== 'pix' && ['aguardando', 'recusado'].includes(o.status) && process.env.MP_ACCESS_TOKEN) {
        const r = await fetch(`https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(o.id)}&sort=date_created&criteria=desc`, { headers: MPH() });
        const j = await r.json(); const p = (j.results || [])[0];
        if (p) {
          o.mp = { id: p.id, status: p.status, tipo: p.payment_type_id, parcelas: p.installments, valor: p.transaction_amount, liquido: p.transaction_details?.net_received_amount, detalhe: p.status_detail };
          if (p.status === 'approved' && o.status !== 'pago') { o.status = 'pago'; o.pagoEm = Date.parse(p.date_approved) || Date.now(); await moverEstoque(o, -1); }
          else if (['rejected', 'cancelled'].includes(p.status) && o.status === 'aguardando') o.status = 'recusado';
          mudou = true;
        }
      }
      if (o.sf?.id && !['enviado', 'cancelado'].includes(o.status) && process.env.SUPERFRETE_TOKEN) {
        const r = await fetch(`https://api.superfrete.com/api/v0/order/info/${encodeURIComponent(o.sf.id)}`, { headers: SFH() });
        if (r.ok) {
          const j = await r.json();
          o.sf.status = j.status || o.sf.status; if (j.price) o.sf.valor = +j.price;
          const tr = j.tracking || j.tracking_code; if (tr) o.rastreio = tr;
          if (['posted', 'delivered'].includes(j.status)) { o.status = 'enviado'; o.enviadoEm = o.enviadoEm || Date.now(); }
          mudou = true;
        }
      }
      if (mudou) await salvar(o);
    } catch (e) { log.push(o.id + ': ' + e.message); }
  }));
  let saldoSF = null;
  try { if (process.env.SUPERFRETE_TOKEN) { const r = await fetch('https://api.superfrete.com/api/v0/user', { headers: SFH() }); if (r.ok) { const j = await r.json(); saldoSF = j.balance ?? j.wallet?.balance ?? null; } } } catch {}
  let estoque = {}; try { estoque = await lerEstoque(); } catch {}
  return res.status(200).json({ pedidos, saldoSF, estoque, log, em: Date.now() });
}
