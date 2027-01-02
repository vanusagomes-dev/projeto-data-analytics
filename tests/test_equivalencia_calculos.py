"""
Projeto: Imóvel Analytics
Arquivo: tests/test_equivalencia_calculos.py
Autor: vanusagomes-dev-full-stack

Suíte de testes unitários para validar as regras matemáticas, datas em cascata,
alçadas, piso MCMV, comissões zeradas por padrão e exclusão da parcela bônus.
"""

from __future__ import annotations

import pytest

from calculos import (
    calcular_amortizacao,
    calcular_capacidade_financiamento_renda,
    calcular_comparativo_sem_juros,
    calcular_comparativo_vpl,
    calcular_composicao_entrada,
    calcular_fluxo_completo,
    calcular_valor_presente,
    taxa_anual_para_mensal,
    validar_alcada,
)


def test_taxa_anual_para_mensal_equivalencia() -> None:
    taxa_anual = 12.682503013196977
    i_mensal = taxa_anual_para_mensal(taxa_anual)
    assert i_mensal == pytest.approx(0.01, rel=1e-6)


def test_calcular_valor_presente_serie_mensal() -> None:
    vpl = calcular_valor_presente([1010.0, 1020.1], 12.682503013196977)
    assert vpl == pytest.approx(2000.0, rel=1e-5)


def test_amortizacao_price_e_sac() -> None:
    price = calcular_amortizacao(200000.0, 10.0, 360, sistema="PRICE")
    assert price["sistema"] == "PRICE"
    assert price["parcela_inicial"] == price["parcela_final"]
    assert price["total_pago"] > 200000.0

    sac = calcular_amortizacao(200000.0, 10.0, 360, sistema="SAC")
    assert sac["sistema"] == "SAC"
    assert sac["parcela_inicial"] > sac["parcela_final"]
    assert sac["total_juros"] < price["total_juros"]


def test_validar_alcada_limites() -> None:
    ok = validar_alcada(1500.0, 1000.0, 5000.0)
    assert ok["dentro_alcada"] is True
    assert ok["violacao"] is False

    abaixo = validar_alcada(800.0, 1000.0, 5000.0)
    assert abaixo["violacao"] is True
    assert abaixo["abaixo_minimo"] is True

    acima = validar_alcada(6000.0, 1000.0, 5000.0)
    assert acima["violacao"] is True
    assert acima["acima_maximo"] is True


def test_composicao_entrada_deducoes() -> None:
    comp = calcular_composicao_entrada(
        valor_imovel=300000.0,
        financiamento_valor=240000.0,
        fgts=20000.0,
        subsidio=10000.0,
        pro_soluto=5000.0,
    )
    assert comp["entrada_valor"] == 30000.0
    assert comp["entrada_liquida_dinheiro"] == 25000.0


def test_capacidade_financiamento_renda() -> None:
    cap = calcular_capacidade_financiamento_renda(
        renda_mensal=10000.0,
        taxa_juros_anual=10.0,
        prazo_meses=360,
        sistema="PRICE",
        comprometimento_pct=30.0,
    )
    assert cap["parcela_maxima_permitida"] == 3000.0
    assert cap["valor_maximo_financiavel"] > 340000.0


def test_comissoes_iniciam_zeradas_quando_nao_informadas() -> None:
    res = calcular_fluxo_completo({"valor_imovel": 300000.0})
    repasse = res["repasse"]
    assert repasse["total_comissoes"] == 0.0
    for papel in ("corretor", "gerente", "gestor", "superintendente", "construtora"):
        assert repasse["participantes"][papel]["valor_comissao"] == 0.0


def test_cascata_datas_piso_mcmv_e_bonus_fora_comissao() -> None:
    payload = {
        "valor_imovel": 300000.0,
        "financiamento_valor": 240000.0,
        "fgts": 10000.0,
        "subsidio_mcmv_aplicado": True,
        "subsidio_mcmv_valor": 5000.0,
        "data_base": "2027-01-15",
        "prazo_obra_meses": 24,
        "parcela_bonus_cliente": 15000.0,
        "fluxo_etapas": [
            {"chave": "ato", "qtd_parcelas": 1, "valor_parcela": 5000.0},
            {"chave": "entrada_1", "qtd_parcelas": 1, "valor_parcela": 5000.0},
            {"chave": "mensais_a", "qtd_parcelas": 12, "valor_parcela": 1500.0},
            {"chave": "mensais_b", "qtd_parcelas": 11, "valor_parcela": 1545.45},
        ],
        "taxas_comissao_pct": {
            "corretor": 2.0,
            "gerente": 0.5,
            "gestor": 0.3,
            "superintendente": 0.2,
            "construtora": 3.0,
        },
        "premiacao_corretor_pct": 0.5,
    }

    res = calcular_fluxo_completo(payload)

    assert res["alcada_financiamento"]["limite_minimo"] == 50000.0
    assert res["alcada_financiamento"]["limite_maximo"] == 240000.0

    etapas = {e["chave"]: e for e in res["fluxo_etapas"]}
    assert etapas["ato"]["inicio_pagamento"] == "2027-01-15"
    assert etapas["entrada_1"]["inicio_pagamento"] == "2027-02-10"
    assert etapas["financiamento"]["inicio_pagamento"] == "2027-03-30"
    assert etapas["mensais_a"]["inicio_pagamento"] == "2027-04-10"
    assert etapas["anual_1"]["inicio_pagamento"] == "2027-12-20"

    repasse = res["repasse"]
    assert repasse["bonus_excluido_base"] is True
    assert repasse["valor_proposta_com_bonus"] == pytest.approx(
        repasse["valor_proposta_sem_bonus"] + 15000.0,
        rel=1e-5,
    )
    base = repasse["base_comissao"]
    assert repasse["participantes"]["corretor"]["valor_comissao"] == pytest.approx(base * 0.02, rel=1e-5)
    assert repasse["participantes"]["corretor"]["premiacao_valor"] == pytest.approx(base * 0.005, rel=1e-5)
    assert repasse["participantes"]["corretor"]["total_receber"] == pytest.approx(base * 0.025, rel=1e-5)


def test_comparativos_vpl_e_sem_juros() -> None:
    vpl = calcular_comparativo_vpl(300000.0, 260000.0)
    assert vpl["alerta_perda_acima_10"] is True
    assert vpl["variacao_pct"] < -10.0

    sj = calcular_comparativo_sem_juros(300000.0, 300000.0)
    assert sj["diferenca"] == 0.0
    assert sj["variacao_pct"] == 0.0

    