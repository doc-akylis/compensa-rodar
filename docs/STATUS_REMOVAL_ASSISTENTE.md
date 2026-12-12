# Relatório de Remoção do Assistente Financeiro — Compensa Rodar?

> **Data:** 2026-12-12  
> **Branch:** `chore/repository-cleanup`  
> **Decisão Arquitetural:** [`docs/adr/ADR-005-remocao-assistente-financeiro.md`](./adr/ADR-005-remocao-assistente-financeiro.md) (substituindo exclusivamente a decisão 2 do [`ADR-004`](./adr/ADR-004-privacidade-mapas-ia-plataformas-e-android.md))

---

## 1. Arquivos Removidos

- `src/domain/assistant.js` — módulo exclusivo do Assistente Financeiro determinístico local e do contrato substituível de provedores de IA, removido integralmente via `git rm` após confirmação de que nenhum módulo independente dependia dele.

---

## 2. Arquivos Criados e Modificados

### Criados
- `docs/adr/ADR-005-remocao-assistente-financeiro.md` — formaliza a decisão de remoção e a supersessão parcial do `ADR-004`.
- `docs/STATUS_REMOVAL_ASSISTENTE.md` — este relatório de auditoria e entrega.

### Modificados (Código, PWA e Testes)
- `index.html` — removidos o botão de navegação `[data-modulo-nav="assistente"]`, toda a seção `#tela-assistente` (Tela 11) e `<script src="./src/domain/assistant.js">`.
- `app.js` — removidos o mapeamento `assistente: document.getElementById('tela-assistente')` em `mostrarTela()` e o `bindSubmit('form-assistente', ...)`.
- `src/presentation/platform-ui.js` — removidos a chamada `renderizarAssistenteUI(ctx)`, o bloco inteiro de UI do assistente (`renderizarAssistenteUI`, `enviarPerguntaAssistenteUI`, `aplicarPerguntaRapidaAssistente`) e suas exportações em `module.exports`.
- `src/application/platform-service.js` — atualizado o comentário JSDoc de `obterContextoCompletoUsuario()` removendo referência ao Assistente.
- `src/infrastructure/storage-v3.js` — removidos `consentimentoIAExterna` e `provedorIAAtivo` de `CONFIG_PLATAFORMA_V3_PADRAO`, com limpeza defensiva de chaves legadas em `carregarConfigPlataformaV3()` e `salvarConfigPlataformaV3()`.
- `src/infrastructure/supabase-migration.js` — removido envio de `external_ai_consent` no payload de `user_settings` (a migração histórica `supabase/migrations/20261204235001_initial_schema.sql` permanece intacta com `DEFAULT FALSE`).
- `sw.js` — removida entrada `'./src/domain/assistant.js'` de `ARQUIVOS_ESSENCIAIS` (agora 40 recursos locais em precache).
- `assets/icons.js` — removido o ícone exclusivo `bot`, utilizado unicamente em `#tela-assistente`.
- `tests/helpers.js` e `tests/pwa.test.js` — removida referência ao arquivo excluído `src/domain/assistant.js`.
- `tests/platform_v3.test.js` — preservados integralmente os testes de Mapas, privacidade GPS e provedor substituível de mapas; removidos os testes exclusivos do assistente e adicionadas asserções de regressão confirmando ausência das funções do assistente e das chaves `consentimentoIAExterna` / `provedorIAAtivo`.
- `tests/e2e_browser.py` — removida navegação/consulta na tela do assistente, preservada validação completa de Mapas e adicionada asserção garantindo `0` elementos residuais do assistente no DOM.

### Modificados (ADRs e Documentação)
- `docs/adr/ADR-004-privacidade-mapas-ia-plataformas-e-android.md` — atualizado apenas o status no cabeçalho indicando que somente a decisão 2 foi supersedida pelo `ADR-005`, preservando intactas as decisões 1, 3 e 4 e o texto histórico.
- `README.md` — removidas menções ao Assistente Financeiro como funcionalidade ativa e à listagem de `assistant` em `src/domain/`.
- `docs/README.md` — adicionados `ADR-005` e `STATUS_REMOVAL_ASSISTENTE.md` e atualizada a descrição do `ADR-004`.
- `docs/STATUS_FINAL_PRODUTO.md` — atualizados contagem da barra complementar (`5 ferramentas extras`), precache do SW (`40 arquivos essenciais`), contagem de arquivos JS (`42`), seção *Descontinuado* (registrando remoção do Assistente via `ADR-005`) e seção *Planejado* (removida referência a provedor de IA externo).
- `CHANGELOG.md` — registrada a remoção em `[Não lançado — Manutenção do Repositório]`, preservando o histórico original do commit `3a9f429`.

---

## 3. Funções e Referências Eliminadas

### Funções removidas
- `gerarDiagnosticoFinanceiroLocal` (`src/domain/assistant.js`)
- `AssistenteDeterministicoLocal` / `AssistenteDeterministicoLocal.responder` (`src/domain/assistant.js`)
- `registrarProvedorIA` (`src/domain/assistant.js`)
- `obterProvedorIAAtivo` (`src/domain/assistant.js`)
- `consultarAssistenteFinanceiro` (`src/domain/assistant.js`)
- `renderizarAssistenteUI` (`src/presentation/platform-ui.js`)
- `enviarPerguntaAssistenteUI` (`src/presentation/platform-ui.js`)
- `aplicarPerguntaRapidaAssistente` (`src/presentation/platform-ui.js`)

### Referências de interface, configuração e infraestrutura eliminadas
- Elementos HTML: `[data-modulo-nav="assistente"]`, `#tela-assistente`, `#assistente-diagnostico`, `#form-assistente`, `#AssistentePergunta`, `#assistente-resposta-box` e botões de perguntas rápidas (`aplicarPerguntaRapidaAssistente`).
- Ícone exclusivo: `bot` em `assets/icons.js`.
- Script e cache: `<script src="./src/domain/assistant.js">` em `index.html` e `'./src/domain/assistant.js'` em `sw.js`.
- Configurações exclusivas de IA: `consentimentoIAExterna`, `provedorIAAtivo` e o mapeamento `external_ai_consent` em `supabase-migration.js`.
- Varredura estática final confirmou **0 chamadas ou referências quebradas** em todo o código-fonte, HTML, Service Worker e testes.

---

## 4. Funcionalidades Preservadas

Todas as funcionalidades independentes permanecem intactas e validadas:
- Motor financeiro em centavos inteiros (`HALF_UP`), Simulador de corridas e ciclo de vida;
- Dashboard / Resumo Financeiro, indicadores de produtividade, comparativos e gráficos SVG nativos;
- Relatórios combináveis, exportação/importação CSV segura, Metas multi-período e Análise de custos;
- Abastecimento, multi-veículos, Manutenção preventiva e Fluxo de Caixa (operacional vs. pessoal);
- Mapas offline SVG, consentimento de geolocalização, provedor substituível de mapas e análises regionais reais (`analisarDesempenhoPorRegiao`);
- Captura experimental no PWA, Deep Link OCR e Android Companion (`MediaProjection` + ML Kit OCR local);
- PWA instalável, Service Worker offline `compensa-rodar-cache-v6`, persistência local `v3`, Backup/Restauração JSON, Backend legado opcional e Supabase opcional.

---

## 5. Situação dos ADRs

- **[`ADR-005`](./adr/ADR-005-remocao-assistente-financeiro.md):** **Aceito e implementado.**
- **[`ADR-004`](./adr/ADR-004-privacidade-mapas-ia-plataformas-e-android.md):** **Parcialmente supersedido pelo ADR-005** — somente a decisão 2 (Assistente Financeiro / IA) foi supersedida; as decisões **1 (Mapas)**, **3 (Integrações com Plataformas)** e **4 (Android Companion e privacidade)** continuam integralmente vigentes.

---

## 6. Resultados dos Testes e Verificações

| Verificação | Comando / Escopo | Resultado |
| :--- | :--- | :--- |
| Varredura de referências órfãs | Código JS, HTML, SW, testes e SQL | **0 referências quebradas** (apenas limpeza defensiva em `storage-v3.js`, coluna histórica `DEFAULT FALSE` na migração SQL e asserções negativas de regressão) |
| Sintaxe JavaScript | `node --check` (42 arquivos `.js`, excl. vendor) | **42/42 aprovados** |
| Suíte automatizada Node | `node --test tests/*.test.js` (10 suítes) | **79/79 aprovados (0 falhas)** |
| E2E em navegador Chrome | `python -B tests/e2e_browser.py` | **Aprovado (`E2E_BROWSER_OK`, 0 erros de console/página, offline SW v6, Mapas/Relatórios/Metas/Dashboard OK e 0 elementos órfãos)** |
| Android Companion (JUnit + APK) | `.\gradlew.bat :app:testDebugUnitTest assembleDebug --no-daemon` | **23/23 JUnit aprovados; APK `49.416.535 bytes` gerado com sucesso** |
| Links Markdown, `manifest.json`, `sw.js` e segredos | Auditoria estática idêntica à CI | **0 links quebrados; 40/40 recursos do `sw.js` presentes; 0 segredos** |

---

## 7. Situação do Git

- **Branch de trabalho:** `chore/repository-cleanup` (branch `main` preservada intacta, sem force push e sem merge automático).
- **Commit da remoção:** `refactor: remove unused financial assistant` (adicionado sobre os 4 commits anteriores de organização da branch e enviado normalmente via `git push origin chore/repository-cleanup`).
- **Pull Request:** disponível em https://github.com/doc-akylis/compensa-rodar/pull/new/chore/repository-cleanup.

---

## 8. Veredito Final

**`REMOÇÃO CONCLUÍDA`**
