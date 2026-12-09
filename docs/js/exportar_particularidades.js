// Exportação das particularidades do 1x1 (cargas com ajudantes acima do possível), igual à planilha oficial
// "NN - PARTICULARIDADES - Acumulado mês.xlsx": uma aba por unidade, linha 1 com a unidade e a meta (faixa amarela),
// linha 2 com o cabeçalho vermelho e as cargas a partir da linha 3, nos mesmos estilos da planilha.
//   CB NORTE / CB SUL: DATA · DESCRIÇÃO DA ROTA · PLACA · CÓDIGO DO VEÍCULO · MOTORISTA (como vem na montagem)
//                      · MOTORISTAS (nome completo) · POSSÍVEIS +5% · AJUDANTES · CUBAGEM · OBSERVAÇÃO (B:K)
//   BARREIRAS / JUAZEIRO: DATA · MOTORISTAS · POSSÍVEIS +5% · AJUDANTES · CUBAGEM · OBSERVAÇÃO (B:G)
// As colunas D:F (placa, código e motorista da montagem) ficam agrupadas, como na planilha, mas visíveis.
// As abas levam só o nome da unidade (a planilha oficial tem o nome do supervisor).
import { UNIDADES_TX, META_CUB_TX, DAS_TX } from './transportes.js?v=20261209-6';
import { ESTILOS_PART, TEMA_PART } from './modelo_particularidades.js?v=20261209-6';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const serie = (iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);
function cel(ref, s, v) {
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${s}"><v>${Math.round(v * 1e9) / 1e9}</v></c>`;
  if (v != null && v !== '') return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  return `<c r="${ref}" s="${s}"/>`;
}
const ABAS = { NORTE: ['CB NORTE', 'NORTE'], SUL: ['CB SUL', 'SUL'], CBAR: ['BARREIRAS', 'BARREIRAS'], CCRT: ['JUAZEIRO', 'JUAZEIRO'] };
const NOMES_MES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

// Larguras da planilha oficial (a Sul tem a rota e o motorista da montagem mais largos).
const COLS_DA = (sul) => [1.109375, 10.5546875, sul ? 26.109375 : 20.44140625, sul ? 9 : 9.33203125, 18.88671875, sul ? 42 : 31.44140625, 38.5546875, 18.33203125, 11, 9.6640625, 57.33203125];
const COLS_DL = [1.109375, 10.5546875, 38.5546875, 18.33203125, 11, 9.6640625, 57.33203125];

export function abaParticularidades(u, cargas) {
  const da = DAS_TX.includes(u), sul = u === 'SUL', meta = `META X1 ${META_CUB_TX[u]} CUBOS`;
  const larg = da ? COLS_DA(sul) : COLS_DL;
  const cols = larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${da && i >= 3 && i <= 5 ? ' outlineLevel="1"' : ''}/>`).join('');
  const linhas = [];
  const linha = (r, cels) => linhas.push(`<row r="${r}">${cels.join('')}</row>`);
  if (da) {
    linha(1, [cel('B1', 8, ABAS[u][1]), cel('C1', 10), cel('D1', 10), cel('E1', 10), cel('F1', 10), cel('G1', 10, meta)]);
    linha(2, [cel('B2', 1, 'DATA'), ...['DESCRIÇÃO DA ROTA', 'PLACA', 'CÓDIGO DO VEÍCULO', 'MOTORISTA', 'MOTORISTAS', 'POSSÍVEIS +5%', 'AJUDANTES'].map((h, i) => cel(`${'CDEFGHI'[i]}2`, 2, h)),
      cel('J2', 3, 'CUBAGEM'), cel('K2', 3, 'OBSERVAÇÃO')]);
    cargas.forEach((c, i) => {
      const r = i + 3;
      linha(r, [cel(`B${r}`, 4, serie(c.data)), cel(`C${r}`, sul ? 5 : 11, c.rota || ''), cel(`D${r}`, sul ? 5 : 4, c.placa || ''), cel(`E${r}`, sul ? 5 : 12, c.veiculo || ''),
        cel(`F${r}`, 5, c.motoristaArquivo || c.motorista || ''), cel(`G${r}`, 5, c.motorista || ''), cel(`H${r}`, 6, c.poss), cel(`I${r}`, 6, c.aj), cel(`J${r}`, 7, c.cub), cel(`K${r}`, 7, c.obs || '')]);
    });
  } else {
    linha(1, [cel('B1', 8, ABAS[u][1]), cel('C1', 9, meta)]);
    linha(2, [cel('B2', 1, 'DATA'), cel('C2', 2, u === 'CCRT' ? 'MOTORISTA' : 'MOTORISTAS'), cel('D2', 2, 'POSSÍVEIS +5%'), cel('E2', 2, 'AJUDANTES'), cel('F2', 3, 'CUBAGEM'), cel('G2', 3, 'OBSERVAÇÃO')]);
    cargas.forEach((c, i) => {
      const r = i + 3;
      linha(r, [cel(`B${r}`, 4, serie(c.data)), cel(`C${r}`, 5, c.motorista || ''), cel(`D${r}`, 6, c.poss), cel(`E${r}`, 6, c.aj), cel(`F${r}`, 7, c.cub), cel(`G${r}`, 7, c.obs || '')]);
    });
  }
  const ult = da ? 'K' : 'G';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="B1:${ult}${Math.max(2, cargas.length + 2)}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="14.4"${da ? ' outlineLevelCol="1"' : ''}/><cols>${cols}</cols><sheetData>${linhas.join('')}</sheetData><pageMargins left="0.511811024" right="0.511811024" top="0.787401575" bottom="0.787401575" header="0.31496062" footer="0.31496062"/><pageSetup paperSize="9" orientation="portrait"/></worksheet>`;
}

// por = {U: [cargas com excesso]} (as 4 unidades sempre saem, mesmo sem cargas, como na planilha).
export async function gerarParticularidades(por) {
  if (!globalThis.JSZip) throw new Error('O componente de exportação não carregou. Atualize a página e tente novamente.');
  const us = Object.keys(UNIDADES_TX);
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${us.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${us.map((u, i) => `<sheet name="${ABAS[u][0]}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${us.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${us.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId${us.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', ESTILOS_PART);
  zip.file('xl/theme/theme1.xml', TEMA_PART);
  us.forEach((u, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, abaParticularidades(u, [...(por[u] || [])].sort((a, b) => a.data.localeCompare(b.data)))));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export async function baixarParticularidades(por, mes) {
  const dados = await gerarParticularidades(por);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([dados], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `${mes.slice(5, 7)} - PARTICULARIDADES - ${NOMES_MES[+mes.slice(5, 7) - 1]} ${mes.slice(0, 4)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
