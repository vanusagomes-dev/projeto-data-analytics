# Projeto Data Analytics (Imóvel Analytics) — Flask SPA

> **Status:** 🚧 **Em desenvolvimento (WIP)** — Parte das regras de fluxo, régua de datas, alçadas, integrações, visualizações e rotas da API ainda está em evolução. Condições comerciais definitivas dependem de contrato com a construtora e análise bancária.

## Visão Geral e Capacidades

O **Projeto Data Analytics (Imóvel Analytics)** é uma aplicação web SPA em Flask (**Python, HTML, CSS e JavaScript**)para análise de imóveis, análise de valores de imóveis e financeira, modelagem de fluxos de pagamento, cálculo de indicadores, persistência local em SQLite e visualização interativa.

### O que o projeto oferece
- **Modelagem e cálculo financeiro:** equivalência de fluxos, simulação de parcelas, métricas de retorno e suporte à tomada de decisão (`calculos.py`, `indicadores.py`, `investimentos.py`).

- **Camada analítica:** consolidação e cruzamento de dados de imóveis e cenários (`analise.py`).

- **Persistência local:** acesso e estruturação de dados via SQLite (`database.py`), com bancos locais mantidos fora do controle de versão.

- **Interface e orquestração front-end:**
  - `templates/index.html`: estrutura base da interface web.
  - `static/css/style.css`: folhas de estilo da aplicação.
  - `static/javascript/cadastro-fluxo.js`: orquestração de etapas de cadastro, ancoragem de `mensal_pos` após marcadores anteriores (`obra`, `mensais`, `anuais`), preenchimento de colunas min/max, régua de datas, alçadas, repasse e integração com cálculo de fluxo.
  - `static/javascript/dashboard.js`: normalização de payloads, sincronização de campos UI/API, mapas/visualizações e renderização gráfica.
- **Garantia de qualidade:** suíte de testes automatizados com `pytest` (`tests/test_equivalencia_calculos.py`, `tests/test_sistema.py`).

## Estrutura do Repositório

```text
📁 projeto-data-analytics/
├── 📁 data/
│   └── 🗄️ imoveis.db                        # 🚫 Ignorado (.gitignore) — banco SQLite local
├── 📁 static/
│   ├── 📁 css/
│   │   └── 🎨 style.css                     # Estilos da interface
│   └── 📁 javascript/
│       ├── ⚙️ cadastro-fluxo.js             # Orquestração de fluxo, datas, alçadas e repasse
│       └── 📊 dashboard.js                  # Normalização, mapas e gráficos
├── 📁 templates/
│   └── 🌐 index.html                        # Template principal da aplicação
├── 📁 tests/
│   ├── 🧪 test_equivalencia_calculos.py     # Testes de equivalência matemática
│   └── 🧪 test_sistema.py                   # Testes integrados do sistema
├── 🛡️ .gitignore                            # Regras de exclusão de artefatos locais
├── 🐍 analise.py                            # Pipeline de análise de dados
├── 🧮 calculos.py                           # Regras e motores de cálculo financeiro
├── 🗄️ database.py                           # Camada de persistência e conexão SQLite
├── 🗄️ imovel_analytics.db                   # 🚫 Ignorado (.gitignore) — banco SQLite local
├── 📈 indicadores.py                        # Cálculo de métricas e KPIs
├── 💼 investimentos.py                      # Simulações e análises de investimento
├── 📄 LICENSE                               # Licença do repositório
├── ⚙️ pyproject.toml                        # Configuração do pytest (pythonpath e testpaths)
├── 📖 README.md                             # Documentação técnica do projeto
└── 📦 requirements.txt                      # Dependências Python do ambiente
```

## Acesso, Instalação e Fluxo Operacional

### Etapa 1 — Obtenção do código e acesso ao repositório
1. Clone o repositório via Git (ou baixe o pacote da branch de trabalho):
   ```bash
   git clone https://github.com/vanusagomes-dev/imoveis_analytics_flask_spa.git
cd imoveis_analytics_flask_spa
   ```
2. Verifique os arquivos rastreados e confirme que `venv/`, `.pytest_cache/`, `data/imoveis.db` e `imovel_analytics.db` não estão versionados:
   ```bash
   git status
   ```

### Etapa 2 — Isolamento de ambiente e dependências
1. Crie e ative o ambiente virtual Python na raiz do projeto:
   ```bash
   python -m venv venv
   ```
   - **Windows (PowerShell):**
     ```powershell
     .\venv\Scripts\Activate.ps1
     ```
   - **Linux / macOS:**
     ```bash
     source venv/bin/activate
     ```
2. Instale as dependências declaradas:
   ```bash
   pip install --upgrade pip
   pip install -r requirements.txt
   ```

### Etapa 3 — Configuração de testes e variáveis locais
1. Confirme que `pyproject.toml` mantém a resolução de imports na raiz e o diretório de testes:
   ```toml
   [tool.pytest.ini_options]
   pythonpath = ["."]
   testpaths = ["tests"]
   ```
2. Se o ambiente exigir variáveis locais, crie um `.env` na raiz (ignorado pelo `.gitignore`; mantenha `.env.example` sem segredos caso seja versionado).

### Etapa 4 — Preparação de dados locais (fora do Git)
1. Garanta a presença dos bancos SQLite locais no ambiente de execução (`data/imoveis.db` e `imovel_analytics.db`), gerados ou importados localmente conforme o fluxo de ingestão de `database.py`.
2. Arquivos auxiliares de transação do SQLite (`*.db-journal`, `*.db-wal`, `*.db-shm`) permanecem ignorados automaticamente.

### Etapa 5 — Execução da suíte de testes
Execute os testes a partir da raiz do repositório:
```bash
pytest -v
```
- `tests/test_equivalencia_calculos.py`: valida consistência numérica e equivalência entre regras de cálculo.
- `tests/test_sistema.py`: valida integração entre módulos, fluxo de dados e comportamento esperado.

### Etapa 6 — Execução da aplicação e uso da interface
1. Suba o servidor/entrypoint conforme a camada de rotas configurada no ambiente (com o `venv` ativo).
2. Acesse a interface via `templates/index.html` servida pela aplicação:
   - Preencha os parâmetros de fluxo e valide a ancoragem de `mensal_pos` após os marcadores anteriores (`obra`, `mensais`, `anuais`) e os limites min/max em `static/javascript/cadastro-fluxo.js`.
   - Consulte os consolidados, indicadores e visualizações renderizadas por `static/javascript/dashboard.js`.

### Etapa 7 — Contribuição, versionamento e governança (WIP)
1. Trabalhe em branch dedicada a partir da branch principal.
2. Execute `pytest` antes de cada commit.
3. Realize commits manuais e atômicos, preservando artefatos locais fora do índice:
   ```bash
   git add .gitignore pyproject.toml README.md
   git commit -m "docs(wip): adiciona documentação técnica e estrutura do projeto"
   ```

