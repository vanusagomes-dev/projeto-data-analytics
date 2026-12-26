"""
File: test_equivalencia_calculos.py
Project: Imóvel Analytics
Author: vanusagomes-dev-full-stack
Scope: Equivalence tests verifying trilingual labels, zeroed baselines,
       PRICE/SAC amortization behavior, credit limit validation, independent
       commission splits with broker-exclusive bonus, and full flow output.
"""

from __future__ import annotations

import calculos
import database
from calculos import (
    IDIOMAS_SUPORTADOS,
    LABELS_I18N,
    PAPEIS_COMISSAO_APENAS,
    PAPEIS_REPASSE,
    _labels_idioma,
    _normalizar_idioma,
    _to_float,
    calcular_amortizacao,
    calcular_entrada,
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


def test_constantes_e_dicionario_trilingue():
    """Valida idiomas suportados, papéis de repasse e chaves de tradução."""
    assert IDIOMAS_SUPORTADOS == ("pt-BR", "en-US", "es-ES")
    assert PAPEIS_REPASSE == tuple(ORDEM_COMISSOES_ESPERADA)
    assert PAPEIS_COMISSAO_APENAS == tuple(ORDEM_COMISSOES_ESPERADA[1:])

    chaves_esperadas = set(LABELS_I18N["pt-BR"].keys())
    for idioma in IDIOMAS_SUPORTADOS:
        assert idioma in LABELS_I18N
        assert set(LABELS_I18N[idioma].keys()) == chaves_esperadas


def test_conversao_numerica_e_normalizacao_idioma():
    """Verifica conversão segura de valores vazios/zerados e normalização de idioma."""
    assert database.converter_numerico(None) == 0.0
    assert database.converter_numerico("") == 0.0
    assert database.converter_numerico(False) == 0.0
    assert database.converter_numerico("R$ 0,00") == 0.0
    assert database.converter_numerico("R$ 1.250.000,50") == 1250000.50
    assert _to_float("0,00") == 0.0

    assert _normalizar_idioma(None) == "pt-BR"
    assert _normalizar_idioma("en") == "en-US"
    assert _normalizar_idioma("es_ES") == "es-ES"
    assert _labels_idioma("en-US")["papel_corretor"] == "Broker"


def test_calcular_entrada_zerada():
    """Garante cálculo de entrada, cobertura e saldo financiável com base zerada."""
    resultado = calcular_entrada(
        valor_imovel=0.0,
        entrada_valor=0.0,
        entrada_pct=0.0,
        fgts=0.0,
        subsidio=0.0,
    )
    assert resultado == {
        "entrada_valor": 0.0,
        "entrada_pct": 0.0,
        "fgts": 0.0,
        "subsidio": 0.0,
        "saldo_financiavel": 0.0,
        "excedeu_valor": False,
        "status_cobertura": "ok",
    }


def test_amortizacao_price_e_sac_zeradas():
    """Valida retorno zerado para PRICE e SAC quando o principal é zero."""
    for sistema in ("PRICE", "SAC"):
        resultado = calcular_amortizacao(
            principal=0.0,
            taxa_anual_pct=0.0,
            prazo_meses=0,
            sistema=sistema,
        )
        assert resultado["sistema"] == sistema
        assert resultado["prazo_meses"] == 1
        assert resultado["parcela_inicial"] == 0.0
        assert resultado["parcela_final"] == 0.0
        assert resultado["total_juros"] == 0.0
        assert resultado["total_pago"] == 0.0
        assert resultado["cronograma"] == []


def test_amortizacao_sac_decrescente_e_price_fixa():
    """Confere equivalência de comportamento entre SAC e PRICE com juros."""
    sac = calcular_amortizacao(120000.0, 12.0, 12, sistema="SAC")
    price = calcular_amortizacao(120000.0, 12.0, 12, sistema="PRICE")

    assert sac["parcela_inicial"] > sac["parcela_final"]
    assert price["parcela_inicial"] == price["parcela_final"]
    assert sac["total_juros"] < price["total_juros"]


def test_validar_alcada_credito_zerada_trilingue():
    """Confere validação de alçada sem violação e estrutura i18n com zeros."""
    resultado = validar_alcada_credito(
        parcela_calculada=0.0,
        limite_alcada=0.0,
        limite_minimo=0.0,
        idioma="es-ES",
    )
    assert resultado["idioma"] == "es-ES"
    assert resultado["violacao"] is False
    assert resultado["violacao_minimo"] is False
    assert resultado["violacao_maximo"] is False
    assert resultado["status"] == "ok"
    assert resultado["diferenca"] == 0.0
    assert set(resultado["status_i18n"].keys()) == set(IDIOMAS_SUPORTADOS)


def test_repasse_comissoes_hierarquia_e_premiacao_exclusiva_zeradas():
    """Verifica ordem dos 5 papéis e premiação zerada exclusiva do corretor."""
    taxas = {papel: 0.0 for papel in ORDEM_COMISSOES_ESPERADA}
    resultado = calcular_repasse_comissoes(
        valor_negociado=0.0,
        taxas_comissao_pct=taxas,
        premiacao_corretor_pct=0.0,
        idioma="pt-BR",
    )

    assert list(resultado["participantes"].keys()) == ORDEM_COMISSOES_ESPERADA
    assert resultado["premiacao_corretor_valor"] == 0.0
    assert resultado["total_comissoes"] == 0.0
    assert resultado["total_demais_participantes"] == 0.0
    assert resultado["total_corretor"] == 0.0
    assert resultado["total_geral_repasse"] == 0.0

    for papel in PAPEIS_COMISSAO_APENAS:
        assert resultado["participantes"][papel]["premiacao_valor"] == 0.0
        assert resultado["participantes"][papel]["total_receber"] == 0.0


def test_repasse_comissoes_sem_cascata_e_bonus_corretor():
    """Confirma comissões independentes sobre o valor negociado e bônus do corretor."""
    taxas = {
        "corretor": 3.0,
        "gerente": 1.0,
        "gestor": 0.5,
        "superintendente": 0.25,
        "construtora": 2.0,
    }
    resultado = calcular_repasse_comissoes(
        valor_negociado=1000000.0,
        taxas_comissao_pct=taxas,
        premiacao_corretor_pct=1.5,
        idioma="pt-BR",
    )

    assert resultado["participantes"]["corretor"]["valor_comissao"] == 30000.0
    assert resultado["participantes"]["corretor"]["premiacao_valor"] == 15000.0
    assert resultado["participantes"]["corretor"]["total_receber"] == 45000.0
    assert resultado["participantes"]["gerente"]["valor_comissao"] == 10000.0
    assert resultado["participantes"]["gerente"]["premiacao_valor"] == 0.0
    assert resultado["total_comissoes"] == 67500.0
    assert resultado["total_geral_repasse"] == 82500.0


def test_fluxo_completo_zerado_e_consistencia_modulo():
    """Valida consolidação completa de fluxo com entradas zeradas."""
    assert hasattr(calculos, "calcular_fluxo_completo")

    resultado = calcular_fluxo_completo(
        {
            "idioma": "pt-BR",
            "valor_imovel": 0.0,
            "valor_negociado": 0.0,
            "entrada_valor": 0.0,
            "fgts": 0.0,
            "subsidio": 0.0,
            "taxa_juros_anual": 0.0,
            "prazo_meses": 0,
            "aluguel_estimado": 0.0,
            "tx_adm": 0.0,
            "iptu": 0.0,
            "condominio": 0.0,
            "manutencao": 0.0,
            "vp_tabela": 0.0,
            "vp_proposta": 0.0,
            "premiacao_corretor_pct": 0.0,
        }
    )

    assert resultado["valor_imovel"] == 0.0
    assert resultado["valor_negociado"] == 0.0
    assert resultado["indicadores"]["noi_mensal"] == 0.0
    assert resultado["indicadores"]["cap_rate_pct"] == 0.0
    assert resultado["indicadores"]["fluxo_caixa_mensal"] == 0.0
    assert resultado["comparativo_vp"]["alerta_chave"] == "alerta_neutro"
    assert resultado["repasse"]["total_geral_repasse"] == 0.0



    