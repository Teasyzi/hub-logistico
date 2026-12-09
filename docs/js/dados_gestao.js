// Gestão à vista no Firestore.
//   gav_dados/{CBAR|CCRT}_{AAAA}      {unidade, ano,
//                                      valores (JSON {mes: {linha: v}}), origem (JSON {mes: {linha: origem}})  ← importados e digitados
//                                      auto (JSON {mes: {linha: v}}), autoOrigem (JSON), autoEm               ← dos outros acompanhamentos
//                                      atualizado}                                                            (admin)
//   gav_publicado/{CBAR|CCRT}_{AAAA}  {unidade, ano, valores (JSON, os que valem), publicadoEm, por}          (admin e leitores)
//   meta/publicacoes_gav              {anos: [...], atualizado}                                               (admin e leitores)
// O que vale em cada célula: digitado à mão > automático do Hub > importado (efetivoGV em gestao.js).
import { db, auth } from './firebase.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { garantirAberto } from './dados_fechamento.js?v=20261209-3';
import { UNIDADES_GV, aplicarGV, editarGV, porAnoGV, autoDoMesGV, efetivoGV, KPI_CELULAS_GV, FONTES_AUTO_GV } from './gestao.js?v=20261209-3';
import { lerEfetivoKPI } from './dados_kpi.js?v=20261209-3';
import { calcularAoVivo } from './dados.js?v=20261209-3';
import { calcularKMAoVivo } from './dados.js?v=20261209-3';
import { calcularPerdasAoVivo } from './dados_perdas.js?v=20261209-3';
import { calcularTXAoVivo } from './dados_transportes.js?v=20261209-3';
import { lerVersoes } from './dados_versoes.js?v=20261209-3';
import { fontesDe, mesesDesatualizados } from './versoes.js?v=20261209-3';

const refDados = (u, ano) => doc(db, 'gav_dados', `${u}_${ano}`);
const refPub = (u, ano) => doc(db, 'gav_publicado', `${u}_${ano}`);
const refMeta = () => doc(db, 'meta', 'publicacoes_gav');
const J = (s) => JSON.parse(s || '{}');

// Documento cru (importados/digitados + automático).
export async function lerAnoGV(u, ano) {
  const d = (await getDoc(refDados(u, ano))).data();
  if (!d) return { valores: {}, origem: {}, auto: {}, autoOrigem: {}, autoEm: null, atualizado: null };
  return { valores: J(d.valores), origem: J(d.origem), auto: J(d.auto), autoOrigem: J(d.autoOrigem), autoEm: d.autoEm?.toDate?.() || null, atualizado: d.atualizado?.toDate?.() || null };
}
// O que vale em cada célula (para a tela, a publicação e a exportação).
// autoNovo = {auto, autoOrigem, falhas} calculado agora (sem gravar), que entra no lugar do "auto" gravado.
export async function lerEfetivoGV(u, ano, autoNovo = null) {
  const x = await lerAnoGV(u, ano);
  const y = autoNovo?.[u] ? { ...x, auto: autoNovo[u].auto, autoOrigem: autoNovo[u].autoOrigem } : x;
  return { ...efetivoGV(y), atualizado: [x.atualizado, x.autoEm].filter(Boolean).sort((a, b) => b - a)[0] || null, autoEm: x.autoEm, falhas: autoNovo?.falhas || [] };
}
// merge: gravar os importados/digitados não apaga o automático (e vice-versa).
async function gravarAno(u, ano, x) {
  await setDoc(refDados(u, ano), { unidade: u, ano: +ano, valores: JSON.stringify(x.valores), origem: JSON.stringify(x.origem), atualizado: serverTimestamp() }, { merge: true });
}

// Junta o que o arquivo trouxe (lerArquivoGV) aos valores de cada DL e ano. Devolve {u: {ano: {n, mantidos}}}.
const mesGV = (ano, mes) => `${ano}-${String(mes).padStart(2, '0')}`;
export async function gravarImportacaoGV(lido) {
  await garantirAberto('gestao', Object.values(lido.unidades || {}).flat().filter((e) => e.ano && e.mes).map((e) => mesGV(e.ano, e.mes)));
  const out = {};
  for (const [u, anos] of Object.entries(porAnoGV(lido))) {
    if (!UNIDADES_GV[u]) continue;
    for (const [ano, es] of Object.entries(anos)) {
      const r = aplicarGV(await lerAnoGV(u, ano), es);
      await gravarAno(u, ano, r);
      (out[u] ??= {})[ano] = { n: r.n, mantidos: r.mantidos };
    }
  }
  return out;
}

export async function gravarEdicoesGV(u, ano, edicoes) {
  await garantirAberto('gestao', edicoes.map((e) => mesGV(ano, e.mes)));
  const r =editarGV(await lerAnoGV(u, ano), edicoes);
  await gravarAno(u, ano, r);
  return r;
}

// ---------------------------------------------------------------- automático
// Calcula, mês a mês e sem gravar, o que vem da Montagem, das Perdas, do KM, do 1x1 e do KPI para os dois DLs.
// meses: lista de números (1–12); sem lista, todos os meses do ano até o mês atual. Um acompanhamento sem dados no
// mês não preenche nada; um que FALHOU (erro ou sem acesso) mantém os números que já estavam gravados dele.
// aviso(texto) mostra o andamento. Devolve {CBAR: {auto, autoOrigem}, CCRT: {…}, meses, falhas: [nomes]}.
export async function calcularAutomaticoGV(ano, meses = null, aviso = () => {}) {
  const agora = new Date().toISOString().slice(0, 7);
  const lista = (meses || [...Array(12)].map((_, i) => i + 1)).filter((m) => `${ano}-${String(m).padStart(2, '0')}` <= agora);
  const docs = Object.fromEntries(await Promise.all(Object.keys(UNIDADES_GV).map(async (u) => [u, await lerAnoGV(u, ano)])));
  const falhas = new Set();
  for (const m of lista) {
    const mes = `${ano}-${String(m).padStart(2, '0')}`;
    aviso(`Lendo ${mes} dos outros acompanhamentos…`);
    const doMes = new Set();
    const tenta = async (id, f) => { try { return await f(); } catch (e) { console.warn(`Gestão: falha ao ler ${id} de ${mes}`, e); falhas.add(id); doMes.add(id); return null; } };
    const [ba, jn, perdas, km, tx] = await Promise.all([
      tenta('montagem', () => calcularAoVivo('CBAR', mes).then((r) => r.resultado)), tenta('montagem', () => calcularAoVivo('CCRT', mes).then((r) => r.resultado)),
      tenta('perdas', () => calcularPerdasAoVivo(mes)), tenta('km', () => calcularKMAoVivo(mes)), tenta('1x1', () => calcularTXAoVivo(mes)),
    ]);
    const a = autoDoMesGV({ montagem: { CBAR: ba, CCRT: jn }, perdas, km, tx });
    // Fonte que falhou neste mês: ficam os números que já estavam gravados dela (antes e depois do KPI completar).
    const manterFalhas = () => { for (const u of Object.keys(UNIDADES_GV)) {
      const antes = docs[u].auto[m] || {}, origemAntes = docs[u].autoOrigem[m] || {};
      for (const [l, o] of Object.entries(origemAntes)) if (doMes.has(o) && a.valores[u][l] == null && antes[l] != null) { a.valores[u][l] = antes[l]; a.origem[u][l] = o; }
    } };
    manterFalhas();
    // O KPI do Hub completa o que os outros acompanhamentos não trazem (Greenmile, Easy Pallet, km/litro, TRIXLOG…).
    const kpi = await tenta('kpi', () => lerEfetivoKPI(mes));
    if (kpi) {
      for (const u of Object.keys(UNIDADES_GV)) {
        for (const [l, refs] of Object.entries(KPI_CELULAS_GV)) {
          const v = kpi.valores[refs[u === 'CBAR' ? 0 : 1]];
          if (a.valores[u][l] == null && typeof v === 'number' && Number.isFinite(v)) { a.valores[u][l] = v; a.origem[u][l] = 'kpi'; }
        }
      }
    }
    manterFalhas();
    for (const u of Object.keys(UNIDADES_GV)) {
      const d = docs[u];
      if (Object.keys(a.valores[u]).length) { d.auto[m] = a.valores[u]; d.autoOrigem[m] = a.origem[u]; } else { delete d.auto[m]; delete d.autoOrigem[m]; }
    }
  }
  const nomes = falhas.size ? [...falhas].map((id) => FONTES_AUTO_GV[id] || id) : [];
  return { ...Object.fromEntries(Object.keys(UNIDADES_GV).map((u) => [u, { auto: docs[u].auto, autoOrigem: docs[u].autoOrigem }])), meses: lista, falhas: nomes };
}

// Recalcula e grava em "auto" dos dois DLs (botão ↻ e antes de publicar). Devolve {meses, falhas}.
export async function atualizarAutomaticoGV(ano, meses = null, aviso = () => {}) {
  const r = await calcularAutomaticoGV(ano, meses, aviso);
  for (const u of Object.keys(UNIDADES_GV)) {
    await setDoc(refDados(u, ano), { unidade: u, ano: +ano, auto: JSON.stringify(r[u].auto), autoOrigem: JSON.stringify(r[u].autoOrigem), autoFalhas: r.falhas, autoEm: serverTimestamp() }, { merge: true });
  }
  return { meses: r.meses, falhas: r.falhas };
}

// Para a exportação: o ano e os quatro anteriores (os blocos agrupados à direita da aba Dados).
export async function lerAnosGV(u, ano, publicado = false) {
  const out = {};
  for (let a = +ano; a >= +ano - 4; a--) {
    const x = publicado ? await lerPublicadoGV(u, a) : await lerEfetivoGV(u, a);
    if (x && Object.keys(x.valores).length) out[a] = x.valores;
  }
  return out;
}

// Publicar recalcula antes o automático do mês atual e do anterior (os meses que ainda mudam), para não publicar
// números velhos. Devolve as fontes que falharam (os números delas ficam os últimos gravados).
export async function publicarGV(ano) {
  const meses = await mesesParaRecalcularGV(ano);
  const { falhas } = meses.length ? await atualizarAutomaticoGV(ano, meses) : { falhas: [] };
  for (const u of Object.keys(UNIDADES_GV)) {
    const x = await lerEfetivoGV(u, ano);
    await setDoc(refPub(u, ano), { unidade: u, ano: +ano, valores: JSON.stringify(x.valores), publicadoEm: serverTimestamp(), por: auth.currentUser?.email || null });
  }
  const anos = new Set((await getDoc(refMeta())).data()?.anos || []);
  anos.add(+ano);
  await setDoc(refMeta(), { anos: [...anos].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
  return { falhas };
}

export async function lerPublicadoGV(u, ano) {
  const d = (await getDoc(refPub(u, ano))).data();
  return d ? { valores: J(d.valores), origem: {}, atualizado: d.publicadoEm?.toDate?.() || null } : null;
}
export async function anosPublicadosGV() { return (await getDoc(refMeta())).data()?.anos || []; }

// Meses (1–12) a recalcular: o atual e o anterior (ano corrente) e todo mês em que uma fonte da Gestão mudou depois
// do último automático gravado (versões em estado/versoes). Ano passado: só os que mudaram.
export async function mesesParaRecalcularGV(ano, hoje = new Date()) {
  const mAt = hoje.getFullYear() === +ano ? hoje.getMonth() + 1 : hoje.getFullYear() > +ano ? 13 : null;
  if (!mAt) return [];
  const [vers, docs] = await Promise.all([lerVersoes().catch(() => ({})), Promise.all(Object.keys(UNIDADES_GV).map((u) => lerAnoGV(u, ano)))]);
  const autoEm = Math.min(...docs.map((d) => d.autoEm?.getTime?.() || 0));
  const todos = Array.from({ length: Math.min(mAt, 12) }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
  const velhos = mesesDesatualizados(vers, [...fontesDe('gestao')].filter((f) => f !== 'gestao'), autoEm, todos).map((m) => +m.slice(5, 7));
  return [...new Set([...(mAt <= 12 ? [mAt - 1, mAt] : []), ...velhos])].filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b);
}
