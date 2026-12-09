// Central de Importação — gravação (Fase 2). Cada destino é gravado com as MESMAS funções e na mesma ordem que a aba
// Importar do acompanhamento usa, e entra no log de importação com o acompanhamento dele (a Agenda e os históricos de
// cada aba continuam iguais), mais o lote da Central e origem 'central'.
import * as D from './dados.js?v=20261209-6';
import * as T from './dados_transportes.js?v=20261209-6';
import * as F from './dados_fillrate.js?v=20261209-6';
import * as P from './dados_perdas.js?v=20261209-6';
import * as R from './dados_retorno.js?v=20261209-6';
import * as K from './dados_kpi.js?v=20261209-6';
import * as G from './dados_gestao.js?v=20261209-6';
import * as RP from './dados_reprog.js?v=20261209-6';
import { REVENDAS_RP, revendaPeloCadastroRP } from './reprog.js?v=20261209-6';
import { montarFoto } from './cargas.js?v=20261209-6';
import { importarMontadoresArquivos } from './montadores.js?v=20261209-6';
import { hojeKM } from './km.js?v=20261209-6';
import { nomeMes } from './views.js?v=20261209-6';
import { UNIDADES } from './central.js?v=20261209-6';

const fd = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const fdA = (iso) => `${fd(iso)}/${iso.slice(0, 4)}`;
const faixa = (ds) => (ds.length ? (ds[0] === ds.at(-1) ? fdA(ds[0]) : `${fd(ds[0])} a ${fdA(ds.at(-1))}`) : '');
const datas = (xs) => [...new Set(xs.filter(Boolean))].sort();

// Ordem de gravação: cadastros antes do que depende deles (REPROG: a revenda do TXT e do dia a dia sai da BASE);
// na Montagem, a planilha antes da Reprogramação (como o "prio" da aba); Montadores por último (pode pedir confirmação).
const PRIORIDADE = { reprog_base: 0, montagem_planilha: 1, reprog_dl_planilha: 2, montadores_lista: 9 };
export const prioridade = (tipo) => PRIORIDADE[tipo] ?? 5;

// Um destino → grava e devolve {linhas, texto, avisos, log: {...campos do registro de importação}}.
async function gravarUm(a, d, ctx) {
  const x = d.lido, arq = a.arquivo;
  switch (`${a.tipo}>${d.ac}`) {
    // ---------------- KM (como telaKMImportar)
    case 'montagem_da>km': case 'resumo_dl>km': {
      const n = await D.gravarRotasKM(x), ds = datas(x.map((r) => r.data)), us = [...new Set(x.map((r) => r.unidade))].join(',');
      const avisos = [...(n ? [] : ['nenhuma linha gravada']), ...(a.tipo === 'resumo_dl' && ds.length > 1 ? [`o Resumo trouxe ${ds.length} dias diferentes`] : []),
        ...(a.tipo === 'resumo_dl' && ds[0] > hojeKM() ? ['data do Resumo depois de hoje: confira se é o dia certo'] : [])];
      return { linhas: n, texto: `${n} rotas`, avisos, log: { tipo: a.tipo === 'resumo_dl' ? 'km_resumo' : 'km_rotas', periodo: `${us ? `${us} · ` : ''}${faixa(ds)}` } };
    }
    case 'abastecimentos>km': {
      // x = listagem completa {linhas, rodape…}; o período do rodapé define o que a reimportação substitui.
      const hoje = hojeKM(), extraidoEm = a.dataArquivo < hoje ? a.dataArquivo : hoje, ls = x.linhas, cf = d.conferencia;
      const n = await D.gravarAbastecimentosKM(ls, extraidoEm, x.rodape?.periodo || null, x.final || null), ds = datas(ls.map((r) => r.data)), us = [...new Set(ls.map((r) => r.unidade))].join(',');
      const conferencia = cf ? { situacao: cf.situacao, kmArquivo: cf.kmArquivo, kmLido: cf.kmLido, kmIgnorado: cf.kmIgnorado, realizado: cf.realizado, foraKm: cf.foraKm, periodo: cf.periodo } : null;
      return { linhas: n, texto: `${n} abastecimentos · extração ${fd(extraidoEm)}`, avisos: [...(n ? [] : ['nenhuma linha gravada']), ...(d.avisos || []).filter((t) => !/^repete o que/.test(t))],
        log: { tipo: 'km_abastecimentos', periodo: `${us} · ${faixa(ds)}`, ...(conferencia ? { conferencia } : {}) } };
    }
    // ---------------- Transportes 1x1 (como telaImportar do 1x1)
    case 'montagem_da>transportes': case 'escala_dl>transportes': {
      const n = await T.gravarCargasTX(x.unidade, x.cargas, arq);
      const conta = x.cargas.filter((c) => !c.fora).length, sem = x.cargas.filter((c) => !c.fora && (!c.aj || c.cub == null)).length;
      const avisos = [...(x.avisos || []), ...(sem ? [`${sem} carga(s) sem ajudantes ou cubagem`] : [])];
      return { linhas: conta, texto: `${UNIDADES[x.unidade]} · ${n} dia(s) · ${conta} cargas`, avisos, log: { tipo: x.tipo, periodo: `${fd(x.dias[0])} a ${fd(x.dias.at(-1))}` } };
    }
    // ---------------- Montagem de Cargas (como telaMontagemImportar)
    case 'resumo_dl>montagem':
      await D.gravarPlan([x], 'resumo');
      return { linhas: 1, texto: `planejamento de ${fdA(x.data)}`, avisos: [], log: { tipo: 'resumo', centro: x.centro, periodo: `planejamento de ${fdA(x.data)} — confira se é o dia certo` } };
    case 'venda_dl>montagem': case 'retorno_dl>montagem': {
      if (a.tipo === 'venda_dl') await D.gravarVenda(x); else await D.gravarRetorno(x);
      const ds = datas(x.map((l) => l.data));
      return { linhas: x.length, texto: `${x.length} linhas`, avisos: [], log: { tipo: a.tipo === 'venda_dl' ? 'venda' : 'retorno', centro: [...new Set(x.map((l) => l.centro))].join(','), periodo: ds.length ? `${fd(ds[0])} a ${fd(ds.at(-1))}` : '' } };
    }
    case 'montagem_planilha>montagem': {
      await D.gravarVenda(x.venda); await D.gravarRetorno(x.retorno); await D.gravarPlan(x.plan, 'legado');
      for (const c of Object.keys(x.par)) await D.gravarParametros(c, x.mes, x.par[c], 'planilha');
      const n = x.venda.length + x.retorno.length + x.plan.length;
      return { linhas: n, texto: `${n} linhas · ${nomeMes(x.mes)}`, avisos: [], log: { tipo: 'montagem', centro: 'CBAR,CCRT', periodo: nomeMes(x.mes) } };
    }
    case 'reprog_dl_planilha>montagem': {
      const n = await D.completarReprog(x);
      return { linhas: n, texto: `${n} dia(s)`, avisos: [], log: { tipo: 'reprog', centro: 'CBAR,CCRT', periodo: '' } };
    }
    // ---------------- REPROG (como telaImportar do REPROG)
    case 'reprog_base>reprog': {
      let n = 0;
      for (const [u, b] of Object.entries(x.bases)) { const g = await RP.gravarBaseRP(u, b, { arquivo: arq, dataBase: x.dataBase }); ctx.bases[u] = b; n += g.n; }
      RP.esquecerBaseRP();
      return { linhas: n, texto: `${n} clientes`, avisos: [], log: { tipo: 'Cadastro de clientes', linhas: Object.values(x.bases).reduce((s, b) => s + b.n, 0), periodo: x.dataBase || '' } };
    }
    case 'vdpdr007>reprog': {
      const clis = [...new Set(x.pedidos.map((p) => p.cli))], pelo = revendaPeloCadastroRP(clis, ctx.bases), u = pelo || x.revendaArq;
      if (!u) throw new Error('Não identifiquei a revenda: importe antes a BASE ATUALIZADA ou ponha N ou S no nome do arquivo ("REPROG N.TXT").');
      if (!x.dia) throw new Error('O relatório não tem o período (PERIODO DE …).');
      const g = await RP.gravarDiaRP(u, x.dia, x.pedidos, { fonte: 'TXT', arquivo: arq });
      const avisos = [...(x.avisos || []), ...(pelo && x.revendaArq && pelo !== x.revendaArq ? [`o nome do arquivo indica ${REVENDAS_RP[x.revendaArq]}, mas os clientes são de ${REVENDAS_RP[pelo]} (gravado em ${REVENDAS_RP[pelo]})`] : [])];
      return { linhas: g.clientes, texto: `${REVENDAS_RP[u]} · ${fdA(x.dia)}: ${g.clientes} clientes, ${g.pedidos} pedidos`, avisos, log: { tipo: 'Relatório VDPDR007', periodo: x.dia } };
    }
    case 'reprog_diaadia>reprog': {
      const clis = [...new Set(x.dias.flatMap((d2) => d2.pedidos.map((p) => p.cli)))], u = revendaPeloCadastroRP(clis, ctx.bases);
      if (!u) throw new Error('Não identifiquei a revenda pelo cadastro: importe antes a BASE ATUALIZADA.');
      let i = 0;
      for (const d2 of x.dias) { ctx.progresso?.(`${arq}: ${fdA(d2.dia)} (${++i} de ${x.dias.length})`); await RP.gravarDiaRP(u, d2.dia, d2.pedidos, { fonte: 'planilha dia a dia', arquivo: `${arq} · aba ${d2.aba}` }); }
      const per = x.dias.length ? `${fdA(x.dias[0].dia)} a ${fdA(x.dias.at(-1).dia)}` : '';
      return { linhas: x.dias.length, texto: `${REVENDAS_RP[u]}: ${x.dias.length} dias`, avisos: [], log: { tipo: 'Dia a dia', periodo: per } };
    }
    // ---------------- Cargas em aberto (como telaCargasImportar)
    case 'cargas>cargas': {
      const foto = montarFoto(x.linhas, x.data);
      if (foto.emissaoAte && foto.emissaoAte > x.data) throw new Error(`Há emissões depois da data da extração (${fd(foto.emissaoAte)}). Confira a data.`);
      await D.gravarCargas(foto);
      return { linhas: x.linhas.length, texto: `foto de ${fdA(x.data)}`, avisos: [], log: { tipo: 'consulta BI', periodo: `extração ${fdA(x.data)}` } };
    }
    // ---------------- Fill rate (como telaImportar do Fill rate)
    case 'insuficiencia>fillrate': case 'produtos>fillrate': {
      const n = await F.gravarFR(x.meses, arq), meses = Object.keys(x.meses).sort();
      const nCad = x.cadastro ? await F.gravarCadastroFR(x.cadastro, arq) : null;
      return { linhas: n || x.produtosCadastro || 0, texto: [n && `${n} linhas`, nCad != null && `cadastro: ${x.produtosCadastro} produtos lidos (${nCad} no total)`].filter(Boolean).join(' · '),
        avisos: [], log: { tipo: x.tipo, periodo: meses.map(nomeMes).join(', ') } };
    }
    // ---------------- Perdas (como telaImportar das Perdas)
    case 'perdas_dl>perdas': case 'produtos>perdas': {
      const mesInv = x.mes || a.mes;
      let n = 0;
      const partes = [];
      // O cadastro de produtos vale para todos os meses: a planilha de um mês antigo (anterior ao mês passado) não o
      // regrava, para não desfazer correções feitas depois (ex.: base corrigida em nov/2026).
      const hoje = new Date().toISOString().slice(0, 7), [ah, mh] = hoje.split('-').map(Number);
      const mesPassado = mh === 1 ? `${ah - 1}-12` : `${ah}-${String(mh - 1).padStart(2, '0')}`;
      const antiga = x.mes && x.mes < mesPassado;
      if (x.base && antiga) partes.push(`cadastro da planilha não gravado (planilha de ${nomeMes(x.mes)}, mês antigo)`);
      else if (x.base) partes.push(`cadastro com ${await P.gravarBaseProdutosPerdas(x.dl, x.base)} produtos`);
      if (x.referencia) partes.push(`${await P.gravarReferenciaProdutosPerdas(x.referencia, arq)} produtos de referência`);
      if (x.movimentos.length || x.inventario.length) n = await P.gravarPerdas({ ...x, mesInventario: mesInv });
      const meses = [...new Set([...x.movimentos.map((m) => m.data.slice(0, 7)), ...(x.inventario.length ? [mesInv] : [])])].sort().join(', ');
      return { linhas: n, texto: [`${x.movimentos.length} MB59 · ${x.inventario.length} inventário`, ...partes].join(' · '), avisos: x.foraDoMes ? [`${x.foraDoMes} linha(s) do MB59 fora de ${nomeMes(x.mes)} ignoradas`] : [], log: { tipo: x.tipo, periodo: meses } };
    }
    // ---------------- Retorno (como telaImportar do Retorno)
    case 'retorno_bi>retorno': {
      const n = await R.gravarRetornoDA(a.mes, x.unidades, arq);
      return { linhas: n, texto: `${Object.keys(x.unidades).map((u) => UNIDADES[u]).join(', ')} · ${nomeMes(a.mes)}`, avisos: [], log: { tipo: x.tipo, periodo: a.mes } };
    }
    // ---------------- KPI e Gestão à vista
    case 'kpi_mes>kpi': case 'metas_perdas>kpi': {
      const r = await K.gravarImportacaoKPI(x), meses = Object.keys(r).sort(), n = Object.values(r).reduce((s, y) => s + y.n, 0), mant = Object.values(r).reduce((s, y) => s + y.mantidos, 0);
      const periodo = meses.length === 1 ? nomeMes(meses[0]) : meses.length ? `${nomeMes(meses[0])} a ${nomeMes(meses.at(-1))}` : '';
      return { linhas: n, texto: `${periodo} · ${n} valor(es)${mant ? `, ${mant} mantido(s) (digitados)` : ''}`, avisos: [], log: { tipo: x.tipo, periodo } };
    }
    case 'kpi_mes>gestao': case 'perdas_dl>gestao': {
      const r = await G.gravarImportacaoGV(x), n = Object.values(r).flatMap((y) => Object.values(y)).reduce((s, y) => s + y.n, 0);
      const mant = Object.values(r).flatMap((y) => Object.values(y)).reduce((s, y) => s + (y.mantidos || 0), 0);
      const periodo = x.mes ? `${nomeMes(`${x.ano}-${String(x.mes).padStart(2, '0')}`)}` : '';
      return { linhas: n, texto: `${periodo} · ${n} valor(es)${mant ? `, ${mant} mantido(s) (digitados ou de fonte mais forte)` : ''}`, avisos: [], log: { tipo: x.tipo, periodo } };
    }
    default:
      throw new Error(`A Central ainda não grava ${a.tipo} em ${d.ac}: use a aba Importar.`);
  }
}

// Montadores: todos os arquivos do lote numa chamada só (como a aba), com a mesma confirmação de montador novo.
async function gravarMontadores(itens, ctx) {
  const files = itens.map(({ d }) => d.lido);
  let r = await importarMontadoresArquivos(files, '');
  if (r.necessitaConfirmacao) {
    const lista = r.novos.slice(0, 20).map((p) => `${p.login} · ${p.nome} · ${UNIDADES[p.unidade]}`).join('\n') + (r.novos.length > 20 ? `\n… e mais ${r.novos.length - 20} login(s).` : '');
    if (!(await ctx.confirmar(`Estes montadores não constam no cadastro DA/DL. Confirmar a importação e deixá-los em observação para conferência?\n\n${lista}`))) {
      return { cancelado: true };
    }
    r = await importarMontadoresArquivos(files, '', true);
  }
  const ds = r.arquivos.map((x) => x.data).filter(Boolean).sort();
  return { linhas: r.total, texto: `${r.arquivos.length} arquivo(s) · ${r.total} registros${r.novos?.length ? ` · ${r.novos.length} novo(s) em observação` : ''}`,
    avisos: r.repetidos?.length ? [`cópia(s) repetida(s) ignorada(s): ${r.repetidos.join(', ')}`] : [],
    log: { arquivo: r.arquivos.map((x) => x.arquivo).join(' | ').slice(0, 300), tipo: 'listas-trabalhadas', periodo: ds.length ? `${fd(ds[0])} a ${fd(ds.at(-1))}` : '',
      avisos: r.novos?.length ? [`${r.novos.length} montador(es) novo(s) em observação`] : [] } };
}

// Grava os destinos marcados. marcados = [{a, d}] (análise do arquivo e destino). opcoes = {confirmar(texto) → bool,
// progresso(texto)}. Devolve {lote, resultados: [{arquivo, ac, ok, texto, avisos, erro, cancelado}]}.
export async function gravarLote(marcados, opcoes = {}) {
  const lote = `central-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}-${Math.random().toString(36).slice(2, 6)}`;
  const ctx = { bases: {}, progresso: opcoes.progresso, confirmar: opcoes.confirmar || (async () => false) };
  // Cadastro do REPROG já gravado (a revenda do TXT e do dia a dia sai dele).
  if (marcados.some(({ a }) => ['vdpdr007', 'reprog_diaadia'].includes(a.tipo))) {
    for (const u of Object.keys(REVENDAS_RP)) ctx.bases[u] = await RP.lerBaseRP(u).catch(() => null);
  }
  const fila = [...marcados].sort((p, q) => prioridade(p.a.tipo) - prioridade(q.a.tipo));
  const resultados = [];
  const registrar = async (ac, arquivo, r) => {
    try {
      await D.registrarImportacao({ arquivo, linhas: r.linhas, ...r.log, avisos: [...(r.log.avisos || []), ...r.avisos], acompanhamento: ac, lote, origem: 'central' });
    } catch (e) { r.avisos.push(`gravado, mas o log de importação falhou: ${e.message}`); }
  };
  const mont = fila.filter(({ a }) => a.tipo === 'montadores_lista');
  for (const { a, d } of fila.filter(({ a: x }) => x.tipo !== 'montadores_lista')) {
    opcoes.progresso?.(`Gravando ${a.arquivo} → ${d.ac}…`);
    try {
      const r = await gravarUm(a, d, ctx);
      await registrar(d.ac, a.arquivo, r);
      resultados.push({ arquivo: a.arquivo, ac: d.ac, ok: true, texto: r.texto, avisos: r.avisos });
    } catch (e) { resultados.push({ arquivo: a.arquivo, ac: d.ac, ok: false, erro: e?.message || String(e), avisos: [] }); }
  }
  if (mont.length) {
    opcoes.progresso?.('Gravando Montadores…');
    const nomes = mont.map(({ a }) => a.arquivo).join(' | ');
    try {
      const r = await gravarMontadores(mont, ctx);
      if (r.cancelado) resultados.push({ arquivo: nomes, ac: 'montadores', ok: false, cancelado: true, erro: 'Importação cancelada: nenhum dado dos Montadores foi alterado.', avisos: [] });
      else { await registrar('montadores', r.log.arquivo, r); resultados.push({ arquivo: nomes, ac: 'montadores', ok: true, texto: r.texto, avisos: r.avisos }); }
    } catch (e) { resultados.push({ arquivo: nomes, ac: 'montadores', ok: false, erro: `${e?.message || e} Nenhum dado dos Montadores foi alterado neste lote.`, avisos: [] }); }
  }
  return { lote, resultados };
}
