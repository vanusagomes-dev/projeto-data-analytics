"""
Arquivo: indicadores.py
Projeto: Imóvel Analytics
Autor: vanusagomes-dev-full-stack

Módulo de montagem e classificação de indicadores (KPIs) para o dashboard,
reaproveitando LABELS_I18N de calculos.py e simular_investimento de investimentos.py.
"""

from __future__ import annotations

from typing import Any

from calculos import IDIOMAS_SUPORTADOS, LABELS_I18N, _normalizar_idioma
from investimentos import _numero_finito, simular_investimento

# Rótulos complementares dos cartões de retorno e viabilidade por idioma.
_ROTULOS_EXTRAS: dict[str, dict[str, str]] = {
    "pt-BR": {
        "kpi_cash_on_cash": "Cash-on-Cash",
        "kpi_payback": "Payback (meses)",
        "kpi_viabilidade": "Viabilidade",
        "viavel": "Viável",
        "atencao": "Atenção",
    },
    "en-US": {
        "kpi_cash_on_cash": "Cash-on-Cash",
        "kpi_payback": "Payback (months)",
        "kpi_viabilidade": "Feasibility",
        "viavel": "Viable",
        "atencao": "Alert",
    },
    "es-ES": {
        "kpi_cash_on_cash": "Cash-on-Cash",
        "kpi_payback": "Payback (meses)",
        "kpi_viabilidade": "Viabilidad",
        "viavel": "Viable",
        "atencao": "Alerta",
    },
}


def montar_cards_indicadores(dados: dict[str, Any] | None) -> dict[str, Any]:
    """Monta os cartões de KPI e classes de estado visual a partir de simular_investimento."""
    payload = dict(dados or {})
    idioma_norm = _normalizar_idioma(payload.get("idioma", "pt-BR"))
    payload["idioma"] = idioma_norm

    resumo = simular_investimento(payload)
    fluxo_base = resumo.get("fluxo_base", {})
    ind = fluxo_base.get("indicadores", {})

    labels_base = LABELS_I18N[idioma_norm]
    labels_extra = _ROTULOS_EXTRAS[idioma_norm]

    valor_imovel = _numero_finito(fluxo_base.get("valor_imovel", 0.0))
    noi_mensal = _numero_finito(ind.get("noi_mensal", 0.0))
    cap_rate_pct = _numero_finito(ind.get("cap_rate_pct", 0.0))
    fluxo_mensal = _numero_finito(ind.get("fluxo_caixa_mensal", 0.0))
    cash_on_cash_pct = _numero_finito(resumo.get("cash_on_cash_pct", 0.0))
    payback_meses = resumo.get("payback_meses")
    is_viavel = bool(resumo.get("is_viavel", False))

    # Constrói a lista ordenada de KPIs com regras de alerta usadas no frontend.
    cards = [
        {
            "id": "kpi-valor-imovel",
            "chave_label": "kpi_valor_imovel",
            "label": labels_base["kpi_valor_imovel"],
            "valor": valor_imovel,
            "formato": "moeda",
            "estado_css": "is-neutro",
        },
        {
            "id": "kpi-noi-mensal",
            "chave_label": "kpi_noi_mensal",
            "label": labels_base["kpi_noi_mensal"],
            "valor": noi_mensal,
            "formato": "moeda",
            "estado_css": "is-ok" if noi_mensal > 0.0 else "is-alerta",
        },
        {
            "id": "kpi-cap-rate",
            "chave_label": "kpi_cap_rate",
            "label": labels_base["kpi_cap_rate"],
            "valor": cap_rate_pct,
            "formato": "percentual",
            "estado_css": "is-ok" if cap_rate_pct >= 6.0 else "is-neutro",
        },
        {
            "id": "kpi-fluxo-caixa",
            "chave_label": "kpi_fluxo_caixa",
            "label": labels_base["kpi_fluxo_caixa"],
            "valor": fluxo_mensal,
            "formato": "moeda",
            "estado_css": "is-ok" if fluxo_mensal >= 0.0 else "is-alerta",
        },
        {
            "id": "kpi-cash-on-cash",
            "chave_label": "kpi_cash_on_cash",
            "label": labels_extra["kpi_cash_on_cash"],
            "valor": cash_on_cash_pct,
            "formato": "percentual",
            "estado_css": "is-ok" if cash_on_cash_pct > 0.0 else "is-neutro",
        },
        {
            "id": "kpi-payback",
            "chave_label": "kpi_payback",
            "label": labels_extra["kpi_payback"],
            "valor": payback_meses,
            "formato": "meses",
            "estado_css": "is-ok" if isinstance(payback_meses, (int, float)) else "is-alerta",
        },
        {
            "id": "kpi-viabilidade",
            "chave_label": "kpi_viabilidade",
            "label": labels_extra["kpi_viabilidade"],
            "valor": labels_extra["viavel"] if is_viavel else labels_extra["atencao"],
            "formato": "texto",
            "estado_css": "is-ok" if is_viavel else "is-alerta",
        },
    ]

    return {
        "idioma": idioma_norm,
        "idiomas_suportados": list(IDIOMAS_SUPORTADOS),
        "is_viavel": is_viavel,
        "estado_geral_css": "is-ok" if is_viavel else "is-alerta",
        "cards": cards,
    }
