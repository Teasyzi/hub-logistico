// Fechamento do mês (cálculo puro). Fechar = publicar a versão final e travar o mês: com o mês fechado, a importação,
// a edição e a publicação daquele mês ficam bloqueadas até o admin reabrir (decisão de 01/12/2026).
// O estado fica no documento de publicações de cada acompanhamento (meta/publicacoes_*), que os leitores já leem:
//   fechados: {AAAA-MM: {em: ms, por: e-mail, fonte?, depende?: {id: em}}}
//   historico: [{acao: 'fechou'|'reabriu', mes, em, por, motivo?}]   (nada se apaga: reabrir deixa o registro)
// Ordem = ordem do fechamento (os de base antes do KPI e da Gestão à vista, que usam os outros).
// depende = acompanhamentos cujos números entram neste (fechar antes; se um deles reabrir ou refechar depois, este fica
//   "desatualizado"). soTrava = não há versão publicada do mês: fechar só trava (REPROG publica por dia; Montadores não publica).
export const FECHAMENTO = [
  { id: 'montagem', nome: 'Montagem de Cargas (DLs)', meta: 'publicacoes', rota: (m) => `#/montagem/resumo/${m}`, admin: (m) => `#/montagem/publicar/${m}`, agenda: 'montagem' },
  { id: 'km', nome: 'KM planejado × realizado', meta: 'publicacoes_km', rota: (m) => `#/km/resumo/${m}`, admin: (m) => `#/km/resumo/${m}`, agenda: 'km' },
  { id: 'transportes', nome: 'Transportes 1x1', meta: 'publicacoes_transp', rota: (m) => `#/transportes/resumo/${m}`, admin: (m) => `#/transportes/resumo/${m}`, agenda: 'transportes', depende: ['km'] },
  { id: 'fillrate', nome: 'Fill rate / Insuficiência (DAs)', meta: 'publicacoes_fr', rota: (m) => `#/fillrate/resumo/${m}`, admin: (m) => `#/fillrate/publicar/${m}`, agenda: 'fillrate' },
  { id: 'perdas', nome: 'Perdas de Estoque (DLs)', meta: 'publicacoes_perdas', rota: (m) => `#/perdas/CBAR/${m}`, admin: (m) => `#/perdas/publicar/${m}`, agenda: 'perdas', depende: ['montagem'] },
  { id: 'retorno', nome: 'Retorno por motivo', meta: 'publicacoes_retorno', rota: (m) => `#/retorno/NORTE/${m}`, admin: (m) => `#/retorno/publicar/${m}`, agenda: 'retorno', depende: ['montagem'] },
  { id: 'reprog', nome: 'REPROG (DAs)', meta: 'publicacoes_rp', rota: () => '#/reprog/NORTE', admin: () => '#/reprog/NORTE', agenda: 'reprog', soTrava: true },
  // Montadores é só do admin: o estado fica em mont_meta (as regras já deixam o admin gravar; o leitor não lê).
  { id: 'montadores', nome: 'Montadores (Easy Pallet)', doc: ['mont_meta', 'fechamento'], rota: (m) => `#/montadores/NORTE/${m}`, admin: (m) => `#/montadores/exportar/${m}`, agenda: 'montadores', soTrava: true, soAdmin: true },
  { id: 'pes', nome: 'PES / PED Logístico', meta: 'publicacoes_pes', rota: (m) => `#/pes/resumo/${m}`, admin: (m) => `#/pes/publicar/${m}`, agenda: 'pes', depende: ['montagem'] },
  { id: 'kpi', nome: 'KPI Distribuição e Logística', meta: 'publicacoes_kpi', rota: (m) => `#/kpi/painel/${m}`, admin: (m) => `#/kpi/publicar/${m}`, agenda: 'kpi', depende: ['montagem', 'km', 'transportes', 'fillrate', 'perdas', 'retorno'] },
  // A Gestão à vista é anual: publicar o ano regrava todos os meses; fechar o mês trava a edição das colunas dele.
  { id: 'gestao', nome: 'Gestão à vista (DLs)', meta: 'publicacoes_gav', rota: (m) => `#/gestao/CBAR/${m.slice(0, 4)}`, admin: (m) => `#/gestao/publicar/${m.slice(0, 4)}`, agenda: 'gestao', anual: true, depende: ['montagem', 'km', 'transportes', 'perdas', 'kpi'] },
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

// ---------------------------------------------------------------- dependências e desatualização
// todos = {id: {AAAA-MM: {em, por}}}. Acompanhamentos de que este depende e que ainda estão abertos no mês.
export const dependenciasAbertas = (id, mes, todos = {}) => (fechamentoPorId[id]?.depende || []).filter((d) => !todos[d]?.[mes]);

// Este acompanhamento foi fechado e algum de que ele depende está aberto agora (reaberto) ou foi fechado de novo depois
// dele: os números dele podem estar velhos. Devolve [{id, nome, motivo: 'aberto'|'refechado'}].
export function desatualizadoPor(id, mes, todos = {}) {
  const f = todos[id]?.[mes];
  if (!f) return [];
  const out = [];
  for (const d of fechamentoPorId[id]?.depende || []) {
    const fd = todos[d]?.[mes];
    if (!fd) out.push({ id: d, nome: fechamentoPorId[d].nome, motivo: 'aberto' });
    else if ((fd.em || 0) > (f.em || 0)) out.push({ id: d, nome: fechamentoPorId[d].nome, motivo: 'refechado' });
  }
  return out;
}

// Eventos do mês no histórico (do mais novo ao mais antigo).
export const historicoDoMes = (historico = [], mes) => historico.filter((h) => h && h.mes === mes).sort((a, b) => (b.em || 0) - (a.em || 0));

// ---------------------------------------------------------------- pendências antes de fechar (puras)
const somaDia = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ultimoDiaMes = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const lista = (ds, n = 8) => (ds.length > n ? `${ds.slice(0, n).map(ddmm).join(', ')} e mais ${ds.length - n}` : ds.map(ddmm).join(', '));
// Dias úteis do mês até 'ate' (inclusive): segunda a sexta, menos os feriados e as folgas (eUtil vem da Agenda).
export function diasUteisAte(mes, ate, eUtil) {
  const out = [], fim = [ultimoDiaMes(mes), ate].sort()[0];
  for (let d = `${mes}-01`; d <= fim; d = somaDia(d, 1)) if (eUtil(d)) out.push(d);
  return out;
}

// Montagem de um DL: dias úteis sem venda, sem planejamento (Resumo) e parâmetros que faltam.
// resultado = calc.calcular(...) (dias: [{data, cx_unit, entregas}], resumo); uteis = diasUteisAte(...).
export function pendenciasMontagem(resultado, uteis) {
  const it = [], porDia = Object.fromEntries((resultado?.dias || []).map((d) => [d.data, d]));
  const semVenda = uteis.filter((d) => !(porDia[d]?.cx_unit > 0));
  const semPlan = uteis.filter((d) => porDia[d]?.cx_unit > 0 && !(porDia[d]?.entregas > 0));
  if (semVenda.length) it.push(`${semVenda.length} dia(s) útil(eis) sem venda: ${lista(semVenda)}`);
  if (semPlan.length) it.push(`${semPlan.length} dia(s) com venda e sem planejamento (Resumo): ${lista(semPlan)}`);
  const r = resultado?.resumo || {};
  const falta = [['dias_uteis', 'dias úteis'], ['meta_volume', 'meta de volume'], ['tarifa', 'tarifa'], ['meta_faturamento', 'meta de faturamento']].filter(([k]) => r[k] == null).map(([, t]) => t);
  if (falta.length) it.push(`sem ${falta.join(', ')} em ⚙ Parâmetros`);
  return it;
}

// KM de uma unidade (calcularKM → unidades[U]): além da revisão, dias úteis sem planejado ou sem realizado e a
// listagem de abastecimentos que não chega ao fim do mês.
export function pendenciasKM(u, mes, uteis) {
  const it = [], v = u.revisao || {}, porDia = Object.fromEntries((u.dias || []).map((d) => [d.data, d]));
  if (v.kmADefinir) it.push(`${v.kmADefinir} mescla(s) com km a definir`);
  if (v.ajustesOrfaos?.length) it.push(`${v.ajustesOrfaos.length} ajuste(s) sem rota`);
  if (v.semCadastro?.length) it.push(`${v.semCadastro.length} motorista(s) sem cadastro`);
  if (v.freteirosPendentes) it.push(`${v.freteirosPendentes} rota(s) de FRETEIRO`);
  if (u.temDados && u.totais?.cpk == null) it.push('sem CPK');
  if (u.totais?.cpkHerdadoDe) it.push(`CPK herdado de ${u.totais.cpkHerdadoDe.slice(5, 7)}/${u.totais.cpkHerdadoDe.slice(0, 4)}`);
  if (!u.temDados) return it.length ? it : ['sem dados importados'];
  const semPlan = uteis.filter((d) => !(porDia[d]?.planejado > 0));
  const semReal = uteis.filter((d) => porDia[d]?.planejado > 0 && !(porDia[d]?.realizado > 0));
  if (semPlan.length) it.push(`${semPlan.length} dia(s) útil(eis) sem planejado: ${lista(semPlan)}`);
  if (semReal.length) it.push(`${semReal.length} dia(s) com planejado e sem realizado: ${lista(semReal)}`);
  const fim = ultimoDiaMes(mes);
  if (v.extracao && v.extracao <= fim) it.push(`listagem de abastecimentos tirada em ${ddmm(v.extracao)}: o realizado de ${ddmm(v.extracao)} a ${ddmm(fim)} pode faltar`);
  return it;
}

// Dados que vão até um dia: o último dia com dados antes do último dia útil do mês.
export function pendenciaUltimoDia(nome, ultimoDia, uteis) {
  if (!ultimoDia) return [`${nome}: sem dados no mês`];
  const ultUtil = uteis.at(-1);
  return ultUtil && ultimoDia < ultUtil ? [`${nome}: dados só até ${ddmm(ultimoDia)} (último dia útil ${ddmm(ultUtil)})`] : [];
}

// Mês seguinte (AAAA-MM).
export const mesSeguinte = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`; };
// Parâmetros que passam para o mês seguinte (o resto é do mês: dias úteis, ano anterior, volumes, metas mensais).
export const PARAMETROS_HERDADOS = { montagem: ['tarifa', 'meta_reprog'] };
// Quais valores do mês fechado faltam no seguinte: [{k, valor}].
export const herdaveis = (id, deMes = {}, paraMes = {}) => (PARAMETROS_HERDADOS[id] || []).filter((k) => deMes[k] != null && paraMes[k] == null).map((k) => ({ k, valor: deMes[k] }));

// Dias úteis sem dados de uma unidade (REPROG publicado por dia, Montadores gravados por dia).
export function pendenciaDiasSemDados(nome, diasComDados, uteis, oQue = 'sem dados') {
  const tem = new Set(diasComDados), falta = uteis.filter((d) => !tem.has(d));
  return falta.length ? [`${nome}: ${falta.length} dia(s) útil(eis) ${oQue}: ${lista(falta)}`] : [];
}
