// Fechamento do mês no Firestore. Sem coleção nova: o estado fica em meta/publicacoes_* (campo "fechados"), que o
// admin grava e os leitores leem; os Montadores (só admin) ficam em mont_meta/fechamento.
// historico: [{acao: 'fechou'|'reabriu', mes, em, por, motivo?, fonte?}]: reabrir apaga o "fechados" do mês e deixa o registro.
import { db, auth } from './firebase.js';
import { doc, getDoc, setDoc, updateDoc, deleteField, FieldPath, arrayUnion } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { FECHAMENTO, fechamentoPorId, mesesFechados } from './fechamento.js?v=20261209-2';
import { registrarMudanca } from './dados_versoes.js?v=20261209-2';

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${NOMES[+m.slice(5, 7) - 1]}/${m.slice(0, 4)}`;
const ref = (a) => (a.doc ? doc(db, ...a.doc) : doc(db, 'meta', a.meta));

// {id: {AAAA-MM: {em, por}}} de todos os acompanhamentos. Um documento que não abre (sem acesso) fica vazio.
let cache = null, cacheHist = null, cacheEm = 0;
async function lerTudo(maxIdade) {
  if (cache && Date.now() - cacheEm < maxIdade) return;
  const docs = await Promise.all(FECHAMENTO.map((a) => getDoc(ref(a)).catch(() => null)));
  cache = Object.fromEntries(FECHAMENTO.map((a, i) => [a.id, docs[i]?.data()?.fechados || {}]));
  cacheHist = Object.fromEntries(FECHAMENTO.map((a, i) => [a.id, docs[i]?.data()?.historico || []]));
  cacheEm = Date.now();
}
export async function lerFechamentos({ maxIdade = 0 } = {}) { await lerTudo(maxIdade); return cache; }
// {id: [eventos]} (fechou/reabriu, com o motivo da reabertura).
export async function lerHistoricosFechamento({ maxIdade = 0 } = {}) { await lerTudo(maxIdade); return cacheHist; }
export const esquecerFechamentos = () => { cache = null; cacheHist = null; };

// Trava das gravações: lança um erro se algum dos meses (datas, meses ou ano) estiver fechado no acompanhamento.
// Toda gravação de dados passa por aqui: com o mês aberto, marca a mudança (versões; publicar = não é mudança de dados).
export async function garantirAberto(id, meses, { publicar = false } = {}) {
  const a = fechamentoPorId[id];
  if (!a) return;
  const fechados = (await getDoc(ref(a)).catch(() => null))?.data()?.fechados || {};
  const f = mesesFechados(fechados, meses);
  if (f.length) throw new Error(`${a.nome}: ${f.map(nomeMes).join(', ')} ${f.length > 1 ? 'estão fechados' : 'está fechado'}. Para importar, editar ou publicar, reabra o mês em ⚙ Fechamento.`);
  if (!publicar) await registrarMudanca(id, meses);
}

const quem = () => auth.currentUser?.email || null;
// extra: {fonte: 'planilha', arquivo, difs} quando o mês foi fechado com a planilha oficial.
export async function marcarFechado(id, mes, extra = {}) {
  const em = Date.now();
  const ev = { acao: 'fechou', mes, em, por: quem(), ...(extra.fonte ? { fonte: extra.fonte } : {}) };
  await setDoc(ref(fechamentoPorId[id]), { fechados: { [mes]: { em, por: quem(), ...extra } }, historico: arrayUnion(ev) }, { merge: true });
  esquecerFechamentos();
  registrarMudanca(id, mes);
}
// O motivo fica no histórico (obrigatório na tela).
export async function reabrirMes(id, mes, motivo = '') {
  const r = ref(fechamentoPorId[id]);
  const ev = { acao: 'reabriu', mes, em: Date.now(), por: quem(), motivo: String(motivo || '').trim().slice(0, 300) };
  if ((await getDoc(r)).exists()) await updateDoc(r, new FieldPath('fechados', mes), deleteField(), 'historico', arrayUnion(ev));
  esquecerFechamentos();
  registrarMudanca(id, mes);
}
// Fechar de novo com os números atuais (quando algo de que ele depende mudou): reabre, publica e fecha.
export async function refecharMes(id, mes, motivo, publicar) {
  await reabrirMes(id, mes, motivo);
  await publicar(mes);
  await marcarFechado(id, mes);
}
