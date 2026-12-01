// Rotas da CB NORTE e da CB SUL: o KM e o Transportes 1x1 leem a mesma Montagem das cargas, cada um com o seu
// leitor e os seus ajustes. Este módulo (cálculo puro) liga as duas leituras pela rota — dia + placa + descrição
// da rota — para que (decisões de 01/12/2026):
//   - a troca de motorista feita no KM valha no 1x1;
//   - excluir a rota em um dos dois tire a rota dos dois;
//   - a mescla de rotas do 1x1 (a junção automática e a mescla manual) valha no KM.
// Regras da mescla:
//   - nome "rota A | rota B"; cubagem = soma;
//   - ajudantes não somam: iguais ficam (1 e 1 → 1; 2 e 2 → 2); 1 e 2 → aviso e fica 2 até o admin escolher;
//   - km (no KM): diferença de até 5 km → vale o maior e o outro fica riscado; acima de 5 km → aviso, vale o
//     maior até o admin digitar o km da rota mesclada.
// Barreiras e Juazeiro ficam fora: escala e Roadnet são outro fluxo.
export const DAS_NS = ['NORTE', 'SUL'];
export const LIMITE_KM_MESCLA = 5;
const EPS = 1e-9;

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const chave = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Elo de uma rota: dia + placa + descrição da rota.
export const eloNS = (data, placa, rota) => `${data}|${chave(placa)}|${chave(rota)}`;
export const eloRotaKM = (r) => eloNS(r.data, r.placa, r.area);
// Carga do 1x1: uma linha tem um elo; a juntada/mesclada tem o elo de cada parte.
export const elosCargaTX = (c) => (c.partes?.length ? c.partes.map((p) => eloNS(c.data, p.placa ?? c.placa, p.rota)) : [eloNS(c.data, c.placa, c.rota)]);
// No KM só a seção "ROTAS DO DIA" (a mesma que o 1x1 lê) entra no vínculo.
const doDiaKM = (r) => DAS_NS.includes(r.unidade) && (!r.secao || r.secao === 'ROTAS DO DIA');

// ---------------------------------------------------------------- mescla manual no 1x1
// Ajudantes de duas cargas que viram uma: não somam. Devolve {aj, conflito: [valores] | null}.
export function ajudantesMescla(valores) {
  const vs = [...new Set(valores.filter((v) => v != null && v > 0))].sort((a, b) => a - b);
  if (!vs.length) return { aj: null, conflito: null };
  return { aj: vs.at(-1), conflito: vs.length > 1 ? vs : null };
}

// Aplica as mesclas manuais guardadas no ajuste da carga-base (ajustes[U][chave].mesclar = [chaves das outras]).
// Recebe as cargas como foram gravadas (já com a junção automática) e devolve cópias. A carga-base fica com
// as rotas lado a lado, a cubagem somada e os ajudantes pela regra; as outras saem da conta como "mesclada".
export function aplicarMesclasTX(cargas, ajustes = {}) {
  const lista = cargas.map((c) => ({ ...c }));
  const porChave = new Map(lista.map((c) => [`${c.unidade}|${c.chave}`, c]));
  for (const base of lista) {
    const outras = ajustes[base.unidade]?.[base.chave]?.mesclar;
    if (!DAS_NS.includes(base.unidade) || !Array.isArray(outras) || !outras.length || base.fora) continue;
    for (const k of outras) {
      const o = porChave.get(`${base.unidade}|${k}`);
      if (!o || o === base || o.fora || o.data !== base.data) continue;
      const parte = (c) => (c.partes?.length ? c.partes.map((p) => ({ placa: c.placa, ...p })) : [{ linha: c.linha, rota: c.rota, cub: c.cub, placa: c.placa }]);
      base.partes = [...parte(base), ...parte(o)];
      base.cub = base.cub == null && o.cub == null ? null : (base.cub || 0) + (o.cub || 0);
      base.rota = [base.rota, o.rota].filter(Boolean).join(' | ');
      const { aj, conflito } = ajudantesMescla([...(base.ajMesclados || [base.aj]), o.aj]);
      base.ajMesclados = [...(base.ajMesclados || [base.aj]), o.aj];
      base.aj = aj; base.ajConflito = conflito;
      base.mesclaManual = [...(base.mesclaManual || []), o.chave];
      o.fora = 'mesclada'; o.juntadaEm = base.linha; o.mescladaEm = base.chave;
    }
  }
  return lista;
}

// ---------------------------------------------------------------- o que o 1x1 manda para o KM
// grupos: rotas que viraram uma só (junção automática ou mescla manual), com a chave da carga-base no 1x1 (onde
// fica o km escolhido pelo admin); excluidos: elos das cargas que o admin excluiu no 1x1.
export function vinculoDoTX(cargas = [], ajustes = {}) {
  const das = aplicarMesclasTX(cargas.filter((c) => DAS_NS.includes(c.unidade)), ajustes);
  const grupos = [], excluidos = new Set();
  for (const c of das) {
    const a = ajustes[c.unidade]?.[c.chave] || {};
    if (!c.fora && c.partes?.length > 1) grupos.push({ unidade: c.unidade, data: c.data, elos: elosCargaTX(c), chaveTX: c.chave, km: a.km ?? null, manual: !!c.mesclaManual });
    if (a.excluir && (!c.fora || c.fora === 'repetida')) for (const e of elosCargaTX(c)) excluidos.add(e);
  }
  return { grupos, excluidos };
}

// ---------------------------------------------------------------- o que o KM manda para o 1x1
// rotas: as do KM já com os ajustes (aplicarAjustesKM). Devolve Map(elo → {motorista (troca do KM) | null, excluida, km}).
export function vinculoDoKM(rotas = []) {
  const porElo = new Map();
  for (const r of rotas) {
    if (!doDiaKM(r)) continue;
    const e = eloRotaKM(r);
    if (porElo.has(e)) continue;
    const troca = r.motorista && r.motoristaOriginal != null && r.motorista !== r.motoristaOriginal ? r.motorista : null;
    porElo.set(e, { motorista: troca, excluida: !!r.excluida, km: Number(r.km) || 0 });
  }
  return porElo;
}

// No 1x1: aplica o que veio do KM a uma carga dos DAs (troca de motorista; exclusão quando todas as partes foram
// excluídas no KM) e junta os km das partes, para o aviso da mescla. Devolve a cópia com {motoristaKM, kmsKM, difKm}.
export function aplicarKMNaCargaTX(c, porElo) {
  if (!porElo || !DAS_NS.includes(c.unidade)) return c;
  const elos = elosCargaTX(c), info = elos.map((e) => porElo.get(e));
  const x = { ...c };
  // A troca vale pela rota da própria carga (a primeira parte); a parte mesclada não muda o motorista da base.
  const troca = info[0]?.motorista;
  if (troca) { x.motoristaFonte = c.motorista; x.motorista = troca; x.motoristaKM = true; }
  if (!c.fora && info.length && info.every((i) => i?.excluida)) x.fora = 'excluida_km';
  if (elos.length > 1) {
    const kms = info.map((i) => (i ? i.km : null));
    const validos = kms.filter((k) => k != null);
    x.kmsKM = kms;
    x.difKm = validos.length > 1 ? Math.max(...validos) - Math.min(...validos) : null;
  }
  return x;
}

// ---------------------------------------------------------------- no KM: exclusões do 1x1 e mesclas
// rotas: as do KM já com os ajustes (aplicarAjustesKM, com .chave). vinculo = vinculoDoTX(…).
// Devolve as rotas com:
//   excluidaTX: true (excluída no 1x1);
//   mescladaEm: chave da rota-base (a parte que não conta; o km fica riscado na tela);
//   na base: area "A | B", km que vale, kmFonte (o km do arquivo) e mescla {chaveTX, partes: [{chave, area, km}], dif, aDefinir, manual}.
export function aplicarVinculoKM(rotas, vinculo) {
  if (!vinculo || (!vinculo.grupos?.length && !vinculo.excluidos?.size)) return rotas;
  const saida = rotas.map((r) => (doDiaKM(r) && vinculo.excluidos?.has(eloRotaKM(r)) ? { ...r, excluidaTX: true } : r));
  const porElo = new Map();
  saida.forEach((r, i) => { if (doDiaKM(r)) { const e = eloRotaKM(r); if (!porElo.has(e)) porElo.set(e, i); } });
  for (const g of vinculo.grupos || []) {
    const idx = [...new Set(g.elos.map((e) => porElo.get(e)).filter((i) => i != null))]
      .filter((i) => saida[i].unidade === g.unidade && !saida[i].excluida && !saida[i].excluidaTX && !saida[i].mescladaEm && !saida[i].mescla);
    if (idx.length < 2) continue;
    const membros = idx.map((i) => saida[i]);
    const kms = membros.map((r) => Number(r.km) || 0), max = Math.max(...kms), min = Math.min(...kms), dif = max - min;
    const ib = idx[kms.indexOf(max)], base = saida[ib];
    const acima = dif > LIMITE_KM_MESCLA + EPS;
    const km = acima && g.km != null && g.km !== '' ? Number(g.km) : max;
    saida[ib] = { ...base, area: membros.map((r) => r.area).filter(Boolean).join(' | '), areaFonte: base.area, kmFonte: base.km, km,
      mescla: { chaveTX: g.chaveTX, partes: membros.map((r) => ({ chave: r.chave, area: r.area, km: Number(r.km) || 0 })), dif, acima, aDefinir: acima && (g.km == null || g.km === ''), kmEscolhido: acima && g.km != null && g.km !== '' ? Number(g.km) : null, manual: !!g.manual } };
    for (const i of idx) if (i !== ib) saida[i] = { ...saida[i], mescladaEm: base.chave, mescladaArea: saida[ib].area };
  }
  return saida;
}
