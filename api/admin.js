// Painel do dono: protegido pela senha definida na variável ADMIN_SENHA da Vercel.
import { listar, ler, salvar, temDB, moverEstoque } from './_db.js';
export default async function handler(req, res) {
  const senha = process.env.ADMIN_SENHA;
  if (!senha || req.headers['x-senha'] !== senha) return res.status(401).json({ error: 'Senha incorreta' });
  if (!temDB()) return res.status(500).json({ error: 'Banco de pedidos não conectado' });
  if (req.method === 'GET') return res.status(200).json({ pedidos: await listar() });
  if (req.method === 'POST') {
    const { id, acao, rastreio } = req.body || {};
    if (acao === 'simular') {
      const nid = 'SIM' + Date.now().toString(36).toUpperCase();
      const o = { id: nid, simulado: true, criado: Date.now(), pagoEm: Date.now(), status: 'pago', metodo: 'credito', envio: 'PAC', frete: 0,
        itens: [{ id: 'google-preto-10', titulo: 'Placa Avaliação Google NFC (preto) - Kit 10', qtd: 10, unit: 32.9 }, { id: 'pix-branco-1', titulo: 'Placa Pix NFC (branco) - 1 unidade', qtd: 1, unit: 39.9 }],
        sub: 368.9, total: 368.9, mp: { status: 'approved', tipo: 'credit_card', parcelas: 3, valor: 368.9 },
        cliente: { nome: 'Cliente Simulação', tel: '14999999999', email: 'cliente@exemplo.com' },
        end: { cep: '17012-000', rua: 'Rua Exemplo', num: '123', comp: 'Sala 2', bairro: 'Centro', cidade: 'Bauru', uf: 'SP' } };
      await salvar(o); return res.status(200).json({ pedido: o });
    }
    const o = await ler(id); if (!o) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (acao === 'pago') { o.status = 'pago'; o.pagoEm = Date.now(); await moverEstoque(o, -1); }
    else if (acao === 'enviado') { o.status = 'enviado'; o.enviadoEm = Date.now(); o.rastreio = String(rastreio || '').slice(0, 40); }
    else if (acao === 'cancelado') { o.status = 'cancelado'; await moverEstoque(o, 1); }
    else if (acao === 'aguardando') o.status = 'aguardando';
    else return res.status(400).json({ error: 'Ação inválida' });
    await salvar(o); return res.status(200).json({ pedido: o });
  }
  return res.status(405).end();
}
