// Perdas de estoque DLs no Firestore.
//   perdas_dados/{DL}_{mes}         {dl, mes, movimentos:[MB59], inventario:[…], volumePlanilha, atualizado}   (admin)
//   perdas_parametro/produtos_{DL}  {dl, solar:{COD SOLAR: COD CB}, produtos:{COD CB:{d,c,q,f}}}                 (admin)
//   perdas_parametro/{DL}_{mes}     {ajustePreco, volume, faturamento, fatTendencia}                           (admin)
//   perdas_parametro/referencia     {itens (JSON {Reduzido:[descr, categoria, Qtd/Un, Fat.Conv2, Un, ativo]}), arquivo, n}  (admin)
//   perdas_publicado/{DL}_{mes}     {dl, mes, placar (JSON), publicadoEm, por}                                 (admin e leitores)
//   meta/publicacoes_perdas         {meses:[...]}
import { db, auth } from './firebase.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { garantirAberto } from './dados_fechamento.js?v=20261209-6';
import { registrarMudanca } from './dados_versoes.js?v=20261209-6';
import { calcularPerdas, agregadoPublicadoPerdas, DLS_PERDAS } from './perdas.js?v=20261209-6';
import { calcularAoVivo } from './dados.js?v=20261209-6';

const refDados = (dl, mes) => doc(db, 'perdas_dados', `${dl}_${mes}`);
const refPar = (id) => doc(db, 'perdas_parametro', id);

// Cadastro de produtos por DL: perdas_parametro/produtos_CBAR e produtos_CCRT.
const vazio = () => ({ solar: {}, produtos: {} });
export async function lerBasesProdutosPerdas() {
  const cs = Object.keys(DLS_PERDAS), xs = await Promise.all(cs.map((c) => getDoc(refPar(`produtos_${c}`))));
  return Object.fromEntries(cs.map((c, i) => { const d = xs[i].data(); return [c, d ? { solar: d.solar || {}, produtos: d.produtos || {} } : vazio()]; }));
}
// O cadastro novo completa o que já existe (o mesmo produto é atualizado; os outros ficam).
export async function gravarBaseProdutosPerdas(dl, base) {
  registrarMudanca('perdas', null);
  if (!DLS_PERDAS[dl]) throw new Error('Não sei de qual DL é o cadastro de produtos: o arquivo precisa ter o nome "Barreiras" ou "Juazeiro".');
  const atual = (await getDoc(refPar(`produtos_${dl}`))).data() || vazio();
  const novo = { solar: { ...(atual.solar || {}), ...(base.solar || {}) }, produtos: { ...(atual.produtos || {}), ...(base.produtos || {}) } };
  await setDoc(refPar(`produtos_${dl}`), { dl, ...novo, atualizado: serverTimestamp() });
  return Object.keys(novo.produtos).length;
}

// Base de referência (PRODUTOS.xlsx): um campo JSON só (são milhares de produtos; como mapa, cada um viraria um campo).
export async function lerReferenciaProdutosPerdas() {
  const d = (await getDoc(refPar('referencia'))).data();
  return d?.itens ? { itens: JSON.parse(d.itens), arquivo: d.arquivo || '', atualizado: d.atualizado?.toDate?.() || null } : { itens: null };
}
export async function gravarReferenciaProdutosPerdas(itens, arquivo) {
  registrarMudanca('perdas', null);
  await setDoc(refPar('referencia'), { itens: JSON.stringify(itens), arquivo, n: Object.keys(itens).length, atualizado: serverTimestamp() });
  return Object.keys(itens).length;
}

// MB59: substitui do primeiro ao último dia que o arquivo cobre (por DL e mês). Inventário: substitui o do mês.
export async function gravarPerdas({ movimentos = [], inventario = [], volume = null, mesInventario = null }) {
  await garantirAberto('perdas', [...movimentos.map((m) => m.data), ...(inventario.length ? [mesInventario] : [])]);
  const grupos = new Map(), pega = (k) => { if (!grupos.has(k)) grupos.set(k, { mov: [], inv: [] }); return grupos.get(k); };
  for (const m of movimentos) pega(`${m.centro}|${m.data.slice(0, 7)}`).mov.push(m);
  if (inventario.length && !mesInventario) throw new Error('Informe o mês de referência do inventário.');
  for (const i of inventario) pega(`${i.centro}|${mesInventario}`).inv.push(i);
  let n = 0;
  for (const [k, g] of grupos) {
    const [dl, mes] = k.split('|'), ref = refDados(dl, mes), atual = (await getDoc(ref)).data() || {};
    const dados = { dl, mes, atualizado: serverTimestamp() };
    if (g.mov.length) {
      const ds = g.mov.map((m) => m.data).sort(), de = ds[0], ate = ds.at(-1);
      dados.movimentos = [...(atual.movimentos || []).filter((m) => m.data < de || m.data > ate), ...g.mov.map(({ centro, ...m }) => m)];
    }
    if (g.inv.length) dados.inventario = g.inv.map(({ centro, ...i }) => i);
    if (volume && g.mov.length) dados.volumePlanilha = volume;
    await setDoc(ref, dados, { merge: true });
    n += g.mov.length + g.inv.length;
  }
  return n;
}

export async function lerParametrosPerdas(dl, mes) { return (await getDoc(refPar(`${dl}_${mes}`))).data() || {}; }
export async function gravarParametrosPerdas(dl, mes, valores) {
  await garantirAberto('perdas', mes);
  await setDoc(refPar(`${dl}_${mes}`), { dl, mes, ...valores, atualizado: serverTimestamp() });
}

// Volume e faturamento do DL vêm do resumo da Montagem de Cargas do mês (ACM e tendência).
export async function montagemDoMes(mes) {
  const out = {};
  for (const c of Object.keys(DLS_PERDAS)) {
    try { const r = (await calcularAoVivo(c, mes)).resultado.resumo; out[c] = { acm: r.acm, fat_acm: r.fat_acm, fat_tendencia: r.fat_tendencia }; }
    catch { out[c] = {}; }
  }
  return out;
}

export async function lerDadosPerdas(mes) {
  const cs = Object.keys(DLS_PERDAS);
  const [docs, pars, bases, montagem, ref] = await Promise.all([
    Promise.all(cs.map((c) => getDoc(refDados(c, mes)))), Promise.all(cs.map((c) => lerParametrosPerdas(c, mes))), lerBasesProdutosPerdas(), montagemDoMes(mes), lerReferenciaProdutosPerdas(),
  ]);
  const dados = {}, parametros = {}, atualizados = [];
  cs.forEach((c, i) => { const d = docs[i].data() || {}; dados[c] = d; parametros[c] = pars[i]; if (d.atualizado?.toDate) atualizados.push(d.atualizado.toDate()); });
  return { mes, dados, parametros, bases, referencia: ref.itens, referenciaInfo: { arquivo: ref.arquivo, atualizado: ref.atualizado }, montagem, atualizado: atualizados.sort((a, b) => b - a)[0] || null };
}

export async function calcularPerdasAoVivo(mes) {
  const x = await lerDadosPerdas(mes);
  return { ...calcularPerdas(x), atualizado: x.atualizado };
}

export async function publicarPerdas(mes) {
  await garantirAberto('perdas', mes, { publicar: true });
  const r = await calcularPerdasAoVivo(mes), ag = agregadoPublicadoPerdas(r);
  for (const [c, placar] of Object.entries(ag)) {
    await setDoc(doc(db, 'perdas_publicado', `${c}_${mes}`), { dl: c, mes, placar: JSON.stringify(placar), publicadoEm: serverTimestamp(), por: auth.currentUser?.email || null });
  }
  const ref = doc(db, 'meta', 'publicacoes_perdas'), meses = new Set((await getDoc(ref)).data()?.meses || []);
  meses.add(mes);
  await setDoc(ref, { meses: [...meses].sort().reverse(), atualizado: serverTimestamp() }, { merge: true });
}

export async function lerPerdasPublicado(mes) {
  const dls = {};
  let publicadoEm = null;
  for (const c of Object.keys(DLS_PERDAS)) {
    const d = (await getDoc(doc(db, 'perdas_publicado', `${c}_${mes}`))).data();
    if (d) { dls[c] = JSON.parse(d.placar); const em = d.publicadoEm?.toDate?.(); if (em && (!publicadoEm || em > publicadoEm)) publicadoEm = em; }
  }
  return { mes, dls, publicadoEm };
}
export async function mesesPerdasPublicados() { return (await getDoc(doc(db, 'meta', 'publicacoes_perdas'))).data()?.meses || []; }
