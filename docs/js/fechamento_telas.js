// Fechamento do mês.
//   #/fechamento/AAAA-MM (admin): lista dos acompanhamentos com prazo, o que precisa chegar antes, a conferência e
//     os botões Fechar (publica a versão final e trava o mês) e Reabrir.
//   #/fechamentos (leitores e admin): grade mês × acompanhamento com o selo FECHADO; cada selo abre o mês publicado.
//   Trava nas telas: com o mês fechado, as telas do admin daquele acompanhamento e mês mostram a faixa "FECHADO" e
//   ficam só para leitura (as gravações também recusam: dados_fechamento.garantirAberto).
import { E, nomeMes, seletorMes, mesesAdmin, confirmarNaTela } from './views.js?v=20261209-2';
import * as F from './fechamento.js?v=20261209-2';
import { FECHAMENTO, fechamentoPorId, acompDaRota, ultimosMeses, mesDoFechamento } from './fechamento.js?v=20261209-2';
import { lerFechamentos, lerHistoricosFechamento, marcarFechado, reabrirMes, refecharMes, esquecerFechamentos } from './dados_fechamento.js?v=20261209-2';

const dataBR = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const curto = (m) => { const n = nomeMes(m); return n.slice(0, 3).toUpperCase() + '/' + m.slice(2, 4); };

// ---------------------------------------------------------------- telas puras
// Histórico do mês (fechou/reabriu, com o motivo), do mais novo ao mais antigo.
function historicoHTML(evs = []) {
  if (!evs?.length) return '';
  const li = (h) => `<li>${dataBR(h.em)} · ${h.acao === 'reabriu' ? 'reaberto' : 'fechado'}${h.fonte === 'planilha' ? ' com a planilha' : ''}${h.por ? ` · ${E(h.por)}` : ''}${h.motivo ? ` · <i>${E(h.motivo)}</i>` : ''}</li>`;
  return `<details class="pd-mais"><summary>histórico (${evs.length})</summary><ul class="small">${evs.map(li).join('')}</ul></details>`;
}

// linhas: [{a (FECHAMENTO), fechado: {em, por} | null, prazo: texto, pre: [{texto, feito}], conf: [texto] | null, confErro,
//   depAbertas: [nomes], desatualizado: [{nome, motivo}], historico: [eventos]}]; proximo = bloco do mês seguinte (HTML).
export function paginaFechamentoAdmin(mes, linhas, { seletor = '', proximo = '' } = {}) {
  const feitos = linhas.filter((l) => l.fechado).length;
  const lin = (l) => {
    const pre = l.pre?.length ? l.pre.map((p) => `<div class="small">${p.feito ? '✓' : '○'} ${E(p.texto)}</div>`).join('') : '<span class="small">–</span>';
    const conf = l.confErro ? `<span class="small">${E(l.confErro)}</span>` : l.conf == null ? '<span class="small">abra para conferir</span>'
      : l.conf.length ? l.conf.map((t) => `<div class="small"><span class="st no">!</span> ${t}</div>`).join('') : '<span class="st ok">sem pendências</span>';
    const dep = !l.fechado && l.depAbertas?.length ? `<div class="small"><span class="st no">!</span> fechar antes: ${l.depAbertas.map(E).join(', ')}</div>` : '';
    const velho = l.fechado && l.desatualizado?.length
      ? `<div class="small"><span class="st no">!</span> desatualizado: ${l.desatualizado.map((d) => `${E(d.nome)} ${d.motivo === 'aberto' ? 'reaberto' : 'fechado de novo'} depois`).join(', ')}</div>` : '';
    const sit = (l.fechado ? `<span class="fech-selo">FECHADO</span><div class="small">${dataBR(l.fechado.em)}${l.fechado.por ? ` · ${E(l.fechado.por)}` : ''}${l.fechado.fonte === 'planilha' ? ' · com a planilha' : ''}</div>`
      : `<span class="small">aberto${l.a.soTrava ? ' · fechar só trava (não há versão do mês para publicar)' : ''}</span>`) + velho + historicoHTML(l.historico);
    const acoes = l.fechado
      ? `<button class="btn sec fech-reabrir" type="button" data-id="${l.a.id}">Reabrir</button>${velho && !l.a.soTrava && l.fechado.fonte !== 'planilha' ? ` <button class="btn fech-refechar" type="button" data-id="${l.a.id}">Fechar de novo</button>` : ''}`
      : `<button class="btn fech-fechar" type="button" data-id="${l.a.id}">Fechar</button>`;
    return `<tr class="${l.fechado ? 'fech-ok' : ''}"><td class="t"><a href="${l.a.admin(mes)}">${E(l.a.nome)}</a>${l.a.anual ? '<div class="small">anual: publica o ano; fechar trava as colunas do mês</div>' : ''}</td>
<td class="t small">${E(l.prazo || '–')}</td><td class="t">${pre}</td><td class="t">${conf}${dep}</td><td class="t">${sit}</td><td class="t">${acoes}<div class="small fech-msg" data-id="${l.a.id}"></div></td></tr>`;
  };
  return `<h1>Fechamento do mês</h1><p class="sub">${seletor}</p>
<p class="sub">${feitos} de ${linhas.length} acompanhamento(s) fechados em ${E(nomeMes(mes))}. <a href="#/fechamentos">Ver a grade de fechamentos →</a></p>
<p class="small"><b>Fechar</b> publica a versão final do mês (a mesma do ⚙ Publicar) e trava o mês: a importação, a edição e a publicação de ${E(nomeMes(mes))} ficam bloqueadas naquele acompanhamento até você <b>Reabrir</b>. Os leitores veem o selo FECHADO. Feche na ordem da lista: o 1x1 usa o KM; Perdas, Retorno e PES usam a Montagem; o KPI e a Gestão à vista usam os outros. Se um deles for reaberto ou fechado de novo depois, os que dependem dele aparecem como "desatualizado" e ganham o botão <b>Fechar de novo</b>. Reabrir pede o motivo, que fica no histórico.</p>
<div class="tw scroll"><table class="fech-tab"><thead><tr><th class="t">Acompanhamento</th><th class="t">Prazo</th><th class="t">Antes de fechar (Agenda)</th><th class="t">Conferência</th><th class="t">Situação</th><th class="t"></th></tr></thead><tbody>${linhas.map(lin).join('')}</tbody></table></div>
${proximo}${blocoPlanilhaKM()}${blocoVarios(mes)}`;
}

// ---------------------------------------------------------------- meses fechados antes do Hub: KM com a planilha
const blocoPlanilhaKM = () => `<section class="bloco" id="fechPlanilha"><div class="faixa">Meses fechados antes do Hub · KM com a planilha oficial</div><div class="corpo">
<p class="small">Para os meses que já foram fechados nas planilhas: selecione as "KM Planejado x Realizado - &lt;Mês&gt;.xlsm" (pode ser várias de uma vez). O Hub lê a aba "Analise por dia" e mostra a comparação com o cálculo dele. Ao confirmar, publica os números da planilha (planejado, realizado e CPK de cada dia) e fecha o mês, com a marca "com a planilha".</p>
<p><input type="file" id="arqPlanilhaKM" accept=".xlsm,.xlsx" multiple></p><div id="prevPlanilhaKM"></div></div></section>`;

const fk = (x) => (x == null ? '–' : Math.round(x).toLocaleString('pt-BR'));
const fsin = (x) => (x == null ? '–' : `${x > 0 ? '+' : ''}${Math.round(x).toLocaleString('pt-BR')}`);
const UN_KM = { NORTE: 'CB Norte', SUL: 'CB Sul', CBAR: 'Barreiras', CCRT: 'Juazeiro' };
// lidos: [{mes, arquivo, placar, difs, fechado, erro}]
export function previaPlanilhaKM(lidos) {
  const lin = (x, i) => x.erro ? `<tr><td class="t">${E(x.arquivo)}</td><td class="t" colspan="6"><span class="st no">${E(x.erro)}</span></td></tr>`
    : `<tr><td class="t"><label class="chk"><input type="checkbox" class="sel-plan" data-i="${i}" ${x.fechado ? 'disabled' : 'checked'}> ${E(nomeMes(x.mes))}</label><div class="small">${E(x.arquivo)}</div></td>
${Object.keys(UN_KM).map((u) => { const p = x.placar[u], d = x.difs?.[u];
    return `<td>${p ? `${fk(p.totais.planejado)} / ${fk(p.totais.realizado)}<div class="small">CPK ${p.totais.cpk == null ? '–' : p.totais.cpk.toFixed(2).replace('.', ',')}${d && (d.planejado || d.realizado) ? ` · Hub ${fsin(d.planejado)} / ${fsin(d.realizado)}` : d ? ' · Hub igual' : ''}</div>` : '–'}</td>`; }).join('')}
<td class="t">${x.fechado ? '<span class="fech-selo">já fechado</span>' : '<span class="small">será fechado</span>'}</td></tr>`;
  const n = lidos.filter((x) => !x.erro && !x.fechado).length;
  return `<div class="tw"><table class="fech-tab"><thead><tr><th class="t">Mês</th>${Object.values(UN_KM).map((u) => `<th>${u}<div class="small">planejado / realizado</div></th>`).join('')}<th class="t"></th></tr></thead><tbody>${lidos.map(lin).join('')}</tbody></table></div>
<p class="small">"Hub +x / −y" = quanto o cálculo do Hub difere da planilha (planejado / realizado, em km). Vale o número da planilha.</p>
<p><button class="btn" id="fecharPlanilhaKM" type="button" ${n ? '' : 'disabled'}>Fechar ${n} mês(es) com a planilha</button> <span id="msgPlanilhaKM" class="small"></span></p>`;
}

async function ligarPlanilhaKM(ctx, mesTela, fechadosKM, recarregar) {
  const inp = document.getElementById('arqPlanilhaKM'), box = document.getElementById('prevPlanilhaKM');
  if (!inp) return;
  inp.onchange = async () => {
    box.innerHTML = '<p class="small">Lendo as planilhas e calculando o Hub de cada mês…</p>';
    const [{ lerPlanilhaFechamentoKM, placarDaPlanilhaKM, difsPlanilhaHubKM }, { mesDoNomeKM }, D] = await Promise.all([
      import('./km_planilha.js?v=20261209-2'), import('./importar.js?v=20261209-2'), import('./dados.js?v=20261209-2')]);
    const lidos = [];
    for (const f of [...inp.files]) {
      try {
        const m = mesDoNomeKM(f.name, mesTela);
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', sheets: ['Analise por dia'] });
        const placar = placarDaPlanilhaKM(lerPlanilhaFechamentoKM(wb, m));
        const hub = await D.calcularKMAoVivo(m).catch(() => null);
        lidos.push({ mes: m, arquivo: f.name, placar, difs: hub ? difsPlanilhaHubKM(placar, hub) : null, fechado: !!fechadosKM[m] });
      } catch (e) { lidos.push({ arquivo: f.name, erro: e.message }); }
    }
    lidos.sort((a, b) => String(a.mes || '').localeCompare(String(b.mes || '')));
    box.innerHTML = previaPlanilhaKM(lidos);
    const b = document.getElementById('fecharPlanilhaKM'), msg = document.getElementById('msgPlanilhaKM');
    if (!b) return;
    b.onclick = async () => {
      const sel = [...box.querySelectorAll('input.sel-plan:checked')].map((i) => lidos[Number(i.dataset.i)]);
      if (!sel.length) { msg.textContent = 'Marque ao menos um mês.'; return; }
      if (!await confirmarNaTela(b, `Fechar o KM de ${sel.map((x) => nomeMes(x.mes)).join(', ')} com a planilha?\n\nPublica os números da planilha para os leitores e trava esses meses (importar, editar e publicar só depois de reabrir).`)) return;
      b.disabled = true;
      try {
        for (const [k, x] of sel.entries()) {
          msg.textContent = `fechando ${nomeMes(x.mes)} (${k + 1} de ${sel.length})…`;
          await D.publicarKMPlanilha(x.mes, x.placar, x.arquivo);
          await marcarFechado('km', x.mes, { fonte: 'planilha', arquivo: x.arquivo, ...(x.difs ? { difs: x.difs } : {}) });
        }
        await recarregar();
      } catch (e) { msg.innerHTML = `<span class="st no">${E(e.message)}</span>`; b.disabled = false; }
    };
  };
}

// fechados = {id: {mes: {em, por}}}; meses: do mais recente ao mais antigo.
export function paginaFechamentosLeitor(fechados, meses, { admin = false } = {}) {
  const cel = (a, m) => { const f = fechados[a.id]?.[m];
    return f ? `<td><a class="fech-selo" href="${a.rota(m)}" title="Fechado em ${dataBR(f.em)}">✔ ${dataBR(f.em).slice(0, 5)}</a></td>` : '<td class="small">–</td>'; };
  return `<h1>Fechamentos</h1><p class="sub">Meses fechados de cada acompanhamento. O selo abre o mês como foi fechado (a versão publicada).${admin ? ' <a href="#/fechamento">⚙ Fazer o fechamento →</a>' : ''}</p>
<div class="tw scroll"><table class="fech-grade"><thead><tr><th class="t">Acompanhamento</th>${meses.map((m) => `<th>${curto(m)}</th>`).join('')}</tr></thead>
<tbody>${FECHAMENTO.filter((a) => admin || !a.soAdmin).map((a) => `<tr><td class="t">${E(a.nome)}</td>${meses.map((m) => cel(a, m)).join('')}</tr>`).join('')}</tbody></table></div>`;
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
  // REPROG abre por dia (AAAA-MM-DD): o mês é o do dia.
  const mes = p.find((x) => /^\d{4}-\d{2}$/.test(x)) || p.find((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))?.slice(0, 7);
  const ano = !mes ? p.find((x) => /^\d{4}$/.test(x)) : null;
  const sub = p[1] || '';
  const ancora = raiz.querySelector('.abas');
  const faixa = (h) => { const d = document.createElement('div'); d.id = 'travaFech'; d.className = 'aviso fech-faixa'; d.innerHTML = h; (ancora ? ancora.after(d) : raiz.prepend(d)); return d; };
  if (mes && fechados[mes] && sub !== 'exportar') {
    const f = fechados[mes];
    const d = faixa(`🔒 <b>${E(nomeMes(mes))} FECHADO</b> em ${dataBR(f.em)}${f.por ? ` por ${E(f.por)}` : ''}. A importação, a edição e a publicação deste mês estão travadas. <button class="btn sec" type="button" id="reabrirFech">Reabrir</button>`);
    for (const el of raiz.querySelectorAll('input, select, textarea, button')) if (!el.matches(LIBERADOS)) { el.disabled = true; el.classList.add('travado'); }
    d.querySelector('#reabrirFech').onclick = async () => {
      const motivo = await pedirMotivo(d, a, mes);
      if (motivo == null) return;
      await reabrirMes(a.id, mes, motivo); rotear();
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
  montagem: async (m) => (await import('./dados.js?v=20261209-2')).publicar(m),
  km: async (m) => (await import('./dados.js?v=20261209-2')).publicarKM(m),
  transportes: async (m) => (await import('./dados_transportes.js?v=20261209-2')).publicarTX(m),
  fillrate: async (m) => (await import('./dados_fillrate.js?v=20261209-2')).publicarFR(m),
  perdas: async (m) => (await import('./dados_perdas.js?v=20261209-2')).publicarPerdas(m),
  retorno: async (m) => (await import('./dados_retorno.js?v=20261209-2')).publicarRetorno(m),
  pes: async (m) => (await import('./dados.js?v=20261209-2')).publicarPES(m),
  kpi: async (m) => (await import('./dados_kpi.js?v=20261209-2')).publicarKPI(m),
  gestao: async (m) => (await import('./dados_gestao.js?v=20261209-2')).publicarGV(m.slice(0, 4)),
};

// Conferência antes de fechar: o que falta ou precisa de decisão, por unidade. Devolve textos curtos (HTML escapado) ou
// null (sem conferência automática: abrir o acompanhamento). eUtil(iso) = dia útil (feriados e folgas da Agenda).
async function conferir(id, mes, eUtil) {
  const ontem = new Date(Date.now() - 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const uteis = F.diasUteisAte(mes, ontem, eUtil), out = [];
  const junta = (nome, it) => { if (it.length) out.push(`${E(nome)}: ${it.map(E).join('; ')}`); };
  if (id === 'montagem') {
    const D = await import('./dados.js?v=20261209-2');
    for (const [c, u] of Object.entries(D.UNIDADES)) junta(u.nome, F.pendenciasMontagem((await D.calcularAoVivo(c, mes)).resultado, uteis));
    return out;
  }
  if (id === 'km') {
    const r = await (await import('./dados.js?v=20261209-2')).calcularKMAoVivo(mes);
    for (const u of Object.values(r.unidades)) junta(u.nome, F.pendenciasKM(u, mes, uteis));
    return out;
  }
  if (id === 'transportes') {
    const r = await (await import('./dados_transportes.js?v=20261209-2')).calcularTXAoVivo(mes);
    for (const d of Object.values(r.unidades)) {
      const t = d.totais || {}, it = [];
      if (t.pendentes) it.push(`${t.pendentes} sem ajudantes/cubagem`);
      if (t.ajConflito || t.kmADefinir) it.push(`${(t.ajConflito || 0) + (t.kmADefinir || 0)} mescla(s) a decidir`);
      if (d.semCadastro?.length) it.push(`${d.semCadastro.length} motorista(s) sem nome completo`);
      junta(d.nome, it);
    }
    return out;
  }
  if (id === 'fillrate') {
    const r = await (await import('./dados_fillrate.js?v=20261209-2')).calcularFRAoVivo(mes);
    for (const d of Object.values(r.unidades)) out.push(...F.pendenciaUltimoDia(d.nome, d.ultimoDia?.data || null, uteis).map(E));
    return out;
  }
  if (id === 'perdas') {
    const r = await (await import('./dados_perdas.js?v=20261209-2')).calcularPerdasAoVivo(mes);
    for (const d of Object.values(r.dls)) {
      out.push(...F.pendenciaUltimoDia(d.nome, d.ultimoDia, uteis).map(E));
      const it = [];
      if (d.semCadastro?.length) it.push(`${d.semCadastro.length} material(is) sem cadastro`);
      if (d.temDados && !d.totais?.volume) it.push('sem volume');
      if (d.temDados && !d.totais?.faturamento) it.push('sem faturamento');
      junta(d.nome, it);
    }
    return out;
  }
  if (id === 'retorno') {
    const r = await (await import('./dados_retorno.js?v=20261209-2')).calcularRetornoAoVivo(mes);
    for (const d of Object.values(r.unidades)) junta(d.nome, !d.temDados ? ['sem dados importados'] : d.totais?.volume ? [] : ['sem volume']);
    return out;
  }
  if (id === 'reprog') {
    const [{ diasPublicadosRP }, { REVENDAS_RP }] = await Promise.all([import('./dados_reprog.js?v=20261209-2'), import('./reprog.js?v=20261209-2')]);
    const pub = await diasPublicadosRP();
    for (const [u, nome] of Object.entries(REVENDAS_RP)) out.push(...F.pendenciaDiasSemDados(nome, (pub[u] || []).filter((d) => d.startsWith(mes)), uteis, 'sem publicação').map(E));
    return out;
  }
  if (id === 'montadores') {
    const [{ lerDiasGravadosMontadores }, { BASES_MONTADORES }] = await Promise.all([import('./dados_montadores.js?v=20261209-2'), import('./montadores.js?v=20261209-2')]);
    const dias = await lerDiasGravadosMontadores(mes);
    for (const [nome, b] of Object.entries(BASES_MONTADORES)) out.push(...F.pendenciaDiasSemDados(nome, Object.keys(dias).filter((d) => dias[d].includes(b)), uteis, 'sem lista').map(E));
    return out;
  }
  return null;
}

// Reabrir pede o motivo (vai para o histórico). Devolve o texto ou null (cancelado).
export function pedirMotivo(ancora, a, mes) {
  document.querySelectorAll('.confirma-tela').forEach((x) => x.remove());
  return new Promise((ok) => {
    const box = document.createElement('div');
    box.className = 'aviso confirma-tela';
    box.innerHTML = `<div class="confirma-txt">Reabrir ${E(a.nome)} de ${E(nomeMes(mes))}? A importação, a edição e a publicação voltam a valer. Os leitores continuam vendo o que foi publicado até você fechar de novo.</div>
<p><label>Motivo <input type="text" class="fech-motivo" maxlength="300" placeholder="ex.: abastecimento lançado depois"></label></p>
<p><button class="btn" type="button" data-r="1" disabled>Reabrir</button> <button class="btn sec" type="button" data-r="0">Cancelar</button></p>`;
    (ancora.closest('td') || ancora).after(box);
    const inp = box.querySelector('.fech-motivo'), sim = box.querySelector('[data-r="1"]');
    inp.oninput = () => { sim.disabled = inp.value.trim().length < 3; };
    inp.focus();
    box.querySelectorAll('button').forEach((b) => { b.onclick = () => { box.remove(); ok(b.dataset.r === '1' ? inp.value.trim() : null); }; });
  });
}

// ---------------------------------------------------------------- passagem para o mês seguinte
const fmtPar = (k, v) => (/meta_reprog/.test(k) ? `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 4 }));
// itens: [{centro, nome, valores: [{k, rotulo, valor}]}] = parâmetros do mês fechado que faltam no seguinte.
export function blocoProximoMes(mes, itens) {
  const prox = F.mesSeguinte(mes), com = itens.filter((x) => x.valores.length);
  const corpo = com.length
    ? `<p class="small">Estes parâmetros da Montagem valem de um mês para o outro e ainda não estão em ${E(nomeMes(prox))}. Os do mês (dias úteis, metas de volume e faturamento, ano anterior) você lança em ⚙ Parâmetros.</p>
<ul>${com.map((x) => `<li>${E(x.nome)}: ${x.valores.map((v) => `${E(v.rotulo)} ${fmtPar(v.k, v.valor)}`).join(', ')}</li>`).join('')}</ul>
<p><button class="btn" type="button" id="levarProximo">Levar para ${E(nomeMes(prox))}</button> <span class="small" id="msgProximo"></span></p>`
    : `<p class="small">Nada a levar: ${E(nomeMes(prox))} já tem a tarifa e a meta de reprogramação${itens.length ? '' : ' (ou o mês fechado não tem)'}. O CPK do KM passa sozinho (aparece como "herdado" até você lançar o do mês).</p>`;
  return `<section class="bloco" id="fechProximo"><div class="faixa">Mês seguinte · ${E(nomeMes(prox))}</div><div class="corpo">${corpo}</div></section>`;
}

async function itensProximoMes(mes) {
  const D = await import('./dados.js?v=20261209-2'), prox = F.mesSeguinte(mes);
  return Promise.all(Object.entries(D.UNIDADES).map(async ([c, u]) => {
    const [de, para] = await Promise.all([D.lerParametros(c, mes), D.lerParametros(c, prox)]);
    return { centro: c, nome: u.nome, valores: F.herdaveis('montagem', de.valores, para.valores).map((v) => ({ ...v, rotulo: D.PARAMETROS[v.k]?.[0] || v.k })) };
  }));
}

async function telaFechamentoAdmin(ctx, mes) {
  ctx.html('<p class="small">Montando o fechamento…</p>');
  const [fechados, historicos, ag] = await Promise.all([lerFechamentos(), lerHistoricosFechamento({ maxIdade: 5000 }),
    import('./dados_agenda.js?v=20261209-2').then((m) => m.lerAgenda()).catch(() => null)]);
  const A = await import('./agenda.js?v=20261209-2'), folgas = new Set(ag?.folgas || []), eUtil = (d) => A.diaUtil(d, folgas);
  const doAg = Object.fromEntries((ag && ag.mesFech === mes ? ag.fechamento : []).map((x) => [x.rotina.id, x]));
  const confs = await Promise.all(FECHAMENTO.map((a) => (fechados[a.id]?.[mes] ? Promise.resolve(null) : conferir(a.id, mes, eUtil).catch((e) => ({ erro: e.message })))));
  const linhas = FECHAMENTO.map((a, i) => {
    const x = doAg[a.agenda], c = confs[i];
    return { a, fechado: fechados[a.id]?.[mes] || null, prazo: x ? (x.status === 'ok' ? `prazo ${x.prazo.slice(8, 10)}/${x.prazo.slice(5, 7)}` : x.texto) : '',
      pre: x?.pre || [], conf: c?.erro ? null : c, confErro: c?.erro ? `não deu para conferir: ${c.erro}` : null,
      depAbertas: F.dependenciasAbertas(a.id, mes, fechados).map((d) => fechamentoPorId[d].nome),
      desatualizado: F.desatualizadoPor(a.id, mes, fechados), historico: F.historicoDoMes(historicos[a.id], mes) };
  });
  const proximo = blocoProximoMes(mes, await itensProximoMes(mes).catch(() => []));
  const meses = mesesAdmin(mes).filter((m) => m <= mesDoFechamento(hojeIso()) || m === mes);
  ctx.html(paginaFechamentoAdmin(mes, linhas, { seletor: seletorMes([...new Set([mes, ...meses])].sort().reverse(), mes), proximo }));
  ctx.ligarTopo((m) => `#/fechamento/${m}`);
  const recarregar = () => telaFechamentoAdmin(ctx, mes);
  ligarPlanilhaKM(ctx, mes, fechados.km || {}, recarregar);
  ligarVarios(mes, fechados, recarregar);
  ligarProximo(mes, recarregar);
  const msg = (id, h) => { const el = document.querySelector(`.fech-msg[data-id="${id}"]`); if (el) el.innerHTML = h; };
  const linhaDe = (id) => linhas.find((l) => l.a.id === id);
  for (const b of document.querySelectorAll('.fech-fechar')) b.onclick = async () => {
    const a = fechamentoPorId[b.dataset.id], l = linhaDe(a.id);
    const avisos = [
      l.depAbertas.length ? `Ainda abertos e usados aqui: ${l.depAbertas.join(', ')}. Se mudarem depois, este fica desatualizado.` : '',
      l.conf?.length ? `A conferência tem ${l.conf.length} ponto(s) em aberto.` : '',
    ].filter(Boolean).join('\n');
    const acao = a.soTrava ? 'Trava o mês (não há versão do mês para publicar)' : `Publica a versão final${a.anual ? ` (o ano ${mes.slice(0, 4)} inteiro)` : ''} e trava o mês`;
    if (!await confirmarNaTela(b, `Fechar ${a.nome} de ${nomeMes(mes)}?\n\n${acao}: importar, editar e publicar ${nomeMes(mes)} só depois de reabrir.${avisos ? `\n\n${avisos}` : ''}`, { sim: avisos ? 'Fechar mesmo assim' : 'Fechar' })) return;
    b.disabled = true; msg(a.id, a.soTrava ? 'travando…' : 'publicando…');
    try { if (PUBLICAR[a.id]) await PUBLICAR[a.id](mes); await marcarFechado(a.id, mes); await recarregar(); }
    catch (e) { msg(a.id, `<span class="st no">${E(e.message)}</span>`); b.disabled = false; }
  };
  for (const b of document.querySelectorAll('.fech-reabrir')) b.onclick = async () => {
    const a = fechamentoPorId[b.dataset.id], motivo = await pedirMotivo(b, a, mes);
    if (motivo == null) return;
    try { await reabrirMes(a.id, mes, motivo); await recarregar(); } catch (e) { msg(a.id, `<span class="st no">${E(e.message)}</span>`); }
  };
  for (const b of document.querySelectorAll('.fech-refechar')) b.onclick = async () => {
    const a = fechamentoPorId[b.dataset.id], l = linhaDe(a.id);
    const motivo = `atualizar com ${l.desatualizado.map((d) => d.nome).join(', ')}`;
    if (!await confirmarNaTela(b, `Fechar ${a.nome} de ${nomeMes(mes)} de novo?\n\nReabre, publica com os números de agora e fecha. Fica no histórico: "${motivo}".`)) return;
    b.disabled = true; msg(a.id, 'publicando…');
    try { await refecharMes(a.id, mes, motivo, PUBLICAR[a.id]); await recarregar(); }
    catch (e) { msg(a.id, `<span class="st no">${E(e.message)}</span>`); b.disabled = false; }
  };
}

function ligarProximo(mes, recarregar) {
  const b = document.getElementById('levarProximo'), msg = document.getElementById('msgProximo');
  if (!b) return;
  b.onclick = async () => {
    const prox = F.mesSeguinte(mes);
    if (!await confirmarNaTela(b, `Gravar esses parâmetros em ${nomeMes(prox)}? Só preenche o que está vazio; o que você lançar depois vale por cima.`)) return;
    b.disabled = true; msg.textContent = 'gravando…';
    try {
      const D = await import('./dados.js?v=20261209-2');
      for (const x of await itensProximoMes(mes)) if (x.valores.length) await D.gravarParametros(x.centro, prox, Object.fromEntries(x.valores.map((v) => [v.k, v.valor])), 'mês anterior');
      await recarregar();
    } catch (e) { msg.innerHTML = `<span class="st no">${E(e.message)}</span>`; b.disabled = false; }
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

// ---------------------------------------------------------------- fechar vários meses de uma vez (o mesmo "Fechar", mês a mês)
const blocoVarios = (mes) => `<section class="bloco" id="fechVarios"><div class="faixa">Fechar vários meses de uma vez</div><div class="corpo">
<p class="small">O mesmo <b>Fechar</b> da tabela, para vários meses: publica a versão do Hub de cada mês marcado e trava o mês. Use nos acompanhamentos em que o Hub já bate com a planilha.</p>
<p><label>Acompanhamento <select id="variosAc">${FECHAMENTO.filter((a) => !a.anual).map((a) => `<option value="${a.id}">${E(a.nome)}</option>`).join('')}</select></label></p>
<div id="variosMeses" class="fech-meses"></div>
<p><button class="btn" id="variosFechar" type="button" disabled>Fechar os meses marcados</button> <span id="variosMsg" class="small"></span></p></div></section>`;

function ligarVarios(mes, fechados, recarregar) {
  const sel = document.getElementById('variosAc'), box = document.getElementById('variosMeses'), b = document.getElementById('variosFechar'), msg = document.getElementById('variosMsg');
  if (!sel) return;
  const meses = ultimosMeses(mes, 12).reverse().filter((m) => m.startsWith(mes.slice(0, 4)) || m >= `${+mes.slice(0, 4) - 1}-12`);
  const desenhar = () => {
    const f = fechados[sel.value] || {};
    box.innerHTML = meses.map((m) => f[m] ? `<label class="chk"><input type="checkbox" disabled checked> ${E(nomeMes(m))} <span class="fech-selo">fechado</span></label>`
      : `<label class="chk"><input type="checkbox" class="var-mes" value="${m}"> ${E(nomeMes(m))}</label>`).join(' ');
    const at = () => { const n = box.querySelectorAll('.var-mes:checked').length; b.disabled = !n; b.textContent = n ? `Fechar ${n} mês(es)` : 'Fechar os meses marcados'; };
    box.querySelectorAll('.var-mes').forEach((i) => { i.onchange = at; }); at();
  };
  sel.onchange = desenhar; desenhar();
  b.onclick = async () => {
    const a = fechamentoPorId[sel.value], ms = [...box.querySelectorAll('.var-mes:checked')].map((i) => i.value);
    if (!await confirmarNaTela(b, `Fechar ${a.nome} de ${ms.map(nomeMes).join(', ')}?\n\nPublica a versão do Hub de cada mês e trava esses meses (importar, editar e publicar só depois de reabrir).`)) return;
    b.disabled = true;
    try {
      for (const [k, m] of ms.entries()) { msg.textContent = `fechando ${nomeMes(m)} (${k + 1} de ${ms.length})…`; if (PUBLICAR[a.id]) await PUBLICAR[a.id](m); await marcarFechado(a.id, m); }
      await recarregar();
    } catch (e) { msg.innerHTML = `<span class="st no">${E(e.message)}</span>`; b.disabled = false; }
  };
}
