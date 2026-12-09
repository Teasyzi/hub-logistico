// Vínculo das rotas Norte/Sul entre o KM e o Transportes 1x1 (só admin; usa as coleções de rascunho dos dois).
// Não cria coleção nova: lê km_dados (rotas + ajustes) e transp_dados + transp_ajuste.
import { db } from './firebase.js';
import { collection, doc, getDoc, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { aplicarAjustesKM } from './km.js?v=20261209-6';
import { DAS_NS, vinculoDoKM, vinculoDoTX } from './rotas_ns.js?v=20261209-6';

// O que o KM manda para o 1x1: Map(elo → {motorista, excluida, km}). Sem acesso ou sem dados: Map vazio.
export async function lerVinculoKM(mes) {
  try {
    const docs = await Promise.all(DAS_NS.map((u) => getDoc(doc(db, 'km_dados', `${u}_${mes}`))));
    const rotas = [], ajustes = {};
    docs.forEach((s, i) => { const d = s.data() || {}, u = DAS_NS[i]; rotas.push(...(d.rotas || []).map((r) => ({ ...r, unidade: u }))); ajustes[u] = d.ajustes || []; });
    return vinculoDoKM(aplicarAjustesKM(rotas, ajustes));
  } catch { return new Map(); }
}

// O que o 1x1 manda para o KM: {grupos (mesclas), excluidos (elos)}. Sem acesso ou sem dados: vazio.
export async function lerVinculoTX(mes) {
  try {
    const [s, ajs] = await Promise.all([
      getDocs(query(collection(db, 'transp_dados'), where('mes', '==', mes))),
      Promise.all(DAS_NS.map((u) => getDoc(doc(db, 'transp_ajuste', `${u}_${mes}`)))),
    ]);
    const cargas = s.docs.map((d) => d.data()).filter((x) => DAS_NS.includes(x.unidade)).flatMap((x) => x.cargas || []);
    const ajustes = Object.fromEntries(DAS_NS.map((u, i) => [u, ajs[i].data()?.itens || {}]));
    return vinculoDoTX(cargas, ajustes);
  } catch { return { grupos: [], excluidos: new Set() }; }
}
