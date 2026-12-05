# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).
O projeto segue [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [1.0.0] — 2026-12-05

Primeira versão estável do Verde: finanças pessoais e familiares em pt-BR,
self-hosted, com um único container Docker e SQLite.

### Adicionado

- Lançamentos com contas, cartões, categorias (e subcategorias), tags,
  parcelamento, recorrências e rateio de orçamento.
- Regime de caixa com saldo projetado: saldo do dia, previsto por mês e
  faturas de cartão pelo vencimento.
- Previsão de saldo com marcadores, zoom, tabela mensal e simulador de compra,
  aumento de receita e reajuste.
- Orçamentos como série de ciclos, com versões, exceções e escopos.
- Relatórios por categoria, mês e conta/cartão, por competência, com exportação
  em CSV.
- Importação de planilhas e restauração de backup reaproveitando cadastros.
- Tema claro e escuro, paleta rosa opcional e níveis de decoração.
- Aplicativo instalável (PWA) com tela offline.

### Alterado

- Sistema de cores da paleta rosa: neutros com hierarquia de superfícies,
  escala de marca de 50 a 900, semântica separada da marca e um único idioma
  de bordas e sombras.
- Paleta de categorias em OKLCH, com a mesma luminosidade e croma, e um tom
  empoeirado no lugar das cores saturadas.
- Gráficos com linha na cor da marca, preenchimento em gradiente e margem de
  segurança dessaturada.
- Rótulos de tags em sans caixa-alta; fonte mono só nos valores monetários.

### Corrigido

- `lib/db/finance-scenario.test.ts` dependia do relógio real: ao passar de
  novembro/2026, o cenário envelhecia e falhava. A data agora é presa em
  `2026-11-13`, o mesmo "hoje" para o qual o cenário foi escrito.
