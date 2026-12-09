// KPI Distribuição e Logística no Firestore.
//   kpi_dados/{AAAA-MM}      {mes, valores (JSON {célula: v}), origem (JSON {célula: origem})   ← importados e digitados
//                             auto (JSON), autoOrigem (JSON), autoEm                           ← dos outros acompanhamentos
//                             atualizado}                                                      (admin)
//   kpi_publicado/{AAAA-MM}  {mes, valores (JSON, os que valem nas células de entrada), publicadoEm, por}  (admin e leitores)
//   meta/publicacoes_kpi     {meses: [...], atualizado}                                       (admin e leitores)
// O que vale: digitado > metas de perdas > automático do Hub > KPI importado > (metas) mês anterior (efetivoKPI).
import { db, auth } from './firebase.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { garantirAberto } from './dados_fechamento.js?v=20261209-6';
import { registrarMudanca } from './dados_versoes.js?v=20261209-6';
import { aplicarKPI, editarKPI, autoDoMesKPI, efetivoKPI } from './kpi.js?v=20261209-6';
import { calcularAoVivo, calcularKMAoVivo } from './dados.js?v=20261209-6';
import { calcularPerdasAoVivo } from './dados_perdas.js?v=20261209-6';
import { calcularTXAoVivo } from './dados_transportes.js?v=20261209-6';
import { calcularRetornoAoVivo } from './dados_retorno.js?v=20261209-6';
import { calcularFRAoVivo } from './dados_fillrate.js?v=20261209-6';

const refDados = (mes) => doc(db, 'kpi_dados', mes);
const refPub = (mes) => doc(db, 'kpi_publicado', mes);
const refMeta = () => doc(db, 'meta', 'publicacoes_kpi');
const J = (s) => JSON.parse(s || '{}');
export const mesAnteriorKPI = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };

export async function lerMesKPI(mes) {
  const d = (await getDoc(refDados(mes))).data();
  if (!d) return { valores: {}, origem: {}, auto: {}, autoOrigem: {}, autoEm: null, atualizado: null };
  return { valores: J(d.valores), origem: J(d.origem), auto: J(d.auto), autoOrigem: J(d.autoOrigem), autoEm: d.autoEm?.toDate?.() || null, atualizado: d.atualizado?.toDate?.() || null };
}
// O que vale no mês (as metas sem valor vêm do mês anterior). autoNovo = automático calculado agora (sem gravar),
// que entra no lugar do "auto" gravado.
export async function lerEfetivoKPI(mes, autoNovo = null) {
  const [x, ant] = await Promise.all([lerMesKPI(mes), lerMesKPI(mesAnteriorKPI(mes))]);
  const e = efetivoKPI(autoNovo ? { ...x, auto: autoNovo.valores, autoOrigem: autoNovo.origem } : x, efetivoKPI(ant));
  return { ...e, atualizado: [x.atualizado, x.autoEm].filter(Boolean).sort((a, b) => b - a)[0] || null, autoEm: x.autoEm, falhas: autoNovo?.falhas || [] };
}
async function gravarMes(mes, x) {
  await setDoc(refDados(mes), { mes, valores: JSON.stringify(x.valores), origem: JSON.stringify(x.origem), atualizado: serverTimestamp() }, { merge: true });
}

// lido = lerArquivoKPI(...) → {mes: {n, mantidos}}.
export async function gravarImportacaoKPI(lido) {
  await garantirAberto('kpi', Object.keys(lido.meses || {}));
  const out = {};
  for (const [mes, es] of Object.entries(lido.meses || {})) {
    if (!es.length) continue;
    const r = aplicarKPI(await lerMesKPI(mes), es);
    await gravarMes(mes, r);
    out[mes] = { n: r.n, mantidos: r.mantidos };
  }
  return out;
}
export async function gravarEdicoesKPI(mes, edicoes) {
  await garantirAberto('kpi', mes);
  const r = editarKPI(await lerMesKPI(mes), edicoes);
  await gravarMes(mes, r);
  return r;
}

// Calcula, sem gravar, o que vem dos outros acompanhamentos no mês. Um acompanhamento sem dados não preenche nada
// (fica o importado ou o digitado). Um acompanhamento que FALHOU (erro ou sem acesso) mantém os números que já
// estavam gravados dele, em vez de sumir. Devolve {valores, origem, falhas: [nomes]}.
const NOMES_FONTE_KPI = { montagem: 'Montagem', retorno: 'Retorno', perdas: 'Perdas', km: 'KM', '1x1': '1x1', fillrate: 'Fill rate' };
export async function calcularAutomaticoKPI(mes) {
  const falhas = new Set();
  const tenta = async (id, f) => { try { return await f(); } catch (e) { console.warn(`KPI: falha ao ler ${id}`, e); falhas.add(id); return null; } };
  const [ba, jn, retorno, perdas, km, tx, fillrate, gravado] = await Promise.all([
    tenta('montagem', () => calcularAoVivo('CBAR', mes).then((r) => r.resultado)), tenta('montagem', () => calcularAoVivo('CCRT', mes).then((r) => r.resultado)),
    tenta('retorno', () => calcularRetornoAoVivo(mes)), tenta('perdas', () => calcularPerdasAoVivo(mes)), tenta('km', () => calcularKMAoVivo(mes)),
    tenta('1x1', () => calcularTXAoVivo(mes)), tenta('fillrate', () => calcularFRAoVivo(mes)), lerMesKPI(mes),
  ]);
  const a = autoDoMesKPI({ montagem: { CBAR: ba, CCRT: jn }, retorno, perdas, km, tx, fillrate });
  for (const [r, o] of Object.entries(gravado.autoOrigem || {})) {
    if (falhas.has(o) && a.valores[r] == null && gravado.auto[r] != null) { a.valores[r] = gravado.auto[r]; a.origem[r] = o; }
  }
  return { ...a, falhas: [...falhas].map((id) => NOMES_FONTE_KPI[id] || id) };
}

// Recalcula e grava em "auto" (botão ↻ e antes de publicar). Devolve {n, falhas}.
export async function atualizarAutomaticoKPI(mes) {
  registrarMudanca('kpi', mes);
  const a = await calcularAutomaticoKPI(mes);
  await setDoc(refDados(mes), { mes, auto: JSON.stringify(a.valores), autoOrigem: JSON.stringify(a.origem), autoFalhas: a.falhas, autoEm: serverTimestamp() }, { merge: true });
  return { n: Object.keys(a.valores).length, falhas: a.falhas };
}

// Publicar sempre recalcula o automático antes, para não publicar números velhos. Devolve as fontes que falharam
// (os números delas ficam os últimos gravados).
export async function publicarKPI(mes) {
  await garantirAberto('kpi', mes, { publicar: true });
  const { falhas } = await atualizarAutomaticoKPI(mes);
  const x = await lerEfetivoKPI(mes);
  await setDoc(refPub(mes), { mes, valores: JSON.stringify(x.valores), publicadoEm: serverTimestamp(), por: auth.currentUser?.email || null });
  const meses = new Set((await getDoc(refMeta())).data()?.meses || []);
  meses.add(mes);
  await setDoc(refMeta(), { meses: [...meses].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
  return { falhas };
}
export async function lerPublicadoKPI(mes) {
  const d = (await getDoc(refPub(mes))).data();
  return d ? { valores: J(d.valores), origem: {}, atualizado: d.publicadoEm?.toDate?.() || null } : null;
}
export async function mesesKPIPublicados() { return (await getDoc(refMeta())).data()?.meses || []; }
