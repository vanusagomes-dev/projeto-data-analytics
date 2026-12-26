"""
Arquivo: investimentos.py
Projeto: Imóvel Analytics
Autor: vanusagomes-dev-full-stack

Módulo de simulação de investimentos imobiliários sobre calculos.py,
com suporte trilingue (pt-BR, en-US, es-ES) e preservação da regra de
comissão da construtora e premiação exclusiva do corretor.
"""

from __future__ import annotations

import math
from typing import Any

from calculos import (
    IDIOMAS_SUPORTADOS,
    LABELS_I18N,
    PAPEIS_REPASSE,
    _normalizar_idioma,
    _to_float,
    calcular_fluxo_completo,
)

# Ordem canônica de exibição dos papéis no repasse de comissões.
ORDEM_COMISSOES: tuple[str, ...] = tuple(PAPEIS_REPASSE)


def _numero_finito(valor: Any, padrao: float = 0.0) -> float:
    """Converte valores via calculos._to_float garantindo finitude IEEE-754."""
    padrao_finito = float(padrao) if math.isfinite(float(padrao)) else 0.0
    numero = _to_float(valor, padrao=padrao_finito)
    return numero if math.isfinite(numero) else padrao_finito


def calcular_payback_simples_meses(
    investimento_inicial: Any,
    fluxo_caixa_mensal: Any,
) -> float | None:
    """Calcula o payback simples em meses; retorna None sem fluxo mensal positivo."""
    aporte = max(_numero_finito(investimento_inicial), 0.0)
    fluxo = _numero_finito(fluxo_caixa_mensal)

    if aporte == 0.0:
        return 0.0
    if fluxo <= 0.0:
        return None

    meses = aporte / fluxo
    return round(meses, 2) if math.isfinite(meses) else None


def calcular_cash_on_cash(
    fluxo_caixa_mensal: Any,
    aporte_inicial: Any,
) -> float:
    """Calcula o retorno anualizado Cash-on-Cash sobre o capital próprio inicial."""
    aporte = _numero_finito(aporte_inicial)
    fluxo = _numero_finito(fluxo_caixa_mensal)
    if aporte <= 0.0:
        return 0.0
    retorno = (fluxo * 12.0 / aporte) * 100.0
    return round(retorno, 2) if math.isfinite(retorno) else 0.0


def simular_investimento(dados: dict[str, Any] | None) -> dict[str, Any]:
    """Consolida o fluxo de calculos.py e expõe métricas e repasses de investimento."""
    payload = dict(dados or {})
    idioma_norm = _normalizar_idioma(payload.get("idioma", "pt-BR"))
    payload["idioma"] = idioma_norm

    fluxo = calcular_fluxo_completo(payload)

    valor_imovel = _numero_finito(fluxo.get("valor_imovel", 0.0))
    valor_negociado = _numero_finito(fluxo.get("valor_negociado", valor_imovel))
    entrada_info = fluxo.get("entrada", {})
    entrada_val = _numero_finito(entrada_info.get("entrada_valor", 0.0))
    saldo_financiavel = _numero_finito(entrada_info.get("saldo_financiavel", 0.0))

    # Prioriza aporte_inicial explícito; caso contrário usa entrada ou valor do imóvel.
    aporte_override = payload.get("aporte_inicial")
    if aporte_override is not None and str(aporte_override).strip() != "":
        aporte_inicial = max(_numero_finito(aporte_override), 0.0)
    else:
        aporte_inicial = entrada_val if entrada_val > 0.0 else valor_imovel

    indicadores_base = fluxo.get("indicadores", {})
    noi_mensal = _numero_finito(indicadores_base.get("noi_mensal", 0.0))
    noi_anual = _numero_finito(indicadores_base.get("noi_anual", 0.0))
    cap_rate_pct = _numero_finito(indicadores_base.get("cap_rate_pct", 0.0))
    yield_bruto_pct = _numero_finito(indicadores_base.get("yield_bruto_pct", 0.0))
    fluxo_mensal = _numero_finito(indicadores_base.get("fluxo_caixa_mensal", 0.0))

    cash_on_cash_pct = calcular_cash_on_cash(fluxo_mensal, aporte_inicial)
    payback_meses = calcular_payback_simples_meses(aporte_inicial, fluxo_mensal)

    vp_comp = fluxo.get("comparativo_vp", {})
    vp_tabela = _numero_finito(vp_comp.get("vp_tabela", 0.0))
    vp_proposta = _numero_finito(vp_comp.get("vp_proposta", 0.0))
    has_vp_valido = bool(math.isfinite(vp_tabela) and math.isfinite(vp_proposta))

    alcada = fluxo.get("alcada", {})
    violacao_alcada = bool(alcada.get("violacao", False))
    alerta_vp = vp_comp.get("alerta_chave")

    is_viavel = bool(has_vp_valido and not violacao_alcada and fluxo_mensal >= 0.0)

    repasse = fluxo.get("repasse", {})
    participantes_orig = repasse.get("participantes", {})
    comissoes_por_papel: dict[str, dict[str, Any]] = {}
    for papel in ORDEM_COMISSOES:
        dados_papel = participantes_orig.get(papel, {})
        comissoes_por_papel[papel] = {
            "nome_i18n": dados_papel.get("nome_i18n", {}),
            "percentual_comissao": _numero_finito(dados_papel.get("percentual_comissao", 0.0)),
            "valor_comissao": _numero_finito(dados_papel.get("valor_comissao", 0.0)),
            "premiacao_valor": _numero_finito(dados_papel.get("premiacao_valor", 0.0)),
            "total_receber": _numero_finito(dados_papel.get("total_receber", 0.0)),
        }

    construtora = comissoes_por_papel["construtora"]

    return {
        "idioma": idioma_norm,
        "idiomas_suportados": list(IDIOMAS_SUPORTADOS),
        "labels_i18n": LABELS_I18N,
        "ordem_comissoes": list(ORDEM_COMISSOES),
        "comissoes_por_papel": comissoes_por_papel,
        "valor_imovel": round(valor_imovel, 2),
        "valor_negociado": round(valor_negociado, 2),
        "aporte_inicial": round(aporte_inicial, 2),
        "saldo_financiavel": round(saldo_financiavel, 2),
        "noi_mensal": round(noi_mensal, 2),
        "noi_anual": round(noi_anual, 2),
        "cap_rate_pct": round(cap_rate_pct, 2),
        "yield_bruto_pct": round(yield_bruto_pct, 2),
        "fluxo_caixa_mensal": round(fluxo_mensal, 2),
        "cash_on_cash_pct": cash_on_cash_pct,
        "payback_meses": payback_meses,
        "comissao_construtora_valor": _numero_finito(construtora.get("valor_comissao", 0.0)),
        "premiacao_corretor_valor": _numero_finito(repasse.get("premiacao_corretor_valor", 0.0)),
        "alerta_vp": alerta_vp,
        "violacao_alcada": violacao_alcada,
        "has_vp_valido": has_vp_valido,
        "is_viavel": is_viavel,
        "fluxo_base": fluxo,
    }
