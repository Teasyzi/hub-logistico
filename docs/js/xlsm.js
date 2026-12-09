// Fluxo comum de exportação: carrega XLSM escolhido pelo usuário, altera células
// de uma cópia em memória e baixa um novo arquivo. O original nunca é enviado.
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

function parseXml(s) {
  const d = new DOMParser().parseFromString(s, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('O modelo Excel contém um XML inválido.');
  return d;
}

function documentoDe(node) {
  return node?.nodeType === 9 ? node : node?.ownerDocument;
}

export async function abrirModeloXlsm(file) {
  if (!globalThis.JSZip) throw new Error('O componente de exportação XLSM não carregou. Atualize a página e tente novamente.');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const wbFile = zip.file('xl/workbook.xml'), relFile = zip.file('xl/_rels/workbook.xml.rels');
  if (!wbFile || !relFile) throw new Error('Selecione um modelo Excel válido (.xlsx ou .xlsm).');
  const [wbXml, relXml] = await Promise.all([wbFile.async('string'), relFile.async('string')]);
  return { zip, workbook: parseXml(wbXml), relations: parseXml(relXml) };
}

export async function lerAbaXlsm(modelo, nome) {
  const sheets = modelo.workbook.getElementsByTagNameNS(MAIN, 'sheet');
  const sh = [...sheets].find((s) => s.getAttribute('name') === nome);
  if (!sh) throw new Error(`A aba ${nome} não existe no modelo.`);
  const id = sh.getAttributeNS(DOC_REL, 'id');
  const rel = [...modelo.relations.getElementsByTagNameNS(PKG_REL, 'Relationship')].find((r) => r.getAttribute('Id') === id);
  if (!rel) throw new Error(`Não localizei a relação da aba ${nome}.`);
  const target = rel.getAttribute('Target').replace(/^\//, '');
  const path = target.startsWith('xl/') ? target : `xl/${target}`;
  const file = modelo.zip.file(path);
  if (!file) throw new Error(`O XML da aba ${nome} não foi encontrado no modelo.`);
  const xml = await file.async('string');
  return { path, xml: parseXml(xml) };
}

function encontrarCelula(ws, ref) {
  return [...ws.getElementsByTagNameNS(MAIN, 'c')].find((c) => c.getAttribute('r') === ref) || null;
}

function indiceColuna(ref) {
  let n = 0;
  for (const c of ref.match(/^[A-Z]+/)[0]) n = n * 26 + c.charCodeAt(0) - 64;
  return n;
}

function nomeColuna(n) {
  let s = '';
  while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function atualizarDimensao(ws) {
  const refs = [...ws.getElementsByTagNameNS(MAIN, 'c')].map((c) => c.getAttribute('r')?.match(/^([A-Z]+)(\d+)$/)).filter(Boolean);
  if (!refs.length) return;
  const col = Math.max(...refs.map((r) => indiceColuna(`${r[1]}1`))), row = Math.max(...refs.map((r) => Number(r[2])));
  let dimension = ws.getElementsByTagNameNS(MAIN, 'dimension')[0];
  if (!dimension) {
    dimension = documentoDe(ws).createElementNS(MAIN, 'dimension');
    ws.documentElement.insertBefore(dimension, ws.documentElement.firstChild);
  }
  dimension.setAttribute('ref', `A1:${nomeColuna(col)}${row}`);
}

function criarCelulaXlsm(ws, ref) {
  const doc = documentoDe(ws), rowNum = ref.match(/\d+$/)[0];
  let row = [...ws.getElementsByTagNameNS(MAIN, 'row')].find((r) => r.getAttribute('r') === rowNum);
  if (!row) {
    const data = ws.getElementsByTagNameNS(MAIN, 'sheetData')[0];
    if (!data) throw new Error('A folha do modelo não possui sheetData.');
    row = doc.createElementNS(MAIN, 'row'); row.setAttribute('r', rowNum);
    const next = [...data.getElementsByTagNameNS(MAIN, 'row')].find((r) => Number(r.getAttribute('r')) > Number(rowNum));
    if (next) data.insertBefore(row, next); else data.appendChild(row);
  }
  const targetCol = indiceColuna(ref);
  const cells = [...row.getElementsByTagNameNS(MAIN, 'c')];
  const modelo = cells.find((c) => indiceColuna(c.getAttribute('r')) === targetCol - 1)
    || cells.find((c) => indiceColuna(c.getAttribute('r')) === targetCol + 1)
    || [...ws.getElementsByTagNameNS(MAIN, 'c')].find((c) => c.getAttribute('r').match(/\d+$/)[0] !== rowNum && indiceColuna(c.getAttribute('r')) === targetCol);
  const c = doc.createElementNS(MAIN, 'c'); c.setAttribute('r', ref);
  if (modelo?.hasAttribute('s')) c.setAttribute('s', modelo.getAttribute('s'));
  const next = cells.find((x) => indiceColuna(x.getAttribute('r')) > targetCol);
  if (next) row.insertBefore(c, next); else row.appendChild(c);
  return c;
}

function limparConteudo(c) {
  for (const n of [...c.childNodes]) if (n.nodeType === 1 && ['f', 'v', 'is'].includes(n.localName)) c.removeChild(n);
}

export function definirNumeroXlsm(ws, ref, valor) {
  const c = encontrarCelula(ws, ref);
  if (!c) throw new Error(`O modelo não tem a célula ${ref}.`);
  limparConteudo(c);
  if (valor == null || valor === '') { c.removeAttribute('t'); return; }
  const n = Number(valor);
  if (!Number.isFinite(n)) throw new Error(`Valor inválido para ${ref}.`);
  c.setAttribute('t', 'n');
  const v = documentoDe(ws).createElementNS(MAIN, 'v'); v.textContent = String(n); c.appendChild(v);
}

export function definirNumeroSeExistirXlsm(ws, ref, valor) {
  const c = encontrarCelula(ws, ref);
  if (!c) return false;
  definirNumeroXlsm(ws, ref, valor);
  return true;
}

export function definirNumeroPreservandoFormulaXlsm(ws, ref, valor) {
  const c = encontrarCelula(ws, ref);
  if (!c || c.getElementsByTagNameNS(MAIN, 'f').length) return false;
  definirNumeroXlsm(ws, ref, valor);
  return true;
}

export function definirNumeroCriandoXlsm(ws, ref, valor) {
  if (!encontrarCelula(ws, ref)) criarCelulaXlsm(ws, ref);
  definirNumeroXlsm(ws, ref, valor);
}

export function limparCelulaXlsm(ws, ref) {
  const c = encontrarCelula(ws, ref);
  if (!c) return false;
  limparConteudo(c); c.removeAttribute('t'); return true;
}

export function definirTextoCriandoXlsm(ws, ref, valor) {
  if (!encontrarCelula(ws, ref)) criarCelulaXlsm(ws, ref);
  definirTextoXlsm(ws, ref, valor);
}

export function definirTextoXlsm(ws, ref, valor) {
  const c = encontrarCelula(ws, ref);
  if (!c) throw new Error(`O modelo não tem a célula ${ref}.`);
  const doc = documentoDe(ws);
  limparConteudo(c); c.setAttribute('t', 'inlineStr');
  const is = doc.createElementNS(MAIN, 'is'), t = doc.createElementNS(MAIN, 't');
  t.textContent = String(valor);
  t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); is.appendChild(t); c.appendChild(is);
}

export function definirTextoSeExistirXlsm(ws, ref, valor) {
  const c = encontrarCelula(ws, ref);
  if (!c) return false;
  definirTextoXlsm(ws, ref, valor);
  return true;
}

// baixar = false: só devolve o arquivo (Blob), sem baixar (testes).
export async function baixarModeloXlsm(modelo, planilhas, nomeArquivo, { baixar = true } = {}) {
  for (const { path, xml } of planilhas) { atualizarDimensao(xml); modelo.zip.file(path, new XMLSerializer().serializeToString(xml)); }
  // A cadeia de cálculo antiga aponta para células que deixaram de ter fórmula, e o Excel acusa arquivo corrompido.
  // Sem ela, o Excel monta outra ao abrir.
  modelo.zip.remove('xl/calcChain.xml');
  for (const [arq, re] of [['[Content_Types].xml', /<Override[^>]*calcChain[^>]*\/>/], ['xl/_rels/workbook.xml.rels', /<Relationship[^>]*calcChain[^>]*\/>/]]) {
    const f = modelo.zip.file(arq);
    if (f) modelo.zip.file(arq, (await f.async('string')).replace(re, ''));
  }
  let calc = modelo.workbook.getElementsByTagNameNS(MAIN, 'calcPr')[0];
  if (!calc) { calc = modelo.workbook.createElementNS(MAIN, 'calcPr'); modelo.workbook.documentElement.appendChild(calc); }
  calc.setAttribute('calcMode', 'auto'); calc.setAttribute('fullCalcOnLoad', '1'); calc.setAttribute('forceFullCalc', '1');
  modelo.zip.file('xl/workbook.xml', new XMLSerializer().serializeToString(modelo.workbook));
  const xlsx = nomeArquivo.toLowerCase().endsWith('.xlsx');
  const blob = await modelo.zip.generateAsync({ type: 'blob', mimeType: xlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/vnd.ms-excel.sheet.macroEnabled.12', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  if (!baixar) return blob;
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = nomeArquivo; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob;
}

// Grava uma fórmula com o resultado em cache como texto (o Excel recalcula ao abrir). Cria a célula se faltar.
export function definirFormulaCriandoXlsm(ws, ref, formula, valor = '') {
  const c = encontrarCelula(ws, ref) || criarCelulaXlsm(ws, ref);
  const doc = documentoDe(ws);
  limparConteudo(c); c.setAttribute('t', 'str');
  const f = doc.createElementNS(MAIN, 'f'); f.textContent = formula; c.appendChild(f);
  const v = doc.createElementNS(MAIN, 'v'); v.textContent = String(valor); c.appendChild(v);
}
// ---------------------------------------------------------------- abas de dados (preencher linhas mantendo as fórmulas)
// Desloca as referências relativas de uma fórmula (A1, $A1, A$1…) em dLinha linhas e dColuna colunas. Texto entre
// aspas e nomes de aba entre apóstrofos ficam como estão; colunas inteiras (B:B) não têm linha e não mudam.
export function deslocarFormulaXlsm(f, dLinha, dColuna = 0) {
  return String(f).split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/).map((p, i) => (i % 2 ? p : p.replace(/(?<![A-Za-z_\d.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g,
    (m, cAbs, col, rAbs, row) => `${cAbs}${cAbs ? col : nomeColuna(indiceColuna(col) + dColuna)}${rAbs}${rAbs ? row : Number(row) + dLinha}`))).join('');
}

const colunaDe = (c) => c.getAttribute('r').match(/^[A-Z]+/)[0];
const linhaDe = (el) => Number((el.getAttribute('r') || '').match(/\d+$/)?.[0]);

// Fórmula da célula, com a compartilhada (t="shared" sem texto) montada a partir da principal do mesmo grupo.
function formulaDaCelula(ws, c) {
  const f = c.getElementsByTagNameNS(MAIN, 'f')[0];
  if (!f) return null;
  if (f.textContent) return f.textContent;
  if (f.getAttribute('t') !== 'shared') return null;
  const si = f.getAttribute('si');
  const m = [...ws.getElementsByTagNameNS(MAIN, 'f')].find((x) => x.getAttribute('t') === 'shared' && x.getAttribute('si') === si && x.textContent);
  if (!m) return null;
  const mc = m.parentNode;
  return deslocarFormulaXlsm(m.textContent, linhaDe(c) - linhaDe(mc), indiceColuna(c.getAttribute('r')) - indiceColuna(mc.getAttribute('r')));
}

// Troca as linhas de uma tabela de dados (só nas colunas dela: as tabelas de apoio ao lado, nas mesmas linhas, ficam).
// linhas: [{B: número | texto, …}]. Coluna sem valor e com fórmula na linha modelo recebe a fórmula da linha modelo
// deslocada para a linha nova; semFormula = colunas cuja fórmula do modelo não deve ser repetida. Devolve a última linha.
export function preencherTabelaXlsm(ws, { colunas, linhaInicio, linhaModelo = linhaInicio, linhas, semFormula = [] }) {
  const doc = documentoDe(ws), data = ws.getElementsByTagNameNS(MAIN, 'sheetData')[0];
  if (!data) throw new Error('A folha do modelo não possui sheetData.');
  const cols = new Set(colunas), ordem = (col) => indiceColuna(`${col}1`);
  const modeloRow = [...data.getElementsByTagNameNS(MAIN, 'row')].find((r) => linhaDe(r) === linhaModelo);
  const modelo = {};
  for (const c of modeloRow ? [...modeloRow.getElementsByTagNameNS(MAIN, 'c')] : []) {
    const col = colunaDe(c);
    if (cols.has(col)) modelo[col] = { s: c.getAttribute('s'), f: semFormula.includes(col) ? null : formulaDaCelula(ws, c), base: linhaModelo };
  }
  // Coluna em que a linha modelo foi digitada por cima da fórmula (ex.: STATUS "OK" na linha 2 do Planejado Sul): vale a
  // primeira fórmula da coluna nas linhas seguintes da tabela, deslocada a partir da linha dela.
  const linhasTabela = [...data.getElementsByTagNameNS(MAIN, 'row')].filter((r) => linhaDe(r) > linhaModelo && linhaDe(r) <= linhaModelo + 50);
  for (const col of colunas) {
    if (semFormula.includes(col) || modelo[col]?.f) continue;
    for (const r of linhasTabela) {
      const c = [...r.getElementsByTagNameNS(MAIN, 'c')].find((x) => colunaDe(x) === col), f = c && formulaDaCelula(ws, c);
      if (f) { modelo[col] = { s: modelo[col]?.s ?? c.getAttribute('s'), f, base: linhaDe(r) }; break; }
    }
  }
  const atributos = modeloRow ? [...modeloRow.attributes].filter((a) => !['r', 'spans'].includes(a.name)).map((a) => [a.name, a.value]) : [];
  // Limpa as colunas da tabela daqui para baixo (fórmulas compartilhadas de outras colunas não são tocadas).
  for (const r of [...data.getElementsByTagNameNS(MAIN, 'row')]) {
    if (linhaDe(r) < linhaInicio) continue;
    for (const c of [...r.getElementsByTagNameNS(MAIN, 'c')]) if (cols.has(colunaDe(c))) r.removeChild(c);
    if (!r.getElementsByTagNameNS(MAIN, 'c').length) data.removeChild(r); else r.removeAttribute('spans');
  }
  const existentes = new Map([...data.getElementsByTagNameNS(MAIN, 'row')].map((r) => [linhaDe(r), r]));
  const depois = (n) => [...existentes.keys()].filter((k) => k > n).sort((a, b) => a - b)[0];
  linhas.forEach((lin, i) => {
    const n = linhaInicio + i;
    let row = existentes.get(n);
    if (!row) {
      row = doc.createElementNS(MAIN, 'row'); row.setAttribute('r', String(n));
      for (const [k, v] of atributos) row.setAttribute(k, v);
      const prox = depois(n);
      if (prox != null) data.insertBefore(row, existentes.get(prox)); else data.appendChild(row);
      existentes.set(n, row);
    }
    const outras = [...row.getElementsByTagNameNS(MAIN, 'c')];
    for (const col of colunas) {
      const v = lin[col], m = modelo[col] || {};
      const temValor = v != null && v !== '';
      if (!temValor && !m.f) continue;
      const c = doc.createElementNS(MAIN, 'c'); c.setAttribute('r', `${col}${n}`);
      if (m.s) c.setAttribute('s', m.s);
      if (temValor && typeof v === 'number') {
        if (!Number.isFinite(v)) continue;
        c.setAttribute('t', 'n'); const x = doc.createElementNS(MAIN, 'v'); x.textContent = String(v); c.appendChild(x);
      } else if (temValor) {
        c.setAttribute('t', 'inlineStr');
        const is = doc.createElementNS(MAIN, 'is'), t = doc.createElementNS(MAIN, 't');
        t.textContent = String(v); t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); is.appendChild(t); c.appendChild(is);
      } else {
        const f = doc.createElementNS(MAIN, 'f'); f.textContent = deslocarFormulaXlsm(m.f, n - m.base); c.appendChild(f);
      }
      const prox = outras.find((x) => ordem(colunaDe(x)) > ordem(col));
      if (prox) row.insertBefore(c, prox); else row.appendChild(c);
    }
  });
  return linhaInicio + linhas.length - 1;
}

// Repõe a fórmula nas células de uma linha (deCol..ateCol, números de coluna) que ficaram sem ela (alguém digitou um
// número por cima no modelo). A fórmula vem da primeira célula da faixa que tem fórmula, deslocada para a coluna.
// Devolve as células repostas.
export function restaurarFormulasLinhaXlsm(ws, linha, deCol, ateCol) {
  const row = [...ws.getElementsByTagNameNS(MAIN, 'row')].find((r) => linhaDe(r) === linha);
  if (!row) return [];
  const cel = (n) => [...row.getElementsByTagNameNS(MAIN, 'c')].find((c) => indiceColuna(c.getAttribute('r')) === n);
  let fonte = null;
  for (let n = deCol; n <= ateCol && !fonte; n++) { const c = cel(n), f = c && formulaDaCelula(ws, c); if (f) fonte = { n, f }; }
  if (!fonte) return [];
  const repostas = [];
  for (let n = deCol; n <= ateCol; n++) {
    const ref = `${nomeColuna(n)}${linha}`, c = cel(n) || criarCelulaXlsm(ws, ref);
    if (c.getElementsByTagNameNS(MAIN, 'f').length) continue;
    limparConteudo(c); c.removeAttribute('t');
    const f = documentoDe(ws).createElementNS(MAIN, 'f'); f.textContent = deslocarFormulaXlsm(fonte.f, 0, n - fonte.n); c.appendChild(f);
    repostas.push(ref);
  }
  return repostas;
}

// ---------------------------------------------------------------- notas e textos do modelo
// Tira as notas (comentários) da aba cujas células não passam em manter(ref): as do mês anterior, que ficariam
// presas a linhas que agora são de outras rotas. Mexe no commentsN.xml e no desenho VML das notas.
export async function removerNotasXlsm(modelo, folha, manter) {
  const relsPath = folha.path.replace(/([^/]+)$/, '_rels/$1.rels'), relsArq = modelo.zip.file(relsPath);
  if (!relsArq) return 0;
  const rels = [...parseXml(await relsArq.async('string')).getElementsByTagNameNS(PKG_REL, 'Relationship')];
  const alvo = (tipo) => { const r = rels.find((x) => x.getAttribute('Type').endsWith(`/${tipo}`)); return r ? new URL(r.getAttribute('Target'), `http://x/${folha.path}`).pathname.slice(1) : null; };
  const pComentarios = alvo('comments'), pVml = alvo('vmlDrawing');
  if (!pComentarios || !modelo.zip.file(pComentarios)) return 0;
  const doc = parseXml(await modelo.zip.file(pComentarios).async('string'));
  let tirados = 0;
  for (const c of [...doc.getElementsByTagNameNS(MAIN, 'comment')]) if (!manter(c.getAttribute('ref'))) { c.parentNode.removeChild(c); tirados++; }
  if (!tirados) return 0;
  modelo.zip.file(pComentarios, new XMLSerializer().serializeToString(doc));
  if (pVml && modelo.zip.file(pVml)) {
    // O VML do Excel nem sempre é XML válido: cada nota é um <v:shape> com <x:Row> e <x:Column> (base 0).
    const vml = await modelo.zip.file(pVml).async('string');
    modelo.zip.file(pVml, vml.replace(/<v:shape [\s\S]*?<\/v:shape>/g, (s) => {
      const r = s.match(/<x:Row>(\d+)<\/x:Row>/), c = s.match(/<x:Column>(\d+)<\/x:Column>/);
      if (!/ObjectType="Note"/.test(s) || !r || !c) return s;
      return manter(`${nomeColuna(Number(c[1]) + 1)}${Number(r[1]) + 1}`) ? s : '';
    }));
  }
  return tirados;
}

// Tira espaços e quebras de linha do começo e do fim dos textos do modelo (sharedStrings). Nas planilhas coladas, um
// nome vem como "NOME⏎" na tabela de apoio e o Hub grava "NOME": sem isto, os PROCV da planilha dão #N/D.
export async function aparTextosXlsm(modelo) {
  const arq = modelo.zip.file('xl/sharedStrings.xml');
  if (!arq) return 0;
  const doc = parseXml(await arq.async('string'));
  let n = 0;
  for (const si of [...doc.getElementsByTagNameNS(MAIN, 'si')]) {
    const ts = [...si.getElementsByTagNameNS(MAIN, 't')].filter((t) => t.parentNode === si || t.parentNode.parentNode === si && t.parentNode.localName === 'r');
    if (!ts.length) continue;
    const antes = ts.map((t) => t.textContent).join('');
    ts[0].textContent = ts[0].textContent.replace(/^\s+/, '');
    ts.at(-1).textContent = ts.at(-1).textContent.replace(/\s+$/, '');
    if (ts.map((t) => t.textContent).join('') !== antes) n++;
  }
  if (n) modelo.zip.file('xl/sharedStrings.xml', new XMLSerializer().serializeToString(doc));
  return n;
}
