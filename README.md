# Compensa Rodar? — Calculadora para Motoristas

> **PWA Mobile-First desenvolvida no Curso de Desenvolvimento de Apps (IFAP)**  
> Calculadora de viabilidade de corridas e gestão financeira offline-first para motoristas de aplicativo (Uber, 99, InDrive e Particular).

---

## 1. Descrição Funcional

- **Problema Resolvido:** Motoristas de aplicativo têm poucos segundos para avaliar se uma oferta cobre combustível, manutenção, pneus, taxas de plataforma e custos fixos. O **Compensa Rodar?** calcula em tempo real o lucro estimado, `R$/km`, `R$/hora` e separa ofertas aceitas (em andamento) de viagens efetivamente concluídas no fechamento financeiro.
- **Público-Alvo:** Motoristas de transporte por aplicativo (Uber, 99, InDrive) e motoristas particulares.
- **Principais Funcionalidades:**
  - **Perfis Locais sem Senhas em Texto Puro (`auth.js`):** Troca de perfis locais com isolamento completo de dados por usuário e arquitetura preparada para futuro provedor de backend.
  - **Motor Financeiro v2 (`calculator.js`):** Taxas independentes por plataforma (valor já líquido vs. bruto com taxa `%` e/ou fixa), distância e tempo em embarque/viagem/pós-desembarque, validação estrita PT-BR, separação de manutenção/desgaste e pneus e explicação objetiva do veredito.
  - **Ciclo de Vida Real das Corridas (`dashboard.js`):** Estados `recusada`, `aceita` (em andamento), `concluida` (com dados reais informados no fechamento) e `cancelada`, mantendo o faturamento realizado restrito às corridas concluídas e exportação CSV completa.
  - **Fonte Única de Custos Fixos (`expenses.js`):** Sincronização automática com o simulador e seleção exclusiva entre rateio **Diário**, **Por KM** ou **Por Hora**.
  - **Persistência Segura e Backup JSON (`storage.js`):** Schema v2 com migração de registros v1, tratamento explícito de falhas de gravação e JSON corrompido, backup JSON com checksum e restauração com rollback.
  - **PWA Offline-First (`sw.js`, `assets/tailwind.css`, `assets/icons.js`):** Interface e ícones compilados localmente, sem dependência de CDNs em tempo de execução.

Documentação técnica detalhada das fórmulas e estados: [docs/REGRAS_CALCULO_E_ESTADOS.md](./docs/REGRAS_CALCULO_E_ESTADOS.md).

---

## 2. Link do Aplicativo Online

**Acesse o aplicativo funcionando:** https://doc-akylis.github.io/compensa-rodar/

---

## 3. Tecnologias e Estrutura do Projeto

- **HTML5** semântico ([index.html](./index.html));
- **CSS3 + Tailwind CSS compilado localmente** ([assets/tailwind.css](./assets/tailwind.css), [style.css](./style.css));
- **Ícones SVG locais** ([assets/icons.js](./assets/icons.js));
- **JavaScript (ES6+)** puro modular: `storage.js`, `auth.js`, `expenses.js`, `calculator.js`, `dashboard.js`, `app.js`;
- **PWA** com `manifest.json`, `sw.js` e `assets/icon.svg`;
- **Testes automatizados** com `node:test` em [tests/](./tests).

---

## 4. Como Executar Localmente e Rodar os Testes

Este projeto **não exige etapa de build em runtime nem dependências npm instaladas**:

1. Baixe ou clone o repositório:
   ```bash
   git clone https://github.com/doc-akylis/compensa-rodar.git
   ```
2. Sirva a pasta com um servidor HTTP local (ex.: `python -m http.server 4173` ou Live Server) para habilitar o Service Worker e os recursos PWA.
3. Para executar a suíte de testes automatizados (requer Node.js 18+):
   ```bash
   node --test tests/*.test.js
   ```

---

## 5. Ficha Técnica para Registro no INPI (e-Software)

| Campo | Informação |
| :--- | :--- |
| **Título do Programa** | `Compensa Rodar? — Calculadora para Motoristas` |
| **Linguagens de Programação** | `HTML5`, `CSS3`, `JavaScript` |
| **Tipo de Programa** | `AP-01 — Aplicativo / Software de Gestão Financeira e Calculadora Mobile` |
| **Campo de Aplicação** | `AD-01 / TR-01 — Administração Financeira / Transporte de Passageiros` |
| **Autores (Nome Completo)** | `[Nome Completo do(a) Aluno(a) 1]` |
| **Turma / Instituição** | `Curso de Desenvolvimento de Apps — Instituto Federal do Amapá (IFAP)` |
| **Titularidade** | `[Nome do Titular dos Direitos — Aluno(a) ou Instituição conforme orientação da coordenação]` |
| **Data da Versão Final** | `[DD/MM/AAAA]` |
| **Algoritmo de Hash** | `SHA-512` |
| **Resumo Digital (Hash SHA-512)** | `[Cole aqui o código hexadecimal SHA-512 gerado do arquivo .zip do código-fonte]` |
