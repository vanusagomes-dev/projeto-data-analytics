"""
File: database.py
Project: Imóvel Analytics
Author: vanusagomes-dev-full-stack
Scope: SQLite persistence layer, locale-aware numeric/currency parsing,
schema initialization, and simulation save/list helpers for analise.py.

"""

from __future__ import annotations

# =============================================================================
# 1. IMPORTAÇÕES E DEPENDÊNCIAS
# =============================================================================
# Bibliotecas utilizadas para manipulação de dados, conversão numérica,
# acesso ao SQLite, gerenciamento de conexões e tipagem.

import json
import math
import os
import sqlite3
from contextlib import closing
from typing import Any

# =============================================================================
# 2. CONFIGURAÇÕES GERAIS E CAMINHO DO BANCO DE DADOS
# =============================================================================
# Define o diretório-base do projeto e o caminho do banco SQLite.
# O caminho pode ser sobrescrito por variável de ambiente para permitir
# isolamento entre ambientes de desenvolvimento, testes e produção.

# Caminho do banco SQLite configurável por ambiente para isolar testes ou produção.

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

DB_PATH = os.environ.get(
    "IMOVEL_ANALYTICS_DB",
    os.path.join(BASE_DIR, "imovel_analytics.db"),
)


# =============================================================================
# 3. DEFINIÇÃO DOS CAMPOS COMPLEMENTARES
# =============================================================================
# Centraliza os campos adicionais utilizados na composição financeira
# e nos indicadores operacionais das simulações.


CAMPOS_COMPLEMENTARES_CHAVES = (
    "fgts",
    "pro_soluto",
    "pro_soluto_pre_chaves",
    "pro_soluto_pos_chaves",
    "parcela_bonus_cliente",
    "valor_bonus",
    "aluguel_estimado",
    "tx_adm_pct",
    "iptu",
    "condominio",
    "manutencao",
)

# =============================================================================
# 4. CONVERSÃO E NORMALIZAÇÃO DE VALORES NUMÉRICOS
# =============================================================================
# Converte valores recebidos em diferentes formatos para números float.
# Trata entradas vazias, valores monetários, separadores decimais e milhares,
# além de impedir que valores não finitos sejam propagados pelo sistema.


def converter_numerico(valor: Any, padrao: float = 0.0) -> float:
    """Converte números, strings monetárias ou entradas vazias em float finito."""

    padrao_finito = float(padrao) if math.isfinite(float(padrao)) else 0.0

    if valor is None or isinstance(valor, bool):
        return padrao_finito

    if isinstance(valor, (int, float)):
        numero = float(valor)
        return numero if math.isfinite(numero) else padrao_finito

    texto = str(valor).strip()

    if not texto:
        return padrao_finito

    # Remove símbolos monetários comuns e normaliza separadores decimais pt-BR/en-US.

    texto = texto.replace("R$", "").replace("US$", "").replace("€", "").replace(" ", "")

    if "," in texto and "." in texto:
        texto = texto.replace(".", "").replace(",", ".")

    elif "," in texto:
        texto = texto.replace(",", ".")

    try:
        numero = float(texto)
        return numero if math.isfinite(numero) else padrao_finito

    except ValueError:
        return padrao_finito


# =============================================================================
# 5. EXTRAÇÃO E NORMALIZAÇÃO DOS CAMPOS COMPLEMENTARES
# =============================================================================
# Recupera e normaliza informações complementares da simulação, incluindo
# FGTS, pro-soluto, bônus, aluguel, taxa administrativa e despesas operacionais.
# Os valores são tratados como não negativos antes de serem disponibilizados
# para as demais camadas da aplicação.


def extrair_campos_complementares(payload: dict[str, Any] | None) -> dict[str, float]:
    """Normaliza os campos complementares de cobertura, bônus e operação mensal."""

    origem = dict(payload or {})

    fgts = max(converter_numerico(origem.get("fgts", 0.0)), 0.0)

    pro_soluto_pre = max(converter_numerico(origem.get("pro_soluto_pre_chaves", 0.0)), 0.0)

    pro_soluto_pos = max(converter_numerico(origem.get("pro_soluto_pos_chaves", 0.0)), 0.0)

    pro_soluto = max(
        converter_numerico(origem.get("pro_soluto", pro_soluto_pre + pro_soluto_pos)),
        0.0,
    )

    parcela_bonus = max(
        converter_numerico(
            origem.get("parcela_bonus_cliente", origem.get("valor_bonus", 0.0))
        ),
        0.0,
    )

    return {
        "fgts": fgts,
        "pro_soluto": pro_soluto,
        "pro_soluto_pre_chaves": pro_soluto_pre,
        "pro_soluto_pos_chaves": pro_soluto_pos,
        "parcela_bonus_cliente": parcela_bonus,
        "valor_bonus": parcela_bonus,
        "aluguel_estimado": max(converter_numerico(origem.get("aluguel_estimado", 0.0)), 0.0),
        "tx_adm_pct": max(
            converter_numerico(origem.get("tx_adm_pct", origem.get("tx_adm", 0.0))),
            0.0,
        ),
        "iptu": max(converter_numerico(origem.get("iptu", 0.0)), 0.0),
        "condominio": max(converter_numerico(origem.get("condominio", 0.0)), 0.0),
        "manutencao": max(converter_numerico(origem.get("manutencao", 0.0)), 0.0),
    }


# =============================================================================
# 6. CONFIGURAÇÃO DA PERSISTÊNCIA DE SIMULAÇÕES
# =============================================================================
# Controla a habilitação explícita da gravação de simulações por variável
# de ambiente, mantendo a persistência desativada por padrão.


def persistencia_simulacoes_habilitada() -> bool:
    """Indica se a persistência opcional foi habilitada explicitamente no ambiente."""

    valor = os.environ.get("IMOVEL_ANALYTICS_PERSISTIR_SIMULACOES", "0")

    return str(valor).strip().lower() in {"1", "true", "sim", "yes", "on"}


# =============================================================================
# 7. FUNÇÕES AUXILIARES DE VALIDAÇÃO DE ENTRADA
# =============================================================================
# Interpreta indicadores booleanos e verifica se o payload representa
# uma simulação de teste ou uma entrada sem valores monetários válidos.
# Essas verificações são utilizadas antes da operação de persistência.


def _flag_ativa(valor: Any) -> bool:
    """Interpreta flags JSON sem considerar a string 'false' como verdadeira."""

    if isinstance(valor, bool):
        return valor

    if isinstance(valor, (int, float)):
        return valor != 0

    if valor is None:
        return False

    texto = str(valor).strip().lower()

    return texto in {"1", "true", "sim", "yes", "on"}


def _payload_eh_teste_ou_vazio(payload: dict[str, Any]) -> str | None:
    """Retorna motivo de bloqueio se o payload for de teste ou não tiver base monetária."""

    if (
        _flag_ativa(payload.get("_teste"))
        or _flag_ativa(payload.get("simulacao_teste"))
        or _flag_ativa(payload.get("modo_teste"))
    ):
        return "Simulações de teste não podem ser persistidas."

    valor_imovel = converter_numerico(payload.get("valor_imovel", 0.0))

    valor_negociado = converter_numerico(payload.get("valor_negociado", 0.0))

    if valor_imovel <= 0.0 and valor_negociado <= 0.0:
        return "Simulação vazia ou sem valor base não pode ser persistida."

    return None


# =============================================================================
# 8. CONEXÃO E CONFIGURAÇÃO DO SQLITE
# =============================================================================
# Gerencia a abertura de conexões com o banco de dados, garante a existência
# do diretório de armazenamento e configura os recursos de acesso do SQLite.


def obter_conexao(db_path: str | None = None) -> sqlite3.Connection:
    """Abre conexão SQLite com Row factory, chaves estrangeiras e diretório garantido."""

    caminho = db_path or DB_PATH

    diretorio = os.path.dirname(os.path.abspath(caminho))

    if diretorio:
        os.makedirs(diretorio, exist_ok=True)

    conexao = sqlite3.connect(caminho)

    conexao.row_factory = sqlite3.Row

    conexao.execute("PRAGMA foreign_keys = ON;")

    return conexao


# =============================================================================
# 9. INICIALIZAÇÃO DO BANCO E ESTRUTURA DA TABELA
# =============================================================================
# Define e executa a estrutura SQL responsável pelo armazenamento das
# simulações, incluindo identificador, idioma, valores financeiros,
# sistema de amortização, conteúdo JSON e data de criação.


def inicializar_banco(db_path: str | None = None) -> None:
    """Cria a tabela de simulações no SQLite caso ainda não exista."""

    sql_simulacoes = """
    CREATE TABLE IF NOT EXISTS simulacoes (

        id INTEGER PRIMARY KEY AUTOINCREMENT,

        idioma TEXT NOT NULL DEFAULT 'pt-BR',

        valor_imovel REAL NOT NULL DEFAULT 0.0,

        valor_negociado REAL NOT NULL DEFAULT 0.0,

        financiamento_valor REAL NOT NULL DEFAULT 0.0,

        sistema_amortizacao TEXT NOT NULL DEFAULT 'PRICE',

        payload_json TEXT NOT NULL,

        criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP

    );

    """

    with closing(obter_conexao(db_path)) as conexao:
        conexao.execute(sql_simulacoes)
        conexao.commit()


# =============================================================================
# 10. ALIASES DE COMPATIBILIDADE
# =============================================================================
# Mantém os nomes alternativos utilizados por outras partes da aplicação,
# permitindo que chamadas existentes continuem acessando a inicialização
# do banco sem necessidade de alterar os pontos de integração.


# Aliases mantidos por compatibilidade com hooks esperados por analise.py.

init_db = inicializar_banco

criar_tabelas = inicializar_banco


# =============================================================================
# 11. PERSISTÊNCIA E GRAVAÇÃO DE SIMULAÇÕES
# =============================================================================
# Responsável por validar, normalizar e armazenar os dados das simulações.
# A operação depende da habilitação explícita da persistência e utiliza
# parâmetros SQL para inserir os dados com segurança no banco SQLite.


def salvar_simulacao(
    dados: dict[str, Any],
    resultado: dict[str, Any] | None = None,
    db_path: str | None = None,
) -> int:
    """Persiste uma simulação consolidada e retorna o ID gerado."""

    # Normaliza o payload recebido antes de iniciar a operação de gravação.

    payload = dict(dados or {})

    # Verifica se a persistência foi habilitada explicitamente no ambiente.

    if not persistencia_simulacoes_habilitada():
        raise PermissionError("Persistência de simulações está desabilitada por padrão.")

    # Impede a gravação de dados identificados como testes ou sem valor base.

    motivo_bloqueio = _payload_eh_teste_ou_vazio(payload)

    if motivo_bloqueio is not None:
        raise ValueError(motivo_bloqueio)

    # Incorpora os campos financeiros complementares ao payload da simulação.

    payload.update(extrair_campos_complementares(payload))

    # Inclui o resultado consolidado quando disponibilizado pela aplicação.

    if resultado is not None:
        payload["_resultado"] = resultado

    # Recupera os valores necessários para preencher as colunas principais.

    idioma = str(payload.get("idioma") or "pt-BR")

    valor_imovel = converter_numerico(payload.get("valor_imovel", 0.0))

    valor_negociado = converter_numerico(payload.get("valor_negociado", valor_imovel))

    financiamento_valor = converter_numerico(payload.get("financiamento_valor", 0.0))

    sistema = str(payload.get("sistema_amortizacao") or "PRICE").upper()

    # Garante que a estrutura da tabela esteja inicializada antes da gravação.

    inicializar_banco(db_path)

    with closing(obter_conexao(db_path)) as conexao:
        cursor = conexao.execute(
            """
            INSERT INTO simulacoes (

                idioma,

                valor_imovel,

                valor_negociado,

                financiamento_valor,

                sistema_amortizacao,

                payload_json

            ) VALUES (?, ?, ?, ?, ?, ?)

            """,
            (
                idioma,
                valor_imovel,
                valor_negociado,
                financiamento_valor,
                sistema,
                json.dumps(payload, ensure_ascii=False),
            ),
        )

        conexao.commit()

        return int(cursor.lastrowid)


# =============================================================================
# 12. CONSULTA E LISTAGEM DE SIMULAÇÕES
# =============================================================================
# Recupera os registros mais recentes do banco, respeitando um limite máximo
# de resultados e reconstruindo o payload JSON de cada simulação.
# Trata conteúdos JSON inválidos sem interromper a consulta dos demais registros.


def listar_simulacoes(limite: int = 20, db_path: str | None = None) -> list[dict[str, Any]]:
    """Retorna as simulações mais recentes ordenadas por ID decrescente."""

    # Restringe a quantidade de registros retornados pela consulta.

    limite_seguro = max(1, min(int(limite), 100))

    # Garante que a tabela exista antes de executar a consulta.

    inicializar_banco(db_path)

    with closing(obter_conexao(db_path)) as conexao:
        linhas = conexao.execute(
            """
            SELECT

                id,

                idioma,

                valor_imovel,

                valor_negociado,

                financiamento_valor,

                sistema_amortizacao,

                payload_json,

                criado_em

            FROM simulacoes

            ORDER BY id DESC

            LIMIT ?

            """,
            (limite_seguro,),
        ).fetchall()

    # Prepara a estrutura que receberá os registros convertidos.

    registros: list[dict[str, Any]] = []

    for linha in linhas:

        # Reconstrói o conteúdo JSON armazenado, tratando registros inválidos.

        try:
            payload = json.loads(linha["payload_json"])

        except (TypeError, json.JSONDecodeError):
            payload = {}

        # Organiza os campos de cada registro no formato de retorno da aplicação.

        registros.append(
            {
                "id": int(linha["id"]),
                "idioma": linha["idioma"],
                "valor_imovel": converter_numerico(linha["valor_imovel"]),
                "valor_negociado": converter_numerico(linha["valor_negociado"]),
                "financiamento_valor": converter_numerico(linha["financiamento_valor"]),
                "sistema_amortizacao": linha["sistema_amortizacao"],
                "payload": payload,
                "criado_em": linha["criado_em"],
            }
        )

    return registros

def obter_simulacao(simulacao_id: int) -> dict[str, Any] | None:
    """Recupera uma simulação específica pelo identificador."""
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            """
            SELECT id, criado_em, titulo, empreendimento, valor_imovel,
                   valor_negociado, noi_mensal, cap_rate_pct, fluxo_caixa_mensal,
                   payload_json, resultado_json
            FROM simulacoes
            WHERE id = ?
            """,
            (int(simulacao_id),),
        ).fetchone()
    if row is None:
        return None
    item = dict(row)
    item["payload"] = json.loads(item.pop("payload_json") or "{}")
    item["resultado"] = json.loads(item.pop("resultado_json") or "{}")
    return item
