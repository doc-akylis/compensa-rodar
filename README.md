# Compensa Rodar?

Aplicativo web instalável (PWA) e aplicativo complementar Android para ajudar motoristas de aplicativo (**Uber, 99, InDrive e Particular**) a decidir rapidamente se uma oferta de corrida compensa e acompanhar seu lucro líquido real — funcionando **100% localmente e sem internet por padrão**.

---

## 1. Problema que Resolve

Ofertas de corrida exibem apenas o valor bruto e distância/tempo aproximados, deixando o motorista decidir em segundos sem enxergar combustível, manutenção, pneus, depreciação, taxas da plataforma e custos fixos do veículo. O **Compensa Rodar?** calcula a viabilidade instantaneamente e consolida faturamento, despesas e lucro real sem exigir planilhas nem conta online obrigatória.

---

## 2. Aplicação Publicada

- **PWA (GitHub Pages):** https://doc-akylis.github.io/compensa-rodar/

---

## 3. Principais Funcionalidades

- **Simulador de Ofertas:** informa se a corrida **COMPENSA**, exige **ATENÇÃO** ou **NÃO COMPENSA**, exibindo lucro líquido estimado, ganho por hora e ganho por quilômetro, com taxas configuráveis por plataforma e rateio de custos fixos (*Diário*, *Por KM* ou *Por Hora*).
- **Resumo Financeiro (Dashboard):** destaca o lucro líquido do período junto de faturamento, despesas, horas trabalhadas, km rodados, médias reais, metas, comparativos históricos e gráficos SVG nativos offline.
- **Gestão Operacional Completa:** ciclo de vida de corridas (*ofertada*, *aceita*, *recusada*, *concluída*, *cancelada*), abastecimentos com cálculo real entre tanques cheios, multi-veículos, manutenção preventiva com alertas, fluxo de caixa (operacional vs. pessoal), relatórios CSV, análise regional offline e assistente financeiro local.
- **Precisão Financeira:** cálculos centralizados em centavos inteiros (`HALF_UP`), snapshot histórico no fechamento de cada corrida e separação contábil contra dupla contagem.
- **Backup e Portabilidade:** exportação e restauração em JSON (`v3`, retrocompatível com `v1`/`v2`) com verificação de integridade e rollback em falha de escrita.

---

## 4. Capturas de Tela

| Simulador Rápido (Mobile) | Resumo Financeiro (Desktop) |
| :---: | :---: |
| ![Simulador rápido de corridas no celular](./assets/screenshots/mobile-simulador.png) | ![Resumo financeiro simplificado no desktop](./assets/screenshots/desktop-resumo.png) |

---

## 5. Instalação e Utilização

O PWA funciona localmente e offline diretamente no navegador, sem precisar criar conta online:

1. Acesse https://doc-akylis.github.io/compensa-rodar/ pelo Google Chrome (celular ou computador).
2. Toque em **"Instalar aplicativo"** (quando exibido pelo navegador ou em **Perfil → Instalar Aplicativo**) ou use o menu `⋮` → *Instalar aplicativo* / *Adicionar à tela inicial*.
3. Crie um perfil local (nome e e-mail, sem senha), simule corridas imediatamente e ajuste custos do veículo/despesas fixas quando desejar.

---

## 6. Android Companion

O projeto inclui um aplicativo Android nativo separado em [`android-companion/`](./android-companion/README.md) (**Compensa Rodar? Leitor**, Kotlin) para leitura local de ofertas na tela:

- Utiliza a API oficial **MediaProjection** com consentimento explícito do usuário e notificação persistente (*Foreground Service*);
- Executa OCR **100% local** no aparelho via ML Kit (sem permissão `INTERNET` e sem `AccessibilityService`);
- Encaminha os campos conferidos pelo motorista ao simulador oficial do PWA via deep link (`?oferta=...`), sem aceitar ou concluir corridas automaticamente.

> O Android Companion é um módulo separado do PWA, respeita telas protegidas (`FLAG_SECURE`), **não garante compatibilidade universal com todos os apps ou layouts de tela** e ainda aguarda validação presencial em aparelhos Android físicos.

---

## 7. Arquitetura Resumida

Monólito modular em HTML, CSS e JavaScript puro (sem framework ou CDN em runtime), organizado sobre o PWA estático da raiz:

- **Raiz PWA (`index.html`, `sw.js`, `manifest.json`, `*.js`):** interface principal, cache offline (`compensa-rodar-cache-v6`), simulador, despesas, dashboard e persistência base (`localStorage`).
- **Camadas em `src/`:**
  - `src/domain/` — aritmética monetária em centavos, entidades, motor financeiro, combustível, manutenção, caixa, metas, relatórios, mapas e assistente local;
  - `src/application/` — casos de uso transacionais (`platform-service.js`);
  - `src/infrastructure/` — persistência v3, instalação PWA, captura experimental de tela e adaptadores opcionais de nuvem (**Supabase** opcional em `supabase/migrations/` com RLS; `backend/` mantido apenas como legado opcional);
  - `src/presentation/` — integração da camada v3 com o DOM (`platform-ui.js`).
- **Android (`android-companion/`):** aplicativo Kotlin independente focado em captura local e envio ao PWA.

Detalhes dos módulos da raiz e decisões arquiteturais estão em [`docs/architecture/MODULOS_RAIZ.md`](./docs/architecture/MODULOS_RAIZ.md) e [`docs/adr/`](./docs/adr).

---

## 8. Execução Local

Não há etapa obrigatória de build ou dependências npm para rodar o PWA:

```bash
python -m http.server 4173
```

Abra `http://127.0.0.1:4173/` no navegador.

Para compilar o Android Companion (requer JDK 17 e Android SDK API 35):

```bash
cd android-companion
./gradlew assembleDebug --no-daemon
```
*(No Windows PowerShell, utilize `.\gradlew.bat assembleDebug --no-daemon`).*

---

## 9. Testes

- **Testes automatizados JavaScript (Node.js 18+):**
  ```bash
  node --test tests/*.test.js
  ```
- **Testes E2E em navegador (Python 3 + Playwright + Chromium/Chrome):**
  ```bash
  pip install -r tests/requirements-e2e.txt
  python -m playwright install chromium
  python -B tests/e2e_browser.py
  ```
- **Testes unitários do Android Companion (JUnit):**
  ```bash
  cd android-companion
  ./gradlew testDebugUnitTest --no-daemon
  ```

---

## 10. Documentação

Toda a documentação técnica, arquitetural, jurídica e histórica está indexada em **[`docs/README.md`](./docs/README.md)**.

Principais referências:
- [Status Oficial do Produto (`v1.0.0`)](./docs/STATUS_FINAL_PRODUTO.md)
- [Regras Financeiras e Estados](./docs/REGRAS_CALCULO_E_ESTADOS.md) | [Auditoria Financeira](./docs/AUDITORIA_FINANCEIRA.md)
- [Android Companion](./android-companion/README.md)
- [Supabase Opcional e RLS](./docs/ARQUITETURA_SUPABASE.md) | [Segurança](./SECURITY.md)
- [Guia de Contribuição](./CONTRIBUTING.md) | [Histórico de Mudanças](./CHANGELOG.md)

---

## 11. Estado Atual e Limitações

- **Versão atual:** `v1.0.0` (PWA publicado e operacional em modo local offline no GitHub Pages).
- **Supabase é opcional:** permanece desabilitado por padrão até a configuração de `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`; ainda não foi validado em uma instância PostgreSQL remota real.
- **Validação física pendente:** testes em aparelho Android físico (captura real sobre Uber, 99 e InDrive e instalação PWA presencial no Chrome Android / Samsung Internet) ainda precisam ser executados.
- **Compatibilidade de leitura de tela:** variações de layout ou proteções `FLAG_SECURE` de aplicativos de transporte podem limitar o OCR; o usuário sempre confere os dados antes de simular.
- **Licenciamento:** a escolha de licença (`LICENSE`) ainda não foi definida pelo responsável ([`docs/legal/REGISTRO_INPI.md`](./docs/legal/REGISTRO_INPI.md)).

---

## 12. Privacidade e Armazenamento dos Dados

- **Local-first por padrão:** todos os dados financeiros ficam armazenados exclusivamente no navegador do usuário (`localStorage`), isolados por perfil local e sem envio para servidores externos.
- **Sem rastreamento nem venda de dados:** o PWA não carrega CDNs nem bibliotecas de telemetria; o Service Worker bloqueia o cache de rotas privadas ou cabeçalhos autenticados.
- **Zero permissão de rede no Android Companion:** o manifesto final remove explicitamente `INTERNET` e `ACCESS_NETWORK_STATE`, não grava screenshots e não registra conteúdo de tela em logs.
- **Backup sob controle do motorista:** como o `localStorage` pode ser apagado ao limpar o navegador, recomenda-se exportar periodicamente o backup JSON na aba **Perfil**.
