// Agenda do admin no Firestore (só admin). Não cria coleção nova:
//   evidências = log de importação (importacao), publicações do mês fechado (*_publicado) e a última importação
//                dos Montadores (mont_meta/meses);
//   marcações manuais (feito no dia, fechamento feito, pré-requisito recebido, dia sem expediente) ficam em
//   estado/agenda_{AAAA-MM} {marcas: {chave: {em, por, obs}}}, coleção que já é só do admin.
import { db, auth } from './firebase.js';
import { collection, doc, getDoc, getDocs, query, where, setDoc, updateDoc, deleteField, FieldPath } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { isoLocal, mesDe, mesAnteriorAg, mesSeguinteAg, montarAgenda } from './agenda.js?v=20261201-5';
import { lerFechamentos } from './dados_fechamento.js?v=20261201-5';

const FONTES_MES = ['publicado', 'km_publicado', 'transp_publicado', 'fr_publicado', 'perdas_publicado', 'retorno_publicado', 'pes_publicado', 'kpi_publicado'];
const refMarcas = (mes) => doc(db, 'estado', `agenda_${mes}`);
const inicioMes = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, 1); };

// Importações dos últimos ~50 dias → [{ac, tipo, dia}].
async function lerImports(agora) {
  const desde = new Date(agora.getTime() - 50 * 864e5);
  const s = await getDocs(query(collection(db, 'importacao'), where('em', '>=', desde)));
  return s.docs.map((d) => d.data()).filter((r) => r.em?.toDate).map((r) => ({
    ac: r.acompanhamento || (String(r.tipo || '').startsWith('km_') ? 'km' : 'montagem'), tipo: r.tipo || '', dia: isoLocal(r.em.toDate()),
  }));
}

// Publicação do mês 'mes' feita depois que o mês acabou (a mais antiga entre as unidades; se faltar unidade, vale
// a que tem). Devolve {fonte: {mes: Date}}.
async function lerPubs(mes) {
  const corte = inicioMes(mesSeguinteAg(mes)), out = {};
  const pega = (docs) => { const ds = docs.map((d) => d.data()?.publicadoEm?.toDate?.()).filter(Boolean); return ds.length && ds.every((x) => x >= corte) ? ds.sort((a, b) => a - b)[0] : null; };
  await Promise.all(FONTES_MES.map(async (f) => {
    try { const s = await getDocs(query(collection(db, f), where('mes', '==', mes))); const d = pega(s.docs); if (d) out[f] = { [mes]: d }; } catch { /* sem a coleção: segue */ }
  }));
  try { const s = await getDocs(query(collection(db, 'gav_publicado'), where('ano', '==', +mes.slice(0, 4)))); const d = pega(s.docs); if (d) out.gav_publicado = { [mes]: d }; } catch { /* idem */ }
  return out;
}

async function lerMarcas(meses) {
  const docs = await Promise.all(meses.map((m) => getDoc(refMarcas(m))));
  return Object.assign({}, ...docs.map((s) => s.data()?.marcas || {}));
}

export async function lerAgenda(agora = new Date()) {
  const mes = mesDe(isoLocal(agora)), ant = mesAnteriorAg(mes);
  const [imports, pubs, marcas, mont, fechados] = await Promise.all([
    lerImports(agora), lerPubs(ant), lerMarcas([mes, ant, mesAnteriorAg(ant)]),
    getDocs(query(collection(db, 'mont_dia'), where('mes', 'in', [mes, ant]))).then((s) => s.docs.map((d) => d.data()?.atualizado)).catch(() => []),
    lerFechamentos().catch(() => ({})),
  ]);
  // Montadores só passaram a registrar no log em 30/11/2026: a data em que cada dia foi gravado também conta como envio.
  for (const a of mont) { const m = a?.toDate ? a.toDate() : typeof a === 'number' ? new Date(a) : null; if (m && !Number.isNaN(m.getTime())) imports.push({ ac: 'montadores', tipo: 'listas', dia: isoLocal(m) }); }
  return montarAgenda({ imports, pubs, marcas, fechados }, agora);
}

// Liga (valor = {obs?}) ou desliga (valor = null) uma marcação. mesDoc = mês do documento onde ela fica.
export async function marcarAgenda(chave, mesDoc, valor) {
  const ref = refMarcas(mesDoc);
  if (valor) await setDoc(ref, { mes: mesDoc, marcas: { [chave]: { em: Date.now(), por: auth.currentUser?.email || null, ...(valor.obs ? { obs: valor.obs } : {}) } } }, { merge: true });
  else { const s = await getDoc(ref); if (s.exists()) await updateDoc(ref, new FieldPath('marcas', chave), deleteField()); }
}
