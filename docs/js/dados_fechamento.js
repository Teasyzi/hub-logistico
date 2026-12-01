// Fechamento do mês no Firestore. Sem coleção nova: o estado fica em meta/publicacoes_* (campo "fechados"), que o
// admin grava e os leitores leem.
import { db, auth } from './firebase.js';
import { doc, getDoc, setDoc, updateDoc, deleteField, FieldPath } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { FECHAMENTO, fechamentoPorId, mesesFechados } from './fechamento.js?v=20261201-3';

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${NOMES[+m.slice(5, 7) - 1]}/${m.slice(0, 4)}`;
const ref = (a) => doc(db, 'meta', a.meta);

// {id: {AAAA-MM: {em, por}}} de todos os acompanhamentos. Um documento que não abre (sem acesso) fica vazio.
let cache = null, cacheEm = 0;
export async function lerFechamentos({ maxIdade = 0 } = {}) {
  if (cache && Date.now() - cacheEm < maxIdade) return cache;
  const docs = await Promise.all(FECHAMENTO.map((a) => getDoc(ref(a)).catch(() => null)));
  cache = Object.fromEntries(FECHAMENTO.map((a, i) => [a.id, docs[i]?.data()?.fechados || {}]));
  cacheEm = Date.now();
  return cache;
}
export const esquecerFechamentos = () => { cache = null; };

// Trava das gravações: lança um erro se algum dos meses (datas, meses ou ano) estiver fechado no acompanhamento.
export async function garantirAberto(id, meses) {
  const a = fechamentoPorId[id];
  if (!a) return;
  const fechados = (await getDoc(ref(a)).catch(() => null))?.data()?.fechados || {};
  const f = mesesFechados(fechados, meses);
  if (f.length) throw new Error(`${a.nome}: ${f.map(nomeMes).join(', ')} ${f.length > 1 ? 'estão fechados' : 'está fechado'}. Para importar, editar ou publicar, reabra o mês em ⚙ Fechamento.`);
}

// extra: {fonte: 'planilha', arquivo, difs} quando o mês foi fechado com a planilha oficial.
export async function marcarFechado(id, mes, extra = {}) {
  await setDoc(ref(fechamentoPorId[id]), { fechados: { [mes]: { em: Date.now(), por: auth.currentUser?.email || null, ...extra } } }, { merge: true });
  esquecerFechamentos();
}
export async function reabrirMes(id, mes) {
  const r = ref(fechamentoPorId[id]);
  if ((await getDoc(r)).exists()) await updateDoc(r, new FieldPath('fechados', mes), deleteField());
  esquecerFechamentos();
}
