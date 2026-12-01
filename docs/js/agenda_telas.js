// Agenda do admin: tela #/agenda e card no Painel principal (só admin).
import { E, nomeMes } from './views.js?v=20261201-4';
import { textoFreq, chaveFeito, chaveFech, chaveFolga, mesDe } from './agenda.js?v=20261201-4';
import { lerAgenda, marcarAgenda } from './dados_agenda.js?v=20261201-4';

const ROTULO = { critico: 'CRÍTICO', atrasado: 'Atrasado', aguardando: 'Aguardando', hoje: 'Hoje', prazo: 'No prazo', ok: 'Em dia', livre: '–' };
const fdBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const seloAgenda = (x) => `<span class="ag ag-${x.status}">${E(x.texto)}</span>`;
const chips = (r) => `<p class="ag-chips">${[['critico', r.critico], ['atrasado', r.atrasado], ['aguardando', r.aguardando], ['hoje', r.hoje]]
  .map(([s, n]) => `<span class="ag ag-${s}">${ROTULO[s]}: ${n}</span>`).join(' ')}</p>`;

function linhaDia(x, ag) {
  const r = x.rotina, manual = ag.marcasHoje.has(r.id);
  const acao = r.link ? `<a class="btn sec" href="${E(r.link)}"${/^https?:/.test(r.link) ? ' target="_blank" rel="noopener"' : ''}>${r.imp ? 'Importar' : 'Abrir'} →</a>` : '';
  const botao = r.imp ? (manual ? `<button class="btn sec ag-feito" data-chave="${E(chaveFeito(r.id, ag.hoje))}" data-mes="${mesDe(ag.hoje)}" data-desfazer="1" type="button" title="Tira a marcação manual de hoje">Desfazer "feito"</button>`
    : `<button class="btn sec ag-feito" data-chave="${E(chaveFeito(r.id, ag.hoje))}" data-mes="${mesDe(ag.hoje)}" type="button" title="Use quando o envio de hoje foi feito fora do Hub ou não havia arquivo">Feito hoje</button>`) : '';
  return `<tr class="ag-l-${x.status}"><td class="t"><b>${E(r.nome)}</b></td><td class="t">${E(textoFreq(r))}</td><td class="t">${seloAgenda(x)}</td><td class="t">${acao} ${botao}</td></tr>`;
}

function linhaFech(x) {
  const r = x.rotina;
  const pre = x.pre.length ? x.pre.map((p) => `<label class="chk ag-pre"><input type="checkbox" data-chave="${E(p.chave)}" data-mes="${x.mes}" ${p.feito ? 'checked' : ''}> ${E(p.texto)}</label>`).join('<br>') : '<span class="small">–</span>';
  const alvo = r.id === 'gestao' ? x.mes.slice(0, 4) : x.mes; // a Gestão publica o ano
  const link = r.fech.link ? `<a class="btn sec" href="${E(r.fech.link)}/${alvo}">${r.fech.pub ? 'Publicar' : 'Abrir'} →</a>` : '';
  const botao = x.pub ? '' : x.manual ? `<button class="btn sec ag-feito" data-chave="${E(chaveFech(r.id, x.mes))}" data-mes="${x.mes}" data-desfazer="1" type="button">Desfazer "feito"</button>`
    : `<button class="btn sec ag-feito" data-chave="${E(chaveFech(r.id, x.mes))}" data-mes="${x.mes}" type="button" title="${r.fech.pub ? 'Use se o fechamento foi feito fora do Hub' : 'Marque quando enviar'}">Marcar feito</button>`;
  return `<tr class="ag-l-${x.status}"><td class="t"><b>${E(r.nome)}</b>${r.fech.pub ? '<div class="small">baixa automática ao publicar o mês</div>' : '<div class="small">baixa manual</div>'}</td><td class="t">${fdBR(x.prazo)}<div class="small">${r.fech.du}º dia útil</div></td><td class="t">${seloAgenda(x)}</td><td class="t">${pre}</td><td class="t">${link} ${botao}</td></tr>`;
}

export async function telaAgenda(ctx) {
  ctx.html('<p class="small">Montando a agenda…</p>');
  const ag = await lerAgenda();
  ag.marcasHoje = new Set(ag.manualHoje || []);
  const folgas = ag.folgas.length ? ag.folgas.map((d) => `<li>${fdBR(d)} <button class="btn sec ag-feito" type="button" data-chave="${E(chaveFolga(d))}" data-mes="${mesDe(d)}" data-desfazer="1">Remover</button></li>`).join('') : '<li class="small">Nenhum. Os feriados nacionais já são considerados.</li>';
  ctx.html(`<p><a href="#/">← Painel principal</a></p><h1>Agenda do admin</h1>
<p class="sub">Hoje ${fdBR(ag.hoje)} · o que é do dia a dia e o fechamento de ${E(nomeMes(ag.mesFech))}. Vira <b>CRÍTICO</b> com 3 dias úteis de atraso (Fill rate: 5).</p>
${chips(ag.resumo)}<div id="msgAg" class="small"></div>
<section class="bloco"><div class="faixa">Dia a dia</div><div class="corpo"><div class="tw"><table class="ag-tab"><thead><tr><th class="t">Rotina</th><th class="t">Frequência</th><th class="t">Situação</th><th class="t"></th></tr></thead><tbody>${ag.diaADia.map((x) => linhaDia(x, ag)).join('')}</tbody></table></div>
<p class="small">Dá baixa sozinho quando você importa o arquivo no Hub (qualquer importação do dia conta). Envio no sábado vale para a segunda. "Feito hoje" serve para dia sem arquivo ou envio feito fora do Hub.</p></div></section>
<section class="bloco"><div class="faixa">Fechamento de ${E(nomeMes(ag.mesFech))}</div><div class="corpo"><div class="tw"><table class="ag-tab"><thead><tr><th class="t">Rotina</th><th class="t">Prazo</th><th class="t">Situação</th><th class="t">Antes de fechar</th><th class="t"></th></tr></thead><tbody>${ag.fechamento.map(linhaFech).join('')}</tbody></table></div>
<p class="small">Fechamento feito = o mês publicado depois que ele acabou (ou "Marcar feito"). Enquanto algo de "Antes de fechar" não chegou, o atraso aparece como <b>Aguardando</b> e não como CRÍTICO.</p></div></section>
<section class="bloco"><div class="faixa">Dias sem expediente</div><div class="corpo"><p class="small">Carnaval, Corpus Christi, feriados locais, folgas: não contam como dia útil.</p><ul>${folgas}</ul>
<p><input type="date" id="novaFolga"> <button class="btn sec" type="button" id="addFolga">Adicionar</button></p></div></section>`);
  const msg = document.getElementById('msgAg'), recarregar = () => telaAgenda(ctx);
  const marcar = async (chave, mes, ligar) => {
    try { msg.textContent = 'Gravando…'; await marcarAgenda(chave, mes, ligar ? {} : null); await recarregar(); }
    catch (e) { msg.innerHTML = ctx.erro(e); }
  };
  for (const b of document.querySelectorAll('button.ag-feito')) b.onclick = () => { b.disabled = true; marcar(b.dataset.chave, b.dataset.mes, !b.dataset.desfazer); };
  for (const c of document.querySelectorAll('.ag-pre input')) c.onchange = () => { c.disabled = true; marcar(c.dataset.chave, c.dataset.mes, c.checked); };
  document.getElementById('addFolga').onclick = () => { const d = document.getElementById('novaFolga').value; if (d) marcar(chaveFolga(d), mesDe(d), true); };
}

// Card no topo do Painel principal: contadores e as 3 rotinas mais atrasadas.
export async function cardAgenda(el) {
  if (!el) return;
  try {
    const ag = await lerAgenda(), r = ag.resumo;
    const top = [...ag.diaADia, ...ag.fechamento].filter((x) => ['critico', 'atrasado', 'aguardando', 'hoje'].includes(x.status)).slice(0, 3);
    el.innerHTML = `<div class="faixa">Agenda do admin <a class="btn sec" href="#/agenda">Abrir →</a></div><div class="corpo">${chips(r)}
${top.length ? `<ul class="ag-top">${top.map((x) => `<li><b>${E(x.rotina.nome)}</b>${x.prazo ? ` <span class="small">(fechamento)</span>` : ''}: ${seloAgenda(x)}</li>`).join('')}</ul>` : '<p class="small">Tudo em dia.</p>'}</div>`;
  } catch (e) { el.innerHTML = `<div class="faixa">Agenda do admin <a class="btn sec" href="#/agenda">Abrir →</a></div><div class="corpo"><p class="small">Não consegui montar a agenda: ${E(e.message || e)}</p></div>`; }
}

export async function rotearAgenda(p, ctx) {
  if (!ctx.adminNaTela()) { location.replace('#/'); return; }
  return telaAgenda(ctx);
}
