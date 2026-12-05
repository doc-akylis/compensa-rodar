# ADR-002: Precisão Monetária em Centavos Inteiros e Fonte Única Contábil

- **Status:** Aceito e implementado
- **Data:** 2026-12-04
- **Contexto:** Operações financeiras em ponto flutuante IEEE-754 acumulam erros (`0.1 + 0.2 !== 0.3`, arredondamento inconsistente de `1.005`) e sistemas com múltiplos módulos (Corridas, Abastecimentos, Manutenções, Fluxo de Caixa) sofrem risco de dupla contagem quando entidades são lançadas simultaneamente em dois lugares.
- **Decisão:**
  1. Centralizar a aritmética monetária em `src/domain/money.js` usando **centavos inteiros** com arredondamento determinístico `HALF_UP` (BRL, 2 casas decimais) e proteção contra divisão por zero (`null`).
  2. Instituir política explícita de **origem contábil única** (`origemContabil` + `origemId`) no livro-caixa (`src/domain/cashflow.js`): abastecimentos, manutenções e corridas concluídas sincronizam um único lançamento vinculado via `upsertLancamentoPorOrigem`, bloqueando duplicidade manual (`existeDuplicidadeContabil`) e exigindo exclusão pela entidade de origem.
  3. Separar explicitamente **parâmetros estimados do simulador** de **valores realizados (corridas concluídas e caixa operacional vs. pessoal)** em `src/domain/financial-engine.js`, além de validar transições de estado de corrida (`ofertada -> aceita/recusada`, `aceita -> concluida/cancelada`).
- **Consequências:**
  - *Positivas:* Reconciliação exata entre Motor Financeiro, Dashboard, Fluxo de Caixa, Relatórios e CSV; integridade verificável automaticamente por `validarIntegridadeDadosUsuario()`.
  - *Trade-offs:* Exclusões de registros vinculados exigem passar pelo módulo de origem (abastecimento, manutenção ou corrida), comportamento comunicado explicitamente na interface.
