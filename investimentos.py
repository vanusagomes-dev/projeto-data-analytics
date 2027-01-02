"""
Arquivo: investimentos.py
Projeto: Imóvel Analytics
Autor: vanusagomes-dev-full-stack
Módulo de simulação de investimentos imobiliários sobre calculos.py,
com suporte trilingue (pt-BR, en-US, es-ES) e preservação da regra de
comissão da construtora e premiação exclusiva do corretor.
"""

# =============================================================================
# 1. IMPORTAÇÕES E DEPENDÊNCIAS
# =============================================================================
# Importa recursos matemáticos, tipagem e funções compartilhadas do motor
# financeiro calculos.py, responsável pela consolidação dos cálculos do imóvel.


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

def _numero_finito(valor: Any, default: float = 0.0) -> float:
    """Converte entradas numéricas ou monetárias para float finito seguro."""
    return _to_float(valor, default)

# =============================================================================
# 2. CONFIGURAÇÕES E ORDEM DOS PARTICIPANTES
# =============================================================================
# Define a ordem canônica utilizada na apresentação dos participantes
# e na organização das informações de comissão e repasse.


# Ordem canônica de exibição dos papéis no repasse de comissões.

ORDEM_COMISSOES: tuple[str, ...] = tuple(PAPEIS_REPASSE)


# =============================================================================
# 3. FUNÇÕES AUXILIARES DE NORMALIZAÇÃO NUMÉRICA
# =============================================================================
# Centraliza a conversão dos valores recebidos pelo módulo de investimentos,
# garantindo que os resultados utilizados nas métricas sejam números finitos
# e compatíveis com as operações matemáticas.


def _numero_finito(valor: Any, padrao: float = 0.0) -> float:
    """Converte valores via calculos._to_float garantindo finitude IEEE-754."""

    padrao_finito = float(padrao) if math.isfinite(float(padrao)) else 0.0

    numero = _to_float(valor, padrao=padrao_finito)

    return numero if math.isfinite(numero) else padrao_finito


# =============================================================================
# 4. INDICADOR DE PAYBACK SIMPLES
# =============================================================================
# Calcula o tempo necessário para recuperar o investimento inicial
# utilizando o fluxo de caixa mensal informado.
# Retorna None quando não existe fluxo mensal positivo suficiente
# para determinar o período de recuperação.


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


# =============================================================================
# 5. INDICADOR CASH-ON-CASH
# =============================================================================
# Calcula o retorno anualizado do capital próprio investido, relacionando
# o fluxo de caixa mensal com o aporte inicial realizado pelo investidor.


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


# =============================================================================
# 6. SIMULAÇÃO CONSOLIDADA DE INVESTIMENTO
# =============================================================================
# Função principal do módulo de investimentos.
#
# Recebe os dados do imóvel, utiliza o motor financeiro calculos.py
# e consolida as informações necessárias para a análise do investidor.
#
# Reúne indicadores operacionais, rentabilidade, recuperação do capital,
# validação de alçadas, viabilidade financeira e distribuição de comissões.
#
# A função retorna uma estrutura única com os resultados da simulação
# e preserva o fluxo financeiro original para integração com as demais
# camadas da aplicação.


def simular_investimento(dados: dict[str, Any] | None) -> dict[str, Any]:
    """Consolida o fluxo de calculos.py e expõe métricas e repasses de investimento."""

    # -------------------------------------------------------------------------
    # 6.1. NORMALIZAÇÃO DO PAYLOAD E IDIOMA
    # -------------------------------------------------------------------------
    # Prepara os dados recebidos e normaliza o idioma antes de encaminhar
    # as informações para o motor principal de cálculos.


    payload = dict(dados or {})

    idioma_norm = _normalizar_idioma(payload.get("idioma", "pt-BR"))

    payload["idioma"] = idioma_norm


    # -------------------------------------------------------------------------
    # 6.2. CONSOLIDAÇÃO DO FLUXO FINANCEIRO
    # -------------------------------------------------------------------------
    # Executa o motor central de cálculos para obter os resultados
    # de financiamento, entrada, despesas, indicadores e repasses.


    fluxo = calcular_fluxo_completo(payload)


    # -------------------------------------------------------------------------
    # 6.3. IDENTIFICAÇÃO DO VALOR DO IMÓVEL E DO APORTE INICIAL
    # -------------------------------------------------------------------------
    # Recupera os valores de aquisição, negociação, entrada e saldo
    # financiável utilizados na análise da posição financeira do investidor.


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


    # -------------------------------------------------------------------------
    # 6.4. EXTRAÇÃO DOS INDICADORES OPERACIONAIS E DE RENTABILIDADE
    # -------------------------------------------------------------------------
    # Recupera as métricas calculadas pelo motor principal, incluindo receita
    # de aluguel, NOI, Cap Rate, rendimento bruto e fluxo de caixa mensal.
    #
    # Esses valores constituem a base da análise de desempenho financeiro
    # e operacional do investimento.


    indicadores_base = fluxo.get("indicadores", {})

    aluguel_mensal = _numero_finito(indicadores_base.get("aluguel_mensal", 0.0))

    noi_mensal = _numero_finito(indicadores_base.get("noi_mensal", 0.0))

    noi_anual = _numero_finito(indicadores_base.get("noi_anual", 0.0))

    cap_rate_pct = _numero_finito(indicadores_base.get("cap_rate_pct", 0.0))

    yield_bruto_pct = _numero_finito(indicadores_base.get("yield_bruto_pct", 0.0))

    fluxo_mensal = _numero_finito(indicadores_base.get("fluxo_caixa_mensal", 0.0))


    # -------------------------------------------------------------------------
    # 6.5. MÉTRICAS DE RETORNO E RECUPERAÇÃO DO CAPITAL
    # -------------------------------------------------------------------------
    # Calcula o retorno anualizado sobre o capital próprio e o período
    # estimado de recuperação do aporte inicial pelo fluxo de caixa mensal.


    cash_on_cash_pct = calcular_cash_on_cash(fluxo_mensal, aporte_inicial)

    payback_meses = calcular_payback_simples_meses(aporte_inicial, fluxo_mensal)


    # -------------------------------------------------------------------------
    # 6.6. COMPARATIVO DE VALOR PRESENTE
    # -------------------------------------------------------------------------
    # Recupera os valores presentes da tabela e da proposta e identifica
    # se existem informações suficientes para validar o comparativo.
    #
    # Distingue a existência de valores informados da disponibilidade
    # de um comparativo com ambas as referências preenchidas.


    vp_comp = fluxo.get("comparativo_vp", {})

    vp_tabela = _numero_finito(vp_comp.get("vp_tabela", 0.0))

    vp_proposta = _numero_finito(vp_comp.get("vp_proposta", 0.0))

    has_vp_informado = bool(vp_tabela > 0.0 or vp_proposta > 0.0)

    has_vp_valido = bool(vp_tabela > 0.0 and vp_proposta > 0.0)


    # -------------------------------------------------------------------------
    # 6.7. IDENTIFICAÇÃO DA BASE FINANCEIRA DA SIMULAÇÃO
    # -------------------------------------------------------------------------
    # Verifica a existência de informações monetárias suficientes para
    # caracterizar uma base válida de análise de investimento.
    #
    # Considera os valores do imóvel, da negociação, da receita de aluguel
    # e a existência de informações do comparativo de valor presente.


    has_base_valida = bool(
        valor_imovel > 0.0 or valor_negociado > 0.0 or aluguel_mensal > 0.0 or has_vp_informado
    )


    # -------------------------------------------------------------------------
    # 6.8. RECUPERAÇÃO DAS ESTRUTURAS DE ALÇADA E AMORTIZAÇÃO
    # -------------------------------------------------------------------------
    # Obtém as estruturas de validação de crédito e financiamento produzidas
    # pelo motor principal, permitindo avaliar situações de violação
    # nas etapas comerciais e no financiamento.


    alcada = fluxo.get("alcada", {})

    alcada_financiamento = fluxo.get("alcada_financiamento", {})

    amortizacao = fluxo.get("amortizacao", {})

    financiamento_valor = _numero_finito(
        fluxo.get(
            "financiamento_abatimento",
            amortizacao.get("valor_financiado", 0.0)
            if isinstance(amortizacao, dict)
            else 0.0,
        )
    )

    financiamento_ativo = financiamento_valor > 0.0


    # -------------------------------------------------------------------------
    # 6.9. VALIDAÇÃO DAS ETAPAS DO FLUXO FINANCEIRO
    # -------------------------------------------------------------------------
    # Recupera as etapas calculadas e verifica se a estrutura recebida
    # é uma lista válida antes de executar as verificações de violação.


    etapas_fluxo = fluxo.get("fluxo_etapas", [])

    if not isinstance(etapas_fluxo, list):
        etapas_fluxo = []


    # Identifica violações em etapas ativas que possuem valores preenchidos.
    # Etapas sem valores financeiros não são consideradas violações.


    violacao_etapas = any(
        isinstance(etapa, dict)
        and bool(etapa.get("ativa", False))
        and (
            _numero_finito(etapa.get("valor_parcela", 0.0)) > 0.0
            or _numero_finito(etapa.get("valor_total", 0.0)) > 0.0
        )
        and bool(etapa.get("violacao", False))
        for etapa in etapas_fluxo
    )


    # -------------------------------------------------------------------------
    # 6.10. VALIDAÇÃO DA ALÇADA DO FINANCIAMENTO
    # -------------------------------------------------------------------------
    # Identifica se a amortização está ativa e verifica as informações
    # de alçada relacionadas ao financiamento.
    #
    # A avaliação considera as estruturas de alçada geral e específica
    # do financiamento, respeitando a existência de financiamento ativo.


    amortizacao_ativa = (
        isinstance(amortizacao, dict) and bool(amortizacao.get("calculo_ativo", False))
    )

    violacao_financiamento = bool(
        financiamento_ativo
        and (
            (
                amortizacao_ativa
                and isinstance(alcada, dict)
                and alcada.get("violacao", False)
            )
            or (
                isinstance(alcada_financiamento, dict)
                and alcada_financiamento.get("violacao", False)
            )
        )
    )


    # Consolida as violações das etapas comerciais e do financiamento.

    violacao_alcada = bool(violacao_financiamento or violacao_etapas)


    # Recupera a classificação do alerta do comparativo de valor presente.

    alerta_vp = vp_comp.get("alerta_chave")


    # -------------------------------------------------------------------------
    # 6.11. CLASSIFICAÇÃO DA VIABILIDADE DO INVESTIMENTO
    # -------------------------------------------------------------------------
    # Classifica a simulação conforme a disponibilidade das informações,
    # a validade do comparativo de valor presente, as violações de alçada
    # e o comportamento do fluxo de caixa mensal.
    #
    # O resultado distingue dados insuficientes, situações de atenção
    # e condições classificadas como viáveis.


    if not has_base_valida:
        status_viabilidade = "dados_insuficientes"

        is_viavel = False

    elif has_vp_valido and not violacao_alcada and fluxo_mensal >= 0.0:
        status_viabilidade = "viavel"

        is_viavel = True

    else:
        status_viabilidade = "atencao"

        is_viavel = False


    # -------------------------------------------------------------------------
    # 6.12. EXTRAÇÃO E ORGANIZAÇÃO DAS COMISSÕES
    # -------------------------------------------------------------------------
    # Recupera os dados de repasse produzidos pelo motor financeiro
    # e organiza os participantes na ordem canônica definida pelo módulo.
    #
    # Preserva os percentuais, valores de comissão, premiação e totais
    # individuais recebidos da estrutura original de repasse.


    repasse = fluxo.get("repasse", {})

    participantes_orig = repasse.get("participantes", {})

    comissoes_por_papel: dict[str, dict[str, Any]] = {}


    # Consolida os dados de cada participante conforme a ordem configurada.

    for papel in ORDEM_COMISSOES:
        dados_papel = participantes_orig.get(papel, {})

        comissoes_por_papel[papel] = {
            "nome_i18n": dados_papel.get("nome_i18n", {}),
            "percentual_comissao": _numero_finito(dados_papel.get("percentual_comissao", 0.0)),
            "valor_comissao": _numero_finito(dados_papel.get("valor_comissao", 0.0)),
            "premiacao_valor": _numero_finito(dados_papel.get("premiacao_valor", 0.0)),
            "total_receber": _numero_finito(dados_papel.get("total_receber", 0.0)),
        }


    # -------------------------------------------------------------------------
    # 6.13. IDENTIFICAÇÃO DA COMISSÃO DA CONSTRUTORA
    # -------------------------------------------------------------------------
    # Recupera separadamente os dados da construtora para disponibilizar
    # seu valor de comissão no resultado consolidado da simulação.


    construtora = comissoes_por_papel["construtora"]


    # -------------------------------------------------------------------------
    # 6.14. ESTRUTURA FINAL DE RETORNO DA SIMULAÇÃO
    # -------------------------------------------------------------------------
    # Retorna os indicadores consolidados do investimento, informações
    # de viabilidade, comissões por participante, valores de retorno,
    # alertas e o fluxo financeiro completo utilizado na análise.
    #
    # A estrutura preserva os dados originais produzidos pelo motor
    # calculos.py para integração com as demais camadas do sistema.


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
        "has_base_valida": has_base_valida,
        "status_viabilidade": status_viabilidade,
        "is_viavel": is_viavel,
        "fluxo_base": fluxo,
    }
