// Exportação do KM para o modelo oficial "KM Planejado x Realizado - <Mês>.xlsm" (enviado pelo admin e guardado no
// navegador; não fica no repositório porque as abas de apoio têm nomes de pessoas).
// Igual à planilha: o Hub preenche as ABAS DE DADOS, onde antes se colava, e mantém todas as fórmulas:
//   · Consulta (oculta): uma linha por abastecimento que conta no realizado (o veículo 272 fica fora) + ajustes do Hub.
//     A "Analise por dia" soma Consulta!J por Consulta!M (CB NORTE…) e Consulta!F (data).
//   · Planejado Norte / Sul / Barreiras / Juazeiro (ocultas): uma linha por rota que conta no planejado, com o km e a
//     ida e volta do Hub (uma por motorista e dia) + ajustes. A "Analise por dia" soma o KM TOTAL pela data.
//   · Analise por dia: só as datas (linha 3), os dias da semana (linha 2) e o CPK de cada unidade (AZ3:AZ6).
// As abas continuam ocultas como no modelo, e o Excel recalcula tudo ao abrir.
import {
  abrirModeloXlsm, lerAbaXlsm, definirNumeroSeExistirXlsm, definirNumeroCriandoXlsm, definirTextoSeExistirXlsm, baixarModeloXlsm,
  preencherTabelaXlsm, restaurarFormulasLinhaXlsm, removerNotasXlsm, aparTextosXlsm, definirFormulaCriandoXlsm,
} from './xlsm.js?v=20261209-6';

export const serialExcel = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);
const colunaDia = (dia) => {
  let n = dia + 1, s = '';
  while (n) { const x = (n - 1) % 26; s = String.fromCharCode(65 + x) + s; n = Math.floor((n - 1) / 26); }
  return s;
};
const SEM = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const diasNoMes = (mes) => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate();
const num = (v) => (/^\d+$/.test(String(v ?? '').trim()) ? Number(v) : (v || ''));
const AJUSTE = 'AJUSTE DO HUB';

// Unidade do Hub → aba de planejado, "Nome Local Custo" (Consulta!M), local e célula do CPK na Analise por dia.
// colunas = colunas da tabela de dados (as de apoio, mais à direita, ficam); semFormula = fórmulas do modelo que não
// valem para as linhas novas (na de Juazeiro, M/N/O da linha 2 apontam para a linha 25).
// Norte/Sul: F = motorista como veio na montagem (Q, nome completo, é a fórmula da planilha: PROCV na Planilha1);
// I = ida e volta do Hub.
// Barreiras/Juazeiro: C:L = as colunas do Resumo Geral (carga, veículo, crachá, motorista, área, entregas, volume,
// cubos, cap cubos, distância); O (Barreiras) = ida e volta do Hub; L (Juazeiro) = KM TOTAL com a ida e volta.
const vazioSeNulo = (v) => (v == null ? '' : v);
const colunasResumo = (r) => ({ C: r.carga, D: r.veiculo || r.placa, E: vazioSeNulo(r.cracha), F: r.motoristaRelatorio || r.motorista, G: r.rota,
  H: vazioSeNulo(r.entregas), I: vazioSeNulo(r.volume), J: vazioSeNulo(r.cubos), K: vazioSeNulo(r.capCubos) });
// Motorista editado no Hub (ex.: EXTRA trocado por um nome): F leva o nome escolhido e Q (nome completo, fórmula PROCV na
// Planilha1) leva o nome do cadastro como valor, porque o nome escolhido pode não estar na coluna de apelidos da Planilha1.
const nomeEditado = (r) => (r.motoristaEditado ? { Q: r.motorista } : {});
const linhaNS = (r) => ({ B: serialExcel(r.data), C: r.rota, D: r.placa, E: num(r.veiculo), F: r.motoristaRelatorio || r.motorista, G: r.km, I: r.ida, ...nomeEditado(r) });
export const ABAS_KM = {
  NORTE: { aba: 'Planejado Norte', custo: 'CB NORTE', local: 'MATRIZ', cpk: 'AZ3', colunas: 'A B C D E F G H I J K L M N O P Q R', linha: linhaNS },
  SUL: { aba: 'Planejado Sul', custo: 'CB SUL', local: 'FILIAL II', cpk: 'AZ4', colunas: 'A B C D E F G H I J K L M N O P Q R', linha: linhaNS },
  CBAR: { aba: 'Planejado Barreiras', custo: 'CB BAHIA', local: 'FILIAL I', cpk: 'AZ5', colunas: 'A B C D E F G H I J K L M N O P Q R S T U',
    linha: (r) => ({ B: serialExcel(r.data), ...colunasResumo(r), L: r.km, O: r.ida }) },
  CCRT: { aba: 'Planejado Juazeiro', custo: 'CB JUAZEIRO', local: 'FILIAL III', cpk: 'AZ6', colunas: 'A B C D E F G H I J K L M N O P Q', semFormula: ['M', 'N', 'O'],
    linha: (r) => ({ B: serialExcel(r.data), ...colunasResumo(r), L: r.km + r.ida, ...nomeEditado(r) }) },
};
const ajustePlanejado = (c, a) => ABAS_KM[c].linha({ data: a.data, rota: AJUSTE, carga: AJUSTE, placa: '', veiculo: '', motorista: AJUSTE, km: a.planejado, ida: 0 });

// Linha da listagem de abastecimentos na Consulta (B:O, como colada do sistema). M = unidade em que o Hub contou o
// abastecimento (a Analise soma por ela); L = "N. local atual" da listagem.
const linhaConsulta = (a, cfg) => ({ B: num(a.veiculo), C: vazioSeNulo(a.tipo), D: a.placa, E: num(a.ano), F: serialExcel(a.data), G: vazioSeNulo(a.volume),
  H: vazioSeNulo(a.valor), I: vazioSeNulo(a.consumo), J: a.km, K: vazioSeNulo(a.kmAnterior), L: a.local || cfg.local, M: cfg.custo, O: a.motorista });

// Linhas das abas de dados (puro, para testar): {Consulta: [...], 'Planejado Norte': [...], …}.
export function linhasAbasKM(resultado) {
  const out = { Consulta: [] }, ajustesReal = [];
  for (const [c, cfg] of Object.entries(ABAS_KM)) {
    const lp = resultado.unidades[c]?.linhasPlanilha;
    if (!lp) throw new Error(`O cálculo do KM não trouxe as linhas de ${c}. Atualize a página e exporte de novo.`);
    out[cfg.aba] = [...lp.rotas.map(cfg.linha), ...lp.ajustes.filter((a) => a.planejado).map((a) => ajustePlanejado(c, a))];
    out.Consulta.push(...lp.abastecimentos.map((a) => linhaConsulta(a, cfg)));
    // Veículo 272 (equipamentos): na listagem, mas com outro "Nome Local Custo" e sem motorista, para nenhuma soma pegar.
    out.Consulta.push(...(lp.abastecimentosFora || []).map((a) => ({ ...linhaConsulta(a, cfg), M: `${cfg.custo} - FORA DO KM`, O: '' })));
    ajustesReal.push(...lp.ajustes.filter((a) => a.realizado).map((a) => ({ D: AJUSTE, F: serialExcel(a.data), J: a.realizado, L: cfg.local, M: cfg.custo, O: AJUSTE })));
  }
  // Como a listagem: por veículo e data. Os ajustes do Hub vão no fim.
  const chaveVeiculo = (x) => (typeof x.B === 'number' ? x.B : Number.MAX_SAFE_INTEGER);
  out.Consulta.sort((a, b) => chaveVeiculo(a) - chaveVeiculo(b) || String(a.B).localeCompare(String(b.B)) || a.F - b.F);
  out.Consulta.push(...ajustesReal.sort((a, b) => a.F - b.F));
  return out;
}


// Número como a listagem escreve ("92.462,070", "R$3.814.762,87", "1.503"); outro texto fica texto.
export function celulaListagem(t) {
  const s = String(t ?? '').trim();
  if (!/^-?(R\$)?\s*\d[\d.]*(,\d+)?$/.test(s)) return s;
  let x = s.replace(/^-/, '').replace(/^R\$/, '').trim();
  if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, '');
  const n = Number(x);
  return Number.isFinite(n) ? (s.startsWith('-') ? -n : n) : s;
}

// Fim da listagem na Consulta, logo depois dos abastecimentos: a linha de total e o quadro do fim, como vieram no
// arquivo importado (a partir da coluna B). Sem isso guardado (listagem importada antes), uma linha de total com
// fórmulas: volume, valor, km e km anterior somados e o consumo = km / volume.
function parteFinalConsulta(ws, ultima, final, colunas) {
  if (final?.length) {
    const linhas = final.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [colunaDia(i + 1), celulaListagem(v)]).filter(([, v]) => v !== '')));
    // Sem linha modelo (estilo padrão), como o colar do quadro.
    preencherTabelaXlsm(ws, { colunas, linhaInicio: ultima + 1, linhaModelo: 1048576, linhas });
    return;
  }
  const n = ultima + 1;
  for (const c of ['G', 'H', 'J', 'K']) definirFormulaCriandoXlsm(ws, `${c}${n}`, `SUM(${c}4:${c}${ultima})`);
  definirFormulaCriandoXlsm(ws, `I${n}`, `IFERROR(J${n}/G${n},"")`);
}
// Linhas da "Analise por dia" que são fórmula do dia 1 ao 31 (B..AF): dias da semana e datas das unidades 2–4,
// planejado, realizado, diferença e % de cada unidade e do total. No modelo (a planilha de um mês já usado) alguém pode
// ter digitado um número por cima; a fórmula volta, para a planilha dar o número do Hub.
export const LINHAS_FORMULA_ANALISE = [4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33];

// Datas, dias da semana e CPK na "Analise por dia" (o resto dela são fórmulas e fica como está). Devolve as células
// em que a fórmula foi reposta.
function preencherAnalise(ws, mes, resultado) {
  const n = diasNoMes(mes);
  for (let dia = 1; dia <= 31; dia++) {
    const col = colunaDia(dia), data = dia <= n ? `${mes}-${String(dia).padStart(2, '0')}` : null;
    definirTextoSeExistirXlsm(ws, `${col}2`, data ? SEM[new Date(`${data}T12:00:00Z`).getUTCDay()] : '');
    definirNumeroSeExistirXlsm(ws, `${col}3`, data ? serialExcel(data) : null);
  }
  for (const [c, cfg] of Object.entries(ABAS_KM)) {
    const cpk = resultado.unidades[c]?.totais?.cpk;
    if (cpk != null) definirNumeroCriandoXlsm(ws, cfg.cpk, cpk);
  }
  return LINHAS_FORMULA_ANALISE.flatMap((l) => restaurarFormulasLinhaXlsm(ws, l, 2, 32));
}

// baixar = false devolve {blob, repostas} sem baixar (teste). Com baixar, devolve as células repostas (para avisar).
export async function exportarKM(arquivoModelo, mes, resultado, { baixar = true } = {}) {
  const modelo = await abrirModeloXlsm(arquivoModelo);
  const linhas = linhasAbasKM(resultado);
  const analise = await lerAbaXlsm(modelo, 'Analise por dia');
  const folhas = [analise];
  const repostas = preencherAnalise(analise.xml, mes, resultado);
  // Textos da planilha sem espaço/quebra no fim, como o Hub grava (senão os PROCV por nome dão #N/D).
  await aparTextosXlsm(modelo);
  const consulta = await lerAbaXlsm(modelo, 'Consulta');
  const colsConsulta = 'B C D E F G H I J K L M N O'.split(' ');
  const ultima = preencherTabelaXlsm(consulta.xml, { colunas: colsConsulta, linhaInicio: 4, linhas: linhas.Consulta });
  parteFinalConsulta(consulta.xml, ultima, resultado.listagemFinal, colsConsulta);
  definirNumeroSeExistirXlsm(consulta.xml, 'B2', serialExcel(`${mes}-01`));
  folhas.push(consulta);
  for (const cfg of Object.values(ABAS_KM)) {
    const f = await lerAbaXlsm(modelo, cfg.aba);
    preencherTabelaXlsm(f.xml, { colunas: cfg.colunas.split(' '), linhaInicio: 2, linhas: linhas[cfg.aba], semFormula: cfg.semFormula || [] });
    // Notas do mês anterior nas linhas da tabela saem; as das tabelas de apoio, à direita, ficam.
    const naTabela = new Set(cfg.colunas.split(' '));
    await removerNotasXlsm(modelo, f, (ref) => !(naTabela.has(ref.match(/^[A-Z]+/)[0]) && Number(ref.match(/\d+$/)[0]) >= 2));
    folhas.push(f);
  }
  const blob = await baixarModeloXlsm(modelo, folhas, `KM Planejado x Realizado - ${MESES[+mes.slice(5, 7) - 1]}.xlsm`, { baixar });
  return baixar ? { repostas } : { blob, repostas };
}
