// Versões dos dados no Firestore (estado/versoes, só admin). Ver versoes.js.
// Cada gravação: registrarMudanca(id, meses) → grava a hora e avisa esta aba (evento 'hub:mudou').
// ouvirVersoes(cb): um onSnapshot só; chama cb(mudancas) quando outra aba/computador grava (as desta aba são ignoradas).
import { db } from './firebase.js';
import { doc, getDoc, setDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { chavesDe, mudancasEntre } from './versoes.js?v=20261209-2';

const ref = () => doc(db, 'estado', 'versoes');
const proprias = new Map();   // 'id|mes' → em (gravadas por esta aba)
let ultimo = null;            // última versão vista (snapshot ou leitura)

const avisar = (mudancas, local) => { try { window.dispatchEvent(new CustomEvent('hub:mudou', { detail: { mudancas, local } })); } catch { /* fora do navegador */ } };

export async function registrarMudanca(id, meses) {
  const em = Date.now(), ks = chavesDe(meses);
  for (const k of ks) proprias.set(`${id}|${k}`, em);
  avisar(ks.map((mes) => ({ id, mes, em })), true);
  // A versão é um aviso: se não gravar (sem rede, sem acesso), a gravação dos dados segue.
  await setDoc(ref(), { [id]: Object.fromEntries(ks.map((k) => [k, em])) }, { merge: true }).catch((e) => console.warn('versões: não gravou', e));
}

export async function lerVersoes() {
  const v = (await getDoc(ref()).catch(() => null))?.data() || {};
  ultimo = ultimo ? { ...ultimo, ...v } : v;
  return v;
}

let parar = null;
export function ouvirVersoes(cb) {
  pararVersoes();
  let base = null;
  parar = onSnapshot(ref(), (s) => {
    const v = s.data() || {};
    if (base == null) { base = v; ultimo = v; return; }
    const muds = mudancasEntre(base, v).filter((m) => proprias.get(`${m.id}|${m.mes}`) !== m.em);
    base = v; ultimo = v;
    if (muds.length) { avisar(muds, false); cb(muds); }
  }, (e) => console.warn('versões: sem aviso de mudança', e));
}
export function pararVersoes() { if (parar) { parar(); parar = null; } }
