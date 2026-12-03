w# Compensa Rodar? — Calculadora para Motoristas

> **PWA Mobile-First desenvolvida no Curso de Desenvolvimento de Apps (IFAP)**  
> Calculadora de viabilidade de corridas em tempo real e gestão financeira para motoristas de aplicativo (Uber, 99, InDrive e Particular).

---

## 1. Descrição Funcional

- **Problema Resolvido:** Motoristas de aplicativo frequentemente têm poucos segundos para aceitar ou recusar uma corrida sem saber se o valor oferecido cobre combustível, manutenção e custos fixos do veículo. O **Compensa Rodar?** calcula instantaneamente o lucro líquido real, o ganho por km e o ganho por hora antes de aceitar a oferta.
- **Público-Alvo:** Motoristas de transporte por aplicativo (Uber, 99, InDrive) e motoristas particulares que utilizam veículo próprio ou alugado.
- **Principais Funcionalidades:**
  - **Cadastro, Login e Perfil Local (`auth.js`):** Criação de conta, autenticação local, edição de perfil e isolamento dos dados de veículo, corridas e despesas por usuário no `localStorage`.
  - **Simulador em Tempo Real (`calculator.js`):** Seleção rápida de plataforma, entrada de valor bruto, tempo e distâncias (até o embarque e da viagem), exibindo veredito automático (`COMPENSA RODAR!`, `CORRIDA RAZOÁVEL` ou `NÃO COMPENSA!`) e Raio-X de custos.
  - **Fechamento Financeiro e Histórico (`dashboard.js`):** Filtros (`Só Hoje` e `Ver Tudo`), resumo consolidado (lucro líquido, faturamento bruto, custos, taxa de aceitação, distância e horas rodadas), exclusão de registros e exportação para **CSV** compatível com Excel.
  - **Rateio de Custos Fixos Mensais (`expenses.js`):** Cadastro de despesas fixas mensais (parcela/aluguel, seguro, impostos, internet etc.), slider de dias trabalhados no mês (15 a 30 dias) e aplicação automática do custo fixo diário na calculadora.
  - **Configuração do Veículo e Metas (`app.js`):** Definição de modelo, preço do combustível, consumo médio (km/L), reserva de manutenção/km, meta de km/dia e metas mínimas de `R$/km` e `R$/hora`.
  - **PWA Instalável:** Interface responsiva *Mobile-First* com `manifest.json` e Service Worker (`sw.js`) em estratégia *Network-First*.

---

## 2. Link do Aplicativo Online

**Acesse o aplicativo funcionando:** https://doc-akylis.github.io/compensa-rodar/ *(após ativar o GitHub Pages no repositório)*

---

## 3. Tecnologias e Estrutura do Projeto

- **HTML5** semântico ([index.html](./index.html));
- **CSS3 + Tailwind CSS (CDN)** + tema global e animações ([style.css](./style.css));
- **Lucide Icons (CDN)** para iconografia;
- **JavaScript (ES6+)** modular em arquivos dedicados:
  - `storage.js` — persistência em `localStorage` isolada por usuário e utilitários de formatação/segurança;
  - `auth.js` — registro, login, sessão e perfil;
  - `calculator.js` — motor de cálculo e simulador em tempo real;
  - `dashboard.js` — fechamento financeiro, histórico e exportação CSV;
  - `expenses.js` — despesas fixas mensais e rateio diário;
  - `app.js` — orquestração, navegação e configuração do veículo;
- **PWA** com `manifest.json`, `sw.js` e ícone vetorial em `assets/icon.svg`.

---

## 4. Ficha Técnica para Registro no INPI (e-Software)

Preencha os campos pendentes entre `[colchetes]` antes de gerar o pacote `.zip` final e enviar para o registro no **INPI**:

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

---

## 5. Como Executar Localmente

Este projeto **não precisa de instalação nem etapa de build**:

1. Baixe ou clone esta pasta no seu computador.
2. Abra a pasta com um servidor local (ex.: extensão **Live Server** no VS Code, `npx serve` ou `python -m http.server`) para que o Service Worker e os recursos PWA funcionem corretamente.
3. Para publicar online e gerar o hash do INPI, siga as instruções em [GUIA_ALUNO_DEPLOY_INPI.md](./GUIA_ALUNO_DEPLOY_INPI.md).
