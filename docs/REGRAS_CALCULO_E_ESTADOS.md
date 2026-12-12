# Regras de Cálculo Financeiro, Ciclo de Vida e Persistência

> **Nota de evolução:** Este documento descreve a base matemática do simulador, do ciclo de vida das corridas, da persistência v2 e do Dashboard Financeiro. As extensões da plataforma v3 (aritmética em centavos inteiros `BigInt` / `HALF_UP`, snapshot `parametrosSnapshot` no fechamento, prevenção de dupla contagem no fluxo de caixa, abastecimento, manutenção e schema local `v3`) estão documentadas em [`AUDITORIA_FINANCEIRA.md`](./AUDITORIA_FINANCEIRA.md), [`ADR-002`](./adr/ADR-002-precisao-monetaria-e-fonte-unica-contabil.md) e [`ADR-003`](./adr/ADR-003-persistencia-v3-migracoes-e-sync-opcional.md).

Este documento descreve as regras matemáticas, os estados do ciclo de vida das corridas, o modelo de dados base e a estratégia de migração do aplicativo **Compensa Rodar?**.

---

## 1. Motor Financeiro (`calculator.js` e `expenses.js`)

### 1.1. Receita Considerada e Taxas por Plataforma

Cada plataforma (`Uber`, `99`, `InDrive`, `Particular`) possui configuração independente armazenada em `compensa_rodar_config_plataformas__<userId>`:

- **Modo `liquido` (padrão):** o valor informado pelo motorista já representa o valor líquido que receberá da plataforma. Nenhuma comissão é descontada (`valorTaxa = 0`, `receitaConsiderada = valorInformado`).
- **Modo `bruto`:** o motorista informa explicitamente a comissão percentual (`taxaPercentual`, $0 \le p < 100$) e/ou taxa fixa (`taxaFixa \ge 0`):
  - `valorTaxa = valorInformado * (taxaPercentual / 100) + taxaFixa`
  - `receitaConsiderada = valorInformado - valorTaxa`

### 1.2. Distância e Tempo Considerados

- `distanciaTotal = kmEmbarque + kmViagem + kmAdicional` (onde `kmAdicional >= 0`, padrão `0`)
- `tempoTotalMin = tempoEmbarqueMin + tempoViagemMin + tempoAdicionalMin` (onde `tempoAdicionalMin >= 0`, padrão `0`)

### 1.3. Custos Operacionais (Sem Dupla Contagem)

- **Combustível por km:** `combustivelKm = precoCombustivel / consumoMedio` (exige `consumoMedio > 0`)
- **Manutenção e desgaste por km:** `manutencaoKm = reservaManutencaoKm`
- **Pneus por km:** `pneusKm = reservaPneusKm`
- **Custos fixos (fonte única de verdade em `despesasFixas` + `configRateio`):** existe **exatamente um** modelo ativo por vez:
  1. `diario`: `custoFixoDiario = totalMensalDespesas / diasTrabalhadosMes`, `fixoKm = custoFixoDiario / metaKmDiaria`
  2. `por_km`: `fixoKm = totalMensalDespesas / kmMensalEstimado`
  3. `por_hora`: `fixoHora = totalMensalDespesas / horasMensaisEstimadas`

Custos da corrida:
- `custoCombustivel = distanciaTotal * combustivelKm`
- `custoManutencao = distanciaTotal * manutencaoKm`
- `custoPneus = distanciaTotal * pneusKm`
- `rateioCustoFixo = (modelo === 'por_hora') ? (tempoTotalMin / 60) * fixoHora : distanciaTotal * fixoKm`
- `custoTotal = custoCombustivel + custoManutencao + custoPneus + rateioCustoFixo`

### 1.4. Lucro e Critérios do Veredito

- `lucroLiquido = receitaConsiderada - custoTotal`
- `liquidoKm = lucroLiquido / distanciaTotal`
- `ganhoHora = (lucroLiquido / tempoTotalMin) * 60`

Classificação do veredito:
- **`compensa`**: `lucroLiquido > 0` **e** `liquidoKm >= metaLucroKm` **e** `ganhoHora >= metaLucroHora`
- **`razoavel`**: `lucroLiquido > 0` **e** (`atingiuMetaKm` **ou** `atingiuMetaHora` **ou** `liquidoKm >= 0.8 * metaLucroKm && ganhoHora >= 0.8 * metaLucroHora`)
- **`nao-compensa`**: `lucroLiquido <= 0` ou abaixo das faixas acima
- **`invalido`**: entrada negativa, não numérica, consumo $\le 0$, distância total $\le 0$, tempo total $\le 0$ ou parâmetro de rateio faltante
- **`aguardando`**: todos os campos numéricos da oferta vazios

---

## 2. Ciclo de Vida das Corridas (`dashboard.js`)

| Estado | Significado | Entra no Fechamento Realizado? | Entra na Taxa de Aceitação? |
| :--- | :--- | :---: | :---: |
| `recusada` | Oferta recusada no simulador | Não | Sim (como recusa) |
| `aceita` | Oferta aceita / em andamento | Não (apenas em estimado pendente) | Sim (como aceitação) |
| `concluida` | Viagem finalizada com dados reais | **Sim (exclusivamente)** | Sim (como aceitação) |
| `cancelada` | Corrida aceita e cancelada depois | Não (custo de cancelamento separado) | Sim (como aceitação; **nunca** como recusa) |

### Fórmula da Taxa de Aceitação

$$\text{Taxa de Aceitação} = \frac{\text{Aceitas} + \text{Concluídas} + \text{Canceladas}}{\text{Aceitas} + \text{Concluídas} + \text{Canceladas} + \text{Recusadas}} \times 100$$

---

## 3. Persistência v2, Migração e Backup (`storage.js`, `auth.js`)

- **Versão do schema:** `VERSAO_SCHEMA_ATUAL = 2`.
- **Migração v1 $\rightarrow$ v2:**
  - Registros antigos (`status: 'aceita'`) são migrados conservadoramente para `status: 'aceita'` com `migradoDeLegado: true`, `pendenteConfirmacao: true`, `realizado: null` e cópia integral preservada em `legadoOriginal`.
  - Chaves globais legadas são migradas no máximo uma única vez para o primeiro perfil autenticado, evitando vazamento entre múltiplos perfis no mesmo dispositivo.
  - Na migração v1 $\rightarrow$ v2 do veículo, `reservaPneusKm` inicia em `0` para não duplicar o valor antigo unificado em `reservaManutencaoKm`.
- **Integridade e Backup JSON:**
  - Todas as gravações retornam `{ ok: boolean, codigo?, erro? }`.
  - Leituras corrompidas preservam o conteúdo bruto em `<chave>__corrompido_<timestamp>`, notificam a interface e recuperam o padrão seguro.
  - Backups JSON v2 incluem `checksum` determinístico (FNV-1a 32 bits) **exclusivamente para detectar corrupção acidental ou truncamento do arquivo — não garante autenticidade criptográfica**, além de restauração com rollback completo em caso de erro de escrita.
  - Em validação, backups de outros perfis exibem aviso explícito antes da confirmação e rejeitam seções com tipos inválidos.
- **Modo Local (`auth.js`):**
  - Perfis são locais ao dispositivo e **não armazenam senhas** (senhas legadas são removidas automaticamente em `migrarPerfisLegados()`).
  - O modo local **não oferece controle de acesso seguro contra alguém com acesso físico ao aparelho**, não devendo ser confundido com autenticação de servidor.
  - A interface `AuthProviderLocal` / `definirAuthProvider(provider)` permite acoplar autenticação real via backend em etapas futuras.

---

## 4. Dashboard Financeiro (Etapa 2 — `analytics.js`, `dashboard.js`, `storage.js`)

### 4.1. Fonte de Verdade e Regra de Separação por Estado

- O Dashboard Financeiro lê exclusivamente os registros armazenados no histórico de corridas do perfil ativo (`compensa_rodar_corridas__<userId>`) e a configuração de metas diárias (`compensa_rodar_metas_financeiras__<userId>`), nunca reescrevendo corridas concluídas ao alterar parâmetros futuros do veículo/rateio.
- **Somente corridas com `status === 'concluida'` e bloco `realizado` válido** compõem faturamento, taxas, despesas operacionais realizadas, lucro líquido, horas, quilometragem e desempenho por plataforma.
- Corridas `aceita`, `recusada` e `cancelada` não entram nos totais financeiros realizados e são exibidas apenas nos indicadores de decisão operacional (andamento estimado, contagem de recusas e custos de cancelamento), garantindo ausência de dupla contagem.
- Para cada corrida concluída, o agrupamento respeita o **fuso horário local do aparelho**, priorizando `realizado.concluidaEmISO` (ou `dataHoraISO` caso ausente).

### 4.2. Indicadores Principais e Produtividade

- **Faturamento Bruto:** $\sum \text{realizado.valorRecebido}$
- **Taxas das Plataformas:** $\sum \text{realizado.taxaDescontada}$
- **Faturamento após Taxas (Receita Líquida):** $\sum (\text{valorRecebido} - \text{taxaDescontada})$
- **Despesas Operacionais:** $\sum \text{realizado.custoTotal}$ (combustível + manutenção + pneus + rateio fixo já calculados na conclusão)
- **Lucro Líquido:** $\sum (\text{receitaLiquida} - \text{custoTotal})$
- **Total de Corridas Concluídas:** contagem de corridas `concluida` no período filtrado.
- **Indicadores de Produtividade (sem zero falso):**
  - `ganhoLiquidoPorHora = lucroComTempo / (tempoUtilizadoMin / 60)` e `faturamentoBrutoPorHora = brutoComTempo / (tempoUtilizadoMin / 60)` retornam `null` (`—` na interface) quando não há registros com tempo $> 0$.
  - `ganhoLiquidoPorKm = lucroComDist / distanciaPercorrida` e `custoPorKm = custoComDist / distanciaPercorrida` retornam `null` (`—` na interface) quando não há registros com distância $> 0$.
  - `mediaFaturamentoPorCorrida` e `mediaLucroPorCorrida` retornam `null` (`—`) quando `totalCorridasConcluidas === 0`.

### 4.3. Filtros de Período e Comparação com Período Anterior

- Filtros suportados em horário local: `hoje`, `ontem`, `ultimos_7_dias`, `ultimos_30_dias`, `esta_semana` (segunda-feira até hoje), `este_mes`, `mes_anterior`, `personalizado` (`dataInicio <= dataFim`) e `tudo` (todo o histórico).
- **Comparação com o período imediatamente anterior:**
  - Quando não há corridas concluídas no período anterior, retorna status `sem_dados_anterior` (`variacaoPercentual = null`, sem percentual enganoso).
  - Quando a métrica anterior for `0` com atual diferente de zero, retorna `base_zero` (`variacaoPercentual = null`, exibindo apenas a variação absoluta em `R$` ou corridas).
  - Quando o número de dias comparados difere (ex.: `este_mes` parcial contra `mes_anterior` completo), sinaliza `duracaoDiferente = true` com aviso explícito ao motorista.

### 4.4. Metas Diárias, Plataformas e Gráficos Offline

- **Metas diárias persistentes (`metaDiariaFaturamento` e `metaDiariaLucro`):** cada meta pode ser ativada/desativada individualmente e escalada pelo número de dias do intervalo selecionado; se ativa com valor `<= 0`, exibe estado orientativo sem divisão por zero. Incluídas em `gerarBackupUsuario()` e compatíveis com backups antigos que não possuam a chave `metasFinanceiras`.
- **Desempenho por plataforma:** ordenado por `lucroLiquido` decrescente; corridas sem plataforma identificada são agrupadas em `"Sem identificação"`.
- **Visualizações gráficas:** renderizadas localmente em **SVG nativo** (evolução do faturamento bruto, evolução do lucro líquido com linha tracejada em `R$ 0` e hachura para prejuízo, comparação bruto × taxas × despesas × lucro e comparação por plataforma), preservando totais exatos e funcionamento 100% offline via Service Worker `compensa-rodar-cache-v6`.
