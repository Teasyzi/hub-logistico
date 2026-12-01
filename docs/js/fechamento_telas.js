// Fechamento do mês.
//   #/fechamento/AAAA-MM (admin): lista dos acompanhamentos com prazo, o que precisa chegar antes, a conferência e
//     os botões Fechar (publica a versão final e trava o mês) e Reabrir.
//   #/fechamentos (leitores e admin): grade mês × acompanhamento com o selo FECHADO; cada selo abre o mês publicado.
//   Trava nas telas: com o mês fechado, as telas do admin daquele acompanhamento e mês mostram a faixa "FECHADO" e
//   ficam só para leitura (as gravações também recusam: dados_fechamento.garantirAberto).
import { E, nomeMes, seletorMes, mesesAdmin, confirmarNaTela } from './views.js?v=20261201-2';
import { FECHAMENTO, fechamentoPorId, acompDaRota, ultimosMeses, mesDoFechamento } from './fechamento.js?v=20261201-2';
import { lerFechamentos, marcarFechado, reabrirMes, esquecerFechamentos } from './dados_fechamento.js?v=20261201-2';

const dataBR = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const curto = (m) => { const n = nomeMes(m); return n.slice(0, 3).toUpperCase() + '/' + m.slice(2, 4); };

// ---------------------------------------------------------------- telas puras
// linhas: [{a (FECHAMENTO), fechado: {em, por} | null, prazo: texto, pre: [{texto, feito}], conf: [texto] | null, confErro}]
export function paginaFechamentoAdmin(mes, linhas, { seletor = '' } = {}) {
  const feitos = linhas.filter((l) => l.fechado).length;
  const lin = (l) => {
    const pre = l.pre?.length ? l.pre.map((p) => `<div class="small">${p.feito ? '✓' : '○'} ${E(p.texto)}</div>`).join('') : '<span class="small">–</span>';
    const conf = l.confErro ? `<span class="small">${E(l.confErro)}</span>` : l.conf == null ? '<span class="small">abra para conferir</span>'
      : l.conf.length ? l.conf.map((t) => `<div class="small"><span class="st no">!</span> ${t}</div>`).join('') : '<span class="st ok">sem pendências</span>';
    const sit = l.fechado ? `<span class="fech-selo">FECHADO</span><div class="small">${dataBR(l.fechado.em)}${l.fechado.por ? ` · ${E(l.fechado.por)}` : ''}</div>` : '<span class="small">aberto</span>';
    const acoes = l.fechado
      ? `<button class="btn sec fech-reabrir" type="button" data-id="${l.a.id}">Reabrir</button>`
      : `<button class="btn fech-fechar" type="button" data-id="${l.a.id}">Fechar</button>`;
    return `<tr class="${l.fechado ? 'fech-ok' : ''}"><td class="t"><a href="${l.a.admin(mes)}">${E(l.a.nome)}</a>${l.a.anual ? '<div class="small">anual: publica o ano; fechar trava as colunas do mês</div>' : ''}</td>
<td class="t small">${E(l.prazo || '–')}</td><td class="t">${pre}</td><td class="t">${conf}</td><td class="t">${sit}</td><td class="t">${acoes}<div class="small fech-msg" data-id="${l.a.id}"></div></td></tr>`;
  };
  return `<h1>Fechamento do mês</h1><p class="sub">${seletor}</p>
<p class="sub">${feitos} de ${linhas.length} acompanhamento(s) fechados em ${E(nomeMes(mes))}. <a href="#/fechamentos">Ver a grade de fechamentos →</a></p>
<p class="small"><b>Fechar</b> publica a versão final do mês (a mesma do ⚙ Publicar) e trava o mês: a importação, a edição e a publicação de ${E(nomeMes(mes))} ficam bloqueadas naquele acompanhamento até você <b>Reabrir</b>. Os leitores veem o selo FECHADO. Feche na ordem da lista: o KPI e a Gestão à vista usam os outros.</p>
<div class="tw"><table class="fech-tab"><thead><tr><th class="t">Acompanhamento</th><th class="t">Prazo</th><th class="t">Antes de fechar (Agenda)</th><th class="t">Conferência</th><th class="t">Situação</th><th class="t"></th></tr></thead><tbody>${linhas.map(lin).join('')}</tbody></table></div>`;
}

// fechados = {id: {mes: {em, por}}}; meses: do mais recente ao mais antigo.
export function paginaFechamentosLeitor(fechados, meses, { admin = false } = {}) {
  const cel = (a, m) => { const f = fechados[a.id]?.[m];
    return f ? `<td><a class="fech-selo" href="${a.rota(m)}" title="Fechado em ${dataBR(f.em)}">✔ ${dataBR(f.em).slice(0, 5)}</a></td>` : '<td class="small">–</td>'; };
  return `<h1>Fechamentos</h1><p class="sub">Meses fechados de cada acompanhamento. O selo abre o mês como foi fechado (a versão publicada).${admin ? ' <a href="#/fechamento">⚙ Fazer o fechamento →</a>' : ''}</p>
<div class="tw scroll"><table class="fech-grade"><thead><tr><th class="t">Acompanhamento</th>${meses.map((m) => `<th>${curto(m)}</th>`).join('')}</tr></thead>
<tbody>${FECHAMENTO.map((a) => `<tr><td class="t">${E(a.nome)}</td>${meses.map((m) => cel(a, m)).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------------- trava nas telas dos acompanhamentos
// O que continua clicável num mês fechado: troca de mês/modo, abas, filtros, exportação e a própria faixa.
const LIBERADOS = '#selMes, #selModo, .abas *, .filtros-tx *, .filtros-km *, [id^="exportar"], [id^="baixar"], .ver-mot, .ver-dia, #travaFech *, [data-f]';
// todos: {id: {mes: {em, por}}} já lidos (prévia/teste); sem ele, lê do Firestore (cache de 30 s).
export async function aplicarTravaFechamento(raiz, { hash, admin, rotear, todos = null }) {
  if (!admin) return;
  const p = (hash.replace(/^#/, '') || '/').split('/').filter(Boolean), a = acompDaRota(p[0]);
  if (!a) return;
  const fechados = (todos || await lerFechamentos({ maxIdade: 30000 }).catch(() => ({})))[a.id] || {};
  if (raiz.querySelector('#travaFech') || (!todos && location.hash !== hash)) return;
  const mes = p.find((x) => /^\d{4}-\d{2}$/.test(x)), ano = !mes ? p.find((x) => /^\d{4}$/.test(x)) : null;
  const sub = p[1] || '';
  const ancora = raiz.querySelector('.abas');
  const faixa = (h) => { const d = document.createElement('div'); d.id = 'travaFech'; d.className = 'aviso fech-faixa'; d.innerHTML = h; (ancora ? ancora.after(d) : raiz.prepend(d)); return d; };
  if (mes && fechados[mes] && sub !== 'exportar') {
    const f = fechados[mes];
    const d = faixa(`🔒 <b>${E(nomeMes(mes))} FECHADO</b> em ${dataBR(f.em)}${f.por ? ` por ${E(f.por)}` : ''}. A importação, a edição e a publicação deste mês estão travadas. <button class="btn sec" type="button" id="reabrirFech">Reabrir</button>`);
    for (const el of raiz.querySelectorAll('input, select, textarea, button')) if (!el.matches(LIBERADOS)) { el.disabled = true; el.classList.add('travado'); }
    d.querySelector('#reabrirFech').onclick = async () => {
      if (!await confirmarNaTela(d, `Reabrir ${a.nome} de ${nomeMes(mes)}? A importação, a edição e a publicação voltam a valer. Os leitores continuam vendo o que foi publicado até você publicar de novo.`)) return;
      await reabrirMes(a.id, mes); rotear();
    };
    return;
  }
  // Ano (Gestão à vista) ou tela sem mês (Importar): só avisa quais meses estão fechados; a gravação recusa sozinha.
  const lista = Object.keys(fechados).filter((m) => (ano ? m.startsWith(ano) : true)).sort().reverse().slice(0, 6);
  if (lista.length && (ano || sub === 'importar' || !mes)) faixa(`🔒 Meses fechados${ano ? ` em ${ano}` : ''}: ${lista.map((m) => E(nomeMes(m))).join(', ')}. Importar ou editar dados desses meses é recusado até reabrir em <a href="#/fechamento">⚙ Fechamento</a>.`);
}

// ---------------------------------------------------------------- telas com Firestore
// Publicação de cada acompanhamento (carregada só na hora de fechar).
const PUBLICAR = {
  montagem: async (m) => (await import('./dados.js?v=20261201-2')).publicar(m),
  km: async (m) => (await import('./dados.js?v=20261201-2')).publicarKM(m),
  transportes: async (m) => (await import('./dados_transportes.js?v=20261201-2')).publicarTX(m),
  fillrate: async (m) => (await import('./dados_fillrate.js?v=20261201-2')).publicarFR(m),
  perdas: async (m) => (await import('./dados_perdas.js?v=20261201-2')).publicarPerdas(m),
  retorno: async (m) => (await import('./dados_retorno.js?v=20261201-2')).publicarRetorno(m),
  pes: async (m) => (await import('./dados.js?v=20261201-2')).publicarPES(m),
  kpi: async (m) => (await import('./dados_kpi.js?v=20261201-2')).publicarKPI(m),
  gestao: async (m) => (await import('./dados_gestao.js?v=20261201-2')).publicarGV(m.slice(0, 4)),
};

// Conferência rápida do KM e do 1x1 (o resto: abrir o acompanhamento). Devolve textos curtos ou [].
async function conferir(id, mes) {
  if (id === 'km') {
    const r = await (await import('./dados.js?v=20261201-2')).calcularKMAoVivo(mes), out = [];
    for (const u of Object.values(r.unidades)) {
      const v = u.revisao || {}, it = [];
      if (v.kmADefinir) it.push(`${v.kmADefinir} mescla(s) com km a definir`);
      if (v.ajustesOrfaos?.length) it.push(`${v.ajustesOrfaos.length} ajuste(s) sem rota`);
      if (v.semCadastro?.length) it.push(`${v.semCadastro.length} motorista(s) sem cadastro`);
      if (v.freteirosPendentes) it.push(`${v.freteirosPendentes} rota(s) de FRETEIRO`);
      if (u.temDados && u.totais?.cpk == null) it.push('sem CPK');
      if (u.totais?.cpkHerdadoDe) it.push(`CPK herdado de ${nomeMes(u.totais.cpkHerdadoDe)}`);
      if (it.length) out.push(`${E(u.nome)}: ${it.join(', ')}`);
    }
    return out;
  }
  if (id === 'transportes') {
    const r = await (await import('./dados_transportes.js?v=20261201-2')).calcularTXAoVivo(mes), out = [];
    for (const d of Object.values(r.unidades)) {
      const t = d.totais || {}, it = [];
      if (t.pendentes) it.push(`${t.pendentes} sem ajudantes/cubagem`);
      if (t.ajConflito || t.kmADefinir) it.push(`${(t.ajConflito || 0) + (t.kmADefinir || 0)} mescla(s) a decidir`);
      if (d.semCadastro?.length) it.push(`${d.semCadastro.length} motorista(s) sem nome completo`);
      if (it.length) out.push(`${E(d.nome)}: ${it.join(', ')}`);
    }
    return out;
  }
  return null;
}

async function telaFechamentoAdmin(ctx, mes) {
  ctx.html('<p class="small">Montando o fechamento…</p>');
  const [fechados, ag] = await Promise.all([lerFechamentos(), import('./dados_agenda.js?v=20261201-2').then((m) => m.lerAgenda()).catch(() => null)]);
  const doAg = Object.fromEntries((ag && ag.mesFech === mes ? ag.fechamento : []).map((x) => [x.rotina.id, x]));
  const confs = await Promise.all(FECHAMENTO.map((a) => (fechados[a.id]?.[mes] ? Promise.resolve(null) : conferir(a.id, mes).catch((e) => ({ erro: e.message })))));
  const linhas = FECHAMENTO.map((a, i) => {
    const x = doAg[a.agenda], c = confs[i];
    return { a, fechado: fechados[a.id]?.[mes] || null, prazo: x ? (x.status === 'ok' ? `prazo ${x.prazo.slice(8, 10)}/${x.prazo.slice(5, 7)}` : x.texto) : '',
      pre: x?.pre || [], conf: c?.erro ? null : c, confErro: c?.erro ? `não deu para conferir: ${c.erro}` : null };
  });
  const meses = mesesAdmin(mes).filter((m) => m <= mesDoFechamento(hojeIso()) || m === mes);
  ctx.html(paginaFechamentoAdmin(mes, linhas, { seletor: seletorMes([...new Set([mes, ...meses])].sort().reverse(), mes) }));
  ctx.ligarTopo((m) => `#/fechamento/${m}`);
  const msg = (id, h) => { const el = document.querySelector(`.fech-msg[data-id="${id}"]`); if (el) el.innerHTML = h; };
  for (const b of document.querySelectorAll('.fech-fechar')) b.onclick = async () => {
    const a = fechamentoPorId[b.dataset.id];
    if (!await confirmarNaTela(b, `Fechar ${a.nome} de ${nomeMes(mes)}?\n\nPublica a versão final${a.anual ? ` (o ano ${mes.slice(0, 4)} inteiro)` : ''} e trava o mês: importar, editar e publicar ${nomeMes(mes)} só depois de reabrir.`)) return;
    b.disabled = true; msg(a.id, 'publicando…');
    try { await PUBLICAR[a.id](mes); await marcarFechado(a.id, mes); await telaFechamentoAdmin(ctx, mes); }
    catch (e) { msg(a.id, `<span class="st no">${E(e.message)}</span>`); b.disabled = false; }
  };
  for (const b of document.querySelectorAll('.fech-reabrir')) b.onclick = async () => {
    const a = fechamentoPorId[b.dataset.id];
    if (!await confirmarNaTela(b, `Reabrir ${a.nome} de ${nomeMes(mes)}? A importação, a edição e a publicação voltam a valer. Os leitores continuam vendo o que foi publicado até você publicar de novo.`)) return;
    try { await reabrirMes(a.id, mes); await telaFechamentoAdmin(ctx, mes); } catch (e) { msg(a.id, `<span class="st no">${E(e.message)}</span>`); }
  };
}

async function telaFechamentosLeitor(ctx) {
  ctx.html('<p class="small">Carregando…</p>');
  esquecerFechamentos();
  const fechados = await lerFechamentos();
  const todos = Object.values(fechados).flatMap((f) => Object.keys(f));
  const ate = [mesDoFechamento(hojeIso()), ...todos].sort().at(-1);
  ctx.html(paginaFechamentosLeitor(fechados, ultimosMeses(ate, 12), { admin: ctx.adminNaTela() }));
}

export async function rotearFechamento(p, ctx) {
  if (p[0] === 'fechamentos') return telaFechamentosLeitor(ctx);
  if (!ctx.adminNaTela()) return ctx.html('<p>Área restrita ao administrador.</p>');
  return telaFechamentoAdmin(ctx, ctx.mesP(p[1]) || mesDoFechamento(hojeIso()));
}
