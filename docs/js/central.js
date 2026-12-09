// Central de Importação — análise: só lê. Reconhece cada arquivo do dia, lê com os mesmos leitores das abas
// Importar de cada acompanhamento e diz para quais acompanhamentos ele vai, com unidade, período e avisos.
// Nada é gravado aqui: cada destino guarda em 'lido' o que o leitor leu, e central_gravar.js grava.
import { detectar, ehListagemHTML, lerListagemTXT, lerListagemHTML, lerRotasMontagemKM, lerPlanejamentoKM, mesDoNomeKM, lerResumo, lerVenda, lerRetorno,
  lerMontagemLegada, lerReprogLegada } from './importar.js?v=20261209-3';
import { lerArquivoTX } from './transportes.js?v=20261209-3';
import { lerArquivoFR } from './fillrate.js?v=20261209-3';
import { lerArquivoGV } from './gestao.js?v=20261209-3';
import { lerArquivoKPI } from './kpi.js?v=20261209-3';
import { lerPlanilhaPerdas } from './perdas.js?v=20261209-3';
import { lerArquivoRetorno } from './retorno.js?v=20261209-3';
import { ehTxtRP, lerTxtRP, lerPlanilhaRP } from './reprog.js?v=20261209-3';
import { lerListaDiaria } from './montadores.js?v=20261209-3';
import { ehConsultaCargas, lerConsultaCargas } from './cargas.js?v=20261209-3';
import { conferirListagemKM } from './km.js?v=20261209-3';

export const ACOMPANHAMENTOS = {
  montagem: { nome: 'Montagem de Cargas', link: '#/montagem/importar', conferir: '#/montagem/resumo' },
  km: { nome: 'KM planejado × realizado', link: '#/km/importar', conferir: '#/km/resumo' },
  transportes: { nome: 'Transportes 1x1', link: '#/transportes/importar', conferir: '#/transportes/resumo' },
  montadores: { nome: 'Montadores', link: '#/montadores/importar', conferir: '#/montadores/NORTE' },
  cargas: { nome: 'Cargas em aberto', link: '#/cargas/importar', conferir: '#/cargas/resumo' },
  reprog: { nome: 'REPROG (DAs)', link: '#/reprog/importar', conferir: '#/reprog/NORTE' },
  fillrate: { nome: 'Fill rate', link: '#/fillrate/importar', conferir: '#/fillrate/resumo' },
  perdas: { nome: 'Perdas de Estoque', link: '#/perdas/importar', conferir: '#/perdas/CBAR' },
  retorno: { nome: 'Retorno por motivo', link: '#/retorno/importar', conferir: '#/retorno/NORTE' },
  kpi: { nome: 'KPI', link: '#/kpi/importar', conferir: '#/kpi/painel' },
  gestao: { nome: 'Gestão à vista', link: '#/gestao/importar', conferir: '#/gestao/CBAR' },
};
export const UNIDADES = { NORTE: 'CB Norte', SUL: 'CB Sul', CBAR: 'Barreiras', CCRT: 'Juazeiro' };

const sem = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const unicos = (xs) => [...new Set(xs.filter(Boolean))];
const dias = (xs) => unicos(xs).sort();
const centroParaUnidade = (c) => ({ CBAR: 'CBAR', CCRT: 'CCRT', 'FILIAL I': 'CBAR', 'FILIAL III': 'CCRT' })[String(c || '').toUpperCase()] || (UNIDADES[c] ? c : null);

// Executa um leitor sem deixar o erro dele derrubar a análise: {v} ou {erro}.
const tenta = (fn) => { try { return { v: fn() }; } catch (e) { return { erro: e?.message || String(e) }; } };

// ---------------------------------------------------------------- sondagem
// Passa o arquivo por TODOS os leitores das abas Importar (como se fosse solto em cada uma) e guarda o que cada um
// achou. A classificação usa esses resultados; os que aceitaram e não viraram destino aparecem como "ignorados".
function sondar(wb, nome, mesArq, opcoes) {
  const nomes = new Set(wb.SheetNames.map(sem));
  return {
    km: tenta(() => detectar(wb)),
    montagem: tenta(() => detectar(wb, 'montagem')),
    transportes: tenta(() => lerArquivoTX(wb, mesArq, nome)),
    fillrate: tenta(() => lerArquivoFR(wb)),
    gestao: tenta(() => lerArquivoGV(wb, nome, +mesArq.slice(0, 4))),
    kpi: tenta(() => lerArquivoKPI(wb, nome, +mesArq.slice(0, 4))),
    perdas: tenta(() => lerPlanilhaPerdas(wb, nome)),
    retorno: tenta(() => lerArquivoRetorno(wb)),
    reprog: tenta(() => lerPlanilhaRP(wb, nome)),
    cargas: tenta(() => ehConsultaCargas(wb)),
    montadores: { v: nomes.has('listas trabalhadas') ? 'lista' : (wb.Sheets.DA && wb.Sheets.DL) ? 'oficial' : null },
    _opcoes: opcoes,
  };
}

// O que cada leitor "aceitou" (para a lista de ignorados): texto curto ou null.
const KM_TIPOS = { km_rotas: 'rotas da montagem', km_resumo: 'Resumo de Planejamento', km_historico: 'planilha antiga do KM', escala_1x1: 'escala (recusa: vai no 1x1)' };
function aceitos(s) {
  const out = {};
  const comErro = (k) => s[k]?.erro && !/não reconheci|formato não reconhecido/i.test(s[k].erro);
  if (s.km.v && KM_TIPOS[s.km.v]) out.km = KM_TIPOS[s.km.v];
  if (['venda', 'retorno', 'resumo', 'montagem', 'reprog'].includes(s.montagem.v)) out.montagem = s.montagem.v;
  if (s.transportes.v?.tipo) out.transportes = s.transportes.v.tipo;
  if (s.fillrate.v?.tipo) out.fillrate = s.fillrate.v.tipo;
  if (s.gestao.v?.tipo) out.gestao = s.gestao.v.tipo;
  if (s.kpi.v?.tipo) out.kpi = s.kpi.v.tipo;
  if (s.perdas.v?.tipo) out.perdas = s.perdas.v.tipo;
  if (s.retorno.v?.tipo) out.retorno = s.retorno.v.tipo;
  if (s.reprog.v?.tipo) out.reprog = s.reprog.v.tipo;
  if (s.cargas.v) out.cargas = 'Consulta BI';
  if (s.montadores.v) out.montadores = s.montadores.v === 'lista' ? 'listas-trabalhadas' : 'planilha oficial DA/DL';
  for (const k of ['gestao', 'kpi', 'perdas', 'retorno', 'reprog', 'transportes', 'fillrate']) if (!out[k] && comErro(k)) out[k] = `erro: ${s[k].erro}`;
  return out;
}

// ---------------------------------------------------------------- resumo de cada destino
// Cada destino: {ac, oque, unidades:[], dias:[], linhas, avisos:[], erro?}. dias = datas ISO que a gravação vai tocar.
const destino = (ac, oque, fn) => {
  try { return { ac, oque, unidades: [], dias: [], linhas: 0, avisos: [], notas: [], ...fn() }; }
  catch (e) { return { ac, oque, unidades: [], dias: [], linhas: 0, avisos: [], notas: [], erro: e?.message || String(e) }; }
};
const deS = (r) => { if (r.erro) throw new Error(r.erro); return r.v; };

const kmRotas = (rotas, rotulo) => {
  const extras = rotas.filter((r) => r.secao && r.secao !== 'ROTAS DO DIA').length;
  // Linhas sem km ou sem placa: as de ROTAS DO DIA (ou sem seção: Sul e DLs) são rotas que entrariam no planejado → aviso;
  // as das outras seções (cross, recargas…) já ficam fora do planejado → só nota.
  const ign = rotas.ignoradas || [], doDia = ign.filter((x) => !x.secao || x.secao === 'ROTAS DO DIA');
  return { unidades: unicos(rotas.map((r) => r.unidade)), dias: dias(rotas.map((r) => r.data)), linhas: rotas.length,
    detalhe: `${rotas.length} ${rotulo}${extras ? ` (${extras} fora de "ROTAS DO DIA")` : ''}`,
    avisos: doDia.length ? [`${doDia.length} linha(s) com carga e sem km${doDia.some((x) => x.motivo === 'sem placa') ? ' ou sem placa' : ''} nas rotas do dia: ficam fora do planejado (${[...new Set(doDia.map((x) => x.data))].sort().map((d) => d.slice(8, 10) + '/' + d.slice(5, 7)).join(', ')})`] : [],
    notas: ign.length > doDia.length ? [`${ign.length - doDia.length} linha(s) sem km em cross, recargas e outras seções (já fora do planejado)`] : [] };
};
const tx1x1 = (x) => {
  const conta = x.cargas.filter((c) => !c.fora).length, fora = x.cargas.length - conta;
  const semAj = x.cargas.filter((c) => !c.fora && (!c.aj || c.cub == null)).length;
  return { unidades: [x.unidade], dias: x.dias, linhas: conta, detalhe: `${conta} cargas${fora ? ` · ${fora} fora da conta` : ''}`,
    avisos: [...(x.avisos || []), ...(semAj ? [`${semAj} carga(s) sem ajudantes ou cubagem`] : [])] };
};

const TIPOS = {
  montagem_da: 'Montagem das Cargas (CB Norte / CB Sul)',
  resumo_dl: 'Resumo de Planejamento (Barreiras / Juazeiro)',
  escala_dl: 'Escala de motoristas e ajudantes (DL)',
  abastecimentos: 'Listagem de abastecimentos (KMS)',
  venda_dl: 'Venda dos DLs (BI)',
  retorno_dl: 'Retorno dos DLs (BI)',
  montagem_planilha: 'Planilha da Montagem de Cargas (DLs)',
  reprog_dl_planilha: "Reprogramação DL's (planilha)",
  vdpdr007: 'Relatório VDPDR007 (REPROG)',
  reprog_base: 'BASE ATUALIZADA de clientes (REPROG)',
  reprog_diaadia: 'REPROGRAMAÇÃO DIA A DIA',
  reprog_resumo: 'Planilha antiga do REPROG (Resumo)',
  cargas: 'Consulta BI de cargas em aberto',
  montadores_lista: 'Listas trabalhadas (Montadores)',
  montadores_oficial: 'Planilha oficial de Montadores (DA/DL)',
  insuficiencia: 'Insuficiência (Fill rate)',
  retorno_bi: 'Retorno dos DAs (BI)',
  retorno_antiga: 'Planilha antiga de Retorno',
  perdas_dl: 'Perdas de Estoque (DL)',
  produtos: 'Cadastro / base de produtos',
  kpi_mes: 'KPI Distribuição e Logística',
  metas_perdas: 'Metas de perdas de estoque',
  km_historico: 'KM Planejado x Realizado (planilha antiga)',
  gestao_antiga: 'Planilha antiga da Gestão à vista',
  cadastro_1x1: 'Planilha antiga do 1x1 (de-para de motoristas)',
};
// Tipos que a Central só reconhece: são raros e trocam cadastros inteiros; continuam na aba do acompanhamento.
const SO_NA_ABA = { km_historico: 'km', gestao_antiga: 'gestao', reprog_resumo: 'reprog', montadores_oficial: 'montadores', cadastro_1x1: 'transportes', retorno_antiga: 'retorno' };

// Classifica pela sondagem (ordem importa: o primeiro que casar vale).
function classificar(wb, s) {
  const tx = s.transportes.v, rp = s.reprog.v?.tipo, perdas = s.perdas.v, fr = s.fillrate.v;
  if (s.km.v === 'km_historico') return 'km_historico';
  if (wb.Sheets['LOGÍSTICA E DISTRIBUIÇÃO']) return 'kpi_mes';
  if (s.kpi.v?.tipo === 'Metas de perdas de estoque') return 'metas_perdas';
  if (s.gestao.v?.tipo === 'Planilha da Gestão à vista') return 'gestao_antiga';
  if (s.montagem.v === 'montagem') return 'montagem_planilha';
  if (s.montagem.v === 'reprog') return 'reprog_dl_planilha';
  if (s.montadores.v === 'lista') return 'montadores_lista';
  if (s.montadores.v === 'oficial') return 'montadores_oficial';
  if (s.montagem.v === 'resumo' || s.km.v === 'km_resumo') return 'resumo_dl';
  if (s.km.v === 'escala_1x1' || /^escala/.test(tx?.tipo || '')) return 'escala_dl';
  // Montagem N/S: o 1x1 exige Placa + Cubagem no cabeçalho; o KM aceita qualquer aba "dd" / "dd-mm" (a
  // REPROGRAMAÇÃO DIA A DIA também tem abas "dd-mm", por isso ela é testada antes de confiar só no KM).
  if (/^montagem/.test(tx?.tipo || '')) return 'montagem_da';
  if (rp === 'base') return 'reprog_base';
  if (rp === 'diaadia') return 'reprog_diaadia';
  if (rp === 'resumo') return 'reprog_resumo';
  if (s.km.v === 'km_rotas') return 'montagem_da';
  if (s.cargas.v) return 'cargas';
  if (fr?.linhas > 0) return 'insuficiencia';
  if (/^BI/.test(s.retorno.v?.tipo || '')) return 'retorno_bi';
  // A planilha antiga de Retorno dos DAs ("10. Retorno - Outubro.xlsx") também tem uma base com Transporte + Motivo Nome
  // dos DLs, que a Montagem aceitaria: as abas CB NORTE / CB SUL decidem antes.
  if (s.retorno.v?.tipo) return 'retorno_antiga';
  if (s.montagem.v === 'venda') return 'venda_dl';
  if (s.montagem.v === 'retorno') return 'retorno_dl';
  if (perdas?.movimentos?.length || perdas?.inventario?.length || perdas?.base) return 'perdas_dl';
  if (perdas?.referencia || fr?.cadastro) return 'produtos';
  if (tx?.cadastro) return 'cadastro_1x1';
  return null;
}

// Monta os destinos de um tipo. ctx = {wb, nome, mes (da tela), mesArq (do nome do arquivo ou da tela), s, file, hoje}.
function destinosDe(tipo, c) {
  const { wb, nome, mes, mesArq, s } = c;
  switch (tipo) {
    case 'montagem_da': {
      const km = destino('km', 'rotas planejadas (km, placa, motorista)', () => { const rotas = lerRotasMontagemKM(wb, mesArq); return { ...kmRotas(rotas, 'rotas'), lido: rotas }; });
      const tx = destino('transportes', 'cargas do dia (ajudantes, cubagem)', () => {
        const x = deS(s.transportes);
        if (!/^montagem/.test(x?.tipo || '')) throw new Error('O leitor do 1x1 não achou Placa + Ajudantes + Cubagem no cabeçalho das abas.');
        return { ...tx1x1(x), lido: x };
      });
      // Os dois leitores de hoje leem o mesmo arquivo de jeitos diferentes: diferença de unidade ou de dias vira aviso.
      if (!km.erro && !tx.erro) {
        if (km.unidades.join() !== tx.unidades.join()) tx.avisos.push(`unidade diferente da do KM (${km.unidades.join(',')} × ${tx.unidades.join(',')})`);
        const soKM = km.dias.filter((d) => !tx.dias.includes(d)), so1x1 = tx.dias.filter((d) => !km.dias.includes(d));
        if (soKM.length) km.avisos.push(`${soKM.length} dia(s) só no KM: ${soKM.map(fd).join(', ')}`);
        if (so1x1.length) tx.avisos.push(`${so1x1.length} dia(s) só no 1x1: ${so1x1.map(fd).join(', ')}`);
      }
      return [km, tx];
    }
    case 'resumo_dl': {
      const mont = destino('montagem', 'planejamento do dia (entregas, cargas, ocupação, reprog)', () => {
        if (!wb.Sheets.Paradas) throw new Error('Sem a aba Paradas: a Montagem não lê este Resumo.');
        const p = lerResumo(wb), u = centroParaUnidade(p.centro);
        const av = p.data && p.data > c.hoje ? ['data do Resumo depois de hoje: confira se é o dia certo'] : [];
        return { unidades: u ? [u] : [], dias: p.data ? [p.data] : [], linhas: 1, detalhe: `planejamento de ${p.data ? fd(p.data) : '?'}`, avisos: av, lido: p };
      });
      const km = destino('km', 'rotas planejadas (Resumo)', () => {
        const rotas = lerPlanejamentoKM(wb, mesArq, null), r = { ...kmRotas(rotas, 'cargas'), lido: rotas };
        if (r.dias.length > 1) r.avisos = [...r.avisos, `o Resumo trouxe ${r.dias.length} dias diferentes`];
        if (r.dias[0] > c.hoje) r.avisos = [...(r.avisos || []), 'data do Resumo depois de hoje: confira se é o dia certo'];
        return r;
      });
      if (!mont.erro && !km.erro && mont.dias.join() !== km.dias.join()) km.avisos.push(`data diferente da lida pela Montagem (${mont.dias.map(fd).join(',')})`);
      return [mont, km];
    }
    case 'escala_dl':
      return [destino('transportes', 'cargas do dia (ajudantes, cubagem)', () => { const x = deS(s.transportes); return { ...tx1x1(x), lido: x }; })];
    case 'venda_dl': case 'retorno_dl': {
      const aba = wb.SheetNames.find((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }).slice(0, 30)
        .some((l) => l && l.some((v) => v != null && String(v).trim() === 'Transporte')));
      return [destino('montagem', tipo === 'venda_dl' ? 'venda por transporte' : 'retorno por transporte', () => {
        const ls = (tipo === 'venda_dl' ? lerVenda : lerRetorno)(wb.Sheets[aba]);
        return { unidades: unicos(ls.map((l) => centroParaUnidade(l.centro))), dias: dias(ls.map((l) => l.data)), linhas: ls.length, detalhe: `${ls.length} linhas`, lido: ls };
      })];
    }
    case 'montagem_planilha':
      return [destino('montagem', 'venda, retorno, planejamento e parâmetros do mês', () => {
        const x = lerMontagemLegada(wb);
        return { unidades: ['CBAR', 'CCRT'], dias: dias(x.plan.map((p) => p.data)), linhas: x.venda.length + x.retorno.length + x.plan.length,
          detalhe: `${x.venda.length} venda · ${x.retorno.length} retorno · ${x.plan.length} dias planejados`, lido: x };
      })];
    case 'reprog_dl_planilha':
      return [destino('montagem', 'reprogramação dos DLs por dia', () => {
        const x = lerReprogLegada(wb);
        return { unidades: unicos(x.map((r) => r.centro)), dias: dias(x.map((r) => r.data)), linhas: x.length, detalhe: `${x.length} dias`, lido: x };
      })];
    case 'reprog_base':
      return [destino('reprog', 'cadastro de clientes', () => {
        const x = deS(s.reprog);
        return { unidades: Object.keys(x.bases), linhas: Object.values(x.bases).reduce((a, b) => a + (b.n || 0), 0),
          detalhe: `cadastro${x.dataBase ? ` atualizado em ${fd(x.dataBase)}/${x.dataBase.slice(0, 4)}` : ''}`, lido: x };
      })];
    case 'reprog_diaadia':
      return [destino('reprog', 'pedidos reprogramados por dia', () => {
        const x = deS(s.reprog);
        const av = x.dias.filter((d) => d.outra).map((d) => `${fd(d.dia)}: duas abas do mesmo dia (${d.outra} ficou de fora)`);
        return { dias: x.dias.map((d) => d.dia), linhas: x.dias.length, detalhe: `${x.dias.length} dias`, avisos: av, notas: ['a revenda (Norte/Sul) sai do cadastro de clientes, na gravação'], lido: x };
      })];
    case 'cargas':
      return [destino('cargas', 'foto das cargas em aberto', () => {
        // Como na aba: data da extração = dia em que o arquivo foi salvo (o nome é um GUID e não traz a data).
        const { linhas, ignoradas } = lerConsultaCargas(wb), data = c.dataArquivo;
        const emissaoAte = linhas.map((l) => l.emissao).sort().at(-1);
        if (emissaoAte && emissaoAte > data) throw new Error(`Há emissões depois da data da extração (${fd(emissaoAte)}): confira o arquivo.`);
        return { unidades: unicos(linhas.map((l) => l.rev)), dias: [data], linhas: linhas.length, detalhe: `${linhas.length} linhas · extração de ${fd(data)}`,
          avisos: ignoradas ? [`${ignoradas} linha(s) sem revenda ou emissão`] : [], notas: ['data da extração = dia em que o arquivo foi salvo'], lido: { linhas, data } };
      })];
    case 'montadores_lista':
      return [destino('montadores', 'produção do dia por montador', () => {
        const x = lerListaDiaria(c.wbDatas || wb, c.file);
        return { dias: [x.data], linhas: x.registros.length, detalhe: `${x.registros.length} montadores`, notas: ['a unidade sai do cadastro DA/DL, na gravação'], lido: c.file };
      })];
    case 'insuficiencia':
      return [destino('fillrate', 'insuficiência por produto e dia', () => {
        const x = deS(s.fillrate), us = unicos(Object.values(x.meses).flatMap((m) => Object.keys(m)));
        const ds = dias(Object.values(x.meses).flatMap((m) => Object.values(m).flatMap((u) => u.linhas.map((l) => l.data))));
        return { unidades: us, dias: ds, linhas: x.linhas, detalhe: `${x.linhas} linhas${x.produtosCadastro ? ` · cadastro de ${x.produtosCadastro} produtos` : ''}`,
          avisos: x.ignoradas.length ? [`DA não reconhecido: ${x.ignoradas.join(', ')}`] : [], lido: x };
      })];
    case 'retorno_bi':
      return [destino('retorno', 'retorno por motivo / motorista', () => {
        const x = deS(s.retorno), us = Object.keys(x.unidades);
        return { unidades: us, dias: [], mes, linhas: us.length, detalhe: x.tipo,
          avisos: [`o BI não traz a data: vai para ${mes} (mês de referência)`, ...(x.ignoradas.length ? [`revenda não reconhecida: ${x.ignoradas.join(', ')}`] : [])], lido: x };
      })];
    case 'perdas_dl': {
      const out = [destino('perdas', 'movimentos (MB59), inventário e cadastro', () => {
        const x = deS(s.perdas);
        const av = [...(x.foraDoMes ? [`${x.foraDoMes} linha(s) do MB59 lançadas fora de ${x.mes} ficam de fora`] : []), ...(!x.mes ? ['o nome do arquivo não traz "AAAA - MM": o inventário usa o mês de referência'] : [])];
        return { unidades: x.dl ? [x.dl] : [], dias: dias(x.movimentos.map((m) => m.data)), mes: x.mes, linhas: x.movimentos.length + x.inventario.length,
          detalhe: x.tipo, avisos: av, lido: x };
      })];
      if (s.gestao.v?.tipo === 'Perdas de estoque (PERDAS TOTAL)' || /PERDAS TOTAL|arquivo de Perdas/.test(s.gestao.erro || '')) out.push(destino('gestao', 'PERDAS TOTAL do mês (linha 26)', () => {
        const x = deS(s.gestao);
        return { unidades: Object.keys(x.unidades), mes: `${x.ano}-${String(x.mes).padStart(2, '0')}`, linhas: 1, detalhe: 'total da aba Resumo', lido: x };
      }));
      return out;
    }
    case 'produtos': {
      const out = [];
      if (s.perdas.v?.referencia) out.push(destino('perdas', 'base de referência de produtos', () => ({ linhas: Object.keys(s.perdas.v.referencia).length, detalhe: `${Object.keys(s.perdas.v.referencia).length} produtos`, lido: s.perdas.v })));
      if (s.fillrate.v?.cadastro) out.push(destino('fillrate', 'cadastro de produtos (código reduzido)', () => ({ linhas: s.fillrate.v.produtosCadastro, detalhe: `${s.fillrate.v.produtosCadastro} produtos`, lido: s.fillrate.v })));
      return out;
    }
    case 'kpi_mes':
      return [
        destino('kpi', 'células de entrada do mês', () => {
          const x = deS(s.kpi), ms = Object.keys(x.meses);
          return { mes: ms[0], linhas: ms.reduce((a, m) => a + x.meses[m].length, 0), detalhe: `${ms.join(', ')}`, lido: x };
        }),
        destino('gestao', 'indicadores copiados do KPI (DLs)', () => {
          const x = deS(s.gestao);
          return { unidades: Object.keys(x.unidades), mes: `${x.ano}-${String(x.mes).padStart(2, '0')}`, linhas: Object.values(x.unidades).reduce((a, l) => a + l.length, 0), detalhe: 'linhas da Gestão', lido: x };
        }),
      ];
    case 'metas_perdas':
      return [destino('kpi', 'metas de perdas por mês', () => {
        const x = deS(s.kpi);
        return { linhas: Object.keys(x.meses).length, detalhe: `${Object.keys(x.meses).length} meses`, lido: x };
      })];
    case 'abastecimentos':
      return [destino('km', 'realizado (abastecimentos)', () => {
        // lido = listagem completa {linhas, ignoradas, total, rodape}; conferencia = o que entra, o que fica fora e se fecha.
        const x = c.abastecimentos, ls = x.linhas, cf = conferirListagemKM(x);
        const km = (v) => Math.round(v).toLocaleString('pt-BR');
        const fecha = cf.situacao === 'ok' ? ` · ${km(cf.kmArquivo)} km = total do arquivo ✓` : '';
        const avisos = [
          ...(cf.situacao === 'diferenca' ? [`não fecha com o total do arquivo: lidos ${km(cf.kmLido + cf.kmIgnorado)} de ${km(cf.kmArquivo)} km${cf.difQt ? `, ${cf.difQt} abastecimento(s) de diferença` : ''}${cf.foraDoPeriodo ? `, ${cf.foraDoPeriodo} linha(s) fora do período` : ''}`] : []),
          ...(cf.situacao === 'sem_total' ? ['o arquivo não traz a linha de total: sem conferência'] : []),
          ...(cf.ignoradas ? [`${cf.ignoradas} linha(s) ignorada(s) (${km(cf.kmIgnorado)} km): veja a conferência`] : []),
        ];
        const per = cf.periodo ? `reimportar substitui o período do arquivo (${cf.periodo.de.split('-').reverse().join('/')} a ${cf.periodo.ate.split('-').reverse().join('/')})` : 'reimportar substitui os dias que a listagem cobre';
        return { unidades: unicos(ls.map((l) => l.unidade)), dias: dias(ls.map((l) => l.data)), linhas: ls.length, detalhe: `${ls.length} abastecimentos${fecha}`,
          avisos, notas: [per, ...(cf.foraN ? [`veículo 272: ${km(cf.foraKm)} km fora do realizado`] : [])], conferencia: cf, lido: x };
      })];
    case 'vdpdr007':
      return [destino('reprog', 'pedidos reprogramados do dia', () => {
        const x = c.vdpdr;
        // Unidade provisória pelo nome do arquivo ("REPROG N.TXT"); a gravação confirma pelo cadastro de clientes.
        return { unidades: x.revendaArq ? [x.revendaArq] : [], dias: x.dia ? [x.dia] : [], linhas: x.pedidos.length, detalhe: `${x.pedidos.length} pedidos${x.revendaArq ? ` · nome do arquivo indica ${UNIDADES[x.revendaArq]}` : ''}`,
          avisos: [...(x.avisos || []), ...(x.dia ? [] : ['sem o período (PERIODO DE …)'])], notas: ['a revenda é confirmada pelo cadastro de clientes, na gravação'], lido: x };
      })];
    default:
      return [];
  }
}

const fd = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Analisa um arquivo (File ou {name, arrayBuffer()}). opcoes = {mes: 'AAAA-MM' (mês de referência), hoje?: 'AAAA-MM-DD'}.
// Devolve {arquivo, tipo, nome, soNaAba?, destinos, ignorados: {ac: texto}, avisos, erro?}.
export async function analisarArquivo(file, opcoes = {}) {
  const mes = opcoes.mes, hoje = opcoes.hoje || hojeISO(), nome = file.name;
  // Dia em que o arquivo foi salvo (no máximo hoje): extração da Consulta BI e da listagem de abastecimentos, como nas abas.
  const salvo = file.lastModified ? new Date(file.lastModified - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) : hoje;
  const dataArquivo = salvo < hoje ? salvo : hoje;
  const base = { arquivo: nome, tipo: null, nome: null, destinos: [], ignorados: {}, avisos: [], dataArquivo, mes };
  try {
    const buf = await file.arrayBuffer();
    const inicio = new TextDecoder('windows-1252').decode(buf.slice(0, 512));
    if (/\.txt$/i.test(nome)) {
      const t = new TextDecoder('windows-1252').decode(buf);
      if (ehTxtRP(t)) return fechar({ ...base, tipo: 'vdpdr007' }, { vdpdr: lerTxtRP(t, nome), hoje, dataArquivo });
      return fechar({ ...base, tipo: 'abastecimentos' }, { abastecimentos: lerListagemTXT(t), hoje, dataArquivo });
    }
    if (ehListagemHTML(inicio)) {
      const html = new TextDecoder('windows-1252').decode(buf);
      if (/data\s*(<br\s*\/?>)?\s*abastec/i.test(html)) return fechar({ ...base, tipo: 'abastecimentos' }, { abastecimentos: lerListagemHTML(html), hoje, dataArquivo });
      return { ...base, erro: 'Página HTML que não é a listagem de abastecimentos.' };
    }
    const wb = XLSX.read(buf, { type: 'array', cellDates: false, cellFormula: false, cellStyles: false });
    const mesArq = mesDoNomeKM(nome, mes);
    const s = sondar(wb, nome, mesArq, opcoes);
    const tipo = classificar(wb, s);
    const r = { ...base, tipo };
    if (mesArq !== mes && ['montagem_da', 'resumo_dl', 'escala_dl'].includes(tipo)) r.avisos.push(`o nome do arquivo indica ${mesArq}; o mês de referência (${mes}) não vale para ele`);
    const ctx = { wb, nome, mes, mesArq, s, file, hoje, dataArquivo };
    if (tipo === 'montadores_lista') ctx.wbDatas = XLSX.read(buf, { type: 'array', cellDates: true });
    const fim = fechar(r, ctx);
    const usados = new Set(fim.destinos.map((d) => d.ac));
    fim.ignorados = Object.fromEntries(Object.entries(aceitos(s)).filter(([k]) => !usados.has(k)));
    return fim;
  } catch (e) {
    return { ...base, erro: e?.message || String(e) };
  }
}

function fechar(r, ctx) {
  r.nome = r.tipo ? TIPOS[r.tipo] : null;
  if (!r.tipo) return { ...r, erro: 'Formato não reconhecido por nenhum acompanhamento.' };
  if (SO_NA_ABA[r.tipo]) {
    const ac = SO_NA_ABA[r.tipo];
    return { ...r, soNaAba: ac, avisos: [...r.avisos, `importe pela aba Importar de ${ACOMPANHAMENTOS[ac].nome}: este arquivo substitui cadastros ou é histórico`] };
  }
  r.destinos = destinosDe(r.tipo, ctx);
  if (!r.destinos.length) r.erro = 'Reconhecido, mas sem destino.';
  r.ignorados = {};
  return r;
}

// Avisos do lote: dois arquivos que gravariam o mesmo acompanhamento, unidade e dia (vale o último gravado).
// Um aviso por par de arquivos, com a contagem de dias. Destino sem unidade conhecida (resolvida só na gravação) fica de fora.
export function avisosDoLote(analises) {
  const vistos = new Map();
  for (const a of analises) {
    for (const d of a.destinos || []) {
      if (d.erro || !d.unidades.length) continue;
      const ds = d.dias.length ? d.dias : d.mes ? [d.mes] : [], rep = new Map();
      for (const u of d.unidades) for (const dia of ds) {
        const k = `${d.ac}|${d.oque}|${u}|${dia}`, ja = vistos.get(k);
        if (ja && ja !== a.arquivo) { const r = rep.get(ja) || { us: new Set(), dias: new Set() }; r.us.add(u); r.dias.add(dia); rep.set(ja, r); }
        else vistos.set(k, a.arquivo);
      }
      for (const [ja, r] of rep) {
        const ds2 = [...r.dias].sort(), f = (x) => (x.length === 10 ? fd(x) : x);
        const per = ds2.length === 1 ? f(ds2[0]) : `${ds2.length} dias, ${f(ds2[0])} a ${f(ds2.at(-1))}`;
        d.avisos.push(`repete o que "${ja}" já traz em ${ACOMPANHAMENTOS[d.ac].nome} (${[...r.us].map((u) => UNIDADES[u] || u).join(', ')}; ${per}): vale o último gravado`);
      }
    }
  }
  return analises;
}

export async function analisarLote(files, opcoes = {}) {
  const out = [];
  for (const f of files) out.push(await analisarArquivo(f, opcoes));
  return avisosDoLote(out);
}
