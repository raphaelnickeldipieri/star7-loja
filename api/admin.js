// Painel do dono: protegido pela senha definida na variável ADMIN_SENHA da Vercel.
import { listar, ler, salvar, temDB } from './_db.js';
export default async function handler(req, res) {
  const senha = process.env.ADMIN_SENHA;
  if (!senha || req.headers['x-senha'] !== senha) return res.status(401).json({ error: 'Senha incorreta' });
  if (!temDB()) return res.status(500).json({ error: 'Banco de pedidos não conectado' });
  if (req.method === 'GET') return res.status(200).json({ pedidos: await listar() });
  if (req.method === 'POST') {
    const { id, acao, rastreio } = req.body || {};
    const o = await ler(id); if (!o) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (acao === 'pago') { o.status = 'pago'; o.pagoEm = Date.now(); }
    else if (acao === 'enviado') { o.status = 'enviado'; o.enviadoEm = Date.now(); o.rastreio = String(rastreio || '').slice(0, 40); }
    else if (acao === 'cancelado') o.status = 'cancelado';
    else if (acao === 'aguardando') o.status = 'aguardando';
    else return res.status(400).json({ error: 'Ação inválida' });
    await salvar(o); return res.status(200).json({ pedido: o });
  }
  return res.status(405).end();
}
