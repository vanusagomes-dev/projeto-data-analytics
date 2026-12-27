
# 🏢 Projeto Data Analytics (Imóvel Analytics)

**Aplicação web SPA desenvolvida com Flask para análise de imóveis e de valores de imóveis,, modelagem de fluxos financeiros, indicadores e visualização de dados.**

> **Status:** 🚧 Em desenvolvimento (WIP). Parte das regras de fluxo, régua de datas, alçadas, integrações, visualizações e rotas da API ainda está em evolução.

> **⚠️ Atenção:** esta aplicação apresenta simulações estimativas, não valores definitivos nem aprovação de crédito. As condições reais dependem da documentação do cliente, da aprovação formal do banco e da confirmação das condições comerciais e contratuais do imóvel com a construtora. Consulte [este aviso completo sobre simulações](#️-aviso-sobre-simulações-e-valores-definitivos).

---

## 📑 Sumário

- [📌 Visão geral e capacidades](#-visão-geral-e-capacidades)
- [⚠️ Aviso sobre simulações e valores definitivos](#️-aviso-sobre-simulações-e-valores-definitivos)
- [🔄 Arquitetura e fluxo de funcionamento](#-arquitetura-e-fluxo-de-funcionamento)
- [🏗️ Estrutura do repositório](#️-estrutura-do-repositório)
- [🚀 Instalação e configuração](#-instalação-e-configuração)
  - [Etapa 1 — Obtenção do código](#etapa-1--obtenção-do-código)
  - [Etapa 2 — Higiene do repositório](#etapa-2--higiene-do-repositório)
  - [Etapa 3 — Ambiente virtual e dependências](#etapa-3--ambiente-virtual-e-dependências)
  - [Etapa 4 — Testes e variáveis locais](#etapa-4--testes-e-variáveis-locais)
  - [Etapa 5 — Bancos de dados locais](#etapa-5--bancos-de-dados-locais)
  - [Etapa 6 — Execução dos testes](#etapa-6--execução-dos-testes)
  - [Etapa 7 — Execução da aplicação](#etapa-7--execução-da-aplicação)
  - [Etapa 8 — Contribuição e versionamento](#etapa-8--contribuição-e-versionamento)
- [🛠️ Tecnologias utilizadas](#️-tecnologias-utilizadas)
- [🗄️ Banco de dados e relatórios](#️-banco-de-dados-e-relatórios)
- [🔐 Segurança e LGPD](#-segurança-e-lgpd)
- [👩‍💻 Desenvolvedora](#-desenvolvedora)
- [⭐ Apoie este projeto](#-apoie-este-projeto)
- [📄 Licença](#-licença)

---

## 📌 Visão geral e capacidades

O **Projeto Data Analytics (Imóvel Analytics)** é uma aplicação web SPA em **Flask** (Python, HTML, CSS e JavaScript) voltada à análise de imóveis, análise de valores imobiliários e financeiros, modelagem de fluxos de pagamento, cálculo de indicadores, persistência local em SQLite e visualização interativa.

### Principais capacidades

- Análise e consolidação de dados imobiliários e financeiros.
- Modelagem de fluxos de pagamento e régua de datas.
- Cálculo e apresentação de indicadores e métricas.
- Organização de alçadas, repasses e parâmetros comerciais.
- Persistência local em bancos SQLite.
- Visualizações, mapas e gráficos na interface web.
- Testes de equivalência matemática e integração entre módulos.

### Organização por camada

| Camada | Módulos / arquivos | Responsabilidade |
|---|---|---|
| **Cálculo financeiro** | `calculos.py`, `indicadores.py`, `investimentos.py` | Equivalência de fluxos, simulação de parcelas, métricas de retorno e suporte à análise. |
| **Camada analítica** | `analise.py` | Consolidação e cruzamento de dados de imóveis e cenários; configuração de opções JSON e da chave secreta Flask. |
| **Persistência local** | `database.py`, `data/imoveis.db`, `imovel_analytics.db` | Conexão SQLite e armazenamento local, mantendo os bancos de dados fora do Git. |
| **Interface e front-end** | `templates/index.html`, `static/css/style.css`, `static/javascript/cadastro-fluxo.js`, `static/javascript/dashboard.js` | Formulários, régua de datas, alçadas, repasse, normalização, mapas e gráficos. |
| **Qualidade** | `tests/test_equivalencia_calculos.py`, `tests/test_sistema.py` | Verificações numéricas, equivalência matemática e integração com `pytest`. |

---

## ⚠️ Aviso sobre simulações e valores definitivos

Os cálculos, indicadores, projeções, parcelas e valores exibidos pelo **Imóvel Analytics** têm finalidade exclusivamente informativa e estimativa. Eles servem como referência inicial para análise e planejamento, com base nos dados inseridos e nas regras disponíveis na versão utilizada.

**Os resultados não são uma confirmação dos valores que serão efetivamente contratados.** A definição das condições reais depende, em conjunto, de:

1. **Documentação do cliente:** entrega dos documentos solicitados e análise cadastral, financeira e de elegibilidade.
2. **Instituição financeira:** avaliação do perfil, enquadramento, capacidade de pagamento, taxas, prazos, subsídios e aprovação formal do financiamento.
3. **Construtora:** confirmação da tabela comercial vigente, disponibilidade da unidade, condições de entrada, parcelas, reajustes, repasses e demais condições previstas na proposta e no contrato.
4. **Formalização:** validação e assinatura dos instrumentos contratuais aplicáveis.

Até que essas etapas sejam concluídas, todos os números devem ser considerados **estimativas sujeitas a alteração**. A aplicação não concede crédito, não substitui a análise da instituição financeira e não substitui a proposta, a tabela comercial ou o contrato emitido pela construtora.

---

## 🔄 Arquitetura e fluxo de funcionamento

A aplicação utiliza uma arquitetura modular, separando interface, processamento analítico e financeiro, persistência e visualização.

### Fluxo principal

```text
                 USUÁRIO
                    │
                    ▼
             INTERFACE WEB
          HTML / CSS / JavaScript
                    │
                    ▼
             APLICAÇÃO FLASK
                analise.py
                    │
          ┌─────────┼──────────┐
          │         │          │
          ▼         ▼          ▼
      calculos.py indicadores.py investimentos.py
          │         │          │
          └─────────┼──────────┘
                    │
                    ▼
              database.py
                    │
                    ▼
                 SQLITE
                    │
                    ▼
        DASHBOARD / MAPAS / GRÁFICOS
```

### Etapas do processamento

1. **Entrada de dados:** a interface recebe parâmetros imobiliários, financeiros e comerciais.
2. **Processamento:** os módulos Python executam as regras e os cálculos disponíveis.
3. **Persistência:** os dados aplicáveis são armazenados localmente em SQLite.
4. **Apresentação:** a interface consolida informações, indicadores e visualizações.

O fluxo específico depende dos módulos e das rotas habilitados na versão em execução.

---

## 🏗️ Estrutura do repositório

A estrutura abaixo representa a organização documentada do projeto. Bancos locais e arquivos de ambiente permanecem fora do versionamento.

```text
projeto-data-analytics/
├── data/
│   └── imoveis.db                  # Banco SQLite local; não versionar
├── static/
│   ├── css/
│   │   └── style.css               # Estilos da interface
│   └── javascript/
│       ├── cadastro-fluxo.js       # Fluxo, datas, alçadas e repasse
│       └── dashboard.js            # Normalização, mapas e gráficos
├── templates/
│   └── index.html                  # Template principal
├── tests/
│   ├── test_equivalencia_calculos.py
│   └── test_sistema.py
├── .gitignore
├── analise.py                      # Pipeline analítico e configuração Flask
├── calculos.py                     # Cálculos financeiros
├── database.py                     # Persistência e conexão SQLite
├── imovel_analytics.db             # Banco SQLite local; não versionar
├── indicadores.py                  # Indicadores e KPIs
├── investimentos.py                # Simulações e análises de investimento
├── LICENSE
├── pyproject.toml                  # Configuração do pytest
├── README.md
└── requirements.txt
```

> **Separação das linguagens:** Python permanece nos arquivos `.py`, HTML nos arquivos `.html`, CSS nos arquivos `.css` e JavaScript nos arquivos `.js`. Cada linguagem mantém seu próprio arquivo.

---

## 🚀 Instalação e configuração

Esta seção apresenta a sequência recomendada para obter o código, preparar o ambiente, configurar variáveis locais, verificar os bancos de dados, executar os testes e iniciar a aplicação.

### Etapa 1 — Obtenção do código

Clone o repositório e entre na pasta do projeto:

```bash
git clone https://github.com/vanusagomes-dev/projeto-data-analytics.git
cd projeto-data-analytics
```

### Etapa 2 — Higiene do repositório

Antes de instalar ou executar o projeto, confira se ambientes virtuais, caches, arquivos `.env` e bancos de dados locais não estão versionados.

**Itens que devem permanecer fora do Git:**

- `venv/`
- `.venv/`
- `.pytest_cache/`
- `.env`
- `data/imoveis.db`
- `imovel_analytics.db`
- Arquivos auxiliares SQLite: `*.db-journal`, `*.db-wal` e `*.db-shm`.

Verifique se algum desses itens já está rastreado:

```bash
git ls-files -- venv/ .venv/ .pytest_cache/ .env data/imoveis.db imovel_analytics.db
```

O comando não deve retornar arquivos. Caso retorne algum item, remova-o apenas do índice do Git, preservando a cópia local:

```bash
git rm -r --cached --ignore-unmatch venv .venv .pytest_cache .env data/imoveis.db imovel_analytics.db
```

Confirme também a situação geral do repositório:

```bash
git status
```

Confira se o `.gitignore` contém regras equivalentes às seguintes:

```gitignore
venv/
.venv/
.pytest_cache/
.env
data/imoveis.db
imovel_analytics.db
*.db-journal
*.db-wal
*.db-shm
```

### Etapa 3 — Ambiente virtual e dependências

Crie o ambiente virtual Python na raiz do projeto:

```bash
python -m venv venv
```

**Windows — PowerShell:**

```powershell
.\venv\Scripts\Activate.ps1
```

**Windows — Prompt de Comando (CMD):**

```cmd
venv\Scripts\activate.bat
```

**Linux / macOS:**

```bash
source venv/bin/activate
```

Com o ambiente virtual ativado, atualize o gerenciador de pacotes e instale as dependências:

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### Etapa 4 — Testes e variáveis locais

#### Configuração do pytest

Confira se o arquivo `pyproject.toml`, localizado na raiz do projeto, contém a configuração de testes esperada:

```toml
[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]
```

Essa configuração orienta a resolução de imports a partir da raiz e indica ao pytest o diretório de testes.

#### Chave secreta Flask — `SECRET_KEY`

No arquivo `analise.py`, a configuração documentada é:

```python
app.json.sort_keys = False
app.secret_key = os.environ.get("SECRET_KEY") or os.urandom(32).hex()
```

**Como funciona:**

- Se `SECRET_KEY` estiver definida no ambiente, a aplicação utiliza esse valor.
- Caso contrário, `os.urandom(32).hex()` gera uma chave aleatória de 32 bytes, representada por 64 caracteres hexadecimais.
- Como o fallback é gerado novamente a cada inicialização, sessões anteriores podem ser invalidadas após reiniciar a aplicação.
- A `SECRET_KEY` protege mecanismos de sessão e assinatura do Flask; não é uma senha de login do usuário.

**1. Gere uma chave aleatória de 32 bytes (64 caracteres hexadecimais).**

Python — opção recomendada:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Windows — PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$key = [BitConverter]::ToString($bytes).Replace("-", "").ToLower()
$rng.Dispose()
$key
```

Linux / macOS — Bash:

```bash
openssl rand -hex 32
```

**2. Salve o valor no arquivo `.env`, na raiz do projeto.**

```dotenv
SECRET_KEY=COLE_AQUI_OS_64_CARACTERES_HEXADECIMAIS
```

Não versione o `.env` nem compartilhe a chave real. Caso o arquivo `.env` seja utilizado, mantenha-o ignorado pelo `.gitignore`.

**3. Valide o formato.**

- Exatamente 64 caracteres.
- Somente caracteres de `0` a `9` e de `a` a `f`.
- Sem espaços extras ou aspas desnecessárias.
- Um valor próprio para cada ambiente.

#### Carregamento da variável antes de iniciar o Flask

O Flask não carrega automaticamente qualquer arquivo `.env` apenas por ele existir. Se o ponto de entrada não fizer esse carregamento por meio da configuração do projeto, disponibilize a variável no processo antes de iniciar a aplicação.

Windows — PowerShell:

```powershell
Get-Content .env | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable(
            $matches[1].Trim(),
            $matches[2].Trim(),
            'Process'
        )
    }
}
```

Linux / macOS — Bash:

```bash
set -a
source .env
set +a
```

Após carregar a variável, inicie a aplicação pelo ponto de entrada configurado no projeto. A interface é servida pela aplicação Flask a partir do template `templates/index.html`.

### Etapa 5 — Bancos de dados locais

Garanta que os bancos SQLite necessários estejam disponíveis no ambiente de execução:

| Banco de dados | Finalidade documentada |
|---|---|
| `data/imoveis.db` | Armazenamento local de dados imobiliários |
| `imovel_analytics.db` | Persistência local dos dados de análise e indicadores |

Os bancos devem ser gerados ou importados localmente conforme o fluxo de ingestão implementado em `database.py`.

**Importante:** não publique bancos que contenham informações comerciais, registros de clientes, simulações ou outros dados internos. Os arquivos auxiliares do SQLite (`*.db-journal`, `*.db-wal` e `*.db-shm`) também devem permanecer fora do versionamento.

### Etapa 6 — Execução dos testes

Com o ambiente virtual ativado, execute a suíte a partir da raiz do repositório:

```bash
pytest -v
```

O parâmetro `-v` exibe detalhadamente os testes executados.

| Arquivo de teste | Objetivo documentado |
|---|---|
| `tests/test_equivalencia_calculos.py` | Verificar consistência numérica e equivalência entre regras de cálculo |
| `tests/test_sistema.py` | Verificar integração entre módulos, fluxo de dados e comportamentos esperados |

A execução dos testes ajuda a identificar regressões e verificar os comportamentos cobertos pela suíte.

### Etapa 7 — Execução da aplicação

Com as dependências instaladas e o ambiente virtual ativado, inicie o servidor pelo ponto de entrada configurado no projeto.

A interface é disponibilizada pela aplicação Flask por meio de `templates/index.html`.

**Principais componentes do front-end:**

| Arquivo | Responsabilidade documentada |
|---|---|
| `templates/index.html` | Estrutura da interface e dos formulários |
| `static/javascript/cadastro-fluxo.js` | Cadastro e validação dos parâmetros do fluxo |
| `static/javascript/dashboard.js` | Consolidação de indicadores e visualizações |

**Fluxo de utilização:**

1. Acesse a interface pelo navegador, conforme o endereço configurado no servidor.
2. Preencha os parâmetros de cadastro e do fluxo.
3. Confira datas, alçadas, repasse e limites.
4. Consulte os indicadores e consolidados no dashboard.
5. Considere os resultados como estimativas, observando o aviso sobre condições definitivas apresentado neste README.

### Etapa 8 — Contribuição e versionamento

Para preservar a organização e a integridade do repositório:

- 🌿 Trabalhe em uma branch dedicada, criada a partir da branch principal.
- 🧪 Execute `pytest` antes de cada commit.
- 🔍 Revise as alterações antes de adicioná-las ao índice.
- 📦 Prefira commits pequenos, objetivos e rastreáveis.
- 🔐 Mantenha `.env`, bancos locais e dados sensíveis fora do versionamento.
- 📝 Atualize o README quando a estrutura ou as funcionalidades do projeto mudarem.

**Exemplo de commit documental:**

```bash
git add .gitignore pyproject.toml README.md
git commit -m "docs(wip): atualiza documentação técnica do projeto"
```

O uso de caminhos explícitos em `git add` ajuda a selecionar somente os arquivos desejados, evitando adicionar acidentalmente bancos de dados ou outros artefatos locais.

---

## 🛠️ Tecnologias utilizadas

| Camada | Tecnologia | Utilização |
|---|---|---|
| Backend | Python 3 | Processamento e regras da aplicação |
| Framework | Flask | Rotas e integração web |
| Persistência | SQLite | Armazenamento relacional local |
| Front-end | HTML5 | Estrutura da interface |
| Estilização | CSS3 | Layout, Grid, Flexbox e responsividade |
| Interatividade | JavaScript | Interação com formulários e visualizações |
| Análise financeira | Módulos Python do projeto | Cálculos, indicadores e análises |
| Testes | pytest | Execução da suíte de testes |
| Versionamento | Git e GitHub | Controle de versões e colaboração |
| Ambiente | Visual Studio Code | Edição e manutenção do projeto |

---

## 🗄️ Banco de dados e relatórios

A aplicação utiliza bancos SQLite locais para persistência dos dados do projeto.

### Bancos documentados

- **`data/imoveis.db`:** banco local de dados imobiliários.
- **`imovel_analytics.db`:** banco local utilizado para dados de análise e indicadores.

A conexão e o fluxo de persistência são centralizados no módulo `database.py`.

> A geração de relatórios ou exportações deve ser descrita conforme os módulos efetivamente presentes e habilitados no repositório. Esta documentação não presume formatos de exportação que não estejam confirmados no material fornecido.

---

## 🔐 Segurança e LGPD

O projeto pode lidar com dados imobiliários, comerciais e informações relacionadas a clientes. O armazenamento e o uso dessas informações devem observar os princípios e obrigações aplicáveis da Lei Geral de Proteção de Dados Pessoais — LGPD (Lei nº 13.709/2018).

**Boas práticas:**

- Não publicar dados pessoais ou financeiros de clientes no GitHub.
- Não versionar bancos SQLite com informações reais.
- Não compartilhar arquivos `.env` ou chaves secretas.
- Restringir o acesso aos bancos e relatórios locais.
- Manter cópias de segurança protegidas.
- Utilizar os dados somente para finalidades legítimas e compatíveis com o atendimento.

---

## 👩‍💻 Desenvolvedora

**Vanusa Pereira Gomes** — Administradora e especialista em vendas de apartamentos em São Paulo, em trajetória de integração entre Administração, mercado imobiliário e Tecnologia da Informação.

### Formação e desenvolvimento profissional

- Microsoft Azure.
- Gestão de Estrutura de TI.
- Python — FIAP.
- Estudos de Ciência da Computação com referências ao CS50 e à Fundação Estudar.

### Tecnologias em desenvolvimento

Python, SQL, Flask, HTML, CSS, JavaScript, aplicações web, análise de dados, automação e Git/GitHub.

**GitHub:** [@vanusagomes-dev](https://github.com/vanusagomes-dev)

**Repositório:** [projeto-data-analytics](https://github.com/vanusagomes-dev/projeto-data-analytics)

---

## ⭐ Apoie este projeto

Projeto desenvolvido por **Vanusa Pereira Gomes**, integrando Administração, mercado imobiliário, programação e tecnologia na construção de soluções digitais.

Se este projeto despertou seu interesse, foi útil ou chamou sua atenção, considere deixar uma ⭐ no GitHub!

Sua estrela representa reconhecimento, incentivo e apoio à continuidade e à evolução deste trabalho.

**Obrigada por acompanhar e apoiar meu projeto!** 💙✨

---

## 📄 Licença

Este projeto está disponibilizado sob a licença **MIT**, conforme os termos descritos no arquivo `LICENSE` do repositório.

Copyright © 2026 Vanusa Pereira Gomes.


