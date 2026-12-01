// Agenda do admin: rotinas, prazos e status (cálculo puro, sem Firestore).
// Cada rotina tem uma frequência (diária, dias fixos da semana, mensal) e, se for o caso, um fechamento mensal
// até o N-ésimo dia útil do mês seguinte. O status sai das evidências: dias com importação no Hub, publicação do
// mês ou marcação manual ("feito"). Cronograma combinado em 30/11/2026 (CRONOGRAMA_Acompanhamentos_v2.csv).

// Datas sempre como texto AAAA-MM-DD no fuso do navegador.
export const isoLocal = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const somaDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay(); // 0 = domingo
export const mesDe = (iso) => iso.slice(0, 7);
export const mesAnteriorAg = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
export const mesSeguinteAg = (mes) => { const [a, m] = mes.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`; };

// Feriados nacionais. Carnaval, Corpus Christi e feriados locais entram como "dias sem expediente" na tela.
export const FERIADOS_NACIONAIS = new Set([
  '2026-01-01', '2026-04-03', '2026-04-21', '2026-05-01', '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
  '2027-01-01', '2027-03-26', '2027-04-21', '2027-05-01', '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25',
]);
export const diaUtil = (iso, folgas = new Set()) => { const w = diaSemana(iso); return w !== 0 && w !== 6 && !FERIADOS_NACIONAIS.has(iso) && !folgas.has(iso); };
// N-ésimo dia útil do mês (1 = primeiro).
export function enesimoDiaUtil(mes, n, folgas) {
  let d = `${mes}-01`, k = 0;
  for (let i = 0; i < 40; i++, d = somaDias(d, 1)) if (diaUtil(d, folgas) && ++k === n) return d;
  return d;
}
// Dias úteis em (de, ate] — de exclusive, ate inclusive.
export function diasUteisEntre(de, ate, folgas) {
  let n = 0;
  for (let d = somaDias(de, 1); d <= ate; d = somaDias(d, 1)) if (diaUtil(d, folgas)) n++;
  return n;
}

// freq: {tipo: 'diaria'} | {tipo: 'semana', dias: [1,3,5]} (1 = segunda) | {tipo: 'mensal'} | {tipo: 'ciclo'}
// hora: até que hora do dia (sem hora = o dia todo). critico: dias úteis de atraso para virar CRÍTICO.
// imp: acompanhamento no log de importação (e tipos aceitos). fech: {du: n, pub: fonte da publicação | null = manual}.
// pre: o que precisa chegar antes do fechamento (marcado à mão).
export const ROTINAS = [
  { id: 'montagem', nome: 'Montagem de Cargas (DLs)', freq: { tipo: 'diaria' }, hora: 10, critico: 3, imp: { ac: 'montagem', tipos: ['venda', 'retorno', 'montagem'] }, link: '#/montagem/importar',
    fech: { du: 5, pub: 'publicado', link: '#/montagem/publicar' }, pre: ['Metas e dias úteis do mês'] },
  { id: 'reprog_dl', nome: 'Reprogramação DLs (Resumo de Planejamento)', freq: { tipo: 'diaria' }, hora: 10, critico: 3, imp: { ac: 'montagem', tipos: ['resumo', 'reprog'] }, link: '#/montagem/importar' },
  { id: 'km', nome: 'KM planejado × realizado', freq: { tipo: 'diaria' }, critico: 3, imp: { ac: 'km' }, link: '#/km/importar',
    fech: { du: 5, pub: 'km_publicado', link: '#/km/publicar' }, pre: ['CPK do mês (Acompanhamento de CPK\'s)'] },
  { id: 'transportes', nome: 'Transportes 1x1', freq: { tipo: 'diaria' }, critico: 3, imp: { ac: 'transportes' }, link: '#/transportes/importar',
    fech: { du: 5, pub: 'transp_publicado', link: '#/transportes/publicar' }, pre: ['Particularidades dos supervisores'] },
  { id: 'montadores', nome: 'Montadores (Easy Pallet)', freq: { tipo: 'diaria' }, critico: 3, imp: { ac: 'montadores' }, link: '#/montadores/importar',
    fech: { du: 5, pub: null, link: '#/montadores/exportar' }, pre: ['Lista de faltas e atestados do RH'] },
  { id: 'cargas', nome: 'Cargas em aberto (DAs)', freq: { tipo: 'diaria' }, hora: 10, critico: 3, imp: { ac: 'cargas' }, link: '#/cargas/importar' },
  { id: 'reprog', nome: 'REPROG (DAs)', freq: { tipo: 'diaria' }, critico: 3, imp: { ac: 'reprog' }, link: '#/reprog/importar' },
  { id: 'fillrate', nome: 'Fill rate / Insuficiência (DAs)', freq: { tipo: 'semana', dias: [5] }, critico: 5, imp: { ac: 'fillrate' }, link: '#/fillrate/importar',
    fech: { du: 5, pub: 'fr_publicado', link: '#/fillrate/publicar' }, pre: ['Cadastro de produtos atualizado'] },
  { id: 'perdas', nome: 'Perdas de Estoque (DLs)', freq: { tipo: 'semana', dias: [1, 3, 5] }, critico: 3, imp: { ac: 'perdas' }, link: '#/perdas/importar',
    fech: { du: 5, pub: 'perdas_publicado', link: '#/perdas/publicar' }, pre: ['Diferenças de inventário'] },
  { id: 'retorno', nome: 'Retorno por motivo', freq: { tipo: 'mensal' }, critico: 3, fech: { du: 5, pub: 'retorno_publicado', link: '#/retorno/publicar' }, pre: ['BI devoluções dos DAs', 'Volume dos DAs'] },
  { id: 'pes', nome: 'PES / PED Logístico', freq: { tipo: 'mensal' }, critico: 3, fech: { du: 5, pub: 'pes_publicado', link: '#/pes/publicar' }, pre: ['Green Mile', 'CSAT', 'Licenças, acidentes e TRIXLOG'] },
  { id: 'kpi', nome: 'KPI Distribuição e Logística', freq: { tipo: 'mensal' }, critico: 3, fech: { du: 7, pub: 'kpi_publicado', link: '#/kpi/publicar' },
    pre: ['Kardex VDER0002', 'TRIXLOG e Green Mile/Cashdrive', 'Dias úteis e volume dos DAs'] },
  { id: 'gestao', nome: 'Gestão à vista (DLs)', freq: { tipo: 'mensal' }, critico: 3, fech: { du: 8, pub: 'gav_publicado', link: '#/gestao/publicar' }, pre: ['Custos (distribuição, manutenção, pneus) e empilhadeiras'] },
  { id: 'descarga', nome: 'Custos de Descarga (DLs)', freq: { tipo: 'mensal' }, critico: 3, fech: { du: 10, pub: null }, pre: ['Recibos de descarrego das bases'] },
  { id: 'agm', nome: 'AGM / Reunião de resultados', freq: { tipo: 'mensal' }, critico: 3, fech: { du: 15, pub: null }, pre: ['KPI do mês publicado'] },
  { id: 'imagens', nome: 'Imagens Frota', freq: { tipo: 'ciclo' }, link: 'https://teasyzi.github.io/imagens-frotaV3/' },
];
export const INICIO_AGENDA = '2026-11';
export const rotinaPorId =Object.fromEntries(ROTINAS.map((r) => [r.id, r]));

export const textoFreq = (r) => r.freq.tipo === 'diaria' ? `Diária${r.hora ? `, até ${r.hora}h` : ''}`
  : r.freq.tipo === 'semana' ? (r.freq.dias.length === 1 ? `Semanal (${NOMES_DIA[r.freq.dias[0]]})` : `${r.freq.dias.map((d) => NOMES_DIA[d]).join('/')}`)
  : r.freq.tipo === 'mensal' ? 'Mensal' : 'Por ciclo';
const NOMES_DIA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

// Dias em que a rotina deve ser feita, de 'de' até 'ate' (inclusive).
export function ocorrencias(r, de, ate, folgas) {
  const out = [];
  if (!['diaria', 'semana'].includes(r.freq.tipo)) return out;
  for (let d = de; d <= ate; d = somaDias(d, 1)) {
    if (!diaUtil(d, folgas)) continue;
    if (r.freq.tipo === 'diaria' || r.freq.dias.includes(diaSemana(d))) out.push(d);
  }
  return out;
}

// Ordem de gravidade para ordenar a tela.
export const ORDEM_STATUS = { critico: 0, atrasado: 1, aguardando: 2, hoje: 3, prazo: 4, ok: 5, livre: 6 };

// Status do dia a dia. evid: Set de dias (AAAA-MM-DD) com envio. agora: Date. Olha até 45 dias para trás.
export function statusPeriodico(r, evid, agora, folgas = new Set()) {
  const hoje = isoLocal(agora), de = somaDias(hoje, -45);
  const ultimo = [...evid].filter((d) => d <= hoje).sort().at(-1) || null;
  const occ = ocorrencias(r, de, hoje, folgas);
  if (!occ.length) return { status: 'livre', ultimo, texto: 'sem envio previsto' };
  // O dia vence na hora combinada (ex.: 10h) ou, sem hora, só quando acaba.
  const passouHora = (d) => d < hoje || (!!r.hora && agora.getHours() >= r.hora);
  // Ocorrência atendida = algum envio depois da ocorrência anterior e até ela (o envio de sábado vale para a segunda).
  const ev = [...evid].sort(), atendida = (i) => ev.some((e) => e > (occ[i - 1] || de) && e <= occ[i]);
  let i = occ.length - 1;
  const hojePrevisto = occ[i] === hoje, hojeFeito = hojePrevisto && atendida(i);
  if (hojePrevisto && !hojeFeito && !passouHora(hoje)) i--; // hoje ainda está no prazo: olha para trás
  else if (hojeFeito) return { status: 'ok', ultimo, texto: `em dia · último envio ${fd(ultimo)}` };
  // Sequência de ocorrências perdidas até a mais recente vencida.
  let primeiraPerdida = null;
  for (; i >= 0 && !atendida(i); i--) primeiraPerdida = occ[i];
  if (!primeiraPerdida) {
    if (hojePrevisto && !hojeFeito) return { status: 'hoje', ultimo, texto: `hoje${r.hora ? ` até ${r.hora}h` : ''}` };
    const prox = ocorrencias(r, somaDias(hoje, 1), somaDias(hoje, 14), folgas)[0];
    return { status: 'ok', ultimo, texto: `em dia · último envio ${ultimo ? fd(ultimo) : '–'}${prox ? ` · próximo ${fd(prox)}` : ''}` };
  }
  // Dias úteis desde a primeira ocorrência perdida; hoje só conta depois de vencer.
  const atraso = diasUteisEntre(somaDias(primeiraPerdida, -1), hoje, folgas) - (diaUtil(hoje, folgas) && !passouHora(hoje) ? 1 : 0);
  const n = Math.max(1, atraso), lim = r.critico || 3, base = `${n} dia${n > 1 ? 's' : ''} út${n > 1 ? 'eis' : 'il'} sem envio`;
  return { status: n >= lim ? 'critico' : 'atrasado', ultimo, atraso: n, desde: primeiraPerdida,
    texto: `${n >= lim ? 'CRÍTICO' : 'Atrasado'} – ${base}${ultimo ? ` · último ${fd(ultimo)}` : ''}` };
}

// Fechamento do mês 'mes' (prazo no N-ésimo dia útil do mês seguinte). feitoEm: Date|null (publicação depois do fim
// do mês ou marcação manual). prePendentes: lista do que ainda não chegou.
export function statusFechamento(r, mes, feitoEm, agora, folgas = new Set(), prePendentes = []) {
  const hoje = isoLocal(agora), prazo = enesimoDiaUtil(mesSeguinteAg(mes), r.fech.du, folgas);
  if (feitoEm) return { status: 'ok', prazo, texto: `feito em ${fd(isoLocal(feitoEm))}` };
  if (hoje < prazo) { const n = diasUteisEntre(hoje, prazo, folgas); return { status: 'prazo', prazo, texto: `prazo ${fd(prazo)} (${n} dia${n > 1 ? 's' : ''} út${n > 1 ? 'eis' : 'il'})` }; }
  if (hoje === prazo) return { status: 'hoje', prazo, texto: `vence hoje (${fd(prazo)})` };
  const n = diasUteisEntre(prazo, hoje, folgas);
  const atraso = `${n} dia${n > 1 ? 's' : ''} út${n > 1 ? 'eis' : 'il'} após o prazo ${fd(prazo)}`;
  if (prePendentes.length) return { status: 'aguardando', prazo, atraso: n, texto: `Aguardando ${prePendentes.join(', ')} – ${atraso}` };
  return { status: n >= (r.critico || 3) ? 'critico' : 'atrasado', prazo, atraso: n, texto: `${n >= (r.critico || 3) ? 'CRÍTICO' : 'Atrasado'} – ${atraso}` };
}

const fd = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '–';

// Chaves das marcações manuais (estado/agenda_{AAAA-MM}.marcas).
export const chaveFeito = (id, dia) => `${id}|${dia}`;
export const chaveFech = (id, mes) => `${id}|fech|${mes}`;
export const chavePre = (id, i, mes) => `${id}|pre|${i}|${mes}`;
export const chaveFolga = (dia) => `folga|${dia}`;

// Monta a agenda inteira. ev = {imports: [{ac, tipo, dia}], pubs: {fonte: {mes: Date}}, marcas: {chave: {...}}}.
export function montarAgenda(ev, agora = new Date()) {
  const folgas = new Set(Object.keys(ev.marcas || {}).filter((k) => k.startsWith('folga|')).map((k) => k.slice(6)));
  // Fechamento cobrado = o do mês anterior; a agenda começa em nov/2026 (outubro foi fechado nas planilhas).
  const hoje = isoLocal(agora), anterior = mesAnteriorAg(mesDe(hoje)), mesFech = anterior < INICIO_AGENDA ? INICIO_AGENDA : anterior;
  const diaADia = [], fechamento = [];
  for (const r of ROTINAS) {
    if (r.imp) {
      const evid = new Set(ev.imports.filter((x) => x.ac === r.imp.ac && (!r.imp.tipos || r.imp.tipos.includes(x.tipo))).map((x) => x.dia));
      for (const k of Object.keys(ev.marcas || {})) if (k.startsWith(`${r.id}|`) && /^\d{4}-\d{2}-\d{2}$/.test(k.slice(r.id.length + 1))) evid.add(k.slice(r.id.length + 1));
      diaADia.push({ rotina: r, ...statusPeriodico(r, evid, agora, folgas) });
    } else if (r.freq.tipo === 'ciclo') diaADia.push({ rotina: r, status: 'livre', texto: 'por ciclo, sem cobrança automática' });
    if (r.fech) {
      const manual = ev.marcas?.[chaveFech(r.id, mesFech)];
      const pub = r.fech.pub ? ev.pubs?.[r.fech.pub]?.[mesFech] || null : null;
      // Mês fechado no ⚙ Fechamento (publicado e travado) também é fechamento feito.
      const fechado = ev.fechados?.[r.id]?.[mesFech];
      const feitoEm = (fechado?.em ? new Date(fechado.em) : null) || pub || (manual?.em ? new Date(manual.em) : null);
      const pre = (r.pre || []).map((t, i) => ({ texto: t, feito: !!ev.marcas?.[chavePre(r.id, i, mesFech)], chave: chavePre(r.id, i, mesFech) }));
      fechamento.push({ rotina: r, mes: mesFech, pre, manual: !!manual, pub: !!pub, ...statusFechamento(r, mesFech, feitoEm, agora, folgas, pre.filter((p) => !p.feito).map((p) => p.texto)) });
    }
  }
  const ordena = (a, b) => ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status] || (b.atraso || 0) - (a.atraso || 0);
  diaADia.sort(ordena); fechamento.sort(ordena);
  const todos = [...diaADia, ...fechamento];
  const conta = (s) => todos.filter((x) => x.status === s).length;
  const manualHoje = ROTINAS.filter((r) => ev.marcas?.[chaveFeito(r.id, hoje)]).map((r) => r.id);
  return { hoje, mesFech, folgas: [...folgas].sort(), diaADia, fechamento, manualHoje,
    resumo: { critico: conta('critico'), atrasado: conta('atrasado'), aguardando: conta('aguardando'), hoje: conta('hoje') } };
}
