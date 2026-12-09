// Fechamento do KM com a planilha oficial (meses fechados antes do Hub, decisão de 01/12/2026: vale o número da planilha).
// Lê a aba "Analise por dia" da "KM Planejado x Realizado - <Mês>.xlsm": um bloco por unidade (MATRIZ, FILIAL II,
// FILIAL I, FILIAL III) com a linha das datas e as linhas KM'S PLANEJADO / KM'S REALIZADO / DIF. KM'S; depois da
// coluna TOTAL vêm MÉDIA e CUSTO DISPERSÃO (na linha da diferença). CPK = custo ÷ diferença.
// Monta o placar no mesmo formato do publicado pelo Hub (agregadoPublicado em km.js). Cálculo puro.
import { UNIDADES_KM } from './km.js?v=20261209-1';
import { numBR } from './importar.js?v=20261209-1';

const BLOCOS = { NORTE: 'MATRIZ', SUL: 'FILIAL II', CBAR: 'FILIAL I', CCRT: 'FILIAL III' };
const txt = (v) => String(v ?? '').trim();
// Célula com texto ("1.234,56", "1.234") também vale; "-" ou vazio = 0.
const num = (v) => { const x = numBR(v); return Number.isFinite(x) ? x : 0; };
const isoSerial = (n) => new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10);

function linhas(ws) {
  const r = XLSX.utils.decode_range(ws['!ref']); r.s.r = 0; r.s.c = 0;
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: r });
}

// → {mes, unidades: {U: {dias: [{data, planejado, realizado}], planejado, realizado, custo}}} ou lança erro.
export function lerPlanilhaFechamentoKM(wb, mes) {
  const ws = wb.Sheets['Analise por dia'];
  if (!ws) throw new Error('A planilha não tem a aba "Analise por dia".');
  const ls = linhas(ws), unidades = {};
  // CUSTO DISPERSÃO: o rótulo só existe no cabeçalho do primeiro bloco; a coluna vale para todos.
  let cCustoGeral = -1;
  for (const l of ls) { const c = (l || []).findIndex((v) => /CUSTO DISPERS/i.test(txt(v))); if (c >= 0) { cCustoGeral = c; break; } }
  // Tabela "CPK FROTA ROTA ACM": DA Norte / DA Sul / DL BA / DL JN com o CPK na coluna do título.
  const cpkTabela = {};
  ls.forEach((l, r) => { const c = (l || []).findIndex((v) => /^CPK FROTA/i.test(txt(v)));
    if (c < 0) return;
    for (let k = r + 1; k < r + 8 && k < ls.length; k++) {
      const rot = (ls[k] || []).slice(Math.max(0, c - 4), c).map(txt).find(Boolean) || '';
      const u = /NORTE/i.test(rot) ? 'NORTE' : /SUL/i.test(rot) ? 'SUL' : /\bBA\b|BARREIRAS/i.test(rot) ? 'CBAR' : /\bJN\b|JUAZEIRO/i.test(rot) ? 'CCRT' : null;
      if (u && typeof ls[k][c] === 'number') cpkTabela[u] = ls[k][c];
    } });
  for (const [u, rot] of Object.entries(BLOCOS)) {
    const i = ls.findIndex((l) => l && txt(l[0]) === rot);
    if (i < 0) continue;
    const datas = ls[i], plan = ls[i + 1] || [], real = ls[i + 2] || [], dif = ls[i + 3] || [];
    if (!/PLANEJADO/i.test(txt(plan[0])) || !/REALIZADO/i.test(txt(real[0]))) throw new Error(`Bloco ${rot}: linhas de planejado/realizado fora do lugar.`);
    const cab = ls[i - 1] || [], cTot = cab.findIndex((v) => txt(v) === 'TOTAL'), cCusto = cCustoGeral;
    const dias = [];
    for (let c = 1; c < (cTot > 0 ? cTot : datas.length); c++) {
      if (typeof datas[c] !== 'number' || datas[c] < 40000) continue;
      const data = isoSerial(datas[c]);
      if (!data.startsWith(mes)) continue;
      dias.push({ data, planejado: num(plan[c]), realizado: num(real[c]) });
    }
    const soma = (k) => dias.reduce((s, d) => s + d[k], 0);
    const custo = cCusto > 0 && dif[cCusto] != null && dif[cCusto] !== '' ? num(dif[cCusto]) : null;
    unidades[u] = { dias, planejado: soma('planejado'), realizado: soma('realizado'), totalPlanilha: cTot > 0 ? { planejado: num(plan[cTot]), realizado: num(real[cTot]) } : null, custo, cpk: cpkTabela[u] ?? null };
  }
  if (!Object.keys(unidades).length) throw new Error('Não achei os blocos MATRIZ / FILIAL na aba "Analise por dia".');
  return { mes, unidades };
}

// Placar no formato do publicado (km_publicado.placar). meta: dispersão aceita (padrão 5%).
export function placarDaPlanilhaKM(lido, { meta = 0.05 } = {}) {
  const out = {};
  for (const [u, x] of Object.entries(lido.unidades)) {
    const ultimoDia = x.dias.filter((d) => d.realizado).at(-1)?.data || null;
    const dias = x.dias.map((d) => ({ data: d.data, planejado: d.planejado, realizado: d.realizado, diferenca: d.realizado - d.planejado,
      dispersao: d.planejado ? 1 - d.realizado / d.planejado : null, acumulado: false, parcial: false, kmRotas: null, idaVolta: null, ajustado: false }));
    const diferenca = x.realizado - x.planejado, dispersao = x.planejado ? 1 - x.realizado / x.planejado : null;
    const cpk = x.cpk ?? (x.custo != null && Math.abs(diferenca) > 1e-9 ? x.custo / diferenca : null);
    out[u] = { unidade: u, nome: UNIDADES_KM[u].nome, temDados: x.dias.some((d) => d.planejado || d.realizado), ultimoDia, fonte: 'planilha',
      totais: { planejado: x.planejado, realizado: x.realizado, diferenca, dispersao, custo: x.custo, dentroMeta: dispersao == null ? null : dispersao >= -meta,
        cpk, cpkHerdadoDe: null, meta }, dias };
  }
  return out;
}

// Diferença entre a planilha e o cálculo do Hub (só para registro e conferência): {U: {planejado, realizado}} em km.
export function difsPlanilhaHubKM(placar, hub) {
  const out = {};
  for (const [u, p] of Object.entries(placar)) {
    const ds = hub?.unidades?.[u]?.dias || [];
    const hp = ds.reduce((s, d) => s + (d.planejado || 0), 0), hr = ds.reduce((s, d) => s + (d.realizado || 0), 0);
    out[u] = { planejado: Math.round(hp - p.totais.planejado), realizado: Math.round(hr - p.totais.realizado) };
  }
  return out;
}
