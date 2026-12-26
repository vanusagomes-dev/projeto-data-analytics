"""
File: database.py
Project: Imóvel Analytics
Author: vanusagomes-dev-full-stack
Scope: SQLite persistence layer, locale-aware numeric/currency parsing,
       schema initialization, and simulation save/list helpers for analise.py.
"""

from __future__ import annotations

import json
import math
import os
import sqlite3
from typing import Any

# Caminho do banco SQLite configurável por ambiente para isolar testes ou produção.
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get(
    "IMOVEL_ANALYTICS_DB",
    os.path.join(BASE_DIR, "imovel_analytics.db"),
)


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

    with obter_conexao(db_path) as conexao:
        conexao.execute(sql_simulacoes)
        conexao.commit()


# Aliases mantidos por compatibilidade com hooks esperados por analise.py.
init_db = inicializar_banco
criar_tabelas = inicializar_banco


def salvar_simulacao(
    dados: dict[str, Any],
    resultado: dict[str, Any] | None = None,
    db_path: str | None = None,
) -> int:
    """Persiste uma simulação consolidada e retorna o ID gerado."""
    payload = dict(dados or {})
    if resultado is not None:
        payload["_resultado"] = resultado

    idioma = str(payload.get("idioma") or "pt-BR")
    valor_imovel = converter_numerico(payload.get("valor_imovel", 0.0))
    valor_negociado = converter_numerico(payload.get("valor_negociado", valor_imovel))
    financiamento_valor = converter_numerico(payload.get("financiamento_valor", 0.0))
    sistema = str(payload.get("sistema_amortizacao") or "PRICE").upper()

    inicializar_banco(db_path)
    with obter_conexao(db_path) as conexao:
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


def listar_simulacoes(limite: int = 20, db_path: str | None = None) -> list[dict[str, Any]]:
    """Retorna as simulações mais recentes ordenadas por ID decrescente."""
    limite_seguro = max(1, min(int(limite), 100))
    inicializar_banco(db_path)

    with obter_conexao(db_path) as conexao:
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

    registros: list[dict[str, Any]] = []
    for linha in linhas:
        try:
            payload = json.loads(linha["payload_json"])
        except (TypeError, json.JSONDecodeError):
            payload = {}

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
