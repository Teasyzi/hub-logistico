// Leitura das planilhas no navegador (SheetJS, global XLSX) — porte de code/hub/importar.py.
// Montagem descarta nomes; KM mantém motorista/placa apenas em dados administrativos protegidos.

export function num(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return +v;
  let s = String(v).trim().replace(/ /g, '');
  if (!s) return 0;
  const pct = s.endsWith('%');
  s = s.replace(/%$/, '').trim();
  const neg = s.endsWith('-') || s.startsWith('-');
  s = s.replace(/^-+|-+$/g, '').trim();
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  let x = s ? parseFloat(s) : 0;
  if (Number.isNaN(x)) return 0;
  if (neg) x = -x;
  return pct ? x / 100 : x;
}

// Número dos relatórios brasileiros (listagem de abastecimentos, planilhas coladas): vírgula decimal e ponto de milhar.
// "1.295,0" → 1295 · "368.170" → 368170 (ponto sem vírgula com grupos de 3 dígitos é milhar) · "4.27" → 4,27 ·
// "R$591.813,01" → 591813,01 · "(12,5)" e "12,5-" → −12,5. Vazio → null; texto que não é número → NaN (para avisar).
export function numBR(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'boolean') return +v;
  let s = String(v).replace(/[\s ]/g, '').replace(/^R\$/i, '');
  if (!s) return null;
  const neg = /^-|-$/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/^[-(]+|[-)]+$/g, '').replace(/^R\$/i, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const x = parseFloat(s);
  return neg ? -x : x;
}

export function texto(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  return String(v).trim();
}

// serial do Excel (sistema 1900) ou texto dd/mm/aaaa -> 'AAAA-MM-DD'
export function iso(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.trunc(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const m = String(v).trim().match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (m) { const a = m[3].length === 2 ? '20' + m[3] : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if (/^\d{4}-\d{2}-\d{2}/.test(String(v))) return String(v).slice(0, 10);
  return null;
}

// linhas da aba sempre a partir de A1 (índice 0 = linha 1, coluna A), mesmo se o intervalo usado começar depois
function linhas(ws) {
  if (!ws || !ws['!ref']) return [];
  const r = XLSX.utils.decode_range(ws['!ref']);
  r.s.r = 0; r.s.c = 0;
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: r });
}

// devolve {cab: [...], dados: [{col: valor}]} a partir da linha que contém `coluna`
function tabela(ws, coluna) {
  const ls = linhas(ws);
  const i = ls.findIndex((l) => l && l.some((v) => v != null && String(v).trim() === coluna));
  if (i < 0) return { cab: [], dados: [] };
  const vistos = {};
  const cab = ls[i].map((v) => {
    const n = v == null ? '' : String(v).trim();
    vistos[n] = (vistos[n] || 0) + 1;
    return vistos[n] === 1 ? n : `${n} #${vistos[n]}`;
  });
  const dados = [];
  for (const l of ls.slice(i + 1)) {
    if (!l || l.every((v) => v == null)) continue;
    const o = {};
    cab.forEach((c, k) => { if (c) o[c] = l[k] ?? null; });
    dados.push(o);
  }
  return { cab, dados };
}

function abaCom(wb, coluna) {
  return wb.SheetNames.find((n) => linhas(wb.Sheets[n]).slice(0, 30)
    .some((l) => l && l.some((v) => v != null && String(v).trim() === coluna)));
}

// `contexto` = tela que está importando ('montagem' | 'km' | undefined). O Resumo de Planejamento
// (abas 'Resumo Geral' + 'Paradas') serve às duas telas: na Montagem é o planejamento do dia
// ('resumo'); no KM são as rotas ('km_resumo').
export function detectar(wb, contexto) {
  const abas = new Set(wb.SheetNames);
  if (contexto === 'montagem' && abas.has('Resumo Geral') && abas.has('Paradas')) return 'resumo';
  if (abas.has('Planejado Norte') || abas.has('Planejado Sul') || abas.has('Planejado Barreiras') || abas.has('Planejado Juazeiro')) return 'km_historico';
  // Escalas dos DLs (motoristas e ajudantes) são do 1x1 e não têm km; as abas por dia pareceriam montagem.
  if (wb.SheetNames.some((n) => linhas(wb.Sheets[n]).slice(0, 3).some((l) => l && l.some((v) => /entregas 1x1|escala motoristas e auxiliares/i.test(String(v ?? '')))))) return 'escala_1x1';
  if ([...abas].some((n) => /MONTAGEM.*CARGAS/i.test(n)) || [...abas].some((n) => /^(\d{1,2}|\d{1,2}-\d{1,2})$/.test(n))) return 'km_rotas';
  if (abas.has('Resumo Geral')) {
    const ws = wb.Sheets['Resumo Geral'], ls = linhas(ws);
    if (ls.slice(8).some((r) => normKM(r?.[1]) === 'carga') && valorCelula(ws, 'C8') != null) return 'km_resumo';
  }
  if (abas.has('Resumo Geral') && abas.has('Paradas')) {
    return 'resumo';
  }
  if (['RESUMO', 'BARREIRAS', 'JUAZEIRO', 'Venda Barreiras'].every((a) => abas.has(a))) return 'montagem';
  if (abas.has('BARREIRAS') && abas.has('JUAZEIRO') && !abas.has('Venda Barreiras')
      && linhas(wb.Sheets.BARREIRAS).some((l) => l && l.some((v) => String(v ?? '').trim() === 'VOLUME UC TOTAL'))) return 'reprog';
  const aba = abaCom(wb, 'Transporte');
  if (aba) {
    const { cab } = tabela(wb.Sheets[aba], 'Transporte');
    if (cab.includes('Motivo Nome')) return 'retorno';
    if (cab.includes('Taxa Ocupação') && cab.includes('Cxs Unitaria')) return 'venda';
  }
  return null;
}

const normKM = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();
const centroKM = (s) => ({ 'matriz': 'NORTE', 'filial ii': 'SUL', 'filial i': 'CBAR', 'filial iii': 'CCRT' })[normKM(s)] || null;
const custoKM = (s) => ({ 'cb norte': 'NORTE', 'cb sul': 'SUL', 'cb bahia': 'CBAR', 'cb juazeiro': 'CCRT' })[normKM(s)] || null;
const categoriaMotorista = (s) => /freteiro/i.test(String(s || '')) ? 'FRETEIRO'
  : /generico/i.test(normKM(s)) ? 'MOTORISTA GENERICO' : /extra/i.test(normKM(s)) ? 'EXTRA' : 'NORMAL';

// Listagem de abastecimentos completa: {linhas, ignoradas, total, rodape}.
//   linhas    = abastecimentos que entram no KM (como antes);
//   ignoradas = [{linha, motivo, km, data, veiculo}] — linhas do arquivo que não entram, com o motivo;
//   total     = linha de total da listagem (sem placa e sem data): {km, volume} — a soma da coluna Km's Percorridos;
//   rodape    = quadro do fim do .xls: {periodo: {de, ate}, cc, combustiveis: [{nome, volume, abastecimentos}],
//               abastecimentos (soma dos combustíveis), veiculos}. Sem esse quadro (TXT), null.
// TXT de abastecimentos: tabulado e exportado em Windows-1252/latin-1.
export function lerListagemTXT(textoArquivo) {
  const ls = String(textoArquivo).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (ls.length < 2) throw new Error('Arquivo de KM vazio ou sem linhas de dados.');
  const cols = ls.map((l) => l.split('\t').map((v) => v.trim()));
  return { ...lerAbastecimentosCompleto(cols[0], cols.slice(1), 'no TXT'), rodape: rodapeListagem(cols) };
}
export const lerKMsTXT = (textoArquivo) => lerListagemTXT(textoArquivo).linhas;

// A mesma listagem salva como .xls (KMS.xls): na verdade é uma tabela HTML em Windows-1252. As quebras de linha
// do cabeçalho (<br>) viram espaço. Depois da linha de total vêm o quadro por combustível e os "Parâmetros".
export const ehListagemHTML = (inicio) => /^\s*<(table|html|!doctype)/i.test(inicio);
export function lerListagemHTML(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const br of doc.querySelectorAll('br')) br.replaceWith(' ');
  // Só as células da própria linha; célula que embrulha outra tabela (o rodapé) fica vazia, para não virar um texto só.
  const ls = [...doc.querySelectorAll('tr')].map((tr) => [...tr.children].filter((c) => /^T[DH]$/.test(c.tagName))
    .map((td) => (td.querySelector('table') ? '' : td.textContent.replace(/\s+/g, ' ').trim())));
  const i = ls.findIndex((r) => r.some((v) => /^data abastec/.test(normKM(v))));
  if (i < 0) throw new Error('Não achei o cabeçalho da listagem de abastecimentos (Data Abastec) no .xls.');
  return { ...lerAbastecimentosCompleto(ls[i], ls.slice(i + 1), 'no .xls'), rodape: rodapeListagem(ls.slice(i + 1)) };
}
export const lerKMsHTML = (html) => lerListagemHTML(html).linhas;

// Quadro do fim da listagem: cabeçalho "… Vol. (Litros) … Qt abastecs" seguido de uma linha por combustível;
// "Período dos abastecimentos: 01/11/2026 a 30/11/2026"; "C. C. do Abastecimento: 10"; "Veículos abastecidos.: 110".
function rodapeListagem(ls) {
  const r = { periodo: null, cc: null, combustiveis: [], abastecimentos: null, veiculos: null };
  let cabComb = null;
  for (const l of ls) {
    if (!l || !l.length) continue;
    const n = l.map(normKM), rot = n[0] || '';
    const iQt = n.findIndex((x) => x === 'qt abastecs');
    if (iQt >= 0) { cabComb = { qt: iQt, vol: n.findIndex((x) => /^vol/.test(x)) }; continue; }
    if (cabComb) {
      if (texto(l[0]) && l.length > cabComb.qt) {
        const qt = numBR(l[cabComb.qt]);
        if (Number.isFinite(qt)) r.combustiveis.push({ nome: texto(l[0]), volume: cabComb.vol >= 0 ? numBR(l[cabComb.vol]) : null, abastecimentos: qt });
      }
      cabComb = null; continue;
    }
    if (/^periodo dos abastecimentos/.test(rot)) {
      const m = String(l[1] ?? l[0]).match(/(\d{1,2}\/\d{1,2}\/\d{2,4})\D+(\d{1,2}\/\d{1,2}\/\d{2,4})/);
      if (m) r.periodo = { de: iso(m[1]), ate: iso(m[2]) };
    } else if (/^c c do abastecimento/.test(rot)) r.cc = texto(l[1]);
    else if (/^veiculos abastecidos/.test(rot)) { const v = numBR(l[1]); r.veiculos = Number.isFinite(v) ? v : null; }
  }
  if (r.combustiveis.length) r.abastecimentos = r.combustiveis.reduce((s, c) => s + c.abastecimentos, 0);
  return r.periodo || r.combustiveis.length || r.cc != null ? r : null;
}

// Mesma leitura para o TXT, o .xls e a aba `Consulta` da planilha antiga (a listagem colada a partir da linha 3).
function lerAbastecimentosCompleto(cabecalho, registros, onde) {
  const cab = cabecalho.map(normKM);
  const idx = (f) => cab.findIndex((c) => f.test(c));
  const col = {
    placa: idx(/^placa$/), veiculo: idx(/^n veiculo$|^veiculo$/), data: idx(/^data abastec/), km: idx(/^km s percorridos$|^kms percorridos$|^km percorridos$/),
    local: idx(/^n local atual$|^local atual$/), custo: idx(/^nome local custo/), motorista: idx(/^nome motorista$|^motorista$/), volume: idx(/^volume$/),
    tipo: idx(/^tipo$/), ano: idx(/^ano/), valor: idx(/^valor/), consumo: idx(/^consumo/), kmAnterior: idx(/^km do abast/),
  };
  // Demais colunas da listagem, guardadas para a exportação repetir a linha inteira na aba Consulta da planilha.
  const TEXTOS = ['tipo', 'ano', 'local', 'custo'], NUMEROS = ['volume', 'valor', 'consumo', 'kmAnterior'];
  if (col.data < 0 || col.km < 0 || col.local < 0) throw new Error(`Não reconheci as colunas Data Abastec, Km's Percorridos e N. local atual ${onde}.`);
  const linhas = [], ignoradas = [];
  let total = null, final = [];
  for (let k = 0; k < registros.length; k++) {
    const a = registros[k];
    if (!a || a.every((v) => texto(v) == null)) continue;
    const placa = texto(a[col.placa]), data = iso(a[col.data]), kmBruto = a[col.km], km = numBR(kmBruto);
    // Linha de total: sem placa e sem data, com a soma da coluna Km's Percorridos. Depois dela vem só o rodapé.
    if (!placa && !data) {
      if (Number.isFinite(km) && km !== 0) { total = { km, volume: col.volume >= 0 ? numBR(a[col.volume]) : null }; final = parteFinalListagem(registros.slice(k), col.veiculo); break; }
      continue;
    }
    const veiculo = col.veiculo >= 0 ? texto(a[col.veiculo]) : null;
    const ignora = (motivo) => ignoradas.push({ linha: k + 1, motivo, km: Number.isFinite(km) ? km : 0, data, veiculo });
    if (!placa) { ignora('sem placa'); continue; }
    if (!data) { ignora(`data ilegível ("${texto(a[col.data]) ?? ''}")`); continue; }
    if (Number.isNaN(km)) { ignora(`km ilegível ("${texto(kmBruto)}")`); continue; }
    if (km < 0) { ignora('km negativo'); continue; }
    // A planilha oficial soma pelo "Nome Local Custo" (CB NORTE…). Ele difere do "N. local atual" quando um
    // veículo de uma unidade abastece em outra (ex.: out/26, veículo da CB Norte com local FILIAL II).
    const unidade = (col.custo >= 0 && custoKM(a[col.custo])) || centroKM(a[col.local]);
    if (!unidade) { ignora(`unidade não reconhecida (custo "${col.custo >= 0 ? texto(a[col.custo]) ?? '' : ''}", local "${texto(a[col.local]) ?? ''}")`); continue; }
    const abastecimento = { unidade, data, km: km ?? 0 };
    // Nº do veículo: identifica o caminhão dos equipamentos (272), que fica fora do realizado.
    if (col.veiculo >= 0 && texto(a[col.veiculo])) abastecimento.veiculo = texto(a[col.veiculo]);
    abastecimento.placa = placa.toUpperCase();
    if ((unidade === 'NORTE' || unidade === 'SUL') && col.motorista >= 0 && texto(a[col.motorista])) abastecimento.motorista = texto(a[col.motorista]);
    for (const k of TEXTOS) if (col[k] >= 0 && texto(a[col[k]]) != null) abastecimento[k] = texto(a[col[k]]);
    for (const k of NUMEROS) { const v = col[k] >= 0 ? numBR(a[col[k]]) : NaN; if (Number.isFinite(v)) abastecimento[k] = v; }
    linhas.push(abastecimento);
  }
  return { linhas, ignoradas, total, final };
}

// Parte final da listagem, como vem no arquivo: a linha de total e o quadro do fim (Externos/Internos, combustíveis,
// médias, veículos abastecidos, parâmetros). Cada linha vira um texto com as células separadas por tabulação, a partir
// da coluna do N. veículo (a 1ª do .xls; a B na aba Consulta); a exportação repete isso na Consulta, depois dos
// abastecimentos. Uma linha vazia entre os quadros fica (para manter o desenho); as repetidas e as do fim saem.
function parteFinalListagem(registros, colInicio) {
  const ini = colInicio >= 0 ? colInicio : 0, linhas = [];
  for (const r of registros) {
    // Número (aba Consulta da planilha antiga) vai com vírgula decimal, como no .xls: "41,258", e não "41.258".
    const l = (r || []).slice(ini).map((v) => (typeof v === 'number' ? String(v).replace('.', ',') : String(texto(v) ?? ''))).join('\t').replace(/\t+$/, '');
    if (!l && (!linhas.length || !linhas.at(-1))) continue;
    linhas.push(l);
  }
  while (linhas.length && !linhas.at(-1)) linhas.pop();
  return linhas.slice(0, 60);
}
// Aba Consulta da planilha antiga (a listagem colada): mesma leitura, sem o rodapé. Sem a aba → null.
export function lerConsultaListagemKM(wb) {
  const ls = linhas(wb.Sheets['Consulta']);
  const i = ls.findIndex((r) => r && r.some((v) => /^data abastec/.test(normKM(v))));
  if (i < 0) return null;
  return { ...lerAbastecimentosCompleto(ls[i].map((v) => v ?? ''), ls.slice(i + 1), 'na aba Consulta'), rodape: null };
}
export const lerConsultaHistoricoKM = (wb) => lerConsultaListagemKM(wb)?.linhas || [];

const valorCelula = (ws, ref) => ws?.[ref]?.v ?? null;
function dataAbaKM(nome, mes) {
  const m = String(nome).match(/^(\d{1,2})(?:[-.](\d{1,2}))?$/);
  if (!m) return null;
  const mm = m[2] || mes?.slice(5, 7), aa = mes?.slice(0, 4);
  return mm && aa ? `${aa}-${String(mm).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}` : null;
}

// "MONTAGEM DAS CARGAS - CB SUL - NOVEMBRO.xlsx": as abas trazem só o dia, então o mês sai do nome do arquivo.
// O ano vem do nome (se tiver) ou do mês escolhido na tela; sem mês no nome, vale o mês escolhido.
const MESES_KM = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function mesDoNomeKM(nomeArquivo, mesTela) {
  const n = normKM(nomeArquivo), i = MESES_KM.findIndex((m) => new RegExp(`\\b${m}\\b`).test(n));
  if (i < 0) return mesTela;
  const ano = n.match(/\b(20\d{2})\b/)?.[1] || String(mesTela || '').slice(0, 4) || String(new Date().getFullYear());
  return `${ano}-${String(i + 1).padStart(2, '0')}`;
}

export const SECOES_KM =['ROTAS DO DIA', 'RECARGAS NA BASE', 'CARGAS CROSS', 'FINALIZANDO ROTAS', 'SAÍDA PARA OUTRO DIA'];
function secaoKM(titulo) {
  const t = normKM(titulo);
  if (/recarga/.test(t)) return 'RECARGAS NA BASE';
  if (/cross/.test(t)) return 'CARGAS CROSS';
  if (/finalizando/.test(t)) return 'FINALIZANDO ROTAS';
  if (/saida para/.test(t)) return 'SAÍDA PARA OUTRO DIA';
  return 'ROTAS DO DIA';
}

// Montagens Norte/Sul: os campos são lidos por posição porque os rótulos da Sul estão deslocados.
// Devolve a lista de rotas; a lista leva junto `ignoradas` ([{data, carga, motivo, km}]) para a prévia.
export function lerRotasMontagemKM(wb, mes) {
  const saida = [], ignoradas = [];
  let unidadeArquivo = null;
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome], data = dataAbaKM(nome, mes);
    if (!data) continue;
    const ls = linhas(ws);
    const cab = (ls[3] || []).map(normKM);
    const norte = /NORTE/i.test(nome) || (!/SUL/i.test(nome) && cab.some((x) => /^km$/.test(x)) && cab.indexOf('km') === 8);
    const sul = /SUL/i.test(nome) || (!norte && cab.indexOf('km') === 13);
    if (!norte && !sul) continue;
    const unidade = norte ? 'NORTE' : 'SUL';
    if (unidadeArquivo && unidadeArquivo !== unidade) throw new Error('O arquivo mistura abas Norte e Sul; importe cada arquivo separadamente.');
    unidadeArquivo = unidade;
    // A Norte divide a aba em seções com um título na col. E ("ROTAS DO DIA", "RECARGAS NA BASE…",
    // "CARGAS CROSS…", "FINALIZANDO ROTAS <dia>", "CARGAS COM SAÍDA PARA <dia>"). Cada rota guarda a sua.
    let secao = 'ROTAS DO DIA';
    for (const r of ls.slice(4)) {
      if (r && texto(r[4]) && !texto(r[1]) && !texto(r[2]) && !num(r[norte ? 8 : 13])) { secao = secaoKM(r[4]); continue; }
      const km = num(r[norte ? 8 : 13]);
      // Linha com placa e sem km (ou com km e sem placa) não entra no planejado: fica na lista de ignoradas da prévia.
      if (!km || !r[2]) {
        if (r && (texto(r[2]) || km)) ignoradas.push({ data, secao, carga: texto(r[0]), motivo: !km ? 'sem km' : 'sem placa', km: km || 0 });
        continue;
      }
      saida.push({ unidade: norte ? 'NORTE' : 'SUL', data, secao, carga: texto(r[0]), area: texto(r[1]), placa: String(r[2]).trim().toUpperCase(), veiculo: texto(r[3]), motorista: texto(r[4]), km, idaVolta: null });
    }
  }
  if (!saida.length) throw new Error('Não encontrei as rotas Norte/Sul. Confira as abas diárias e selecione o mês de referência.');
  saida.ignoradas = ignoradas;
  return saida;
}

function lerResumoKM(wb, unidade) {
  const ws = wb.Sheets['Resumo Geral'];
  if (!ws) throw new Error('Resumo Geral não encontrado.');
  const ls = linhas(ws), data = iso(valorCelula(ws, 'C8'));
  if (!data) throw new Error('A data do Resumo não está em C8.');
  const saida = [], ignoradas = [];
  for (const r of ls.slice(10)) {
    const motorista = texto(r[4]), km = num(r[10]);
    const categoria = categoriaMotorista(motorista);
    if (!texto(r[1]) || !km) {
      if (texto(r[1]) && !/^(carga|total)/.test(normKM(r[1]))) ignoradas.push({ data, carga: texto(r[1]), motivo: 'sem km', km: 0 });
      continue;
    }
    // O nome fica restrito ao admin para lookup de ida e volta; ele não é usado para atribuir abastecimentos nem
    // aparece no detalhe/público. Veículo, crachá, entregas, volume e cubos (B:L do Resumo, igual às colunas C:L da aba
    // Planejado Barreiras/Juazeiro) ficam só nos dados do admin, para a exportação repetir a linha na planilha.
    const extra = {};
    if (texto(r[2]) != null) extra.veiculo = texto(r[2]);
    if (texto(r[3]) != null) extra.cracha = texto(r[3]);
    [['entregas', 6], ['volume', 7], ['cubos', 8], ['capCubos', 9]].forEach(([k, i]) => { const v = num(r[i]); if (Number.isFinite(v) && r[i] !== '' && r[i] != null) extra[k] = v; });
    saida.push({ unidade, data, carga: texto(r[1]), area: texto(r[5]), motorista, categoria, km, idaVolta: null, ...extra });
  }
  saida.ignoradas = ignoradas;
  return saida;
}

function extrasHistorico(r, iveic, extras) {
  const o = {};
  if (iveic >= 0 && texto(r[iveic]) != null) o.veiculo = texto(r[iveic]);
  for (const [k, i, f] of extras) if (i >= 0 && r[i] != null && r[i] !== '') { const v = f(r[i]); if (v != null && !Number.isNaN(v)) o[k] = v; }
  return o;
}

export function lerPlanejamentoHistoricoKM(wb) {
  const centroAba = { 'Planejado Norte': 'NORTE', 'Planejado Sul': 'SUL', 'Planejado Barreiras': 'CBAR', 'Planejado Juazeiro': 'CCRT' };
  const saida = [];
  for (const [aba, unidade] of Object.entries(centroAba)) {
    const ws = wb.Sheets[aba];
    if (!ws) continue;
    const ls = linhas(ws);
    const ix = ls.findIndex((r) => {
      if (!r) return false;
      const cells = r.map(normKM);
      return cells.includes('data') && cells.some((v) => /^(km|km rota|km planejado|distancia planejada|km total)$/.test(v));
    });
    if (ix < 0) continue;
    const cab = ls[ix].map(normKM), find = (...re) => cab.findIndex((v) => re.some((x) => x.test(v)));
    const idata = find(/^data$/), ikm = find(/^km$|km rota|distancia planejada|km planejado/), iTotal = find(/km total/);
    // Rota = descrição da rota quando existir (Norte/Sul); a "área motorista" é a base do motorista, não a rota.
    const idesc = find(/^descricao da rota$/), iplaca = find(/^placa$/), imot = find(/motorista/), iarea = idesc >= 0 ? idesc : find(/area/), iveic = find(/veiculo/), icarga = find(/carga|rom/);
    if (idata < 0 || (ikm < 0 && iTotal < 0)) continue;
    // Barreiras/Juazeiro: as colunas do Resumo (veículo, crachá, entregas, volume, cubos) até a coluna do km.
    const antesKm = (i) => (i >= 0 && i < (ikm >= 0 ? ikm : iTotal) ? i : -1);
    const extrasBA = [['cracha', antesKm(find(/^cracha$/)), texto], ['entregas', antesKm(find(/^entregas$/)), num], ['volume', antesKm(find(/^volume$/)), num],
      ['cubos', antesKm(find(/^cubos$/)), num], ['capCubos', antesKm(find(/^cap cubos$/)), num]];
    // Vale a coluna de km mais à esquerda: à direita ficam as tabelas de referência (em Juazeiro há um "KM"
    // na col. V que não é da rota). Se for a "KM TOTAL", ela já inclui a ida e volta.
    const usaTotal = ikm < 0 || (iTotal >= 0 && iTotal < ikm), ikmUsado = usaTotal ? iTotal : ikm;
    const iidaAchado = find(/ida e volta|ida volta/), iida = !usaTotal && iidaAchado >= 0 && iidaAchado < ikmUsado + 4 ? iidaAchado : -1;
    for (const r of ls.slice(ix + 1)) {
      const data = iso(r[idata]), kmRota = num(r[ikmUsado]);
      if (!data || !kmRota) continue;
      const motorista = texto(imot >= 0 ? r[imot] : null);
      saida.push({ unidade, data, area: texto(iarea >= 0 ? r[iarea] : null), ...(unidade === 'NORTE' || unidade === 'SUL'
        ? { placa: texto(iplaca >= 0 ? r[iplaca] : null), motorista, veiculo: texto(iveic >= 0 ? r[iveic] : null), carga: texto(icarga >= 0 ? r[icarga] : null) }
        : { carga: texto(icarga >= 0 ? r[icarga] : null), motorista, categoria: categoriaMotorista(motorista), ...extrasHistorico(r, iveic, extrasBA) }), km: kmRota, idaVolta: usaTotal ? 0 : iida >= 0 ? num(r[iida]) : null });
    }
  }
  if (!saida.length) throw new Error('Não encontrei linhas de planejamento reconhecíveis na planilha histórica.');
  return saida;
}

// Cadastro fixo de motoristas da planilha antiga, para não redigitar todo mês. Igual às fórmulas das abas Planejado:
// - apelidos (aba Planilha1): MOTORISTA como vem na montagem → NOME COMPLETO (col. Q = PROCV na Planilha1).
// - areas: NOME MOTORISTA → ÁREA, a base do motorista (col. R = PROCV na tabela T:U; vale a 1ª linha do nome).
// - bases: ÁREA → IDA E VOLTA da 1ª linha daquela área (col. I = PROCV de R em U:V).
// - idaVolta: só Barreiras, que soma a IDA E VOLTA das linhas do motorista (col. O = SOMASE). Vence a base.
// - cadastro: todos os nomes completos da Planilha1 e da tabela. Juazeiro não tem ida e volta.
export function lerIdaVoltaHistoricoKM(wb) {
  const abas = { NORTE: 'Planejado Norte', SUL: 'Planejado Sul', CBAR: 'Planejado Barreiras', CCRT: 'Planejado Juazeiro' };
  const maiusc = (v) => (texto(v) || '').toLocaleUpperCase('pt-BR');
  const saida = {};
  for (const [u, aba] of Object.entries(abas)) {
    const ls = linhas(wb.Sheets[aba]);
    const cab = (ls[0] || []).map(normKM), n = cab.lastIndexOf('nome motorista');
    const idaVolta = {}, areas = {}, bases = {};
    if (n >= 0 && cab[n + 1] === 'area' && cab[n + 2] === 'ida e volta') {
      const tab = ls.slice(1).filter((l) => l && texto(l[n]));
      for (const l of tab) { const a = maiusc(l[n + 1]); if (a && !(a in bases)) bases[a] = num(l[n + 2]); }
      for (const l of tab) {
        const nome = maiusc(l[n]);
        if (!(nome in areas)) areas[nome] = maiusc(l[n + 1]);
        if (u === 'CBAR') idaVolta[nome] = (idaVolta[nome] || 0) + num(l[n + 2]);
      }
    }
    saida[u] = { idaVolta, areas, bases, apelidos: {}, cadastro: [] };
  }
  const p1 = linhas(wb.Sheets['Planilha1']);
  for (const [u, c] of [['NORTE', 0], ['SUL', 3], ['CBAR', 6], ['CCRT', 9]]) {
    const cad = new Set(Object.keys(saida[u].areas));
    for (const l of p1.slice(2)) {
      const ap = maiusc(l?.[c]), nome = maiusc(l?.[c + 1]);
      if (!nome) continue;
      cad.add(nome);
      if (ap && ap !== nome) saida[u].apelidos[ap] = nome;
    }
    saida[u].cadastro = [...cad].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  return saida;
}

export function lerPlanejamentoKM(wb, mes, unidadeSelecionada = null) {
  const nomes = wb.SheetNames.map(normKM);
  if (nomes.includes('resumo geral')) {
    // A unidade fica ao lado do rótulo "Unidade" (C7). Não procurar no arquivo todo: o Resumo de Barreiras
    // cita CCRT nas abas de cross e era lido como Juazeiro.
    const lsRG = linhas(wb.Sheets['Resumo Geral']).slice(0, 12);
    const linhaU = lsRG.find((l) => l && normKM(l[1]) === 'unidade');
    const cod = normKM(linhaU?.[2]);
    const unidade = cod === 'ccrt' ? 'CCRT' : cod === 'cbar' ? 'CBAR' : unidadeSelecionada;
    if (!unidade) throw new Error('Não identifiquei Barreiras ou Juazeiro no conteúdo do Resumo.');
    return lerResumoKM(wb, unidade);
  }
  return lerRotasMontagemKM(wb, mes);
}

export function lerVenda(ws) {
  return tabela(ws, 'Transporte').dados.map((x) => ({
    centro: texto(x['Centro']), transporte: texto(x['Transporte']), data: iso(x['Dt Remessa']),
    cxf: num(x['Cxs Fisicas']), cxu: num(x['Cxs Unitaria']), cubos: num(x['Cubos']),
    ocup: num(x['Taxa Ocupação']), clientes: num(x['Total Cliente']),
  })).filter((v) => v.centro && v.transporte && v.data);
}

export function lerRetorno(ws) {
  return tabela(ws, 'Motivo Nome').dados.map((x) => ({
    centro: texto(x['Centro']), transporte: texto(x['Transporte']), tipo: texto(x['Tipo de transporte']),
    data: iso(x['Dt Remessa']), cli: texto(x['Cliente']), mot: texto(x['Motivo Nome']),
    ext: String(x['Retorno'] ?? '').trim().toUpperCase() === 'EXTERNO',
    cxf: num(x['Cxs Fisica)']), cxu: num(x['Cxs Unitarias)']),
  })).filter((r) => r.centro && r.data && r.transporte);
}

// Resumo de Planejamento: linha 7 (rótulos) e 8 (valores salvos — não recalcula a data C8)
export function lerResumo(wb) {
  const ls = linhas(wb.Sheets['Resumo Geral']);
  const i = ls.findIndex((l) => l && String(l[1] ?? '').trim() === 'Unidade');
  const cab = ls[i], val = ls[i + 1];
  const campo = (nome) => { const k = cab.findIndex((c) => String(c ?? '').trim() === nome); return k >= 0 ? val[k] : null; };
  const paradas = tabela(wb.Sheets['Paradas'], 'Carga').dados;
  const soReprog = paradas.filter((p) => String(p['Carga'] ?? '').trim().toUpperCase() === 'REPROG');
  return {
    centro: texto(cab[2]), data: iso(val[2]),
    entregas: num(campo('Entregas Plan')), cargas: num(campo('Cargas')), ocupacao: num(campo('Ocupação')),
    reprog_uc: num(campo('Reprog')), reprog_cli: num(campo('Reprog Cli')), uc_total: num(campo('UC Total')),
    reprog_so_cubos: soReprog.reduce((a, p) => a + num(p['Cubos']), 0), reprog_so_cli: soReprog.length,
  };
}

const ABA_CENTRO = { BARREIRAS: 'CBAR', JUAZEIRO: 'CCRT' };

// Planilha antiga da Montagem (histórico): bases coladas + planejamento digitado + parâmetros do RESUMO
export function lerMontagemLegada(wb) {
  const venda = [...lerVenda(wb.Sheets['Venda Barreiras']), ...lerVenda(wb.Sheets['Venda Juazeiro'])];
  const retorno = [...lerRetorno(wb.Sheets['Retorno Barreiras']), ...lerRetorno(wb.Sheets['Retorno Juazeiro'])];
  const plan = [], meses = new Set();
  for (const [aba, centro] of Object.entries(ABA_CENTRO)) {
    linhas(wb.Sheets[aba]).forEach((v, idx) => {
      const n = idx + 1;  // linha da planilha (a aba começa em A1)
      if (n < 10 || n > 40 || !v || typeof v[1] !== 'number') return;
      const data = iso(v[1]); meses.add(data.slice(0, 7));
      const g = (k) => (typeof v[k] === 'number' ? v[k] : null);
      if (g(3)) plan.push({ centro, data, entregas: g(3), cargas: g(4), ocupacao: g(6), reprog_uc: g(8), reprog_cli: g(9) });
    });
  }
  const mes = [...meses].sort().pop();
  const res = linhas(wb.Sheets.RESUMO);
  const par = { CBAR: {}, CCRT: {} };
  const mapa = { dias_uteis: 5, volume_aa: 10, meta_volume: 11, tarifa: 16, faturamento_aa: 17, meta_faturamento: 18 };
  for (const [centro, col] of [['CBAR', 3], ['CCRT', 8]]) {
    for (const [chave, lin] of Object.entries(mapa)) {
      const v = res[lin - 1]?.[col];
      if (typeof v === 'number') par[centro][chave] = v;
    }
  }
  return { venda, retorno, plan, par, mes };
}

// Reprogramação DL's antiga (histórico): cubos REPROG (C), UC total (D) e clientes REPROG (O) por dia
export function lerReprogLegada(wb) {
  const out = [];
  for (const [aba, centro] of Object.entries(ABA_CENTRO)) {
    linhas(wb.Sheets[aba]).forEach((v, idx) => {
      if (idx + 1 < 7 || !v || typeof v[1] !== 'number') return;
      const g = (k) => (typeof v[k] === 'number' ? v[k] : null);
      if (g(2) == null && g(14) == null) return;
      out.push({ centro, data: iso(v[1]), reprog_so_cubos: g(2) ?? 0, uc_total: g(3), reprog_so_cli: g(14) ?? 0 });
    });
  }
  return out;
}

export async function lerArquivo(file, opcoes = {}) {
  // Listagem de abastecimentos: linhas + o lido completo (ignoradas, total, rodapé) para a conferência antes de gravar.
  if (/\.txt$/i.test(file.name)) {
    const listagem = lerListagemTXT(new TextDecoder('windows-1252').decode(await file.arrayBuffer()));
    return { tipo: 'km_abastecimentos', linhas: listagem.linhas, listagem };
  }
  const buf = await file.arrayBuffer();
  if (ehListagemHTML(new TextDecoder('windows-1252').decode(buf.slice(0, 512)))) {
    const html = new TextDecoder('windows-1252').decode(buf);
    if (/data\s*(<br\s*\/?>)?\s*abastec/i.test(html)) { const listagem = lerListagemHTML(html); return { tipo: 'km_abastecimentos', linhas: listagem.linhas, listagem }; }
  }
  const wb = XLSX.read(buf, { type: 'array', cellDates: false, cellFormula: false, cellStyles: false });
  const tipo = detectar(wb, opcoes.contexto);
  if (tipo === 'escala_1x1') return { tipo };
  if (tipo === 'venda') return { tipo, linhas: lerVenda(wb.Sheets[abaCom(wb, 'Transporte')]) };
  if (tipo === 'retorno') return { tipo, linhas: lerRetorno(wb.Sheets[abaCom(wb, 'Transporte')]) };
  if (tipo === 'resumo') return { tipo, plan: lerResumo(wb) };
  if (tipo === 'montagem') return { tipo, ...lerMontagemLegada(wb) };
  if (tipo === 'reprog') return { tipo, reprog: lerReprogLegada(wb) };
  if (tipo === 'km_rotas' || tipo === 'km_resumo') return { tipo, rotas: lerPlanejamentoKM(wb, mesDoNomeKM(file.name, opcoes.mes), opcoes.unidade === 'AUTO' ? null : opcoes.unidade) };
  if (tipo === 'km_historico') { const listagem = lerConsultaListagemKM(wb); return { tipo, rotas: lerPlanejamentoHistoricoKM(wb), linhas: listagem?.linhas || [], listagem, tabelas: lerIdaVoltaHistoricoKM(wb) }; }
  return { tipo: null };
}
