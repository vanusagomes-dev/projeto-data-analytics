"""
File: test_sistema.py
Project: Imóvel Analytics
Author: vanusagomes-dev-full-stack
Scope: Integration and API tests for SPA routes, healthcheck, isolated
       SQLite initialization, and JSON endpoints for flow, credit limits,
       and independent broker-exclusive commissions.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

import analise
import database
from calculos import (
    IDIOMAS_SUPORTADOS,
    PAPEIS_COMISSAO_APENAS,
    PAPEIS_REPASSE,
    calcular_fluxo_completo,
    calcular_repasse_comissoes,
    validar_alcada_credito,
)

ORDEM_COMISSOES_ESPERADA = [
    "corretor",
    "gerente",
    "gestor",
    "superintendente",
    "construtora",
]


def _criar_template_minimo(tmp_path: Path, monkeypatch) -> None:
    """Cria um diretório de templates temporário para testes isolados da SPA."""
    templates_dir = tmp_path / "templates"
    templates_dir.mkdir(parents=True, exist_ok=True)
    (templates_dir / "index.html").write_text(
        "<!doctype html><html><body>Imóvel Analytics</body></html>",
        encoding="utf-8",
    )
    monkeypatch.setattr(analise.app, "template_folder", str(templates_dir))


def test_rotas_spa_e_healthcheck(tmp_path, monkeypatch):
    """Verifica as rotas GET da página única e o endpoint de saúde da API."""
    _criar_template_minimo(tmp_path, monkeypatch)
    client = analise.app.test_client()

    rotas_spa = [
        "/",
        "/dashboard",
        "/investidor",
        "/graficos",
        "/relatorios",
        "/configuracoes",
        "/ajuda",
    ]
    for rota in rotas_spa:
        resposta = client.get(rota)
        assert resposta.status_code == 200

    resposta_health = client.get("/api/health")
    assert resposta_health.status_code == 200
    dados = resposta_health.get_json()
    assert dados["status"] == "ok"
    assert dados["modo"] == "spa"
    assert dados["idiomas_suportados"] == list(IDIOMAS_SUPORTADOS)


def test_persistencia_sqlite_isolada(tmp_path, monkeypatch):
    """Valida inicialização segura e esquema do banco SQLite isolado."""
    db_file = tmp_path / "imovel_analytics_teste.db"
    monkeypatch.setattr(database, "DB_PATH", str(db_file))
    if hasattr(database, "db_modulo"):
        monkeypatch.setattr(database.db_modulo, "DB_PATH", str(db_file))

    analise.inicializar_persistencia()

    with sqlite3.connect(db_file) as conexao:
        tabelas = {
            linha[0]
            for linha in conexao.execute(
                "SELECT name FROM sqlite_master WHERE type='table';"
            )
        }
        assert "simulacoes" in tabelas

        colunas = [
            linha[1] for linha in conexao.execute("PRAGMA table_info(simulacoes);")
        ]
        assert "latitude" not in colunas
        assert "longitude" not in colunas


def test_endpoints_calculo_alcada_e_repasse_zerados():
    """Valida os endpoints JSON com valores zerados e ordem oficial dos 5 papéis."""
    client = analise.app.test_client()

    payload_fluxo = {
        "idioma": "pt-BR",
        "valor_imovel": 0.0,
        "valor_negociado": 0.0,
        "entrada_valor": 0.0,
        "fgts": 0.0,
        "subsidio": 0.0,
        "financiamento_valor": 0.0,
        "taxa_juros_anual": 0.0,
        "prazo_meses": 0,
        "sistema_amortizacao": "PRICE",
        "aluguel_estimado": 0.0,
        "tx_adm": 0.0,
        "iptu": 0.0,
        "condominio": 0.0,
        "manutencao": 0.0,
        "limite_alcada": 0.0,
        "limite_minimo_parcela": 0.0,
        "vp_tabela": 0.0,
        "vp_proposta": 0.0,
        "comissao_corretor_pct": 0.0,
        "comissao_gerente_pct": 0.0,
        "comissao_gestor_pct": 0.0,
        "comissao_superintendente_pct": 0.0,
        "comissao_construtora_pct": 0.0,
        "premiacao_corretor_pct": 0.0,
    }
    res_fluxo = client.post("/api/calcular-fluxo", json=payload_fluxo)
    assert res_fluxo.status_code == 200
    dados_fluxo = res_fluxo.get_json()
    assert dados_fluxo["valor_imovel"] == 0.0
    assert dados_fluxo["amortizacao"]["parcela_inicial"] == 0.0
    assert dados_fluxo["repasse"]["total_geral_repasse"] == 0.0

    res_alcada = client.post(
        "/api/validar-alcada",
        json={
            "idioma": "pt-BR",
            "parcela_calculada": 0.0,
            "limite_alcada": 0.0,
            "limite_minimo": 0.0,
        },
    )
    assert res_alcada.status_code == 200
    dados_alcada = res_alcada.get_json()
    assert dados_alcada["violacao"] is False
    assert dados_alcada["status"] == "ok"

    res_repasse = client.post(
        "/api/calcular-repasse",
        json={
            "idioma": "pt-BR",
            "valor_negociado": 0.0,
            "taxas_comissao_pct": {papel: 0.0 for papel in ORDEM_COMISSOES_ESPERADA},
            "premiacao_corretor_pct": 0.0,
        },
    )
    assert res_repasse.status_code == 200
    dados_repasse = res_repasse.get_json()
    assert list(dados_repasse["participantes"].keys()) == ORDEM_COMISSOES_ESPERADA
    assert dados_repasse["total_geral_repasse"] == 0.0


def test_endpoint_repasse_comissoes_independentes_e_bonus_corretor():
    """Confere via API que comissões não cascateiam e o bônus é exclusivo do corretor."""
    client = analise.app.test_client()
    resposta = client.post(
        "/api/calcular-repasse",
        json={
            "idioma": "pt-BR",
            "valor_negociado": 1000000.0,
            "taxas_comissao_pct": {
                "corretor": 3.0,
                "gerente": 1.0,
                "gestor": 0.5,
                "superintendente": 0.25,
                "construtora": 2.0,
            },
            "premiacao_corretor_pct": 1.0,
        },
    )
    assert resposta.status_code == 200
    dados = resposta.get_json()
    assert dados["participantes"]["corretor"]["valor_comissao"] == 30000.0
    assert dados["participantes"]["corretor"]["premiacao_valor"] == 10000.0
    assert dados["participantes"]["gerente"]["premiacao_valor"] == 0.0
    assert dados["total_comissoes"] == 67500.0
    assert dados["total_geral_repasse"] == 77500.0


def test_consistencia_direta_funcoes_calculos():
    """Confere contratos diretos de constantes, alçada, repasse e fluxo consolidado."""
    assert list(PAPEIS_REPASSE) == ORDEM_COMISSOES_ESPERADA
    assert list(PAPEIS_COMISSAO_APENAS) == ORDEM_COMISSOES_ESPERADA[1:]

    alcada = validar_alcada_credito(0.0, 0.0, 0.0, idioma="pt-BR")
    assert alcada["violacao"] is False

    repasse = calcular_repasse_comissoes(0.0, {}, 0.0, idioma="en-US")
    assert list(repasse["participantes"].keys()) == ORDEM_COMISSOES_ESPERADA
    assert repasse["premiacao_corretor_valor"] == 0.0

    fluxo = calcular_fluxo_completo({"idioma": "es-ES"})
    assert fluxo["idioma"] == "es-ES"
    assert fluxo["comparativo_vp"]["alerta_chave"] == "alerta_neutro"
    