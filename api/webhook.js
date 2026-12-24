// Mercado Pago avisa aqui quando um pagamento muda; marcamos o pedido como pago.
import { ler, salvar, moverEstoque } from './_db.js';
export default async function handler(req, res) {
  try {
    const q = req.query || {}, b = req.body || {};
    const tipo = q.type || q.topic || b.type;
    const pid = q['data.id'] || q.id || b.data?.id;
    if (tipo !== 'payment' || !pid) return res.status(200).send('ok');
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(pid)}`, { headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` } });
    const p = await r.json();
    const o = p.external_reference && await ler(p.external_reference);
    if (o && o.status !== 'enviado') {
      o.mp = { id: p.id, status: p.status, tipo: p.payment_type_id, parcelas: p.installments, valor: p.transaction_amount, liquido: p.transaction_details?.net_received_amount };
      if (p.status === 'approved' && +p.transaction_amount + 0.01 >= +o.total && p.currency_id === 'BRL') { o.status = 'pago'; o.pagoEm = Date.now(); await moverEstoque(o, -1); }
      else if (['rejected', 'cancelled'].includes(p.status) && o.status === 'aguardando') o.status = 'recusado';
      await salvar(o);
    }
    return res.status(200).send('ok');
  } catch (e) { return res.status(200).send('ok'); }
}
