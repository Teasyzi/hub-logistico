// Camada de dados no Firestore.
// Coleções (só números e códigos, sem nomes):
//   venda/{centro}_{transporte}      {centro, mes, data, cxf, cxu}
//   retorno/{centro}_{transporte}    {centro, mes, data, itens:[{tipo,data,cli,mot,ext,cxf,cxu}]}  (ordem do arquivo)
//   planejamento/{centro}_{data}     {centro, mes, data, entregas, cargas, ocupacao, reprog_uc, reprog_cli, uc_total, reprog_so_cubos, reprog_so_cli, origem}
//   parametro/{centro}_{mes}         {centro, mes, valores:{...}, origem:{...}}
//   estado/{centro}                  {ultimoPlan}
//   importacao/{auto}                {arquivo, tipo, centro, linhas, periodo, aviso, por, em}
//   publicado/{centro}_{mes}         {centro, mes, resultado, motivos, publicadoEm, por}
//   meta/publicacoes                 {meses:[...]}   meta/acesso {leitores:[emails]}
import { db, auth } from './firebase.js';
import {
  collection, doc, getDoc, getDocs, query, where, writeBatch, setDoc, addDoc, serverTimestamp, orderBy, limit,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { calcular, motivos } from './calc.js?v=20261209-6';
import { placarPES } from './pes.js?v=20261209-6';
import { calcularKM, agregadoPublicado, aplicarAjustesKM, casarAjustesKM, UNIDADES_KM, CPK_NOV_2026_KM } from './km.js?v=20261209-6';
import { lerVinculoTX } from './dados_rotas_ns.js?v=20261209-6';
import { garantirAberto } from './dados_fechamento.js?v=20261209-6';
import { registrarMudanca } from './dados_versoes.js?v=20261209-6';
import { aplicarVinculoKM } from './rotas_ns.js?v=20261209-6';
import { calcularCargas, agregadoPublicadoCargas } from './cargas.js?v=20261209-6';

export const UNIDADES = {
  CBAR: { nome: 'DL Barreiras', cor: 1 },
  CCRT: { nome: 'DL Juazeiro', cor: 2 },
};
export const PARAMETROS = {
  dias_uteis: ['Dias úteis', null],
  ajuste_dias_trabalhados: ['Ajuste manual de dias trabalhados (vazio = 0; ex.: -1)', null],
  volume_aa: ['Volume CX UNIT ano anterior (AA)', null],
  meta_volume: ['Meta de volume (CX UNIT)', null],
  tarifa: ['Tarifa R$ por CX UNIT', null],
  faturamento_aa: ['Faturamento ano anterior (R$)', null],
  meta_faturamento: ['Meta de faturamento (R$)', null],
  meta_reprog: ['Meta % reprogramação', 0.03],
};
const PESO = { legado: 1, resumo: 2, manual: 3 };

async function gravarEmLotes(ops) {  // ops: [[ref, dados, {merge}]]
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    for (const [ref, d, o] of ops.slice(i, i + 400)) b.set(ref, d, o || {});
    await b.commit();
  }
}

// Um mesmo número de transporte pode aparecer em dias diferentes (ex.: CBAR 5188299 em 18/11 e 25/11).
// A chave antiga (centro_transporte) fazia um dia sobrescrever o outro; agora a chave tem a data.
// Antes de regravar, apaga os lançamentos antigos dos dias do arquivo (só desses dias).
async function apagarDias(col, linhas, contem) {
  const grupos = new Map();
  for (const l of linhas) {
    const k = `${l.centro}|${l.data.slice(0, 7)}`;
    if (!grupos.has(k)) grupos.set(k, new Set());
    grupos.get(k).add(l.data);
  }
  const apagar = [];
  for (const [k, datas] of grupos) {
    const [centro, mes] = k.split('|');
    const s = await getDocs(query(collection(db, col), where('centro', '==', centro), where('mes', '==', mes)));
    for (const d of s.docs) if (contem(d.data(), datas)) apagar.push(d.ref);
  }
  for (let i = 0; i < apagar.length; i += 400) {
    const b = writeBatch(db);
    for (const ref of apagar.slice(i, i + 400)) b.delete(ref);
    await b.commit();
  }
}

export async function gravarVenda(linhas) {
  await garantirAberto('montagem', linhas.map((x) => x.data));
  await apagarDias('venda', linhas, (x, datas) => datas.has(x.data));
  // Duas linhas do mesmo transporte no mesmo dia somam (o volume é o total do dia).
  const porChave = new Map();
  for (const v of linhas) {
    const k = `${v.centro}_${v.transporte}_${v.data}`;
    const x = porChave.get(k) || { centro: v.centro, mes: v.data.slice(0, 7), data: v.data, cxf: 0, cxu: 0 };
    x.cxf += v.cxf || 0; x.cxu += v.cxu || 0;
    porChave.set(k, x);
  }
  await gravarEmLotes([...porChave].map(([k, d]) => [doc(db, 'venda', k), d]));
}

export async function gravarRetorno(linhas) {
  await garantirAberto('montagem', linhas.map((x) => x.data));
  await apagarDias('retorno', linhas, (x, datas) => (x.itens || []).some((i) => datas.has(i.data)));
  const porT = new Map();
  for (const r of linhas) {
    const k = `${r.centro}_${r.transporte}_${r.data}`;
    if (!porT.has(k)) porT.set(k, { centro: r.centro, mes: r.data.slice(0, 7), data: r.data, itens: [] });
    porT.get(k).itens.push({ tipo: r.tipo, data: r.data, cli: r.cli, mot: r.mot, ext: r.ext, cxf: r.cxf, cxu: r.cxu });
  }
  await gravarEmLotes([...porT].map(([k, d]) => [doc(db, 'retorno', k), d]));
  return porT.size;
}

// Grava planejamento respeitando a prioridade: manual > Resumo do dia > planilha antiga
export async function gravarPlan(lista, origem) {
  await garantirAberto('montagem', lista.map((x) => x.data));
  const ops = [];
  for (const p of lista) {
    const ref = doc(db, 'planejamento', `${p.centro}_${p.data}`);
    const atual = (await getDoc(ref)).data();
    if (atual && (PESO[atual.origem] || 0) > PESO[origem]) continue;
    ops.push([ref, { ...p, mes: p.data.slice(0, 7), origem, atualizado: serverTimestamp() }, { merge: true }]);
  }
  await gravarEmLotes(ops);
  if (origem === 'resumo') {
    for (const p of lista) {
      const ref = doc(db, 'estado', p.centro);
      const e = (await getDoc(ref)).data();
      if (!e || !e.ultimoPlan || p.data >= e.ultimoPlan) await setDoc(ref, { ultimoPlan: p.data }, { merge: true });
    }
  }
  return ops.length;
}

// Reprogramação antiga só completa campos vazios do planejamento já existente
export async function completarReprog(lista) {
  const ops = [];
  for (const r of lista) {
    const ref = doc(db, 'planejamento', `${r.centro}_${r.data}`);
    const atual = (await getDoc(ref)).data();
    if (!atual) continue;
    const upd = {};
    if (atual.reprog_so_cubos == null) upd.reprog_so_cubos = r.reprog_so_cubos;
    if (atual.reprog_so_cli == null) upd.reprog_so_cli = r.reprog_so_cli;
    if (atual.uc_total == null && r.uc_total != null) upd.uc_total = r.uc_total;
    if (Object.keys(upd).length) ops.push([ref, upd, { merge: true }]);
  }
  await gravarEmLotes(ops);
  return ops.length;
}

export async function lerParametros(centro, mes) {
  const d = (await getDoc(doc(db, 'parametro', `${centro}_${mes}`))).data();
  return { valores: d?.valores || {}, origem: d?.origem || {} };
}

export async function gravarParametros(centro, mes, valores, origem) {
  await garantirAberto('montagem', mes);
  const atual = await lerParametros(centro, mes);
  const v = { ...atual.valores }, o = { ...atual.origem };
  for (const [k, x] of Object.entries(valores)) {
    if (origem === 'planilha' && o[k] === 'manual') continue;  // edição manual vence o histórico
    if (x == null) { delete v[k]; delete o[k]; } else { v[k] = x; o[k] = origem; }
  }
  await setDoc(doc(db, 'parametro', `${centro}_${mes}`), { centro, mes, valores: v, origem: o, atualizado: serverTimestamp() });
}

export async function ultimaAtualizacaoMontagem(mes) {
  const [planejamento, parametros] = await Promise.all([
    getDocs(query(collection(db, 'planejamento'), where('mes', '==', mes))),
    Promise.all(Object.keys(UNIDADES).map((c) => getDoc(doc(db, 'parametro', `${c}_${mes}`)))),
  ]);
  const datas = [...planejamento.docs.map((s) => s.data()?.atualizado?.toDate?.()),
    ...parametros.map((s) => s.data()?.atualizado?.toDate?.())];
  return datas.filter(Boolean).sort((a, b) => b - a)[0] || null;
}

export async function registrarImportacao(info) {
  const acompanhamento = info.acompanhamento || (String(info.tipo || '').startsWith('km_') ? 'km' : 'montagem');
  // avisos: lista de textos curtos do que a leitura achou estranho (sempre gravada, mesmo vazia, para o log mostrar).
  const avisos = Array.isArray(info.avisos) ? info.avisos.map(String).slice(0, 20) : [];
  await addDoc(collection(db, 'importacao'), { ...info, avisos, acompanhamento, por: auth.currentUser?.email || null, em: serverTimestamp() });
}

export async function ultimasImportacoes(acompanhamento = 'montagem', n = 30) {
  const s = await getDocs(query(collection(db, 'importacao'), orderBy('em', 'desc'), limit(300)));
  return s.docs.map((d) => d.data()).filter((r) => {
    const modulo = r.acompanhamento || (String(r.tipo || '').startsWith('km_') ? 'km' : 'montagem');
    return modulo === acompanhamento;
  }).slice(0, n);
}

// Log central (Central de Importação): as últimas importações de todos os acompanhamentos, com o acompanhamento resolvido.
export async function importacoesRecentes(n = 100) {
  const s = await getDocs(query(collection(db, 'importacao'), orderBy('em', 'desc'), limit(n)));
  return s.docs.map((d) => d.data()).map((r) => ({ ...r, acompanhamento: r.acompanhamento || (String(r.tipo || '').startsWith('km_') ? 'km' : 'montagem') }));
}

async function doMes(col, centro, mes) {
  const s = await getDocs(query(collection(db, col), where('centro', '==', centro), where('mes', '==', mes)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function lerPlanMes(centro, mes) {
  return Object.fromEntries((await doMes('planejamento', centro, mes)).map((p) => [p.data, p]));
}

export async function salvarPlanManual(centro, mes, porDia) {
  await garantirAberto('montagem', mes);
  const ops = [];
  for (const [data, vals] of Object.entries(porDia)) {
    ops.push([doc(db, 'planejamento', `${centro}_${data}`), { ...vals, centro, data, mes, origem: 'manual', atualizado: serverTimestamp() }, { merge: true }]);
  }
  await gravarEmLotes(ops);
}

// Cálculo ao vivo (rascunho do administrador)
export async function calcularAoVivo(centro, mes) {
  const [vd, rt, plan, par, est] = await Promise.all([
    doMes('venda', centro, mes), doMes('retorno', centro, mes), lerPlanMes(centro, mes),
    lerParametros(centro, mes), getDoc(doc(db, 'estado', centro)),
  ]);
  const venda = vd.map((v) => ({ transporte: v.id.split('_').slice(1).join('_'), data: v.data, cxf: v.cxf, cxu: v.cxu }));
  const retorno = [];
  for (const r of rt) {
    const t = r.id.split('_').slice(1).join('_');
    for (const i of r.itens) retorno.push({ transporte: t, ...i });
  }
  const parVals = { meta_reprog: 0.03, ...par.valores };
  const resultado = calcular({ mes, venda, retorno, plan, par: parVals, prevendaData: est.data()?.ultimoPlan });
  return { resultado, motivos: motivos(retorno, mes) };
}

export async function mesesComDados() {
  const s = await getDocs(collection(db, 'parametro'));
  const ms = new Set(s.docs.map((d) => d.data().mes));
  const p = (await getDoc(doc(db, 'meta', 'publicacoes'))).data();
  (p?.meses || []).forEach((m) => ms.add(m));
  ms.add(new Date().toISOString().slice(0, 7));
  return [...ms].sort().reverse();
}

export async function publicar(mes) {
  await garantirAberto('montagem', mes, { publicar: true });
  for (const c of Object.keys(UNIDADES)) {
    const { resultado, motivos: mot } = await calcularAoVivo(c, mes);
    await setDoc(doc(db, 'publicado', `${c}_${mes}`), {
      centro: c, mes, resultado: JSON.stringify(resultado), motivos: mot,
      publicadoEm: serverTimestamp(), por: auth.currentUser?.email || null,
    });
  }
  const ref = doc(db, 'meta', 'publicacoes');
  const m = new Set((await getDoc(ref)).data()?.meses || []);
  m.add(mes);
  await setDoc(ref, { meses: [...m].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

export async function lerPublicado(centro, mes) {
  const d = (await getDoc(doc(db, 'publicado', `${centro}_${mes}`))).data();
  if (!d) return null;
  return { resultado: JSON.parse(d.resultado), motivos: d.motivos, publicadoEm: d.publicadoEm?.toDate?.(), por: d.por };
}

export async function mesesPublicados() {
  return (await getDoc(doc(db, 'meta', 'publicacoes'))).data()?.meses || [];
}

// ---------------------------------------------------------------- PES Logístico
//   pes/{centro}_{mes}            {centro, mes, valores:{k:num}, metas:{k:num}, solar:{k:num}}   (admin)
//   pes_publicado/{centro}_{mes}  {centro, mes, placar (JSON), publicadoEm, por}                  (admin e leitores)
//   meta/publicacoes_pes          {meses:[...]}
export async function lerDigPES(centro, mes) {
  const d = (await getDoc(doc(db, 'pes', `${centro}_${mes}`))).data();
  return { valores: d?.valores || {}, metas: d?.metas || {}, solar: d?.solar || {} };
}

export async function gravarDigPES(centro, mes, dig) {
  await garantirAberto('pes', mes);
  await setDoc(doc(db, 'pes', `${centro}_${mes}`), {
    centro, mes, valores: dig.valores || {}, metas: dig.metas || {}, solar: dig.solar || {}, atualizado: serverTimestamp(),
  });
}

export async function ultimaAtualizacaoPES(mes) {
  const docs = await Promise.all(Object.keys(UNIDADES).map((c) => getDoc(doc(db, 'pes', `${c}_${mes}`))));
  return docs.map((s) => s.data()?.atualizado?.toDate?.()).filter(Boolean).sort((a, b) => b - a)[0] || null;
}

// Rascunho do admin: Montagem ao vivo (a mesma da área Montagem) + digitação
export async function placarAoVivo(centro, mes) {
  const [{ resultado }, dig] = await Promise.all([calcularAoVivo(centro, mes), lerDigPES(centro, mes)]);
  const tem = resultado.dias.some((d) => d.cx_unit || d.entregas);
  return placarPES(tem ? resultado : null, dig);
}

export async function publicarPES(mes) {
  await garantirAberto('pes', mes, { publicar: true });
  for (const c of Object.keys(UNIDADES)) {
    const placar = await placarAoVivo(c, mes);
    await setDoc(doc(db, 'pes_publicado', `${c}_${mes}`), {
      centro: c, mes, placar: JSON.stringify(placar), publicadoEm: serverTimestamp(), por: auth.currentUser?.email || null,
    });
  }
  const ref = doc(db, 'meta', 'publicacoes_pes');
  const m = new Set((await getDoc(ref)).data()?.meses || []);
  m.add(mes);
  await setDoc(ref, { meses: [...m].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

export async function lerPESPublicado(centro, mes) {
  const d = (await getDoc(doc(db, 'pes_publicado', `${centro}_${mes}`))).data();
  if (!d) return null;
  return { placar: JSON.parse(d.placar), publicadoEm: d.publicadoEm?.toDate?.(), por: d.por };
}

export async function mesesPESPublicados() {
  return (await getDoc(doc(db, 'meta', 'publicacoes_pes'))).data()?.meses || [];
}

// ---------------------------------------------------------------- KM planejado × realizado
const refKM = (unidade, mes) => doc(db, 'km_dados', `${unidade}_${mes}`);
export async function lerDadosKM(mes) {
  const unidades = Object.keys(UNIDADES_KM);
  const anterior = mesAnteriorKM(mes);
  const [docs, docsAnt] = await Promise.all([Promise.all(unidades.map((c) => getDoc(refKM(c, mes)))), Promise.all(unidades.map((c) => getDoc(refKM(c, anterior))))]);
  const rotas = [], abastecimentos = [], ajustes = {}, secoes = {}, lancamentos = {}, extracao = {};
  let listagemFinal = null;
  docs.forEach((snap, i) => {
    const d = snap.data() || {}, c = unidades[i];
    rotas.push(...(d.rotas || []).map((r) => ({ ...r, unidade: c })));
    abastecimentos.push(...(d.abastecimentos || []).map((a) => ({ ...a, unidade: c })));
    ajustes[c] = d.ajustes || [];
    if (Array.isArray(d.secoes)) secoes[c] = d.secoes;
    if (d.extracaoAbastecimentos) extracao[c] = d.extracaoAbastecimentos;
    if (d.listagemFinal?.linhas?.length && (!listagemFinal || (d.listagemFinal.em || 0) > (listagemFinal.em || 0))) listagemFinal = d.listagemFinal;
    // Km que o mês anterior mandou para este (fechamento) entra aqui também.
    const vindos = (docsAnt[i].data()?.lancamentos || []).filter((l) => l.para?.startsWith(mes)).map((l) => ({ ...l, doMesAnterior: true }));
    lancamentos[c] = [...(d.lancamentos || []), ...vindos];
  });
  const parametros = Object.fromEntries(await Promise.all(unidades.map(async (c) => [c, await lerParametrosKM(c, mes)])));
  // Norte/Sul: mesclas e exclusões feitas no Transportes 1x1.
  const vinculoTX = await lerVinculoTX(mes);
  return { rotas, abastecimentos, parametros, ajustes, secoes, lancamentos, extracao, vinculoTX, listagemFinal };
}
const mesAnteriorKM = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };

// Lançamentos manuais (mover km entre dias/meses e observações) da unidade no mês. Só admin.
export async function lerLancamentosKM(unidade, mes) { return (await getDoc(refKM(unidade, mes))).data()?.lancamentos || []; }
export async function gravarLancamentosKM(unidade, mes, lancamentos) {
  await garantirAberto('km', mes);
  const dados = { unidade, mes, lancamentos, atualizado: serverTimestamp() };
  await setDoc(refKM(unidade, mes), dados, { mergeFields: Object.keys(dados) });
}

// Rotas de uma unidade já com os ajustes aplicados, para a tela de revisão (só admin).
export async function lerRotasRevisaoKM(unidade, mes) {
  const [snap, parametros] = await Promise.all([getDoc(refKM(unidade, mes)), lerParametrosKM(unidade, mes)]);
  const d = snap.data() || {};
  const rotas = (d.rotas || []).map((r) => ({ ...r, unidade })).sort((a, b) => a.data.localeCompare(b.data) || String(a.secao || '').localeCompare(String(b.secao || '')));
  // Norte/Sul: mesclas e exclusões feitas no Transportes 1x1 aparecem na revisão.
  const comAjustes = aplicarAjustesKM(rotas, { [unidade]: d.ajustes || [] });
  const ajustadas = ['NORTE', 'SUL'].includes(unidade) ? aplicarVinculoKM(comAjustes, await lerVinculoTX(mes)) : comAjustes;
  const { orfaos } = casarAjustesKM(ajustadas.map((r) => ({ unidade, chave: r.chave })), { [unidade]: d.ajustes || [] });
  return { rotas: ajustadas, orfaos: orfaos[unidade] || [], secoes: Array.isArray(d.secoes) ? d.secoes : null, parametros, abastecimentos: d.abastecimentos || [] };
}

// Ajustes = [{chave, motorista?, excluir?, idaVolta?}] e seções da montagem que entram no planejado.
// Ficam em campos próprios de km_dados, que a reimportação de rotas não apaga.
export async function gravarAjustesKM(unidade, mes, ajustes, secoes) {
  await garantirAberto('km', mes);
  const dados = { unidade, mes, ajustes, atualizado: serverTimestamp(), ...(secoes ? { secoes } : {}) };
  await setDoc(refKM(unidade, mes), dados, { mergeFields: Object.keys(dados) });
}

// Cadastro fixo dos motoristas, por unidade: apelidos (nome na montagem → nome completo), base de cada motorista,
// ida e volta de cada base e, em Barreiras, o valor próprio do motorista. Vale para todos os meses.
const refBaseKM = (unidade) => doc(db, 'km_parametro', `${unidade}_base`);
export async function lerBaseKM(unidade) { return (await getDoc(refBaseKM(unidade))).data()?.valores || {}; }
export async function gravarBaseKM(unidade, valores) {
  registrarMudanca('km', null);
  await setDoc(refBaseKM(unidade), { unidade, mes: 'base', valores, atualizado: serverTimestamp() });
}
export async function gravarTabelasKM(tabelas) {
  registrarMudanca('km', null);
  let n = 0;
  for (const [c, t] of Object.entries(tabelas || {})) {
    const nMot = new Set([...Object.keys(t.areas || {}), ...Object.keys(t.idaVolta || {}), ...(t.cadastro || [])]).size;
    if (!nMot && !Object.keys(t.apelidos || {}).length) continue;
    await gravarBaseKM(c, t); n += nMot;
  }
  return n;
}

async function gravarParcialKM(unidade, mes, tipo, linhas, extra = {}, faixa = null) {
  const ref = refKM(unidade, mes), atual = (await getDoc(ref)).data() || {};
  const base = atual[tipo] || [];
  const datas = new Set(linhas.map((x) => x.data));
  // Abastecimentos: a listagem nova substitui todo o período que ela cobre no mês: o "Período dos abastecimentos"
  // do rodapé (faixa) ou, sem ele, do primeiro ao último dia do arquivo. Assim um lançamento digitado depois,
  // corrigido (km trocado) ou apagado no sistema não fica duplicado, nem sobra num dia que agora não tem abastecimento.
  const ds = [...datas].sort(), de = faixa?.de ?? ds[0], ate = faixa?.ate ?? ds.at(-1);
  const keep = tipo === 'rotas' ? base.filter((x) => !datas.has(x.data))
    : base.filter((x) => x.data < de || x.data > ate);
  // Se ficaram dias depois do arquivo (listagem mais antiga que a já gravada), a data de extração não volta para trás.
  if (extra.extracaoAbastecimentos && keep.some((x) => x.data > ate) && atual.extracaoAbastecimentos > extra.extracaoAbastecimentos) extra = { ...extra, extracaoAbastecimentos: atual.extracaoAbastecimentos };
  await setDoc(ref, { unidade, mes, [tipo]: [...keep, ...linhas], ...extra, atualizado: serverTimestamp() }, { merge: true });
}

export async function gravarRotasKM(linhas) {
  await garantirAberto('km', linhas.map((x) => x.data));
  const grupos = new Map();
  for (const r of linhas) { const k = `${r.unidade}|${r.data.slice(0, 7)}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); }
  for (const [k, rs] of grupos) { const [c, m] = k.split('|'); await gravarParcialKM(c, m, 'rotas', rs); }
  return linhas.length;
}

// extraidoEm: dia em que a listagem foi tirada do sistema. O realizado desse dia ainda está incompleto e fica fora do acumulado.
// periodo = {de, ate} do rodapé da listagem ("Período dos abastecimentos"): os meses que ele cobre são substituídos
// inteiros dentro do período, nas unidades que o arquivo traz (uma unidade ausente do arquivo não é apagada).
// final = parte final da listagem (linha de total e quadro do fim, ver importar.parteFinalListagem), guardada no mês
// para a exportação repetir na aba Consulta.
export async function gravarAbastecimentosKM(linhas, extraidoEm = null, periodo = null, final = null) {
  const fx = periodo?.de && periodo?.ate && periodo.de <= periodo.ate ? periodo : null;
  const grupos = new Map();
  for (const a of linhas) { const k = `${a.unidade}|${a.data.slice(0, 7)}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(a); }
  if (fx) {
    const unidades = new Set(linhas.map((a) => a.unidade));
    for (let m = fx.de.slice(0, 7); m <= fx.ate.slice(0, 7); m = mesSeguinteKM(m)) for (const c of unidades) if (!grupos.has(`${c}|${m}`)) grupos.set(`${c}|${m}`, []);
  }
  await garantirAberto('km', [...linhas.map((x) => x.data), ...[...grupos.keys()].map((k) => k.split('|')[1])]);
  for (const [k, as] of grupos) {
    const [c, m] = k.split('|');
    const faixa = fx ? { de: fx.de > `${m}-01` ? fx.de : `${m}-01`, ate: fx.ate < `${m}-31` ? fx.ate : `${m}-31` } : null;
    if (!as.length && !faixa) continue;
    const extra = { ...(extraidoEm ? { extracaoAbastecimentos: extraidoEm } : {}), ...(final?.length ? { listagemFinal: { linhas: final, periodo: fx, em: Date.now() } } : {}) };
    await gravarParcialKM(c, m, 'abastecimentos', as, extra, faixa);
  }
  return linhas.length;
}
const mesSeguinteKM = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`; };

export async function lerParametrosKM(unidade, mes) {
  const [base, doMes] = await Promise.all([lerBaseKM(unidade), getDoc(doc(db, 'km_parametro', `${unidade}_${mes}`)).then((s) => s.data()?.valores || {})]);
  const junta = (k) => ({ ...(base[k] || {}), ...(doMes[k] || {}) });
  // Mês sem CPK lançado (depois de nov/2026, que tem o valor fixo do código): usa o do último mês que tem
  // (até 12 meses antes) e marca de onde veio, para a tela avisar.
  const herdado = doMes.cpk == null && mes > '2026-11' ? await cpkHerdadoKM(unidade, mes) : null;
  const cpk = doMes.cpk != null ? {} : herdado ? { cpk: herdado.cpk, cpkHerdadoDe: herdado.mes, ...(doMes.meta == null && herdado.meta != null ? { meta: herdado.meta } : {}) } : {};
  return { ...base, ...doMes, ...cpk, idaVolta: junta('idaVolta'), apelidos: junta('apelidos'), areas: junta('areas'), bases: junta('bases'),
    cadastro: [...new Set([...(base.cadastro || []), ...(doMes.cadastro || [])])] };
}
// CPK (e meta) do último mês anterior que tem CPK lançado, até 12 meses para trás. Nov/2026 tem o valor fixo do
// código (CPK_NOV_2026 em km.js) quando não foi lançado: por isso ele não precisa estar no banco.
export async function cpkHerdadoKM(unidade, mes) {
  const meses = []; let m = mes;
  for (let i = 0; i < 12; i++) { m = mesAnteriorKM(m); meses.push(m); }
  const docs = await Promise.all(meses.map((x) => getDoc(doc(db, 'km_parametro', `${unidade}_${x}`))));
  for (let i = 0; i < meses.length; i++) {
    const v = docs[i].data()?.valores;
    if (v?.cpk != null) return { mes: meses[i], cpk: v.cpk, meta: v.meta ?? null };
    if (meses[i] === '2026-11' && CPK_NOV_2026_KM[unidade] != null) return { mes: meses[i], cpk: CPK_NOV_2026_KM[unidade], meta: v?.meta ?? null };
  }
  return null;
}
export async function lerParametrosMesKM(unidade, mes) {
  return (await getDoc(doc(db, 'km_parametro', `${unidade}_${mes}`))).data()?.valores || {};
}
export async function gravarParametrosKM(unidade, mes, valores) {
  await garantirAberto('km', mes);
  await setDoc(doc(db, 'km_parametro', `${unidade}_${mes}`), { unidade, mes, valores, atualizado: serverTimestamp() });
}

export async function ultimaAtualizacaoKM(mes) {
  const unidades = Object.keys(UNIDADES_KM);
  const docs = await Promise.all(unidades.flatMap((c) => [
    getDoc(doc(db, 'km_dados', `${c}_${mes}`)),
    getDoc(doc(db, 'km_parametro', `${c}_${mes}`)),
  ]));
  return docs.map((s) => s.data()?.atualizado?.toDate?.()).filter(Boolean).sort((a, b) => b - a)[0] || null;
}

export async function calcularKMAoVivo(mes) {
  const dados = await lerDadosKM(mes);
  return calcularKM({ mes, ...dados });
}

export async function publicarKM(mes) {
  await garantirAberto('km', mes, { publicar: true });
  const resultado = await calcularKMAoVivo(mes), agregado = agregadoPublicado(resultado);
  if (!Object.values(resultado.unidades).some((u) => u.temDados)) throw new Error('Não há dados de KM importados para publicar neste mês.');
  for (const [c, placar] of Object.entries(agregado)) {
    await setDoc(doc(db, 'km_publicado', `${c}_${mes}`), { unidade: c, mes, placar: JSON.stringify(placar), publicadoEm: serverTimestamp() });
  }
  const ref = doc(db, 'meta', 'publicacoes_km'), meses = new Set((await getDoc(ref)).data()?.meses || []);
  meses.add(mes);
  await setDoc(ref, { meses: [...meses].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

// Mês fechado antes do Hub: publica o placar lido da planilha oficial (km_planilha.js) em vez do cálculo do Hub.
export async function publicarKMPlanilha(mes, placares, arquivo) {
  await garantirAberto('km', mes, { publicar: true });
  for (const [c, placar] of Object.entries(placares)) {
    await setDoc(doc(db, 'km_publicado', `${c}_${mes}`), { unidade: c, mes, placar: JSON.stringify(placar), fonte: 'planilha', arquivo: arquivo || null, publicadoEm: serverTimestamp() });
  }
  const ref = doc(db, 'meta', 'publicacoes_km'), meses = new Set((await getDoc(ref)).data()?.meses || []);
  meses.add(mes);
  await setDoc(ref, { meses: [...meses].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

export async function lerKMPublicado(unidade, mes) {
  const d = (await getDoc(doc(db, 'km_publicado', `${unidade}_${mes}`))).data();
  if (!d) return null;
  return { placar: JSON.parse(d.placar), publicadoEm: d.publicadoEm?.toDate?.(), por: d.por };
}
export async function mesesKMPublicados() {
  return (await getDoc(doc(db, 'meta', 'publicacoes_km'))).data()?.meses || [];
}

// ---------------------------------------------------------------- Cargas em aberto (DAs)
//   cargas_dados/{AAAA-MM-DD}      foto da Consulta BI no dia (lista com razão social; só admin)
//   estado/cargas                  {datas:[...]} fotos importadas (só admin)
//   cargas_publicado/{AAAA-MM-DD}  {data, resultado (JSON, sem razão social), publicadoEm, por}
//   meta/publicacoes_cargas        {datas:[...]}
export async function gravarCargas(foto) {
  registrarMudanca('cargas', null);
  const tam = JSON.stringify(foto).length;
  if (tam > 900000) throw new Error(`A foto do dia ficou grande demais para o banco (${Math.round(tam / 1024)} KB). Confira se o export do BI é só do mês.`);
  await setDoc(doc(db, 'cargas_dados', foto.data), { ...foto, atualizado: serverTimestamp(), por: auth.currentUser?.email || null });
  const ref = doc(db, 'estado', 'cargas'), datas = new Set((await getDoc(ref)).data()?.datas || []);
  datas.add(foto.data);
  await setDoc(ref, { datas: [...datas].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

export async function datasCargas() {
  return (await getDoc(doc(db, 'estado', 'cargas'))).data()?.datas || [];
}

export async function lerCargas(data) {
  const d = (await getDoc(doc(db, 'cargas_dados', data))).data();
  return d ? { foto: d, atualizado: d.atualizado?.toDate?.() || null } : null;
}

export async function calcularCargasAoVivo(data) {
  const x = await lerCargas(data);
  return x ? { resultado: calcularCargas(x.foto), atualizado: x.atualizado } : null;
}

export async function publicarCargas(data) {
  const x = await calcularCargasAoVivo(data);
  if (!x) throw new Error('Não há foto da Consulta BI importada para esta data.');
  await setDoc(doc(db, 'cargas_publicado', data), {
    data, resultado: JSON.stringify(agregadoPublicadoCargas(x.resultado)), publicadoEm: serverTimestamp(), por: auth.currentUser?.email || null,
  });
  const ref = doc(db, 'meta', 'publicacoes_cargas'), datas = new Set((await getDoc(ref)).data()?.datas || []);
  datas.add(data);
  await setDoc(ref, { datas: [...datas].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

export async function lerCargasPublicado(data) {
  const d = (await getDoc(doc(db, 'cargas_publicado', data))).data();
  return d ? { resultado: JSON.parse(d.resultado), publicadoEm: d.publicadoEm?.toDate?.(), por: d.por } : null;
}

export async function datasCargasPublicadas() {
  return (await getDoc(doc(db, 'meta', 'publicacoes_cargas'))).data()?.datas || [];
}

export async function souAdmin(uid) {
  try { return (await getDoc(doc(db, 'admins', uid))).exists(); } catch { return false; }
}

export async function lerLeitores() {
  return (await getDoc(doc(db, 'meta', 'acesso'))).data()?.leitores || [];
}

export async function gravarLeitores(lista) {
  await setDoc(doc(db, 'meta', 'acesso'), { leitores: lista });
}
