// Versões dos dados (cálculo puro). Toda gravação de dados de um acompanhamento marca a hora da mudança por mês
// (estado/versoes = {id: {AAAA-MM | '*': ms}}; '*' = cadastro que vale para todos os meses). Com isso:
//   · as telas abertas em outra aba ou computador avisam que os dados mudaram ("Atualizar");
//   · o KPI e a Gestão à vista sabem quais meses do cálculo automático ficaram velhos e recalculam só esses.
import { fechamentoPorId, mesesDe } from './fechamento.js?v=20261209-3';

// Meses de uma gravação (datas, meses ou ano); sem mês = '*'.
export const chavesDe = (meses) => { const m = mesesDe(meses); return m.length ? m : ['*']; };

// O que mudou de 'antes' para 'depois': [{id, mes, em}].
export function mudancasEntre(antes = {}, depois = {}) {
  const out = [];
  for (const [id, ms] of Object.entries(depois || {})) {
    for (const [mes, em] of Object.entries(ms || {})) if ((Number(em) || 0) > (Number(antes?.[id]?.[mes]) || 0)) out.push({ id, mes, em: Number(em) });
  }
  return out.sort((a, b) => a.em - b.em);
}

// Acompanhamentos cujos números entram na tela de 'id' (ele mesmo e as dependências, em cadeia).
export function fontesDe(id) {
  const out = new Set([id]), fila = [id];
  while (fila.length) for (const d of fechamentoPorId[fila.shift()]?.depende || []) if (!out.has(d)) { out.add(d); fila.push(d); }
  return out;
}

// A mudança afeta a tela aberta? Telas gerais (Central, Agenda, Fechamento, Painel) = qualquer mudança.
// mesTela: AAAA-MM; anoTela: AAAA (Gestão à vista).
const GERAIS = new Set(['', 'central', 'agenda', 'fechamento', 'fechamentos', 'painel']);
export function afetaTela(mudancas, rota0, { mesTela = null, anoTela = null } = {}) {
  if (!mudancas?.length) return false;
  if (GERAIS.has(rota0 || '')) return true;
  if (!fechamentoPorId[rota0]) return false;
  const fontes = fontesDe(rota0);
  return mudancas.some((m) => fontes.has(m.id) && (m.mes === '*' || (!mesTela && !anoTela) || m.mes === mesTela || (anoTela && m.mes.startsWith(anoTela))));
}

// Meses (da lista) em que alguma fonte mudou depois do cálculo automático gravado (autoEm, ms).
export function mesesDesatualizados(versoes = {}, fontes = [], autoEm = 0, meses = []) {
  const ultima = (mes) => Math.max(0, ...fontes.map((f) => Math.max(Number(versoes?.[f]?.[mes]) || 0, Number(versoes?.[f]?.['*']) || 0)));
  return meses.filter((m) => ultima(m) > (Number(autoEm) || 0));
}

const NOMES_ID = { montagem: 'Montagem', km: 'KM', transportes: '1x1', fillrate: 'Fill rate', perdas: 'Perdas', retorno: 'Retorno', pes: 'PES', kpi: 'KPI', gestao: 'Gestão à vista', reprog: 'REPROG', montadores: 'Montadores', cargas: 'Cargas' };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// "KM (nov/2026), 1x1 (cadastro)"
export function textoMudancas(mudancas) {
  const g = new Map();
  for (const m of mudancas) { if (!g.has(m.id)) g.set(m.id, new Set()); g.get(m.id).add(m.mes === '*' ? 'cadastro' : `${MESES[+m.mes.slice(5, 7) - 1]}/${m.mes.slice(0, 4)}`); }
  return [...g].map(([id, s]) => `${NOMES_ID[id] || id} (${[...s].join(', ')})`).join(', ');
}
