// Cria o pedido, salva no painel e (cartão/débito/boleto) abre a cobrança no Mercado Pago.
import { montar, frete } from './_precos.js';
import { salvar, temDB, db } from './_db.js';
import { usuarioDaSessao } from './conta.js';
import { limite } from './_auth.js';
import crypto from 'crypto';
const s = (v, n = 120) => String(v || '').slice(0, n);
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  try {
    if (!(await limite(req, 'ped', 30, 3600))) return res.status(429).json({ error: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou fale no WhatsApp.' });
    const b = req.body || {};
    const { itens, sub, units } = montar(b.cart || [], !!b.starsite);
    const docN = String(b.doc || '').replace(/\D/g, '');
    if (docN.length !== 11 && docN.length !== 14) return res.status(400).json({ error: 'Informe um CPF ou CNPJ válido' });
    const envio = 'PAC';
    const fr = frete(b.end?.cep, units, envio, (b.cart || []).every(i => +i.q === 1));
    if (fr === null) return res.status(400).json({ error: 'CEP inválido' });
    const metodo = ['pix', 'credito', 'debito', 'boleto'].includes(b.metodo) ? b.metodo : 'pix';
    if (metodo === 'boleto' && (b.cart || []).every(i => +i.q === 1)) return res.status(400).json({ error: 'Boleto disponível só para kits' });
    const id = Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
    const e = b.end || {};
    const pedido = {
      id, criado: Date.now(), status: 'aguardando', metodo, envio, frete: fr, sub, total: +(sub + fr).toFixed(2), itens,
      cliente: { nome: s(b.nome, 80), tel: s(b.tel, 20), email: s(b.email, 80), doc: s(b.doc, 18).replace(/\D/g, '') },
      end: { cep: s(e.cep, 9), rua: s(e.rua), num: s(e.num, 10), comp: s(e.comp, 60), bairro: s(e.bairro, 60), cidade: s(e.cidade, 60), uf: s(e.uf, 2) }
    };
    if (metodo !== 'pix') {
      const excl = { credito: ['debit_card', 'ticket', 'bank_transfer', 'atm'], debito: ['credit_card', 'ticket', 'bank_transfer', 'atm'], boleto: ['credit_card', 'debit_card', 'bank_transfer'] }[metodo];
      const host = String(req.headers.host || ''), site = /^(star7-loja\.vercel\.app|(www\.)?star7(loja|digital)\.com\.br)$/.test(host) ? `https://${host}` : 'https://star7-loja.vercel.app';
      const items = itens.map(i => ({ id: i.id, title: i.titulo, quantity: i.qtd, unit_price: i.unit, currency_id: 'BRL' }));
      if (fr > 0) items.push({ id: 'frete', title: `Frete ${envio}`, quantity: 1, unit_price: fr, currency_id: 'BRL' });
      const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST', headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items, payer: { name: pedido.cliente.nome, email: pedido.cliente.email || undefined },
          payment_methods: { excluded_payment_types: excl.map(id => ({ id })), installments: 12 },
          statement_descriptor: 'STAR7', external_reference: id, notification_url: `${site}/api/webhook`,
          back_urls: { success: `${site}/?pago=ok&ped=${id}`, pending: `${site}/?pago=pendente&ped=${id}`, failure: `${site}/?pago=erro&ped=${id}` }, auto_return: 'approved'
        })
      });
      const j = await r.json();
      if (!r.ok) return res.status(502).json({ error: 'Mercado Pago recusou', detalhe: j.message });
      pedido.mpPref = j.id; pedido.url = j.init_point;
    }
    if (temDB()) {
      const u = await usuarioDaSessao(req).catch(() => null);
      if (u) pedido.conta = u.id;
      await salvar(pedido);
      if (u) await db('ZADD', 'conta:' + u.id, pedido.criado, id);
      const tel = pedido.cliente.tel.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''), em = pedido.cliente.email.toLowerCase();
      if (tel) await db('ZADD', 'idx:tel:' + tel, pedido.criado, id);
      if (em) await db('ZADD', 'idx:email:' + em, pedido.criado, id);
    }
    return res.status(200).json({ id, total: pedido.total, url: pedido.url });
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Erro' });
  }
}
