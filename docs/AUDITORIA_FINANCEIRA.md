# Auditoria Financeira Independente — Compensa Rodar?

> **Data:** 2026-12-04  
> **Baseline auditada:** `3a9f429052d2e0e988b61e29f784a20916cd2ec0` (`main`)  
> **Escopo:** `src/domain/money.js`, `storage.js`, `calculator.js`, `expenses.js`, `analytics.js`, `dashboard.js`, `src/domain/financial-engine.js`, `src/domain/reports.js`, `src/domain/cashflow.js`, `src/domain/fuel.js`, `src/domain/maintenance.js`, `src/domain/maps.js`, `src/infrastructure/platform-adapters.js`, `src/application/platform-service.js`.

---

## 1. Metodologia e Provas Independentes

Além da inspeção linha a linha de todos os módulos financeiros, foi construída a suíte independente [tests/financial_audit.test.js](../tests/financial_audit.test.js) usando um calculador de referência em **`BigInt` puro** (sem reutilizar nenhuma função de `money.js` ou `calculator.js`) cobrindo:

- Aritmética exata `HALF_UP` em fronteiras clássicas IEEE-754 (`1.005`, `-1.005`, `35.855`, `2.675`, `0.005`, `1.00499999999`);
- Somatório massivo (`1.000 × R$ 19,99 === R$ 19.990,00` exatos em centavos);
- Cenários independentes para **Uber**, **99**, **InDrive** e **Particular** sem presumir taxas não configuradas;
- Validações de fechamento realizado, tempo fracionário e imutabilidade histórica por snapshot;
- Separação contábil anti-dupla contagem criando, editando e excluindo corridas, abastecimentos e manutenções;
- Regressão de hodômetro, duplicidade de abastecimento e validação real de calendário (incluindo anos bissextos e virada de ano);
- Propriedades matemáticas em 50 corridas determinísticas (conservação exata de centavos e comutatividade de agregações).

---

## 2. Catálogo de Achados Reproduzidos e Corrigidos

### `AUD-FIN-01` — Severidade: **ALTA**
- **Arquivos/Funções:** `src/domain/money.js` (`paraCentavos`, `somarCentavos`, `subtrairCentavos`, `deCentavos`, `somarValoresReais`) e `storage.js` (`parseNumeroBR`).
- **Cenário de reprodução:**
  1. `paraCentavos('0x10')` retornava `1600`; `paraCentavos(1.00499999999)` retornava `101` devido à adição fixa `+ 1e-9`;
  2. `somarCentavos(100, NaN)` retornava `100`, `subtrairCentavos(NaN, 50)` retornava `-50` e `deCentavos(NaN)` retornava `0` silenciosamente;
  3. `parseNumeroBR('1,234.56')` (formato internacional) era rejeitado.
- **Resultado esperado:** Rejeitar (`null`) entradas inválidas (`NaN`, `Infinity`, hex, notação científica, `> 1e12`); aplicar `HALF_UP` exato por dígitos decimais sem falso arredondamento em `1.00499999999`; aceitar formatos BR (`1.234,56`) e US (`1,234.56`).
- **Resultado observado:** Conversão silenciosa para `0`, aceitação de hex e rejeição do padrão internacional.
- **Correção aplicada:** Reescrita determinística em `src/domain/money.js` usando `normalizarStringDecimalEstrita` + `arredondarDecimalStrParaEscalaBigInt` + `arredondarHalfUp`, rejeição explícita (`null`) em operandos não finitos e suporte bilateral BR/US em `storage.js` (`parseNumeroBR`).
- **Teste de regressão:** `tests/financial_audit.test.js` (`A1`).

### `AUD-FIN-02` — Severidade: **ALTA**
- **Arquivos/Funções:** `calculator.js` (`calcularViabilidadeCorrida`, `calcularResultadoRealizado`).
- **Cenário de reprodução:**
  1. Cálculos de taxas, custos e lucro usavam ponto flutuante e `Number.prototype.toFixed(2)` (que em V8 arredonda `35.855` para `35.85` e `1.005` para `1.00`, violando `HALF_UP`);
  2. `calcularResultadoRealizado({ valorRecebido: 20, taxaDescontada: 25, ... })` era aceito gerando `receitaLiquida = -5.00`;
  3. `calcularViabilidadeCorrida` em modo `bruto` com `taxaFixa > valorInformado` gerava `receitaConsiderada < 0`.
- **Resultado esperado:** Aritmética inteira em centavos (`HALF_UP`) com reconciliação exata de centavos e bloqueio explícito quando `taxa > valorRecebido/valorInformado`.
- **Resultado observado:** Deriva de arredondamento e aceitação de taxas maiores que o valor bruto da corrida.
- **Correção aplicada:** Conversão de todas as etapas monetárias de `calcularViabilidadeCorrida` e `calcularResultadoRealizado` para centavos inteiros `HALF_UP` e validação estrita `valorTaxa <= valorInformado` / `taxaDescontada <= valorRecebido`.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A2`, `A3`, `A7`).

### `AUD-FIN-03` — Severidade: **ALTA**
- **Arquivo/Função:** `calculator.js` (`calcularResultadoRealizado`).
- **Cenário de reprodução:** Informar tempo fracionário `0,4 min` (24 segundos) ou `12,5 min`. `Math.round(0.4)` virava `0`, anulando `ganhoHora` (`0`) e zerando rateio por hora mesmo após passar validação `> 0`.
- **Resultado esperado:** Preservar minutos fracionários (`0.4`, `12.5`) sem truncar para `0`.
- **Resultado observado:** `tempoUtilizadoMin = 0` e `ganhoHora = 0` para `0,4 min`; distorção em `12,5 min -> 13`.
- **Correção aplicada:** Substituição de `Math.round(pTempo.valor)` por `arredondarHalfUp(pTempo.valor, 2)` com guarda `> 0`.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A3`).

### `AUD-FIN-04` — Severidade: **ALTA**
- **Arquivos/Funções:** `calculator.js` (`calcularResultadoRealizado`), `dashboard.js` (`concluirCorrida`), `analytics.js` (`agregarIndicadoresPeriodo`).
- **Cenário de reprodução:**
  1. Ao concluir corrida, não era salva fotografia (`parametrosSnapshot`) dos parâmetros de veículo/rateio usados no momento do fechamento nem classificação contábil explícita (`bruto_com_taxa` vs `liquido_direto`);
  2. `agregarIndicadoresPeriodo` não totalizava `custoDepreciacaoTotal`, quebrando a identidade de soma dos componentes contra `despesasOperacionais`.
- **Resultado esperado:** Fotografia imutável `parametrosSnapshot` + `classificacaoContabil` gravada em `realizado`, e reconciliação exata `combustível + manutenção + pneus + depreciação + fixo === despesasOperacionais`.
- **Resultado observado:** Ausência de snapshot de auditoria e omissão de `custoDepreciacaoTotal` na agregação.
- **Correção aplicada:** Persistência de `parametrosSnapshot` e `classificacaoContabil` no fechamento e inclusão de `custoDepreciacaoTotal` em `analytics.js`.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A3`, `A4`).

### `AUD-FIN-05` — Severidade: **ALTA**
- **Arquivos/Funções:** `analytics.js` (`agregarIndicadoresPeriodo`, `agregarDesempenhoPorPlataforma`, `agruparSerieTemporal`) e `expenses.js` (`calcularRateioCustosFixos`).
- **Cenário de reprodução:** Acumulação de dezenas/centenas de corridas e despesas fixas diretamente em `number` IEEE-754 gerava deriva binária (`0.30000000000000004`, `300.29999999999995`).
- **Resultado esperado:** Totais exatos em centavos inteiros e comutatividade estrita sob reordenação.
- **Resultado observado:** Acumulação em ponto flutuante direto.
- **Correção aplicada:** Acumulação em centavos inteiros (`paraCentavos` + `deCentavos`) em todas as agregações e no somatório de despesas fixas.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A4`, `A7`).

### `AUD-FIN-06` — Severidade: **ALTA**
- **Arquivos/Funções:** `src/domain/fuel.js`, `src/domain/maintenance.js`, `src/domain/cashflow.js`, `src/domain/maps.js`, `src/infrastructure/platform-adapters.js`, `analytics.js` (`obterChaveDataCorridaLocal`).
- **Cenário de reprodução:** Informar datas inexistentes como `2025-02-29` (não bissexto), `2026-02-30`, `2026-04-31` ou `2026-13-01`. Validações baseadas apenas em regex `/^\d{4}-\d{2}-\d{2}$/` aceitavam essas datas ou convertiam strings inválidas silenciosamente para "hoje".
- **Resultado esperado:** Validar existência real no calendário (incluindo anos bissextos `2024-02-29`, `2028-02-29`) e rejeitar datas inválidas explicitamente.
- **Resultado observado:** Aceitação indevida de datas inexistentes e rollover silencioso em `new Date('2025-02-29T00:00:00')` para 1º de março.
- **Correção aplicada:** Adoção de `validarDataYYYYMMDD()` / `parseDataLocalYYYYMMDD()` em todos os módulos e diferença de dias via `Date.UTC` imune a horário de verão em `maintenance.js`.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A6`).

### `AUD-FIN-07` — Severidade: **ALTA**
- **Arquivos/Funções:** `src/domain/fuel.js` (`calcularEstatisticasAbastecimento`), `src/application/platform-service.js` (`registrarAbastecimentoCasoUso`, `editarAbastecimentoCasoUso`, `excluirAbastecimentoCasoUso`, `editarManutencaoCasoUso`, `excluirManutencaoCasoUso`).
- **Cenário de reprodução:**
  1. Em `10000 km -> 9500 km (regressão) -> 10400 km (tanque cheio)`, o algoritmo ancorava no valor corrompido `9500 km`, computando `10400 - 9500 = 900 km` e contaminando silenciosamente a média real de consumo;
  2. Abastecimento duplicado exato era aceito duas vezes, duplicando a despesa de caixa;
  3. Excluir abastecimento não recalculava consumo/preço do veículo; editar manutenção para `R$ 0` deixava lançamento obsoleto no caixa.
- **Resultado esperado:** Regressão interrompe o ciclo sem contaminar a âncora seguinte; abastecimentos duplicados exatos bloqueados; edição e exclusão mantêm veículo, caixa e auditoria 100% sincronizados.
- **Resultado observado:** Contaminação pós-regressão, ausência de proteção contra duplicata exata e falta de casos de uso de edição.
- **Correção aplicada:** Preservação do marco máximo válido em `fuel.js` (`ancoraTanqueCheio = null`), detecção de duplicata exata, criação de `editarAbastecimentoCasoUso` / `editarManutencaoCasoUso` e recálculo pós-exclusão em `platform-service.js`.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A4`, `A5`) e `tests/platform_v3.test.js` (`3`).

### `AUD-FIN-08` — Severidade: **ALTA** (Anti-Dupla Contagem)
- **Arquivos/Funções:** `src/domain/financial-engine.js`, `src/domain/reports.js`, `dashboard.js`, `src/application/platform-service.js` (`sincronizarCorridaConcluidaNoCaixa`).
- **Cenário de reprodução:** Rótulos na UI/CSV chamavam custos estimados por km da corrida de "Custos reais" e não explicitavam a separação entre lucro alocado por km, reservas técnicas e desembolso efetivo no caixa; editar corrida concluída para `receitaLiquida = 0` mantinha receita antiga no caixa.
- **Resultado esperado:** Separação contábil formal (`separacaoContabil`) distinguindo lucro estimado em andamento, lucro realizado por alocação/km, reservas técnicas alocadas e fluxo de caixa efetivo operacional — jamais somando os dois regimes.
- **Resultado observado:** Ausência de bloco `separacaoContabil` explícito e possível resíduo no caixa quando `receitaLiquida` zerava.
- **Correção aplicada:** Adição de `separacaoContabil` com `avisoAntiDuplaContagem` em `financial-engine.js`, rótulos inequívocos em `dashboard.js` e `reports.js`, e remoção automática de lançamento vinculado quando `receitaLiquida <= 0`.
- **Teste de regressão:** `tests/financial_audit.test.js` (`A4`).

### `AUD-FIN-09` — Severidade: **MÉDIA**
- **Arquivo/Função:** `calculator.js` (`calcularViabilidadeCorrida` retornos antecipados).
- **Correção aplicada:** Inclusão consistente de `custoDepreciacao: 0` e `margemPercentual: null` nos retornos `'aguardando'` e `'invalido'`.

---

## 3. Pendências / Itens Não Aplicáveis Localmente

- Nenhum erro matemático pendente permanece aberto no motor financeiro local. Todas as 70 validações financeiras/domínio/persistência/PWA e o E2E em Chrome foram aprovados após as correções.
