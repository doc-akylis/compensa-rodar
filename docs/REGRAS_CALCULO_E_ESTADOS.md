# Regras de Cálculo Financeiro, Ciclo de Vida e Persistência (v2)

Este documento descreve as regras matemáticas, os estados do ciclo de vida das corridas, o modelo de dados v2 e a estratégia de migração do aplicativo **Compensa Rodar?**.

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
