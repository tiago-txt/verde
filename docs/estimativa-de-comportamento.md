# Estimativa de comportamento a partir do histórico

> **Estado: proposta, não implementado.** Este documento destila a ideia para
> uma fase separada. Nada aqui está no código hoje.

## O problema

A previsão trata o orçamento reservado como se fosse todo gasto (cenário
conservador) ou como se a sobra ficasse intacta (o antigo "melhor caso", já
removido). Nenhum dos dois descreve o dono: ele **estoura alguns orçamentos e
alivia outros**, e o faz com padrão. Supor "não vou comer no mês" como melhor
caso é absurdo; supor "vou gastar tudo" também.

A ideia é substituir o "melhor caso" arbitrário por uma **estimativa aprendida
do próprio histórico**, com o que o banco já guarda.

## O que os dados já permitem observar

Nada precisa ser criado no schema para a primeira versão. As fontes existentes:

| Fonte | O que revela |
|---|---|
| `transactions` (data, categoria, conta, cartão, valor) | consumo real por categoria e por dia |
| `budgets` + `budget_categories` (valor do ciclo) | quanto foi reservado por orçamento |
| `budget_cycle_closures` | ciclos fechados: sobra real, e quando o dono fechou |
| `budget_cycle_exceptions` | meses em que o valor do orçamento mudou |
| `budget_overrides` | ajustes pontuais de valor |
| `recurrences` | despesas e receitas que se repetem |
| `credit_cards` (fechamento, vencimento) | deslocamento entre compra e caixa |

## Indicadores a calcular (por orçamento, por mês)

1. **Taxa de execução**: gasto no ciclo ÷ valor reservado. Média e dispersão.
2. **Tendência**: o orçamento costuma estourar, sobrar muito, ou ficar no alvo?
3. **Prioridade de estouro**: quando o total do mês aperta, **quais**
   orçamentos são os primeiros a estourar. É o "o que ele protege e o que ele
   sacrifica".
4. **Prioridade de alívio**: quando sobra dinheiro, quais orçamentos ele
   reforça.
5. **Sazonalidade**: despesas com pico em meses específicos (matrícula, IPVA,
   Natal, férias), por categoria e por mês do ano.
6. **Reajustes**: mudança de patamar de receita/despesa no início do ano.
7. **Receitas extras**: décimo terceiro, bônus, férias — e em que mês caem.
8. **Dia de consumo**: em que faixa do mês o gasto se concentra (início, meio,
   fim), o que afeta o saldo mínimo, não só o total.

## Como isso entra na projeção

O ponto sensível: **não mexer no modelo contábil congelado**. A estimativa
muda apenas o valor do evento de **reserva de orçamento**, que já é estimado.
O resto (saldo, fatura, previsto) continua vindo das mesmas funções.

```
reserva_estimada = valor_reservado
                 × fator_execucao(orcamento, mes_do_ano)
                 × ajuste_por_prioridade(pressao_do_mes)
```

- `fator_execucao` parte da média histórica e é **encolhido para 1** quando há
  pouca amostra (2 ou 3 ciclos não bastam para afirmar padrão).
- `ajuste_por_prioridade` só age quando o mês está apertado.
- O resultado é **limitado** entre, digamos, 0,7× e 1,3× do reservado: o
  histórico informa, não sequestra o orçamento.

A UI mostraria a estimativa como uma faixa (provável), com o valor conservador
ainda disponível como linha de referência — e um selo dizendo em quantos ciclos
ela se baseia. Sem dado suficiente, cai no conservador e diz isso.

## Pré-requisitos e riscos

- **Amostra**: com menos de ~6 ciclos fechados por orçamento, o fator deve ser
  1. Sem isso, o modelo "aprende" ruído.
- **Mudança de vida**: um ano atípico (mudança de casa, filho) envenena a
  média. Precisa de janela móvel (últimos 12 ciclos) e detecção simples de
  quebra de patamar.
- **Congelado**: o cálculo do restante da reserva e a sobra do orçamento estão
  na lista de congelados do `AGENTS.md`. Esta fase **só pode existir com pedido
  explícito** e revisão dos golden tests, porque mexe no previsto.
- **Explicabilidade**: o dono precisa entender por que a estimativa diz X. Cada
  fator tem de ter uma frase ("Mercado costuma gastar 112% do reservado; nos
  últimos 12 ciclos, 3 estouraram").

## Ordem sugerida, se for aprovado

1. **Só leitura**: uma tela/diagnóstico que mostra os indicadores calculados,
   sem influenciar a previsão. É aqui que se valida se o padrão existe mesmo.
2. **Estimativa como faixa informativa** ao lado do conservador, ainda sem
   entrar no previsto.
3. **Entrar no previsto**, atrás de preferência desligada por padrão, com os
   golden tests atualizados e um caso de referência novo.

O passo 1 é o mais valioso: prova ou derruba a hipótese antes de qualquer
mudança no modelo contábil.
