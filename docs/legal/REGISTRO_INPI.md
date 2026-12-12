# Registro de Programa de Computador (INPI) e Licenciamento

Este documento reúne o material administrativo de referência para eventual registro do **Compensa Rodar?** no Instituto Nacional da Propriedade Intelectual (INPI) e registra o estado atual de licenciamento do repositório.

> **Importante:** os campos marcados entre colchetes abaixo devem ser preenchidos diretamente pelo(s) autor(es) e titular(es) responsáveis antes do protocolo. Este repositório não preenche nem presume autoria, titularidade, datas administrativas ou enquadramento jurídico.

---

## 1. Situação da Licença do Repositório (`LICENSE`)

- **Estado atual:** **Licença ainda não definida.**
- Nenhum arquivo `LICENSE` foi adicionado ao repositório até que haja decisão expressa do responsável pelo projeto.
- A disponibilidade pública do código no GitHub **não concede automaticamente** autorização de cópia, redistribuição ou reutilização comercial ou não comercial.

---

## 2. Ficha Técnica Modelo para e-Software (INPI)

| Campo | Informação de Referência |
| :--- | :--- |
| **Título do Programa** | `Compensa Rodar? — Plataforma de Gestão Financeira para Motoristas` |
| **Linguagens de Programação** | `HTML5`, `CSS3`, `JavaScript`, `Kotlin`, `SQL` |
| **Tipo de Programa** | `[Definir conforme tabela oficial do INPI]` |
| **Campo de Aplicação** | `[Definir conforme tabela oficial do INPI]` |
| **Autores (Nome Completo)** | `[Preencher nome completo do(s) autor(es)]` |
| **Instituição / Vínculo** | `[Preencher se aplicável]` |
| **Titularidade** | `[Preencher titular dos direitos patrimoniais]` |
| **Data da Versão Final** | `[DD/MM/AAAA]` |
| **Algoritmo de Hash** | `SHA-512` |
| **Resumo Digital (Hash SHA-512)** | `[Preencher após gerar o arquivo .zip da versão congelada]` |

---

## 3. Como Gerar o Resumo Digital SHA-512

1. Gere um arquivo `.zip` contendo o código-fonte limpo da versão a ser registrada (sem pastas de build, `.gradle/`, `node_modules/`, `.env` ou arquivos temporários).
2. Calcule o hash `SHA-512` do arquivo `.zip` gerado:

- **Windows (PowerShell):**
  ```powershell
  Get-FileHash .\compensa-rodar-v1.0.0.zip -Algorithm SHA512
  ```
- **Linux:**
  ```bash
  sha512sum compensa-rodar-v1.0.0.zip
  ```
- **macOS:**
  ```bash
  shasum -a 512 compensa-rodar-v1.0.0.zip
  ```

3. Guarde o arquivo `.zip` original intacto em local seguro. Qualquer alteração de um único byte no `.zip` altera o hash `SHA-512`.

---

## 4. Referência Histórica

O material pedagógico original herdado do template inicial (`pwa-template-ifap`) foi preservado em [`docs/archive/GUIA_ALUNO_TEMPLATE_IFAP.md`](../archive/GUIA_ALUNO_TEMPLATE_IFAP.md).
