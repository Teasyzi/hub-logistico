---
title: "Revisão dos módulos já implementados no Hub"
type: audit
project: "HubLogistico"
status: review
created: 2026-11-23
---
# Revisão dos módulos já implementados (23/11/2026)

O que foi conferido:
- as amostras de `Relatorios fonte` (23/11) contra os importadores;
- o código de `docs/js/` (commit `535d221`);
- as pendências do `TASKS.md`.

**O que não foi feito:** os números não foram recalculados pelo Hub. Esta máquina não tem Python, então `python -B hub.py importar` não roda aqui, e a importação pelo site exige login de admin. A conferência numérica (seção 6) fica como próximo passo.

## 1. Montagem de Cargas e Reprogramação DL's (`#/montagem`)
| Item | Resultado |
|---|---|
| Layout VOLUMES DE VENDAS / ZSD0092 | ✅ igual. `detectar()` reconhece pelas colunas `Taxa Ocupação` + `Cxs Unitaria`, então o nome do arquivo não importa |
| Layout VOLUMES DE RETORNOS / ZSD0090 | ✅ igual. Reconhecido por `Motivo Nome` |
| Resumo de Planejamento CBAR_V5 / CCRT | ✅ **corrigido em 23/11** (bug confirmado com as amostras reais). Ver abaixo |
| Pendência: coluna E da Reprog Barreiras nov (1,99% → 1,74%) | continua aberta (planilha oficial) |
| Pendência: fator de cubo 1,6 × 1,66 (KPI) | continua aberta |

> [!bug] (CORRIGIDO 23/11) O Resumo de Planejamento importado pela Montagem era lido como "rotas do KM"
> Em `docs/js/importar.js`, `detectar()` testa `km_resumo` **antes** de `resumo`:
> - `km_resumo` = aba `Resumo Geral` com "Carga" na coluna B a partir da linha 9 e `C8` preenchido;
> - na amostra de 23/11, `B10 = "Carga"` e `C8 = HOJE()+2`, então a condição é verdadeira.
>
> A tela de importação da Montagem (`app.js`, ~l. 190–210) só trata `venda`, `retorno`, `resumo`, `montagem` e `reprog`. O arquivo é marcado como "✓ km_resumo" e registrado na importação, mas **o planejamento do dia não é gravado**.
>
> - A regra entrou no commit `03bbc3a` (17/11), junto com o KM.
> - O importador Python (`code/hub/importar.py`) não é afetado.
> - **Como confirmar:** importar um Resumo de Planejamento em `#/montagem/importar` e ver se a coluna "Tipo" mostra `km_resumo`.
> - **Correção sugerida:** detectar pela tela que chamou, passando `opcoes.acompanhamento`, ou na Montagem tratar `km_resumo` como `resumo`, já que o arquivo é o mesmo.

Observação: o `MOD_Montagem_de_Cargas.md` diz `C8 = HOJE()+1`, mas a amostra de 23/11 tem `C8 = HOJE()+2` (planejamento de sábado para segunda?). Vale confirmar se o Hub valida a data do planejamento.

## 2. PES Logístico (`#/pes`)
| Item | Resultado |
|---|---|
| Indicadores automáticos (retorno e reprog) | dependem da Montagem, com layout ✅. Herdam o item ⚠️ acima se o planejamento não for gravado |
| Digitação nov/26 | pendente (`TASKS.md`) |
| Escala CSAT (1–5 × 0–10) e definição de "% retorno cliente" | pendentes com a Solar |
| Macro `Atualiza_Bases` da planilha oficial | ainda lê nomes fixos da pasta Montagem. Só some quando o PES oficial for exportado pelo Hub |

## 3. Montadores (`#/montadores`, só admin)
| Item | Resultado |
|---|---|
| Layout `listas-trabalhadas` | ✅ colunas iguais |
| **Nome do arquivo** | ⚠️ `lerListaDiaria` exige exatamente `AAAA-MM-DD-listas-trabalhadas.xlsx`. Três das quatro amostras (`(1)`, `(2)`, `(3)`, criadas pelo navegador ao baixar arquivos de mesmo nome) **são recusadas** com "o nome precisa começar pela data…". Hoje o usuário precisa renomear e importar uma base por vez, escolhendo a base manualmente |
| Base | não vem no arquivo. A tela pede a base, um lote por vez |
| Armazenamento | IndexedDB local, sem Firebase: os dados não aparecem em outro computador nem para outro usuário |

Sugestões:
1. Aceitar o sufixo ` (n)` no nome.
2. Sugerir a base pelos logins do cadastro, por exemplo prefixo `dl_` = DL, ou o login já cadastrado numa base.
3. Publicar os totais por base/dia no Firebase, sem nomes, como já é feito no KM e na Montagem.

## 4. KM (`#/km`, em validação)
| Item | Resultado |
|---|---|
| Listagem de abastecimentos (TXT, Windows-1252) | ✅ cabeçalho igual. As 4 `N. local atual` da amostra (MATRIZ, FILIAL I, II, III) batem com `UNIDADES_KM` |
| Rotas DLs (Resumo Geral) | ✅ layout igual (B:L) |
| Rotas Norte/Sul (`MONTAGEM DAS CARGAS`) | sem amostra nova. Os campos são lidos **por posição** (`r[8]` / `r[13]`), o que é frágil se a operação mudar o arquivo |
| Validação contra out/nov | pendente (`TASKS.md`) |
| Gráfico diário previsto no `KM design.md` | não implementado (`paginaKMResumo` só tem tabelas) |

## 5. Código e visual (vale para todas as páginas)
| # | Achado | Onde | Ação |
|---|---|---|---|
| C1 | Imports do mesmo módulo com e sem `?v=` (`dados.js?v=20261117-7` em `app.js` × `dados.js` em `views.js`; `calc.js?v=…` × `calc.js` em `km.js`; `modelos.js?v=…` em `app.js` × `modelos.js` em `montadores.js`). O navegador carrega **duas instâncias** do módulo, o que duplica o estado e desperdiça cache | `app.js`, `views.js`, `km.js`, `dados.js`, `montadores.js` | uma única versão (constante `VERSAO` no `index.html` ou sem `?v=` em todos) |
| C2 | `abasMontagem`/`abasPES`/`abasKM`/`abasMontadores` e os `topo*` são cópias quase iguais | `views.js`, `app.js` | um componente `abas(modulo, itens)` |
| C3 | Nomes de unidade em 5 grafias: "BARREIRAS — LOG I", "Barreiras", "DL Barreiras", "BARREIRAS", "LOG I - BARREIRAS" | `views.js`, `km.js`, `dados.js`, `montadores.js` | um mapa único em `dados.js` (ver `DESIGN/PADRAO_VISUAL.md`) |
| C4 | Cor por unidade repetida: NORTE e CBAR = `cor 1`, SUL e CCRT = `cor 2`. Num gráfico com as 4 unidades não dá para distinguir | `km.js`, `dados.js` | cor fixa por unidade |
| C5 | Estilos inline: 9 em `views.js`, 7 em `app.js`, 1 em `index.html`, além do `cssText` do botão "ver como visitante" | — | classes utilitárias no `hub.css` |
| C6 | Cores fixas no CSS: `th.grp{color:#fff}` e a sombra `#0000000d` | `hub.css` | tokens (`--brand-ink`, `--shadow`) |
| C7 | Bloco de tokens do tema escuro duplicado (auto e `[data-theme=dark]`), e `--head-sub` só no claro | `hub.css` | definir uma vez e reaproveitar |
| C8 | Dois padrões de status: pill `.st.ok` e célula `.c-ok` | `views.js` | manter os dois com papéis claros: `.st` para rótulo, `.c-*` para célula de tabela. Documentado no padrão |
| C9 | Setas: Montagem usa ▲/▼ pelo sinal da tendência vs meta; PES usa ▲/▼ pela posição vs meta. Nos dois, verde = lado bom (`t-up`) | `views.js` | ✅ consistente na cor. Documentar a regra única "direção = acima/abaixo da meta; cor = bom/ruim" |
| C10 | `.montadores-planilha` definida e não usada | `hub.css` | remover |

## 6. Próximo passo: conferência numérica
Num computador com Python e com o `hub.ini` configurado:
1. Copiar as amostras de `Relatorios fonte` para a pasta de entrada.
2. Rodar `python -B hub.py importar`.
3. Comparar o resumo de nov/26 (até 23/11) com:
   - `11 - Montagem de Cargas - CB Logística.xlsm` (`RESUMO`);
   - `Reprogramação DL's - 11 Novembro.xlsx`;
   - `11 - PES - Resultados logisticos - Novembro.xlsm`.
4. No site, como admin:
   - importar as 4 listas do Easy Pallet de 19/11 e comparar com `Acompanhamento de Montadores - Novembro'26.xlsx` (abas `DA`/`DL`, data 19/11);
   - importar a Listagem e os Resumos no KM e comparar com `KM Planejado x Realizado - Novembro.xlsm` (`Analise por dia`).

## 7. Correções aplicadas
- **2026-11-23 · Resumo de Planejamento na Montagem.**
  - `detectar(wb, contexto)` passou a receber a tela que importa. Com `contexto = 'montagem'`, `Resumo Geral` + `Paradas` → `resumo`. O KM e as chamadas sem contexto mantêm `km_resumo`.
  - A tela da Montagem descarta tipos de outros acompanhamentos, que antes eram registrados como importados.
  - Teste: `code/tests_js/importar.test.html?resumo=<url do .xlsm>`. Passou com os dois Resumos de 23/11: CBAR (data 21/11, 9 cargas) e CCRT (data 21/11, 22 cargas).
- **2026-12-09 · Fechamento do mês completo (pilar 5).**
  - REPROG e Montadores entram no fechamento. Como não há versão do mês para publicar, **fechar só trava** o mês: as gravações por dia do REPROG e as listas dos Montadores daquele mês são recusadas. O estado dos Montadores fica em `mont_meta/fechamento`, porque só o admin vê esse acompanhamento. As regras do Firestore não mudam.
  - **Ordem e dependências** (`fechamento.FECHAMENTO[].depende`):
    - o 1x1 usa o KM;
    - Perdas, Retorno e PES usam a Montagem;
    - o KPI e a Gestão à vista usam os outros.
  - Ao fechar com uma dependência aberta, o Hub avisa ("Fechar mesmo assim"). Se uma dependência for reaberta, ou fechada de novo depois, o acompanhamento que usa os números dela aparece como **desatualizado** e ganha o botão **Fechar de novo**: reabre, publica com os números de agora e fecha.
  - **Reabrir pede o motivo**. O campo `historico` do documento de publicações guarda cada fechou/reabriu com data, quem e motivo; nada se apaga. A tela mostra o histórico do mês em cada acompanhamento.
  - **Conferência antes de fechar** em todos os acompanhamentos, considerando só os dias úteis (feriados e folgas da Agenda):
    - Montagem: dias sem venda ou sem Resumo; tarifa, metas e dias úteis faltando.
    - KM: além da revisão, dias sem planejado ou sem realizado, e listagem tirada antes do fim do mês.
    - Fill rate e Perdas: dados só até um dia antes do último dia útil; materiais sem cadastro; volume e faturamento.
    - Retorno: sem dados ou sem volume.
    - REPROG: dias sem publicação.
    - Montadores: dias sem lista, por base.
  - **Mês seguinte:** a tela mostra a tarifa e a meta de reprogramação da Montagem que ainda faltam no próximo mês, com o botão **Levar para …** (só preenche o que está vazio; a origem fica "mês anterior"). O CPK do KM já passava sozinho.
  - Teste: `code/tests_js/fechamento.test.html` (46).
- **2026-12-09 · Dados que mudam propagam entre os acompanhamentos (pilar 1).**
  - **Versões** (`versoes.js`, `dados_versoes.js`, documento `estado/versoes`, só admin; as regras não mudam):
    - Toda gravação de dados marca a hora da mudança por acompanhamento e mês. Passam por `garantirAberto`: importar, editar, ajustes, parâmetros. Publicar não conta como mudança.
    - Cadastros (motoristas do 1x1, base do KM, produtos do Fill rate e das Perdas, montadores, base do REPROG) marcam "todos os meses".
  - **Aviso na tela:**
    - O admin ouve esse documento com um `onSnapshot` só. Quando outra aba ou outro computador muda um dado que entra na tela aberta (o próprio acompanhamento ou um de que ele depende, no mesmo mês), a tela se redesenha sozinha no mesmo ponto da rolagem.
    - Se houver algo digitado, aparece a faixa "… mudou em outra aba ou computador · Atualizar", para não perder a edição.
    - Central, Agenda, Fechamento e Painel reagem a qualquer mudança.
  - **KPI e Gestão à vista:**
    - O cálculo automático guardado por 1 minuto é descartado a cada mudança.
    - A Gestão recalcula, ao abrir e ao publicar, também os meses antigos em que uma fonte mudou depois do último ↻. Antes, só o mês atual e o anterior.
  - **Não feito, de propósito:** juntar as rotas N/S num documento único e unificar os cadastros de motoristas. Isso exige migrar dados de produção. Hoje as duas leituras já se reconciliam na hora de ler (`rotas_ns.js`), então a fonte efetiva é uma só.
  - Teste: `code/tests_js/versoes.test.html` (19).
- **2026-12-09 · Tabelas longas e edição sem rolar a página (pilar 2).**
  - `views.ajustarTabelas` roda depois de cada tela, via `html()` em app.js. Toda tabela com mais de 14 linhas ganha rolagem própria, com altura de até 72% da tela, cabeçalho (`thead`, inclusive de duas linhas) e totais (`tfoot`) fixos. A primeira coluna também fica fixa quando a tabela é mais larga que a tela. Isso vale para o KM (diário e rotas), a Montagem, o 1x1, os Montadores e o REPROG, sem mexer nos modelos de cada tela. As listas que já tinham rolagem própria ficam como estavam.
  - O parágrafo do botão principal de salvar (`#salvar…`) fica preso no rodapé da tela (`.barra-salvar`), um por bloco. A linha em edição fica destacada (`tr:focus-within`).
  - Redesenhar a mesma tela depois de salvar volta ao mesmo ponto da rolagem, em vez de voltar ao topo.
  - Na impressão, as tabelas voltam ao tamanho inteiro.
  - Teste: `code/tests_js/layout.test.html` (10; `?ver=1` mostra a tela de exemplo).
- **2026-12-09 · Exportação do KM igual à planilha oficial (pilar 4).**
  - Antes, a exportação escrevia números por cima das fórmulas da "Analise por dia". Agora ela faz o que se fazia à mão: preenche as abas de dados (ocultas) e deixa as fórmulas da planilha calcularem.
    - **Consulta:** uma linha por abastecimento que entra no realizado (o 272 fica fora) e uma linha "AJUSTE DO HUB" por ajuste de realizado. A Analise soma pela coluna M (CB NORTE / CB SUL / CB BAHIA / CB JUAZEIRO) e pela data.
    - **Planejado Norte / Sul / Barreiras / Juazeiro:** uma linha por rota, com o km da rota e a ida e volta do Hub (uma por motorista e dia), mais uma linha por ajuste de planejado. As fórmulas da tabela (KM TOTAL etc.) são repetidas em cada linha nova. As tabelas de apoio, ao lado, ficam como estão.
    - **Analise por dia:** só as datas, os dias da semana e o CPK de cada unidade (AZ3:AZ6). Quando o modelo tinha um número digitado por cima da fórmula (no de outubro, N5), a fórmula é reposta e a tela avisa.
  - As abas continuam ocultas, e o Excel recalcula ao abrir.
  - `km.js` passou a entregar, só para o admin (fora do publicado), as linhas que formam o planejado e o realizado de cada dia (`linhasPlanilha`).
  - `xlsm.js` ganhou `preencherTabelaXlsm`, `deslocarFormulaXlsm` e `restaurarFormulasLinhaXlsm`.
  - Conferido no Excel com o modelo oficial de outubro e dados de teste: os 24 valores diários e os totais das 4 unidades bateram, sem célula com erro.
  - Teste: `code/tests_js/km_export.test.html` (13 puros; com `?modelo=/amostras/<modelo>.xlsm`, gera o arquivo e grava em `/amostras/saida/` para abrir no Excel).
  - Os demais acompanhamentos já exportavam no modelo oficial com estilos e fórmulas (memória "exportação igual à planilha") e não mudaram.
- **2026-12-09 · Exportação do KM com todas as colunas da planilha (pilar 4, complemento).**
  - O usuário viu que faltava muita coisa. Comparei com a planilha de outubro preenchida à mão:
    - a Consulta tinha só veículo, placa, data e km;
    - o Planejado de Barreiras e Juazeiro não tinha veículo, crachá, entregas, volume, cubos e cap cubos;
    - o 272 sumia da listagem.
  - **A causa estava na importação:** ela lia essas colunas e descartava.
  - **O que a importação passa a guardar**, só nos dados do admin (`km_dados`):
    - da listagem: tipo, ano, volume, valor, consumo, km anterior, N. local atual, Nome Local Custo, e a placa de todas as unidades;
    - do Resumo Geral (e das abas Planejado da planilha antiga): veículo, crachá, entregas, volume, cubos e cap cubos.
  - **O que a exportação passa a escrever:**
    - na Consulta, a linha inteira da listagem (B:M), na ordem veículo e data;
    - em Barreiras e Juazeiro, as colunas C:K do Resumo;
    - em Norte e Sul, F = o motorista como veio na montagem e Q = o nome do cadastro.
  - **O 272** entra na Consulta com "Nome Local Custo" = "CB NORTE - FORA DO KM" e sem motorista: aparece na listagem, mas nenhuma soma pega.
  - **Dados importados antes desta versão:** essas colunas ficam em branco até reimportar a listagem e os Resumos do mês.
  - Conferido no Excel com a planilha de outubro como modelo: os valores diários batem, inclusive com um abastecimento do 272 de 999 km fora da soma.
  - Testes: `km_export.test.html` (22), `km_listagem.test.html` (34).
- **2026-12-09 · Exportação do KM: aba Planejado Norte "bugada" (e as outras).**
  - Reproduzido com os dados reais de outubro: lidos pela importação do Hub, calculados e exportados com a própria planilha como modelo (`code/tests_js/km_export_real.html`, só local).
  - **Defeitos encontrados:**
    - **Norte/Sul:** a coluna Q (nome completo) ia como valor, com o nome do cadastro, em vez da fórmula PROCV(F; Planilha1). A grafia diferente quebrava a ÁREA e a chave do PLANEJAMENTO (`#N/D`).
    - **Barreiras:** os nomes na tabela de apoio da planilha têm quebra de linha no fim ("NOME⏎"); o Hub grava sem ela, e os PROCV davam `#N/D` (106 células).
    - **Notas:** as 28 notas do mês anterior ficavam nas mesmas células, presas a outras rotas.
    - **TAG:** vazia quando a rota não tinha o nº do veículo.
    - **Ordem das rotas:** ficava a da importação, não a da data.
  - **Correções:**
    - Q fica com a fórmula da planilha.
    - Os textos do modelo perdem espaço e quebra de linha no começo e no fim (`aparTextosXlsm`).
    - As notas das colunas da tabela saem (`removerNotasXlsm`); as das tabelas de apoio ficam.
    - A TAG, quando a rota não tem, vem da listagem (placa → nº do veículo).
    - As rotas saem por data.
  - **Resultado:** com os dados de outubro, a exportação tem os mesmos erros que a planilha original (só os 141 `#N/D` que já existem em Juazeiro), e os totais de Norte, Barreiras e Juazeiro batem. As diferenças que sobram são manuais: STATUS digitado "OK" por cima da fórmula.
  - Teste: `km_export.test.html` (24).
- **2026-12-09 · Exportação do KM: STATUS do Planejado Sul e o fim da Consulta.**
  - **STATUS sem fórmula no Sul:** a fórmula de cada coluna vinha da linha 2 do modelo, e no Sul a O2 está digitada ("OK"). Agora, quando a linha modelo não tem fórmula numa coluna, vale a primeira fórmula da coluna nas linhas seguintes. Sul, Norte e Barreiras ficam com o STATUS em fórmula em todas as linhas; Juazeiro não tem essa fórmula nas linhas de rota nem no original.
  - **Fim da Consulta:** a importação da listagem passa a guardar a linha de total e o quadro do fim, como vêm no arquivo (`listagemFinal` no `km_dados` do mês, a mais recente). O quadro tem Externos/Internos, combustível com consumo, valor por litro e custo por km, médias, veículos abastecidos e parâmetros. A exportação escreve isso logo depois dos abastecimentos.
    - Listagem importada antes desta versão: sai só uma linha de total com fórmulas (soma de volume, valor, km e km anterior; consumo = km/volume). Reimportar a listagem traz o quadro inteiro.
  - Conferido com a planilha de outubro: as 17 linhas finais saem iguais. Só três células que o colar deixou como texto saem como número, com o mesmo valor.
  - Testes: `km_listagem.test.html` (35), `km_export.test.html` (25).
- **2026-12-09 · Exportação do KM: motorista editado no Hub.** Antes, a coluna MOTORISTA (F) do Planejado levava o nome que veio no relatório. Assim, uma rota do Sul que chegou como EXTRA e foi trocada no Hub saía como EXTRA. Agora:
  - F leva o nome editado.
  - Em Norte, Sul e Juazeiro, Q (nome completo) leva o nome do cadastro como valor, só nas rotas editadas. O nome escolhido pode não estar entre os apelidos da Planilha1, e a fórmula PROCV daria #N/D.
  - Nas rotas sem edição, nada muda.
  - Teste: `km_export.test.html` (+2).
