"""
Arquivo: indicadores.py
Projeto: Imóvel Analytics
Autor: vanusagomes-dev-full-stack
Módulo de montagem e classificação dos indicadores do dashboard,
reutilizando os cálculos financeiros consolidados e os rótulos trilingues.
"""


# =============================================================================
# 1. IMPORTAÇÕES E DEPENDÊNCIAS
# =============================================================================
# Importa os recursos de tipagem, internacionalização e normalização
# necessários para construir os indicadores do dashboard.
#
# Reutiliza os resultados produzidos pelos módulos calculos.py
# e investimentos.py, evitando duplicação dos cálculos financeiros.


from __future__ import annotations

from typing import Any

from calculos import IDIOMAS_SUPORTADOS, LABELS_I18N, _normalizar_idioma

from investimentos import _numero_finito, simular_investimento


# =============================================================================
# 2. CONFIGURAÇÃO DOS RÓTULOS COMPLEMENTARES E INTERNACIONALIZAÇÃO
# =============================================================================
# Centraliza os textos utilizados nos indicadores adicionais do dashboard,
# incluindo Cash-on-Cash, Payback e classificação da viabilidade.
#
# Mantém os mesmos identificadores internos para os três idiomas suportados.


_ROTULOS_EXTRAS: dict[str, dict[str, str]] = {
    "pt-BR": {
        "kpi_cash_on_cash": "Cash-on-Cash",
        "kpi_payback": "Payback (meses)",
        "kpi_viabilidade": "Viabilidade",
        "viavel": "Viável",
        "atencao": "Atenção",
        "dados_insuficientes": "Sem base",
    },
    "en-US": {
        "kpi_cash_on_cash": "Cash-on-Cash",
        "kpi_payback": "Payback (months)",
        "kpi_viabilidade": "Feasibility",
        "viavel": "Viable",
        "atencao": "Attention",
        "dados_insuficientes": "Insufficient data",
    },
    "es-ES": {
        "kpi_cash_on_cash": "Cash-on-Cash",
        "kpi_payback": "Payback (meses)",
        "kpi_viabilidade": "Viabilidad",
        "viavel": "Viable",
        "atencao": "Atención",
        "dados_insuficientes": "Datos insuficientes",
    },
}


# =============================================================================
# 3. MONTAGEM E CLASSIFICAÇÃO DOS INDICADORES DO DASHBOARD
# =============================================================================
# Função responsável por construir os sete cartões de indicadores
# a partir dos resultados financeiros consolidados.
#
# Organiza valores, rótulos, formatos e estados visuais para apresentação
# no dashboard, preservando a separação entre cálculo financeiro
# e montagem dos dados destinados à interface.
#
# Os resultados são obtidos preferencialmente de um resumo de investimento
# fornecido pela aplicação ou calculados por simular_investimento().


def montar_cards_indicadores(
    dados: dict[str, Any] | None,
    resumo_investimento: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Monta os sete cartões de KPI a partir do resumo financeiro de investimentos."""

    # -------------------------------------------------------------------------
    # 3.1. NORMALIZAÇÃO DOS DADOS E DO IDIOMA
    # -------------------------------------------------------------------------
    # Prepara o payload recebido e determina o idioma utilizado
    # na apresentação dos indicadores e respectivas mensagens.


    payload = dict(dados or {})

    idioma_norm = _normalizar_idioma(payload.get("idioma", "pt-BR"))

    payload["idioma"] = idioma_norm


    # -------------------------------------------------------------------------
    # 3.2. OBTENÇÃO DO RESUMO FINANCEIRO
    # -------------------------------------------------------------------------
    # Utiliza o resumo de investimento fornecido quando ele possui
    # estrutura válida. Caso contrário, executa a simulação de investimento
    # para obter os resultados necessários à montagem dos cartões.


    resumo = (
        dict(resumo_investimento)
        if isinstance(resumo_investimento, dict)
        else simular_investimento(payload)
    )


    # -------------------------------------------------------------------------
    # 3.3. EXTRAÇÃO E VALIDAÇÃO DA ESTRUTURA FINANCEIRA
    # -------------------------------------------------------------------------
    # Recupera o fluxo consolidado e os indicadores operacionais.
    # Verifica os tipos das estruturas antes de acessar seus campos,
    # evitando erros quando alguma informação não estiver disponível.


    fluxo_base = resumo.get("fluxo_base")

    if not isinstance(fluxo_base, dict):
        fluxo_base = {}

    indicadores = fluxo_base.get("indicadores")

    if not isinstance(indicadores, dict):
        indicadores = {}


    # -------------------------------------------------------------------------
    # 3.4. RECUPERAÇÃO DOS RÓTULOS INTERNACIONALIZADOS
    # -------------------------------------------------------------------------
    # Seleciona os textos correspondentes ao idioma normalizado,
    # combinando os rótulos financeiros gerais com os rótulos adicionais
    # específicos do módulo de indicadores.


    labels_base = LABELS_I18N[idioma_norm]

    labels_extra = _ROTULOS_EXTRAS[idioma_norm]


    # -------------------------------------------------------------------------
    # 3.5. EXTRAÇÃO E NORMALIZAÇÃO DOS INDICADORES FINANCEIROS
    # -------------------------------------------------------------------------
    # Recupera os valores utilizados na composição dos sete cartões.
    # Todos os indicadores numéricos passam pela função de normalização
    # para garantir valores finitos e compatíveis com a apresentação.


    valor_imovel = _numero_finito(fluxo_base.get("valor_imovel", 0.0))

    noi_mensal = _numero_finito(indicadores.get("noi_mensal", 0.0))

    cap_rate_pct = _numero_finito(indicadores.get("cap_rate_pct", 0.0))

    fluxo_mensal = _numero_finito(indicadores.get("fluxo_caixa_mensal", 0.0))

    cash_on_cash_pct = _numero_finito(resumo.get("cash_on_cash_pct", 0.0))

    payback_meses = resumo.get("payback_meses")


    # -------------------------------------------------------------------------
    # 3.6. RECUPERAÇÃO DO ESTADO GERAL DE VIABILIDADE
    # -------------------------------------------------------------------------
    # Obtém as informações de base válida, classificação da viabilidade
    # e resultado booleano da análise de investimento.
    #
    # Esses dados serão utilizados para determinar o texto e a identificação
    # visual do cartão de viabilidade.


    has_base_valida = bool(resumo.get("has_base_valida", False))

    status_viabilidade = str(resumo.get("status_viabilidade") or "atencao")

    is_viavel = bool(resumo.get("is_viavel", False))


    # -------------------------------------------------------------------------
    # 3.7. CLASSIFICAÇÃO VISUAL DA VIABILIDADE
    # -------------------------------------------------------------------------
    # Converte o resultado da análise financeira em uma classificação
    # textual e em uma classe CSS correspondente ao estado identificado.
    #
    # Diferencia ausência de base válida, viabilidade e situações de atenção.


    if not has_base_valida or status_viabilidade == "dados_insuficientes":
        valor_viabilidade = labels_extra["dados_insuficientes"]

        estado_viabilidade = "is-neutro"

    elif is_viavel:
        valor_viabilidade = labels_extra["viavel"]

        estado_viabilidade = "is-ok"

    else:
        valor_viabilidade = labels_extra["atencao"]

        estado_viabilidade = "is-alerta"


    # -------------------------------------------------------------------------
    # 3.8. CLASSIFICAÇÃO DO INDICADOR PAYBACK
    # -------------------------------------------------------------------------
    # Verifica se existe um período de recuperação do investimento
    # representado por um valor numérico.
    #
    # Quando não há resultado numérico disponível, apresenta um marcador
    # neutro ou de atenção conforme a existência de uma base válida.


    if isinstance(payback_meses, (int, float)):
        payback_valor: float | str = _numero_finito(payback_meses)

        payback_estado = "is-neutro"

    else:
        payback_valor = "—"

        payback_estado = "is-alerta" if has_base_valida else "is-neutro"


    # -------------------------------------------------------------------------
    # 3.9. CLASSIFICAÇÃO VISUAL DO NOI
    # -------------------------------------------------------------------------
    # Determina o estado visual do indicador de resultado operacional líquido.
    # Valores positivos são identificados como regulares, negativos como
    # alertas e valores iguais a zero como neutros.


    estado_noi = (
        "is-ok" if noi_mensal > 0.0
        else "is-alerta" if noi_mensal < 0.0
        else "is-neutro"
    )


    # -------------------------------------------------------------------------
    # 3.10. CLASSIFICAÇÃO VISUAL DO FLUXO DE CAIXA
    # -------------------------------------------------------------------------
    # Identifica a situação do fluxo de caixa mensal para apresentação
    # do resultado operacional do investimento no dashboard.


    estado_fluxo = (
        "is-ok" if fluxo_mensal > 0.0
        else "is-alerta" if fluxo_mensal < 0.0
        else "is-neutro"
    )


    # -------------------------------------------------------------------------
    # 3.11. CLASSIFICAÇÃO VISUAL DO CASH-ON-CASH
    # -------------------------------------------------------------------------
    # Classifica o retorno anualizado sobre o capital próprio investido,
    # diferenciando resultados positivos, negativos e neutros.


    estado_cash_on_cash = (
        "is-ok"
        if cash_on_cash_pct > 0.0
        else "is-alerta"
        if cash_on_cash_pct < 0.0
        else "is-neutro"
    )


    # -------------------------------------------------------------------------
    # 3.12. CONSTRUÇÃO DOS SETE CARTÕES KPI
    # -------------------------------------------------------------------------
    # Monta a lista de indicadores disponibilizada ao dashboard.
    #
    # Cada cartão contém:
    # - Identificador utilizado pela interface.
    # - Chave de internacionalização.
    # - Rótulo correspondente ao idioma.
    # - Valor financeiro ou textual.
    # - Tipo de formatação.
    # - Estado visual representado por classe CSS.
    #
    # A estrutura preserva a correspondência entre os identificadores
    # dos cartões e os elementos utilizados na camada de apresentação.


    cards = [

        # Valor de aquisição do imóvel.

        {
            "id": "kpi-valor-imovel",
            "chave_label": "kpi_valor_imovel",
            "label": labels_base["kpi_valor_imovel"],
            "valor": valor_imovel,
            "formato": "moeda",
            "estado_css": "is-neutro",
        },


        # Resultado operacional líquido mensal.

        {
            "id": "kpi-noi-mensal",
            "chave_label": "kpi_noi_mensal",
            "label": labels_base["kpi_noi_mensal"],
            "valor": noi_mensal,
            "formato": "moeda",
            "estado_css": estado_noi,
        },


        # Taxa de capitalização do investimento.

        {
            "id": "kpi-cap-rate",
            "chave_label": "kpi_cap_rate",
            "label": labels_base["kpi_cap_rate"],
            "valor": cap_rate_pct,
            "formato": "percentual",
            "estado_css": "is-neutro",
        },


        # Fluxo de caixa mensal.

        {
            "id": "kpi-fluxo-caixa",
            "chave_label": "kpi_fluxo_caixa",
            "label": labels_base["kpi_fluxo_caixa"],
            "valor": fluxo_mensal,
            "formato": "moeda",
            "estado_css": estado_fluxo,
        },


        # Retorno anualizado Cash-on-Cash.

        {
            "id": "kpi-cash-on-cash",
            "chave_label": "kpi_cash_on_cash",
            "label": labels_extra["kpi_cash_on_cash"],
            "valor": cash_on_cash_pct,
            "formato": "percentual",
            "estado_css": estado_cash_on_cash,
        },


        # Período estimado de recuperação do capital investido.

        {
            "id": "kpi-payback",
            "chave_label": "kpi_payback",
            "label": labels_extra["kpi_payback"],
            "valor": payback_valor,
            "formato": "meses",
            "estado_css": payback_estado,
        },


        # Classificação geral da viabilidade do investimento.

        {
            "id": "kpi-viabilidade",
            "chave_label": "kpi_viabilidade",
            "label": labels_extra["kpi_viabilidade"],
            "valor": valor_viabilidade,
            "formato": "texto",
            "estado_css": estado_viabilidade,
        },

    ]


    # -------------------------------------------------------------------------
    # 3.13. ESTRUTURA FINAL DE RETORNO
    # -------------------------------------------------------------------------
    # Disponibiliza os indicadores montados, o idioma utilizado,
    # as informações de viabilidade e o estado visual geral.
    #
    # A estrutura é destinada ao consumo pela camada de apresentação
    # do dashboard, sem executar cálculos financeiros adicionais.


    return {
        "idioma": idioma_norm,
        "idiomas_suportados": list(IDIOMAS_SUPORTADOS),
        "has_base_valida": has_base_valida,
        "status_viabilidade": status_viabilidade,
        "is_viavel": is_viavel,
        "estado_geral_css": estado_viabilidade,
        "cards": cards,
    }