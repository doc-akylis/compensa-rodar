# Relatório de Organização, Limpeza e Profissionalização do Repositório — Compensa Rodar?

> **Data:** 2026-12-12  
> **Branch de organização:** `chore/repository-cleanup` (a partir da baseline `main` em `ef5aeb0889ff2d1449d4243611b9b2eb1bd0c917`)  
> **Versão do produto mantida (manutenção sem incremento artificial de versão):** `v1.0.0` (PWA `compensa-rodar-cache-v6` / Android Companion `versionCode = 2`)  
> **Aplicação publicada (inalterada nesta etapa):** https://doc-akylis.github.io/compensa-rodar/

---

## 1. Situação Inicial

- **Git:** branch `main` sincronizada com `origin/main` no commit `ef5aeb0889ff2d1449d4243611b9b2eb1bd0c917` (`release: finalize compensa rodar application`), working tree limpo.
- **Aplicação:** PWA funcional offline (`compensa-rodar-cache-v6`), motor financeiro auditado em centavos inteiros, 79 testes Node aprovados, E2E Chrome aprovado e Android Companion `v1.0.0` compilável com 23 testes unitários JVM.
- **Lacunas organizacionais:** ausência de índice central da documentação, competição entre relatórios de etapas antigas e o status oficial, material pedagógico/administrativo (INPI e guia IFAP) misturado na raiz e no `README.md`, ausência de `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md` e ausência de pipeline própria de CI no GitHub Actions.

---

## 2. Problemas Encontrados

1. **Guia herdado do template inicial na raiz:** `GUIA_ALUNO_DEPLOY_INPI.md` descrevia o template genérico antigo (`Meu App IFAP`, `CampoTitulo`, `aluno@ifap.edu.br`), competindo com a apresentação do produto.
2. **README misturando apresentação com ficha administrativa inacabada:** `README.md` continha tabela INPI com placeholders (`[Nome Completo]`, `[DD/MM/AAAA]`, `[Cole aqui...]`) e não exibia as capturas de tela existentes em `assets/screenshots/`.
3. **Documentos históricos competindo com o documento oficial de status:** `docs/STATUS_VERSAO_PITCH.md`, `docs/STATUS_INTEGRACAO_COMPLETA.md` e `docs/ETAPA3_CAPTURA_ANDROID.md` estavam no mesmo nível de `docs/STATUS_FINAL_PRODUTO.md` citando versões antigas de cache (`v3`/`v4`) e contagens antigas de testes.
4. **Inconsistências pontuais de versão de cache na documentação:** `docs/ARQUITETURA_SUPABASE.md` citava `compensa-rodar-cache-v5` e `docs/REGRAS_CALCULO_E_ESTADOS.md` citava `compensa-rodar-cache-v3`, enquanto `sw.js` está em `compensa-rodar-cache-v6`.
5. **Ausência de CI automatizada e dois obstáculos técnicos para Linux CI:**
   - `android-companion/gradlew` estava versionado sem bit executável (`100644`), o que quebraria `./gradlew` em runners Linux;
   - `tests/e2e_browser.py` forçava `channel="chrome"` sem fallback para o Chromium embutido do Playwright e não possuía `tests/requirements-e2e.txt` com versão fixada.
6. **Ausência de governança padrão de repositório:** não havia `docs/README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, mapa técnico dos módulos da raiz (`docs/architecture/MODULOS_RAIZ.md`) nem registro formal do estado pendente de `LICENSE`.

---

## 3. Estrutura Anterior vs. Estrutura Final

### Antes
```text
compensa-rodar/
├── GUIA_ALUNO_DEPLOY_INPI.md        # template antigo IFAP na raiz
├── README.md                        # sem screenshots, com tabela INPI com placeholders
├── index.html, manifest.json, sw.js, style.css, *.js (7 módulos raiz)
├── assets/, src/, backend/, supabase/, android-companion/, tests/
└── docs/
    ├── STATUS_FINAL_PRODUTO.md
    ├── STATUS_INTEGRACAO_COMPLETA.md # histórico misturado
    ├── STATUS_VERSAO_PITCH.md        # histórico misturado
    ├── ETAPA3_CAPTURA_ANDROID.md     # histórico misturado
    ├── ARQUITETURA_SUPABASE.md, AUDITORIA_FINANCEIRA.md, MIGRACAO_DADOS_SUPABASE.md,
    │   REGRAS_CALCULO_E_ESTADOS.md, SEGURANCA_RLS.md
    └── adr/ (4 ADRs)
```

### Depois
```text
compensa-rodar/
├── .github/workflows/ci.yml         # CI separada do deploy GitHub Pages
├── README.md                        # apresentação enxuta (13 seções + screenshots)
├── CHANGELOG.md                     # histórico comprovado pelos commits reais
├── CONTRIBUTING.md                  # regras de contribuição, testes e checklist PR
├── SECURITY.md                      # política de segurança e privacidade
├── .gitignore, .env.example
├── index.html, manifest.json, sw.js, style.css, *.js (7 módulos raiz preservados)
├── assets/, src/, backend/, supabase/, android-companion/
├── tests/
│   ├── *.test.js, helpers.js
│   ├── e2e_browser.py               # fallback Chrome -> Chromium para CI
│   └── requirements-e2e.txt         # playwright==1.65.2
└── docs/
    ├── README.md                    # índice oficial por categoria
    ├── STATUS_FINAL_PRODUTO.md      # fonte única oficial de status do produto
    ├── STATUS_ORGANIZACAO_REPOSITORIO.md
    ├── ARQUITETURA_SUPABASE.md, AUDITORIA_FINANCEIRA.md, MIGRACAO_DADOS_SUPABASE.md,
    │   REGRAS_CALCULO_E_ESTADOS.md, SEGURANCA_RLS.md
    ├── adr/                         # 4 ADRs preservados
    ├── architecture/
    │   └── MODULOS_RAIZ.md          # auditoria dos 7 módulos JS da raiz
    ├── legal/
    │   └── REGISTRO_INPI.md         # modelo INPI + SHA-512 + estado pendente da licença
    └── archive/                     # documentos históricos preservados com aviso
        ├── ETAPA3_CAPTURA_ANDROID.md
        ├── GUIA_ALUNO_TEMPLATE_IFAP.md
        ├── STATUS_INTEGRACAO_COMPLETA.md
        └── STATUS_VERSAO_PITCH.md
```

> **Preservação do GitHub Pages e PWA offline:** `index.html`, `manifest.json`, `sw.js`, `style.css`, `assets/` e os 7 módulos JS da raiz não foram movidos nem alterados, garantindo compatibilidade total com caminhos relativos e com o cache `compensa-rodar-cache-v6`.

---

## 4. Arquivos Movidos e Arquivos Removidos

### Arquivos movidos (via `git mv`, histórico Git preservado)
- `docs/STATUS_VERSAO_PITCH.md` → `docs/archive/STATUS_VERSAO_PITCH.md`
- `docs/STATUS_INTEGRACAO_COMPLETA.md` → `docs/archive/STATUS_INTEGRACAO_COMPLETA.md`
- `docs/ETAPA3_CAPTURA_ANDROID.md` → `docs/archive/ETAPA3_CAPTURA_ANDROID.md`
- `GUIA_ALUNO_DEPLOY_INPI.md` → `docs/archive/GUIA_ALUNO_TEMPLATE_IFAP.md`

### Arquivos removidos
- **Nenhum arquivo foi removido.** Na auditoria estática dos 7 módulos JavaScript da raiz (`docs/architecture/MODULOS_RAIZ.md`), constatou-se **100% de uso ativo** (`0` funções top-level não utilizadas e `0` definições duplicadas), e todos os documentos antigos tinham valor histórico, sendo arquivados em `docs/archive/` com banner de vigência e links relativos corrigidos.
- **Avaliação sobre arquivos de governança:** `CHANGELOG.md`, `CONTRIBUTING.md` e `SECURITY.md` foram criados com conteúdo específico do projeto; `CODE_OF_CONDUCT.md` não foi adicionado por ora para evitar texto genérico sem fórum comunitário ativo; `LICENSE` **não foi criado** deliberadamente, pois a escolha de licença depende de autorização expressa do titular.

---

## 5. Documentação Consolidada, Histórica e Melhorias no README

- **Fonte oficial consolidada:** [`docs/STATUS_FINAL_PRODUTO.md`](./STATUS_FINAL_PRODUTO.md) passou a explicitar todas as sete classificações (*Implementado*, *Testado automaticamente*, *Validado em produção*, *Pendente de teste físico*, *Pendente de infraestrutura externa*, *Descontinuado/legado* e *Planejado ainda não implementado*).
- **Índice central:** [`docs/README.md`](./README.md) agrupa toda a documentação por categoria com 100% dos links verificados.
- **Documentação histórica preservada:** todos os 4 documentos em `docs/archive/` mantêm o conteúdo original com aviso no topo redirecionando para o documento oficial atual.
- **Consistência entre Backend, Supabase e Regras:** `docs/ARQUITETURA_SUPABASE.md`, `docs/REGRAS_CALCULO_E_ESTADOS.md` e `backend/README.md` alinhados ao modo local-first padrão, Supabase opcional, `backend/` como legado/opcional e Service Worker `compensa-rodar-cache-v6`.
- **Android Companion:** [`android-companion/README.md`](../android-companion/README.md) atualizado com pré-requisitos, comandos Windows e Linux/macOS de build/testes, localização do APK (local e artefato CI), instalação ADB, permissões, fluxo `MediaProjection`, limitações de leitura, tratamento de `FLAG_SECURE`, privacidade local e aviso explícito de que não está pronto para Play Store.
- **Melhorias no `README.md`:** reescrito na ordem profissional de 13 seções (leitura em ~1 minuto), incorporando `assets/screenshots/mobile-simulador.png` e `assets/screenshots/desktop-resumo.png`, removendo placeholders administrativos do INPI (movidos para `docs/legal/REGISTRO_INPI.md`) e comunicando honestamente limitações e pendências físicas/externas.

---

## 6. Workflows e Automações Criadas

- **[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)** (independente do deploy do GitHub Pages, `permissions: contents: read`, sem necessidade de segredos, rodando em `push` para `main`, `pull_request` para `main` e `workflow_dispatch`):
  1. **`javascript-and-docs`:** `node --check` em todos os arquivos JS, `node --test tests/*.test.js`, validação automática de todos os links/imagens Markdown, verificação dos arquivos em `manifest.json` e `sw.js` (`ARQUIVOS_ESSENCIAIS`) e varredura de higiene/segredos em arquivos rastreados.
  2. **`e2e-browser`:** Python 3.11 + `pip install -r tests/requirements-e2e.txt` (`playwright==1.65.2`) + `playwright install --with-deps chromium` + `PLAYWRIGHT_CHANNEL=chromium python -B tests/e2e_browser.py`.
  3. **`android-companion`:** JDK 17 (`temurin`) + `gradle/actions/setup-gradle@v4` + `./gradlew testDebugUnitTest` + `./gradlew assembleDebug` + auditoria do manifesto mesclado garantindo ausência de `INTERNET`, `ACCESS_NETWORK_STATE` e `BIND_ACCESSIBILITY_SERVICE` + upload do `app-debug.apk` como artefato (`compensa-rodar-companion-debug-apk`, retenção de 14 dias).
- **Portabilidade auxiliar:** permissão executável (`100755`) em `android-companion/gradlew`, `tests/requirements-e2e.txt` com `playwright==1.65.2` e função `launch_browser()` em `tests/e2e_browser.py` com suporte a `PLAYWRIGHT_CHANNEL` e fallback automático Chrome → Chromium.

---

## 7. Testes e Verificações Executados (Evidências Reais)

| Verificação | Comando / Procedimento | Resultado Real |
| :--- | :--- | :--- |
| Sintaxe JavaScript | `node --check` (43 arquivos `.js`, excl. vendor) | **43/43 aprovados** |
| Suítes automatizadas Node | `node --test tests/*.test.js` (10 suítes) | **79/79 aprovados (0 falhas)** |
| E2E em navegador real Chrome | `python -B tests/e2e_browser.py` | **Aprovado (`E2E_BROWSER_OK`, 0 erros console/página, offline SW v6 OK)** |
| Testes unitários Android (execução limpa) | `.\gradlew.bat :app:testDebugUnitTest --rerun-tasks --no-daemon` | **23/23 aprovados (0 falhas; 25 tasks executadas)** |
| Build APK debug + auditoria manifesto | `.\gradlew.bat assembleDebug --no-daemon` | **Aprovado (`app-debug.apk` = `49.416.535 bytes`; `FORBIDDEN_PERMS=0`)** |
| Links internos, screenshots, `manifest.json` e `sw.js` | Script de auditoria (idêntico à CI) | **0 links quebrados; 41/41 recursos `sw.js` e 100% ícones/screenshots existem** |
| Validação sintática de `.github/workflows/ci.yml` | `yaml.safe_load` (PyYAML) | **YAML válido (3 jobs: `javascript-and-docs`, `e2e-browser`, `android-companion`)** |
| Higiene, `.gitignore`, segredos e diff | Varredura de arquivos rastreados + `git diff --check` | **0 segredos, 0 `.env`/`.apk`/`backend/data` rastreados, `DIFF_CHECK_EXIT=0`** |

---

## 8. Pendências Reais que Continuam Visíveis

- **Teste físico do Android Companion em aparelho real:** pendente de smartphone conectado via ADB para validação presencial de `MediaProjection`, latência OCR e notificações em OEMs.
- **Teste real da leitura sobre Uber, 99 e InDrive:** pendente de execução em aparelho físico com telas reais de ofertas.
- **Teste físico da instalação PWA no Chrome Android:** pendente de confirmação presencial de geração de WebAPK em celular Android real.
- **Teste em Samsung Internet:** pendente de verificação em aparelho físico com Samsung Internet.
- **Validação de migrações e RLS em instância Supabase real:** pendente de criação de projeto Supabase e configuração de `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` pelo responsável.
- **Decisão futura sobre licença do repositório (`LICENSE`):** pendente de definição expressa do titular ([`docs/legal/REGISTRO_INPI.md`](./legal/REGISTRO_INPI.md)).
- **Eventual publicação de APK em uma release oficial:** pendente de validação física e definição de assinatura de release (`keystore`); enquanto isso, o APK debug é gerado apenas como artefato de CI.
- **Abertura manual do Pull Request e primeira execução remota da CI no GitHub:** a ferramenta `gh` CLI não está instalada neste ambiente, portanto a branch `chore/repository-cleanup` foi enviada via `git push`, ficando a abertura do Pull Request a um clique na interface web do GitHub (o que disparará automaticamente `.github/workflows/ci.yml`).

---

## 9. Situação do Git e Entrega

- **Branch:** `chore/repository-cleanup` (branch `main` preservada intacta em `ef5aeb0889ff2d1449d4243611b9b2eb1bd0c917`, sem force push)
- **Commits na branch:**
  1. `6fdb4dd` — `docs: reorganize documentation, archive history, and refresh README`
  2. `f2ec9f4` — `chore: add repository governance docs, changelog, and module audit`
  3. `687289c` — `ci: add GitHub Actions CI workflow for JS, E2E, and Android`
  4. Commit final registrando este relatório (`docs/STATUS_ORGANIZACAO_REPOSITORIO.md`)
- **Publicação da branch:** enviada para `origin/chore/repository-cleanup`.
- **Pull Request:** **não criado automaticamente** devido à ausência da CLI `gh` neste ambiente; pronto para abertura direta em:  
  https://github.com/doc-akylis/compensa-rodar/compare/main...chore/repository-cleanup?expand=1

---

## 10. Veredito Final

**`ORGANIZAÇÃO CONCLUÍDA`**

Todas as reorganizações documentais, auditorias técnicas dos módulos da raiz, arquivos de governança, criação da workflow de CI e as 17 verificações obrigatórias locais foram executadas com 100% de aprovação e sem regressão funcional no PWA offline, no motor financeiro ou no Android Companion. As pendências externas/físicas e o passo de abertura do Pull Request na interface do GitHub (para acionar remotamente a nova CI antes do merge) permanecem registrados de forma transparente acima.
