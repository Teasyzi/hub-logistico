// Fechamento do mês (cálculo puro). Fechar = publicar a versão final e travar o mês: com o mês fechado, a importação,
// a edição e a publicação daquele mês ficam bloqueadas até o admin reabrir (decisão de 01/12/2026).
// O estado fica no documento de publicações de cada acompanhamento (meta/publicacoes_*), que os leitores já leem:
//   fechados: {AAAA-MM: {em: ms, por: e-mail}}
// Ordem = ordem do fechamento (os de base antes do KPI e da Gestão à vista, que usam os outros).
export const FECHAMENTO = [
  { id: 'montagem', nome: 'Montagem de Cargas (DLs)', meta: 'publicacoes', rota: (m) => `#/montagem/resumo/${m}`, admin: (m) => `#/montagem/publicar/${m}`, agenda: 'montagem' },
  { id: 'km', nome: 'KM planejado × realizado', meta: 'publicacoes_km', rota: (m) => `#/km/resumo/${m}`, admin: (m) => `#/km/resumo/${m}`, agenda: 'km' },
  { id: 'transportes', nome: 'Transportes 1x1', meta: 'publicacoes_transp', rota: (m) => `#/transportes/resumo/${m}`, admin: (m) => `#/transportes/resumo/${m}`, agenda: 'transportes' },
  { id: 'fillrate', nome: 'Fill rate / Insuficiência (DAs)', meta: 'publicacoes_fr', rota: (m) => `#/fillrate/resumo/${m}`, admin: (m) => `#/fillrate/publicar/${m}`, agenda: 'fillrate' },
  { id: 'perdas', nome: 'Perdas de Estoque (DLs)', meta: 'publicacoes_perdas', rota: (m) => `#/perdas/CBAR/${m}`, admin: (m) => `#/perdas/publicar/${m}`, agenda: 'perdas' },
  { id: 'retorno', nome: 'Retorno por motivo', meta: 'publicacoes_retorno', rota: (m) => `#/retorno/NORTE/${m}`, admin: (m) => `#/retorno/publicar/${m}`, agenda: 'retorno' },
  { id: 'pes', nome: 'PES / PED Logístico', meta: 'publicacoes_pes', rota: (m) => `#/pes/resumo/${m}`, admin: (m) => `#/pes/publicar/${m}`, agenda: 'pes' },
  { id: 'kpi', nome: 'KPI Distribuição e Logística', meta: 'publicacoes_kpi', rota: (m) => `#/kpi/painel/${m}`, admin: (m) => `#/kpi/publicar/${m}`, agenda: 'kpi' },
  // A Gestão à vista é anual: publicar o ano regrava todos os meses; fechar o mês trava a edição das colunas dele.
  { id: 'gestao', nome: 'Gestão à vista (DLs)', meta: 'publicacoes_gav', rota: (m) => `#/gestao/CBAR/${m.slice(0, 4)}`, admin: (m) => `#/gestao/publicar/${m.slice(0, 4)}`, agenda: 'gestao', anual: true },
];
export const fechamentoPorId = Object.fromEntries(FECHAMENTO.map((a) => [a.id, a]));

// Primeiro trecho da rota (#/km/…) → acompanhamento.
export const acompDaRota = (p0) => fechamentoPorId[p0] || null;

// Mês (AAAA-MM) de uma data, de um mês ou de um ano (o ano dá os 12 meses).
export function mesesDe(valores) {
  const out = new Set();
  for (const v of [].concat(valores ?? [])) {
    const s = String(v ?? '');
    if (/^\d{4}-\d{2}/.test(s)) out.add(s.slice(0, 7));
  }
  return [...out].sort();
}

// Meses fechados de um acompanhamento entre os meses pedidos. fechados = {AAAA-MM: {em, por}}.
export const mesesFechados = (fechados = {}, meses = []) => mesesDe(meses).filter((m) => fechados[m]);

// Últimos n meses até 'ate' (inclusive), do mais recente para o mais antigo.
export function ultimosMeses(ate, n = 12) {
  const out = [];
  let [a, m] = ate.split('-').map(Number);
  for (let i = 0; i < n; i++) { out.push(`${a}-${String(m).padStart(2, '0')}`); if (--m === 0) { m = 12; a--; } }
  return out;
}

// Mês do fechamento cobrado hoje: o mês anterior ao de hoje.
export const mesDoFechamento = (hojeIso) => { const [a, m] = hojeIso.slice(0, 7).split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
