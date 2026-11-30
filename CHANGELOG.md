---
title: "HubLogistico — Changelog"
aliases: []
type: project-doc
domain: projects
project: "HubLogistico"
status: in-progress
created: 2026-11-16
updated: 2026-11-16
summary: "Histórico de mudanças de HubLogistico."
tags: []
---
# HubLogistico — Changelog

## [Não lançado]
### 2026-11-30 · Agenda do admin (?v=20261130-3)
- Nova tela #/agenda e card no Painel principal (só admin): rotinas do dia a dia (diária, seg/qua/sex, semanal) e fechamento do mês anterior até o N-ésimo dia útil, com status Em dia / Hoje / Atrasado / CRÍTICO (3 dias úteis; Fill rate 5) / Aguardando (pré-requisito de terceiro não chegou).
- Baixa automática pelo log de importação e pela publicação do mês; baixa manual (Feito hoje, Marcar feito, pré-requisitos, dias sem expediente) em estado/agenda_AAAA-MM, sem coleção nova.
- Montadores passam a registrar a importação no log.
- Cronograma combinado: CRONOGRAMA_Acompanhamentos_v2.csv (pasta Informações Logísticas, fora do repositório). Cobrança do fechamento começa em nov/2026.
### 2026-11-30 · correções rápidas da auditoria (`?v=20261130-2`)
- KM: ajustes de rota reencontram a rota pela parte estável da chave (dia, carga, placa, seção) quando o km ou o motorista mudam na reimportação; os que não casam ficam como "sem rota", com aviso e botão Descartar, e "Salvar ajustes" não os apaga mais.
- KPI e Gestão à vista: abrir a tela calcula o automático só para mostrar; ↻ Atualizar do Hub e Publicar gravam. Publicar sempre recalcula antes. Fonte que falha mantém os números gravados dela e aparece em aviso (antes o erro era engolido e os números sumiam).
- Aba Publicar de KM, 1x1, KPI e Gestão: aviso de publicação desatualizada ou ainda não publicada.
- 1x1: a "Última atualização" passa a contar os ajustes.
- KM: CPK herdado do último mês lançado (com aviso) e mostrado com 2 casas; import de `calc.js` com versão.
- Log de importação: período do KM pelas datas do arquivo e unidade; campo `avisos` gravado em toda importação.
### Adicionado
- Fase KM: resumo por unidade, detalhe diário, tela de parâmetros, importação TXT/XLSX, publicação sem nomes/placas e regras Firestore locais. Código aguarda validação com planilhas reais antes do deploy.
- Exportação de Montagem, PES e KM para cópias XLSM dos modelos oficiais, com rotina compartilhada no navegador; abas Exportar disponíveis para o administrador.
- Plano de implementação KM em `DESIGN/2026-11-16 KM plano.md`.
### Alterado
### Corrigido

## 2026-11-16 (Fase 2: PES Logístico + temas)
- Adicionado: área `#/pes` com placar mensal do PES Logístico por DL. Os 4 indicadores automáticos vêm da Montagem, os 5 são digitados, há metas editáveis e coluna SOLAR, "vs meta" com ▲/▼ e quantidade, e publicação própria. Design e plano em `DESIGN/`; testes em `code/tests_js/pes.test.html` (37 ok).
- Adicionado: seletor de tema no cabeçalho (Automático, Claro, Escuro, Alto contraste), guardado no navegador.
- Regras do Firestore: coleções `pes`, `pes_publicado` e `meta/publicacoes_pes` (publicadas pelo usuário no console).
- Corrigido antes de publicar (revisão final): texto inválido na digitação virava 0 e pontuava; mês sem Reprogramação pontuava 0%.

## 2026-11-16 (site v2)
- Alterado: visual com as cores das planilhas (cabeçalho #C00000, TOTAL amarelo, MÉDIA cinza, formatação condicional de ocupação/reprog/retorno/tendência); cada acompanhamento é uma área com link próprio e abas internas; painel principal só para admin; Importar/Parâmetros/Publicar dentro do acompanhamento; diário em 3 tabelas agrupadas sem rolagem lateral; valores sobre as barras dos gráficos.
- Validado pelo usuário: números do site batem com a planilha da Montagem.

## 2026-11-16 (site)
- Adicionado: site em `docs/` (GitHub Pages) com Firebase Auth e Firestore. Inclui login, papéis (administrador e leitor), importação no navegador, parâmetros, planejamento manual, rascunho e publicação, e gestão de leitores. Cálculos e importadores portados para JavaScript e validados contra o Python.

## 2026-11-16 (fase 1)
- Adicionado: código do Hub em `code/` — leitores `.xlsx`/`.xls` (stdlib), SQLite, importadores da Montagem (venda, retorno, Resumo de Planejamento, planilhas antigas), cálculo dos indicadores da Montagem e da Reprogramação, app local com painel principal, detalhe por DL, parâmetros e planejamento editáveis, importação, exportação estática, testes.
- Validação contra jan–nov/2026: diferenças só onde a planilha tem erro (ver [[12_PROJECTS/Active/HubLogistico/MODULES/MOD_Montagem_de_Cargas|Montagem]] §Problemas).
- Decisão: [[12_PROJECTS/Active/HubLogistico/DECISIONS/ADR-0001 Stack local com Python stdlib e SQLite|ADR-0001]].

## 2026-11-16
- Projeto criado a partir do scaffold.
- Levantamento do zip `Informações Logisticas.zip` (1.733 arquivos, 11 acompanhamentos, 2019–2026): estrutura de abas, fórmulas, links externos, macros VBA e formatos de entrada.
- Documentação: visão geral e glossário, catálogo de indicadores, mapa de dependências, 11 notas de módulo, catálogo de fontes F01–F19, modelo de dados e arquitetura proposta, roadmap em 10 fases.
