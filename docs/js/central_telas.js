// Central de Importação (só admin). Solta-se todos os arquivos do dia; o Hub diz o que é cada um e para quais
// acompanhamentos vai (análise, nada gravado). Depois o admin confere, desmarca o que não quer e clica em
// "Gravar marcados": cada destino é gravado como na aba Importar dele (central_gravar.js), com um lote no log.
import { E, fi, nomeMes, quadroListagemKM } from './views.js?v=20261209-6';
import { analisarLote, ACOMPANHAMENTOS, UNIDADES } from './central.js?v=20261209-6';
import { gravarLote } from './central_gravar.js?v=20261209-6';
import { importacoesRecentes } from './dados.js?v=20261209-6';
import { lerAgenda } from './dados_agenda.js?v=20261209-6';
import { seloAgenda } from './agenda_telas.js?v=20261209-6';

const fdBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
function periodo(d) {
  if (d.dias.length === 1) return fdBR(d.dias[0]);
  if (d.dias.length > 1) return `${fdBR(d.dias[0]).slice(0, 5)} a ${fdBR(d.dias.at(-1))} · ${d.dias.length} dias`;
  return d.mes ? nomeMes(d.mes) : '–';
}
const unidades = (d) => d.unidades.map((u) => UNIDADES[u] || u).join(', ') || '–';
const avisos = (xs) => xs.length ? `<ul class="cm-av">${xs.map((x) => `<li>${E(x)}</li>`).join('')}</ul>` : '';
// Marcado por padrão: lido sem erro e sem repetir o que outro arquivo do lote já traz (o último gravado valeria).
const marcadoPadrao = (d) => !d.erro && !d.avisos.some((x) => /^repete o que/.test(x));

function linhasArquivo(a, i) {
  const ign = Object.entries(a.ignorados || {});
  const rodape = [
    ...(a.avisos.length ? [avisos(a.avisos)] : []),
    ...(ign.length ? [`<div class="small">Também aceito por (ignorado): ${ign.map(([k, t]) => `${E(ACOMPANHAMENTOS[k]?.nome || k)} <i>(${E(t)})</i>`).join(' · ')}</div>`] : []),
  ].join('');
  const cab = `<td class="t" rowspan="${Math.max(1, a.destinos.length)}"><b>${E(a.arquivo)}</b>${a.nome ? `<div class="small">${E(a.nome)}</div>` : ''}${rodape}</td>`;
  if (a.erro || !a.destinos.length) {
    const st = a.soNaAba ? `<a class="btn sec" href="${E(ACOMPANHAMENTOS[a.soNaAba].link)}" target="_blank" rel="noopener">Abrir ${E(ACOMPANHAMENTOS[a.soNaAba].nome)} ↗</a>` : `<span class="st no">${E(a.erro || 'não reconhecido')}</span>`;
    return `<tr class="cm-l-${a.soNaAba ? 'aba' : 'erro'}"><td></td>${cab}<td class="t" colspan="5">${st}</td></tr>`;
  }
  return a.destinos.map((d, j) => {
    const ac = ACOMPANHAMENTOS[d.ac];
    const notas = (d.notas || []).length ? `<div class="small cm-nota">${d.notas.map(E).join(' · ')}</div>` : '';
    // Listagem de abastecimentos: a conferência completa (por unidade, 272, ignoradas, total do arquivo) fica num "abrir".
    const conf = d.conferencia ? `<details class="pd-mais"><summary>conferência da listagem</summary>${quadroListagemKM(d.conferencia, d.lido?.ignoradas || [])}</details>` : '';
    const st = d.erro ? `<span class="st no">${E(d.erro)}</span>` : `${E(d.detalhe || '')}${avisos(d.avisos)}${notas}${conf}`;
    const chk = d.erro ? '' : `<input type="checkbox" class="cm-chk" data-i="${i}" data-j="${j}" ${marcadoPadrao(d) ? 'checked' : ''} aria-label="Gravar ${E(a.arquivo)} em ${E(ac.nome)}">`;
    return `<tr class="cm-l-${d.erro ? 'erro' : d.avisos.length ? 'aviso' : 'ok'}"><td>${chk}</td>${j === 0 ? cab : ''}<td class="t"><b>${E(ac.nome)}</b><div class="small">${E(d.oque)}</div></td>
<td class="t">${E(unidades(d))}</td><td class="t">${E(periodo(d))}</td><td>${fi(d.linhas)}</td><td class="t">${st}</td></tr>`;
  }).join('');
}

function resumo(as) {
  const dest = as.flatMap((a) => a.destinos), porAc = {};
  for (const d of dest.filter((x) => !x.erro)) porAc[d.ac] = (porAc[d.ac] || 0) + 1;
  const n = (f) => as.filter(f).length;
  return `<p class="ag-chips"><span class="ag ag-ok">Reconhecidos: ${n((a) => a.destinos.length && !a.erro)}</span>
<span class="ag ag-atrasado">Não reconhecidos: ${n((a) => a.erro && !a.soNaAba)}</span> <span class="ag ag-aguardando">Só pela aba do acompanhamento: ${n((a) => a.soNaAba)}</span>
<span class="ag ag-hoje">Destinos com aviso: ${dest.filter((d) => !d.erro && d.avisos.length).length}</span> <span class="ag ag-critico">Destinos com erro: ${dest.filter((d) => d.erro).length}</span></p>
<p class="small">Iria para: ${Object.entries(porAc).map(([k, v]) => `${E(ACOMPANHAMENTOS[k].nome)} (${v})`).join(' · ') || '–'}</p>`;
}

// Checklist do dia: as rotinas diárias/semanais da Agenda (a baixa vem do mesmo log que a Central grava).
async function checklist(el) {
  try {
    const ag = await lerAgenda();
    const itens = ag.diaADia.filter((x) => x.rotina.imp);
    el.innerHTML = `<div class="faixa">Arquivos do dia · ${fdBR(ag.hoje)} <a class="btn sec" href="#/agenda">Agenda →</a></div><div class="corpo"><div class="cm-check">${itens.map((x) => `<div><b>${E(x.rotina.nome)}</b><br>${seloAgenda(x)}</div>`).join('')}</div>
<p class="small">Dá baixa sozinho quando o arquivo é gravado (aqui ou na aba do acompanhamento).</p></div>`;
  } catch (e) { el.innerHTML = `<div class="faixa">Arquivos do dia</div><div class="corpo"><p class="small">Não consegui montar o checklist: ${E(e.message)}</p></div>`; }
}

const quando = (r) => (r.em?.toDate ? r.em.toDate().toLocaleString('pt-BR') : '');
async function logCentral(el, lote = null) {
  try {
    const rs = (await importacoesRecentes(150)).filter((r) => !lote || r.lote === lote).slice(0, lote ? 150 : 60);
    const linhas = rs.map((r) => `<tr><td class="t">${E(quando(r))}</td><td class="t">${E(ACOMPANHAMENTOS[r.acompanhamento]?.nome || r.acompanhamento)}</td><td class="t">${E(r.arquivo)}</td><td class="t">${E(r.tipo)}</td><td>${fi(r.linhas)}</td><td class="t">${E(r.periodo || '')}</td><td class="t">${(r.avisos || []).length ? `<span class="c-mid">${E(r.avisos.join('; '))}</span>` : ''}</td><td class="t">${r.origem === 'central' ? 'Central' : 'aba'}</td><td class="t">${E(r.por || '')}</td></tr>`).join('');
    el.innerHTML = `<div class="faixa">Log de importação${lote ? ' · este lote' : ' · todos os acompanhamentos'} ${lote ? '<button class="btn sec" type="button" id="cmLogTodos">Ver todos</button>' : ''}</div><div class="corpo"><div class="tw scroll"><table class="cm-tab"><thead><tr><th class="t">Quando</th><th class="t">Acompanhamento</th><th class="t">Arquivo</th><th class="t">Tipo</th><th>Linhas</th><th class="t">Período</th><th class="t">Avisos</th><th class="t">Por onde</th><th class="t">Por</th></tr></thead><tbody>${linhas || '<tr><td class="t" colspan="9">Nenhuma importação.</td></tr>'}</tbody></table></div></div>`;
    const b = document.getElementById('cmLogTodos');
    if (b) b.onclick = () => logCentral(el);
  } catch (e) { el.innerHTML = `<div class="faixa">Log de importação</div><div class="corpo"><p class="small">Não consegui ler o log: ${E(e.message)}</p></div>`; }
}

export async function telaCentral(ctx) {
  const mes = ctx.mesAtual();
  ctx.html(`<p><a href="#/">← Painel principal</a></p><h1>Central de Importação</h1>
<p class="sub">Solte aqui <b>todos</b> os arquivos do dia. O Hub reconhece cada um, mostra para quais acompanhamentos ele vai e, depois que você conferir, grava cada destino como a aba Importar daquele acompanhamento faria.</p>
<section class="bloco" id="cmCheck"><div class="faixa">Arquivos do dia</div><div class="corpo"><p class="small">Montando…</p></div></section>
<div class="modelo-box"><label>Mês de referência <input id="cmMes" type="month" value="${mes}"></label> <span class="small">usado quando o arquivo não traz o mês (BI de Retorno, inventário sem "AAAA - MM"); a Montagem Norte/Sul usa o mês do nome do arquivo</span></div>
<div class="drop" id="drop"><p>Arraste os arquivos do dia aqui ou selecione</p><input type="file" id="arqs" multiple accept=".txt,.TXT,.xls,.xlsx,.xlsm"></div><div id="res"></div>
<section class="bloco" id="cmLog"><div class="faixa">Log de importação</div><div class="corpo"><p class="small">Carregando…</p></div></section>`);
  checklist(document.getElementById('cmCheck'));
  logCentral(document.getElementById('cmLog'));
  let as = [];
  const contar = () => { const n = document.querySelectorAll('.cm-chk:checked').length, b = document.getElementById('cmGravar'); if (b) { b.textContent = `Gravar marcados (${n})`; b.disabled = !n; } };
  const processar = async (files) => {
    const out = document.getElementById('res'), mesRef = document.getElementById('cmMes').value;
    if (!/^\d{4}-\d{2}$/.test(mesRef)) { out.innerHTML = ctx.erro('Escolha o mês de referência.'); return; }
    if (!globalThis.XLSX) { out.innerHTML = ctx.erro('O leitor de planilhas não carregou. Atualize a página.'); return; }
    out.innerHTML = `<p class="small">Analisando ${files.length} arquivo(s)…</p>`;
    try {
      as = await analisarLote([...files], { mes: mesRef });
      out.innerHTML = `<h2>Análise</h2>${resumo(as)}
<p class="small">Nada foi gravado ainda. Desmarque o que não quer gravar. Destino que repete o que outro arquivo já traz vem desmarcado.</p>
<div class="tw scroll"><table class="cm-tab"><thead><tr><th><input type="checkbox" id="cmTodos" aria-label="Marcar todos"></th><th class="t">Arquivo</th><th class="t">Vai para</th><th class="t">Unidade</th><th class="t">Período</th><th>Linhas</th><th class="t">Leitura e avisos</th></tr></thead>
<tbody>${as.map(linhasArquivo).join('')}</tbody></table></div>
<p><button class="btn" type="button" id="cmGravar">Gravar marcados</button> <span id="cmMsg" class="small"></span></p><div id="cmResultado"></div>`;
      for (const c of document.querySelectorAll('.cm-chk')) c.onchange = contar;
      const todos = document.getElementById('cmTodos');
      todos.onchange = () => { for (const c of document.querySelectorAll('.cm-chk')) c.checked = todos.checked; contar(); };
      contar();
      document.getElementById('cmGravar').onclick = gravar;
    } catch (e) { out.innerHTML = ctx.erro(e); }
  };
  const gravar = async (ev) => {
    const marcados = [...document.querySelectorAll('.cm-chk:checked')].map((c) => ({ a: as[+c.dataset.i], d: as[+c.dataset.i].destinos[+c.dataset.j] }));
    if (!marcados.length) return;
    const msg = document.getElementById('cmMsg'), res = document.getElementById('cmResultado');
    ev.target.disabled = true;
    for (const c of document.querySelectorAll('.cm-chk, #cmTodos')) c.disabled = true;
    try {
      const { lote, resultados } = await gravarLote(marcados, {
        progresso: (t) => { msg.textContent = t; },
        confirmar: async (t) => window.confirm(t),
      });
      const ok = resultados.filter((r) => r.ok).length;
      msg.innerHTML = `<span class="st ${ok === resultados.length ? 'ok' : 'no'}">${ok} de ${resultados.length} destino(s) gravado(s)</span>`;
      res.innerHTML = `<h2>Resultado da gravação</h2><div class="tw scroll"><table class="cm-tab"><thead><tr><th class="t">Arquivo</th><th class="t">Acompanhamento</th><th class="t">Resultado</th><th class="t"></th></tr></thead><tbody>${resultados.map((r) => {
        const ac = ACOMPANHAMENTOS[r.ac];
        return `<tr class="cm-l-${r.ok ? (r.avisos.length ? 'aviso' : 'ok') : 'erro'}"><td class="t">${E(r.arquivo)}</td><td class="t"><b>${E(ac.nome)}</b></td><td class="t">${r.ok ? `<span class="st ok">✓ ${E(r.texto)}</span>${avisos(r.avisos)}` : `<span class="st no">${E(r.erro)}</span>`}</td><td class="t"><a class="btn sec" href="${E(ac.conferir)}" target="_blank" rel="noopener">Conferir ↗</a></td></tr>`;
      }).join('')}</tbody></table></div><p class="small">Lote ${E(lote)}. Os dados entram como rascunho: confira e publique em cada acompanhamento, como antes.</p>`;
      checklist(document.getElementById('cmCheck'));
      logCentral(document.getElementById('cmLog'), lote);
    } catch (e) { msg.innerHTML = ctx.erro(e); }
  };
  const drop = document.getElementById('drop');
  document.getElementById('arqs').onchange = (e) => processar(e.target.files);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); processar(e.dataTransfer.files); };
}

export async function rotearCentral(p, ctx) {
  if (!ctx.adminNaTela()) return ctx.html('<p>Área restrita ao administrador.</p>');
  return telaCentral(ctx);
}
