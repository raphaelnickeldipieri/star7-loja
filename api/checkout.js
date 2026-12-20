// Cria a cobrança no Mercado Pago (Checkout Pro) com o valor exato do carrinho.
// Variável de ambiente na Vercel: MP_ACCESS_TOKEN (credencial de produção do Mercado Pago).
const UNIT = { google: 34.90, pix: 34.90, whatsapp: 34.90, instagram: 34.90, cardapio: 34.90, quadrada: 24.90 };
const NOMES = { google: 'Placa Avaliação Google NFC', pix: 'Placa Pix NFC', whatsapp: 'Placa WhatsApp NFC', instagram: 'Placa Instagram NFC', cardapio: 'Placa Cardápio Digital NFC', quadrada: 'Placa Acrílica Avaliação Google NFC' };
const DESC = { 1: 0, 10: 2, 50: 4, 100: 6 };
const FIXO = { pix: { 1: 39.90 } }; // preço fixo com frete grátis
const STARSITE = 49.90, FRETE_GRATIS = 1500;
const REG = { 0: [20], 1: [18], 2: [24], 3: [24], 4: [30], 5: [32], 6: [38], 7: [30], 8: [24], 9: [26] };

function frete(cep, units, sub, tipo, paid = units) {
  const d = String(cep || '').replace(/\D/g, '');
  if (d.length !== 8) return null;
  const w = Math.ceil(units * 0.06 * 1.2);
  const pacAll = REG[d[0]][0] + Math.max(0, w - 1) * 4.5;
  if (tipo === 'SEDEX') return +(pacAll * 1.75).toFixed(2);
  return 0; // PAC grátis em todos os pedidos
  const wp = Math.ceil(paid * 0.06 * 1.2), pac = REG[d[0]][0] + Math.max(0, wp - 1) * 4.5;
  return sub >= FRETE_GRATIS ? 0 : +pac.toFixed(2);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  try {
    const { cart = [], cep, envio = 'PAC', nome = '', tel = '', starsite = false, metodo = 'credito' } = req.body || {};
    const items = []; let sub = 0, units = 0, paid = 0;
    for (const i of cart) {
      if (!(i.p in UNIT) || !(i.q in DESC)) return res.status(400).json({ error: 'Produto inválido' });
      const n = Math.max(1, Math.min(100, parseInt(i.n) || 1));
      const fixo = FIXO[i.p] && FIXO[i.p][i.q];
      const unit = fixo || +(UNIT[i.p] - DESC[i.q]).toFixed(2), qtd = i.q * n;
      sub += unit * qtd; units += qtd; if (!fixo) paid += qtd;
      items.push({ id: `${i.p}-${i.c}-${i.q}`, title: `${NOMES[i.p]} (${i.c}) - ${i.q === 1 ? '1 unidade' : 'Kit ' + i.q}`, quantity: qtd, unit_price: unit, currency_id: 'BRL' });
    }
    if (!items.length) return res.status(400).json({ error: 'Carrinho vazio' });
    if (starsite) items.push({ id: 'starsite', title: 'Assinatura Starsite (1º mês)', quantity: 1, unit_price: STARSITE, currency_id: 'BRL' });
    const fr = frete(cep, units, sub, envio, paid);
    if (fr === null) return res.status(400).json({ error: 'CEP inválido' });
    if (fr > 0) items.push({ id: 'frete', title: `Frete ${envio}`, quantity: 1, unit_price: fr, currency_id: 'BRL' });

    const excl = { credito: ['debit_card', 'ticket', 'bank_transfer', 'atm'], debito: ['credit_card', 'ticket', 'bank_transfer', 'atm'], boleto: ['credit_card', 'debit_card', 'bank_transfer'] }[metodo] || [];
    const site = `https://${req.headers.host}`;
    const pref = {
      items,
      payer: { name: String(nome).slice(0, 80), phone: { number: String(tel).replace(/\D/g, '') } },
      payment_methods: { excluded_payment_types: excl.map(id => ({ id })), installments: 12 },
      statement_descriptor: 'STAR7',
      external_reference: `PED-${Date.now()}`,
      metadata: { cep, envio, tel, nome },
      back_urls: { success: `${site}/?pago=ok`, pending: `${site}/?pago=pendente`, failure: `${site}/?pago=erro` },
      auto_return: 'approved'
    };
    const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(pref)
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: 'Mercado Pago recusou', detalhe: j.message });
    return res.status(200).json({ url: j.init_point, ref: pref.external_reference });
  } catch (e) {
    return res.status(500).json({ error: 'Erro no servidor' });
  }
}
