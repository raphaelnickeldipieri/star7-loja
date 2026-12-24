export const UNIT = { variado: 34.90, google: 34.90, pix: 34.90, whatsapp: 34.90, instagram: 34.90, cardapio: 34.90, quadrada: 24.90, teste: 2.99 };
export const NOMES = { teste: 'Produto teste', variado: 'Kit Variado', google: 'Placa Avaliação Google NFC', pix: 'Placa Pix NFC', whatsapp: 'Placa WhatsApp NFC', instagram: 'Placa Instagram NFC', cardapio: 'Placa Cardápio Digital NFC', quadrada: 'Placa Acrílica Avaliação Google NFC' };
export const DESC = { 1: 0, 5: 1, 10: 2, 50: 4, 100: 6 };
export const FIXO = { pix: { 1: 39.90 } };
export const STARSITE = 49.90;
const REG = { 0: 20, 1: 18, 2: 24, 3: 24, 4: 30, 5: 32, 6: 38, 7: 30, 8: 24, 9: 26 };
// PAC grátis em todos os pedidos; SEDEX cobrado.
const NNE = { 4: 18.90, 5: 19.90, 6: 24.90 }; // unidade avulsa para Norte/Nordeste
export function frete(cep, units, tipo, avulso = false) {
  const d = String(cep || '').replace(/\D/g, '');
  if (d.length !== 8) return null;
  if (tipo !== 'SEDEX') return avulso && NNE[d[0]] ? NNE[d[0]] : 0;
  const w = Math.ceil(units * 0.06 * 1.2);
  return +((REG[d[0]] + Math.max(0, w - 1) * 4.5) * 1.75).toFixed(2);
}
export function montar(cart, starsite) {
  const itens = []; let sub = 0, units = 0;
  for (const i of cart) {
    if (!(i.p in UNIT) || !(i.q in DESC)) throw new Error('Produto inválido');
    if (i.p === 'teste' && +i.q !== 1) throw new Error('Produto inválido');
    let mixT = '';
    if (i.p === 'variado') {
      const ok = ['google', 'pix', 'whatsapp', 'instagram', 'cardapio'], cores = ['preto', 'branco', 'tiffany'];
      const m = Array.isArray(i.mix) ? i.mix : [];
      if (+i.q !== 10 || m.reduce((a, x) => a + (parseInt(x.n) || 0), 0) !== 10 || m.some(x => !ok.includes(x.p) || !cores.includes(x.c))) throw new Error('Kit variado inválido');
      mixT = ': ' + m.map(x => `${parseInt(x.n)}x ${x.p} ${x.c}`).join(', ');
    }
    const n = Math.max(1, Math.min(100, parseInt(i.n) || 1));
    const unit = (FIXO[i.p] && FIXO[i.p][i.q]) || +(UNIT[i.p] - DESC[i.q]).toFixed(2), qtd = i.q * n;
    sub += unit * qtd; units += qtd;
    itens.push({ ...(i.p === 'variado' ? { mix: i.mix.map(x => ({ p: x.p, c: x.c, n: parseInt(x.n) * n })) } : {}), id: `${i.p}-${i.c}-${i.q}`, titulo: `${NOMES[i.p]} (${i.c}) - ${i.q === 1 ? '1 unidade' : 'Kit ' + i.q}${n > 1 ? ' x' + n : ''}${mixT}`, qtd, unit });
  }
  if (!itens.length) throw new Error('Carrinho vazio');
  if (starsite) { itens.push({ id: 'starsite', titulo: 'Assinatura Starsite (1º mês)', qtd: 1, unit: STARSITE }); sub += STARSITE; }
  return { itens, sub: +sub.toFixed(2), units };
}
