// Central de Importação (só admin) — Fase 1: tela de análise. Solta-se todos os arquivos do dia; o Hub diz o que é
// cada um e para quais acompanhamentos vai. NADA é gravado: a importação continua nas abas de cada acompanhamento.
import { E, fi, nomeMes } from './views.js?v=20261130-4';
import { analisarLote, ACOMPANHAMENTOS, UNIDADES } from './central.js?v=20261130-4';

const fdBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
function periodo(d) {
  if (d.dias.length === 1) return fdBR(d.dias[0]);
  if (d.dias.length > 1) return `${fdBR(d.dias[0]).slice(0, 5)} a ${fdBR(d.dias.at(-1))} · ${d.dias.length} dias`;
  return d.mes ? nomeMes(d.mes) : '–';
}
const unidades = (d) => d.unidades.map((u) => UNIDADES[u] || u).join(', ') || '–';
const avisos = (xs) => xs.length ? `<ul class="cm-av">${xs.map((x) => `<li>${E(x)}</li>`).join('')}</ul>` : '';

function linhasArquivo(a) {
  const ign = Object.entries(a.ignorados || {});
  const rodape = [
    ...(a.avisos.length ? [avisos(a.avisos)] : []),
    ...(ign.length ? [`<div class="small">Também aceito por (ignorado): ${ign.map(([k, t]) => `${E(ACOMPANHAMENTOS[k]?.nome || k)} <i>(${E(t)})</i>`).join(' · ')}</div>`] : []),
  ].join('');
  const cab = `<td class="t" rowspan="${Math.max(1, a.destinos.length)}"><b>${E(a.arquivo)}</b>${a.nome ? `<div class="small">${E(a.nome)}</div>` : ''}${rodape}</td>`;
  if (a.erro || !a.destinos.length) {
    const st = a.soNaAba ? `<a class="btn sec" href="${E(ACOMPANHAMENTOS[a.soNaAba].link)}">Abrir ${E(ACOMPANHAMENTOS[a.soNaAba].nome)} →</a>` : `<span class="st no">${E(a.erro || 'não reconhecido')}</span>`;
    return `<tr class="cm-l-${a.soNaAba ? 'aba' : 'erro'}">${cab}<td class="t" colspan="6">${st}</td></tr>`;
  }
  return a.destinos.map((d, i) => {
    const ac = ACOMPANHAMENTOS[d.ac];
    const notas = (d.notas || []).length ? `<div class="small cm-nota">${d.notas.map(E).join(' · ')}</div>` : '';
    const st = d.erro ? `<span class="st no">${E(d.erro)}</span>` : `${E(d.detalhe || '')}${avisos(d.avisos)}${notas}`;
    return `<tr class="cm-l-${d.erro ? 'erro' : d.avisos.length ? 'aviso' : 'ok'}">${i === 0 ? cab : ''}<td class="t"><b>${E(ac.nome)}</b><div class="small">${E(d.oque)}</div></td>
<td class="t">${E(unidades(d))}</td><td class="t">${E(periodo(d))}</td><td>${fi(d.linhas)}</td><td class="t">${st}</td><td class="t"><a class="btn sec" href="${E(ac.link)}">Importar →</a></td></tr>`;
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

export async function telaCentral(ctx) {
  const mes = ctx.mesAtual();
  ctx.html(`<p><a href="#/">← Painel principal</a></p><h1>Central de Importação</h1>
<p class="sub">Solte aqui <b>todos</b> os arquivos do dia. O Hub reconhece cada um, lê com os mesmos leitores das abas Importar e mostra para quais acompanhamentos ele vai.</p>
<div class="aviso"><b>Fase 1 — só análise.</b> Nada é gravado nesta tela. Para importar de fato, use por enquanto o botão "Importar →" de cada linha (a aba do acompanhamento).</div>
<div class="modelo-box"><label>Mês de referência <input id="cmMes" type="month" value="${mes}"></label> <span class="small">usado quando o arquivo não traz o mês (abas só com o dia, BI de Retorno); a Montagem Norte/Sul usa o mês do nome do arquivo</span></div>
<div class="drop" id="drop"><p>Arraste os arquivos do dia aqui ou selecione</p><input type="file" id="arqs" multiple accept=".txt,.TXT,.xls,.xlsx,.xlsm"></div><div id="res"></div>`);
  const processar = async (files) => {
    const out = document.getElementById('res'), mesRef = document.getElementById('cmMes').value;
    if (!/^\d{4}-\d{2}$/.test(mesRef)) { out.innerHTML = ctx.erro('Escolha o mês de referência.'); return; }
    if (!globalThis.XLSX) { out.innerHTML = ctx.erro('O leitor de planilhas não carregou. Atualize a página.'); return; }
    out.innerHTML = `<p class="small">Analisando ${files.length} arquivo(s)…</p>`;
    try {
      const as = await analisarLote([...files], { mes: mesRef });
      out.innerHTML = `<h2>Análise</h2>${resumo(as)}<div class="tw scroll"><table class="cm-tab"><thead><tr><th class="t">Arquivo</th><th class="t">Vai para</th><th class="t">Unidade</th><th class="t">Período</th><th>Linhas</th><th class="t">Leitura e avisos</th><th class="t"></th></tr></thead>
<tbody>${as.map(linhasArquivo).join('')}</tbody></table></div><p class="small">Nada foi gravado.</p>`;
    } catch (e) { out.innerHTML = ctx.erro(e); }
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
