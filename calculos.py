"""
File: calculos.py
Project: Imóvel Analytics
Author: vanusagomes-dev-full-stack
Scope: Trilingual financial calculation engine (pt-BR, en-US, es-ES) for
       down payments, PRICE/SAC amortization, credit limit validation,
       present-value comparison, NOI/Cap Rate indicators, and direct
       commission splits with broker-exclusive bonus awards.
"""

from __future__ import annotations

from calendar import monthrange
from datetime import date
import math
from typing import Any

from database import converter_numerico

# Papéis participantes do repasse de comissões 
PAPEIS_REPASSE: tuple[str, ...] = (
    "corretor",
    "gerente",
    "gestor",
    "superintendente",
    "construtora",
)

# Papéis elegíveis apenas à comissão direta, sem premiação percentual exclusiva.
PAPEIS_COMISSAO_APENAS: tuple[str, ...] = (
    "gerente",
    "gestor",
    "superintendente",
    "construtora",
)

# Locales suportados para rótulos, alertas e formatação trilingue.
IDIOMAS_SUPORTADOS: tuple[str, ...] = ("pt-BR", "en-US", "es-ES")

# Limites normativos de prazo e idade máxima para operações de crédito habitacional.
PRAZO_MAXIMO_MESES: int = 420
IDADE_LIMITE_ANOS: int = 80
IDADE_LIMITE_MESES_EXTRA: int = 6

# Ordem canônica das etapas da proposta para cascata de datas e validação de alçadas.
ORDEM_ETAPAS_FLUXO: tuple[tuple[str, str], ...] = (
    ("ato", "Ato"),
    ("entrada_1", "Entrada"),
    ("entrada_2", "Entrada"),
    ("entrada_3", "Entrada"),
    ("financiamento", "Financiamento"),
    ("mensais_a", "Mensais A"),
    ("anual_1", "Anual"),
    ("mensais_b", "Mensais B"),
    ("anual_2", "Anual"),
    ("anual_3", "Anual"),
    ("mensal_pos", "Mensal Pós"),
)

ETAPAS_ENTRADA_CHAVES: tuple[str, ...] = ("ato", "entrada_1", "entrada_2", "entrada_3")
ETAPAS_ENTRADA_PRAZO_CHAVES: tuple[str, ...] = ("entrada_1", "entrada_2", "entrada_3")
ETAPAS_ANUAIS_CHAVES: tuple[str, ...] = ("anual_1", "anual_2", "anual_3")

# Dicionário de rótulos e mensagens de status por idioma.
LABELS_I18N: dict[str, dict[str, str]] = {
    "pt-BR": {
        "status_ok": "OK",
        "status_violacao": "Violação",
        "alcada_minimo": "Mínimo",
        "alcada_maximo": "Máximo",
        "alerta_perda_10": "Perda acima de 10%",
        "alerta_neutro": "Sem variação",
        "alerta_ok": "Dentro da faixa",
        "papel_corretor": "Corretor",
        "papel_gerente": "Gerente",
        "papel_gestor": "Gestor",
        "papel_superintendente": "Superintendente",
        "papel_construtora": "Construtora",
        "kpi_valor_imovel": "Valor do Imóvel",
        "kpi_noi_mensal": "NOI Mensal",
        "kpi_cap_rate": "Cap Rate",
        "kpi_fluxo_caixa": "Fluxo de Caixa Mensal",
    },
    "en-US": {
        "status_ok": "OK",
        "status_violacao": "Violation",
        "alcada_minimo": "Minimum",
        "alcada_maximo": "Maximum",
        "alerta_perda_10": "Loss above 10%",
        "alerta_neutro": "No variation",
        "alerta_ok": "Within range",
        "papel_corretor": "Broker",
        "papel_gerente": "Manager",
        "papel_gestor": "Director",
        "papel_superintendente": "Superintendent",
        "papel_construtora": "Developer",
        "kpi_valor_imovel": "Property Value",
        "kpi_noi_mensal": "Monthly NOI",
        "kpi_cap_rate": "Cap Rate",
        "kpi_fluxo_caixa": "Monthly Cash Flow",
    },
    "es-ES": {
        "status_ok": "OK",
        "status_violacao": "Infracción",
        "alcada_minimo": "Mínimo",
        "alcada_maximo": "Máximo",
        "alerta_perda_10": "Pérdida superior al 10%",
        "alerta_neutro": "Sin variación",
        "alerta_ok": "Dentro del rango",
        "papel_corretor": "Agente",
        "papel_gerente": "Gerente",
        "papel_gestor": "Gestor",
        "papel_superintendente": "Superintendente",
        "papel_construtora": "Constructora",
        "kpi_valor_imovel": "Valor del Inmueble",
        "kpi_noi_mensal": "NOI Mensual",
        "kpi_cap_rate": "Cap Rate",
        "kpi_fluxo_caixa": "Flujo de Caja Mensual",
    },
}


def _to_float(valor: Any, padrao: float = 0.0) -> float:
    """Converte números, strings monetárias ou vazios em float finito."""
    padrao_finito = float(padrao) if math.isfinite(float(padrao)) else 0.0
    numero = converter_numerico(valor, padrao=padrao_finito)
    if not math.isfinite(numero):
        return padrao_finito
    return float(numero)


def _normalizar_idioma(idioma: Any) -> str:
    """Normaliza códigos de idioma para pt-BR, en-US ou es-ES."""
    if not idioma:
        return "pt-BR"
    codigo = str(idioma).strip().lower().replace("_", "-")
    if codigo.startswith("en"):
        return "en-US"
    if codigo.startswith("es"):
        return "es-ES"
    return "pt-BR"


def _labels_idioma(idioma: Any) -> dict[str, str]:
    """Retorna o mapa de rótulos localizado para o idioma normalizado."""
    return LABELS_I18N[_normalizar_idioma(idioma)]


def _parse_data_flexivel(valor: Any) -> date | None:
    """Converte datas em formato ISO (YYYY-MM-DD) ou BR (DD/MM/AAAA) para date."""
    if isinstance(valor, date):
        return valor
    if not isinstance(valor, str):
        return None
    texto = valor.strip()
    if len(texto) == 10 and texto[4] == "-" and texto[7] == "-":
        try:
            return date.fromisoformat(texto)
        except ValueError:
            return None
    if len(texto) == 10 and texto[2] == "/" and texto[5] == "/":
        partes = texto.split("/")
        try:
            dia, mes, ano = int(partes[0]), int(partes[1]), int(partes[2])
            return date(ano, mes, dia)
        except ValueError:
            return None
    return None


def _adicionar_meses(data_ref: date, meses: int) -> date:
    """Soma meses a uma data preservando o último dia válido do mês de destino."""
    total_meses = (data_ref.year * 12 + (data_ref.month - 1)) + int(meses)
    ano = total_meses // 12
    mes = (total_meses % 12) + 1
    ultimo_dia = monthrange(ano, mes)[1]
    dia = min(data_ref.day, ultimo_dia)
    return date(ano, mes, dia)


def _classificar_alcada(
    valor: float, limite_minimo: float, limite_maximo: float
) -> tuple[bool, bool, bool, str, float]:
    """Avalia limites mínimo e máximo e retorna flags, código de status e diferença."""
    violacao_minimo = limite_minimo > 0.0 and valor < limite_minimo
    violacao_maximo = limite_maximo > 0.0 and valor > limite_maximo
    violacao = violacao_minimo or violacao_maximo

    if violacao_maximo:
        return True, False, True, "acima_maximo", valor - limite_maximo
    if violacao_minimo:
        return True, True, False, "abaixo_minimo", valor - limite_minimo
    return False, False, False, "ok", 0.0


def _avaliar_violacao_etapa(
    chave: str, parcela_atual: float, min_parcela: float, limite_valor: float
) -> tuple[bool, str]:
    """Determina violação e código de motivo para uma etapa da construtora."""
    if chave == "financiamento" or parcela_atual <= 0.0:
        return False, "sem_avaliacao"
    if limite_valor > 0.0 and parcela_atual > limite_valor:
        return True, "acima_limite_alcada"
    if chave != "ato" and min_parcela > 0.0 and parcela_atual < min_parcela:
        return True, "abaixo_minimo_parcela"
    return False, "ok"


def _classificar_alerta_vp(vp_tabela: float, vp_proposta: float, variacao_pct: float) -> str:
    """Classifica o alerta de variação de VPL em chave semântica de status."""
    if variacao_pct <= -10.0:
        return "alerta_perda_10"
    if vp_tabela == 0.0 and vp_proposta == 0.0:
        return "alerta_neutro"
    return "alerta_ok"


def _validar_prazo_e_idade(prazo_meses: Any, nascimento_iso: Any) -> dict[str, Any]:
    """Valida o teto de prazo (420 meses) e o limite etário (80 anos e 6 meses)."""
    prazo_bruto = int(max(_to_float(prazo_meses, 0.0), 0.0))
    prazo_teto_excedido = prazo_bruto > PRAZO_MAXIMO_MESES
    prazo_efetivo = min(prazo_bruto, PRAZO_MAXIMO_MESES) if prazo_bruto > 0 else 0

    nascimento = _parse_data_flexivel(nascimento_iso)
    if nascimento is None:
        return {
            "nascimento_informado": False,
            "prazo_informado_meses": prazo_bruto,
            "prazo_teto_excedido": prazo_teto_excedido,
            "prazo_maximo_idade_meses": None,
            "prazo_efetivo_meses": prazo_efetivo,
            "idade_limite_excedida": False,
            "status_codigo": "teto_excedido" if prazo_teto_excedido else "ok",
        }

    # Calcula o vencimento limite somando 80 anos e 6 meses ao nascimento.
    hoje = date.today()
    limite_anos = nascimento.year + IDADE_LIMITE_ANOS
    limite_mes = nascimento.month + IDADE_LIMITE_MESES_EXTRA
    if limite_mes > 12:
        limite_anos += limite_mes // 12
        limite_mes = limite_mes % 12
        if limite_mes == 0:
            limite_mes = 12
            limite_anos -= 1

    meses_restantes = (limite_anos - hoje.year) * 12 + (limite_mes - hoje.month)
    if hoje.day > nascimento.day:
        meses_restantes -= 1

    prazo_max_idade = max(meses_restantes, 0)
    idade_limite_excedida = prazo_bruto > prazo_max_idade
    prazo_efetivo_final = min(prazo_efetivo, prazo_max_idade) if prazo_efetivo > 0 else 0

    if idade_limite_excedida:
        status_codigo = "idade_limite_excedida"
    elif prazo_teto_excedido:
        status_codigo = "teto_excedido"
    else:
        status_codigo = "ok"

    return {
        "nascimento_informado": True,
        "prazo_informado_meses": prazo_bruto,
        "prazo_teto_excedido": prazo_teto_excedido,
        "prazo_maximo_idade_meses": prazo_max_idade,
        "prazo_efetivo_meses": prazo_efetivo_final,
        "idade_limite_excedida": idade_limite_excedida,
        "status_codigo": status_codigo,
    }


def _extrair_etapas_reais(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Extrai e sanitiza apenas as etapas de fluxo enviadas no payload."""
    origem = payload.get("fluxo_etapas")
    if not isinstance(origem, list):
        origem = payload.get("etapas")
    if not isinstance(origem, list):
        return []

    etapas_limpas: list[dict[str, Any]] = []
    for item in origem:
        if not isinstance(item, dict):
            continue
        chave = str(item.get("chave") or "").strip()
        if not chave:
            continue
        is_fin = chave == "financiamento"
        violacao_raw = bool(item.get("violacao", False))
        violacao = False if is_fin else violacao_raw
        etapas_limpas.append(
            {
                "chave": chave,
                "label": str(item.get("label") or chave),
                "qtd_parcelas": int(
                    max(_to_float(item.get("qtd_parcelas", item.get("quantidade", 0.0))), 0.0)
                ),
                "inicio_pagamento": str(
                    item.get("inicio_pagamento") or item.get("inicio") or ""
                ),
                "valor_parcela": round(
                    max(_to_float(item.get("valor_parcela", item.get("parcela", 0.0))), 0.0), 2
                ),
                "valor_total": round(
                    max(_to_float(item.get("valor_total", item.get("total", 0.0))), 0.0), 2
                ),
                "alcada_credito": round(
                    max(
                        _to_float(
                            item.get("alcada_credito", item.get("fluxo_financiamento", 0.0))
                        ),
                        0.0,
                    ),
                    2,
                ),
                "valor_minimo_parcela": round(
                    max(
                        _to_float(
                            item.get("valor_minimo_parcela", item.get("min_parcela", 0.0))
                        ),
                        0.0,
                    ),
                    2,
                ),
                "limite_alcada_valor": round(
                    max(
                        _to_float(
                            item.get("limite_alcada_valor", item.get("limite_alcada", 0.0))
                        ),
                        0.0,
                    ),
                    2,
                ),
                "violacao": violacao,
                "motivo_violacao": "informada_payload" if violacao else "ok",
            }
        )
    return etapas_limpas


def _aplicar_cascata_datas_e_alcadas(
    etapas_enviadas: list[dict[str, Any]],
    payload: dict[str, Any],
    valor_imovel: float,
    abatimento_financiamento: float,
) -> list[dict[str, Any]]:
    """Aplica cascata de datas na ordem canônica e validação de alçadas bottom-up."""
    mapa_enviadas: dict[str, dict[str, Any]] = {}
    for item in etapas_enviadas:
        chave = item["chave"]
        if chave not in mapa_enviadas:
            mapa_enviadas[chave] = item

    data_base = _parse_data_flexivel(payload.get("data_base"))
    prazo_obra_meses = int(max(_to_float(payload.get("prazo_obra_meses", 0.0)), 0.0))
    renda_mensal = max(
        _to_float(payload.get("renda_mensal", payload.get("cliente_renda", 0.0))), 0.0
    )
    saldo_construtora = max(valor_imovel - abatimento_financiamento, 0.0)
    base_alcada_ativa = (
        valor_imovel > 0.0
        and abatimento_financiamento > 0.0
        and renda_mensal > 0.0
        and saldo_construtora > 0.0
    )

    etapas_ordenadas: list[dict[str, Any]] = []
    for chave, label_padrao in ORDEM_ETAPAS_FLUXO:
        raw = mapa_enviadas.get(chave, {})
        is_fin = chave == "financiamento"
        qtd = 1 if is_fin else int(max(_to_float(raw.get("qtd_parcelas", 0.0)), 0.0))
        parcela = max(_to_float(raw.get("valor_parcela", 0.0)), 0.0)
        total_raw = max(_to_float(raw.get("valor_total", 0.0)), 0.0)
        if is_fin:
            total = abatimento_financiamento
        elif chave in ("mensais_a", "mensais_b") and qtd > 0 and parcela > 0.0:
            total = qtd * parcela
        elif total_raw > 0.0:
            total = total_raw
        else:
            total = parcela

        etapas_ordenadas.append(
            {
                "chave": chave,
                "label": str(raw.get("label") or label_padrao),
                "qtd_parcelas": qtd,
                "inicio_pagamento": str(raw.get("inicio_pagamento") or ""),
                "valor_parcela": round(parcela, 2),
                "valor_total": round(total, 2),
                "alcada_credito": round(max(_to_float(raw.get("alcada_credito", 0.0)), 0.0), 2),
                "valor_minimo_parcela": 0.0,
                "limite_alcada_valor": 0.0,
                "violacao": False,
                "motivo_violacao": "sem_avaliacao",
            }
        )

    # Cascata de datas respeitando data_base e adiamento do financiamento por entrada_3.
    cursor_data = data_base
    maior_data_entradas: date | None = data_base
    tem_entrada_3 = False

    for etapa in etapas_ordenadas:
        chave = etapa["chave"]
        data_informada = _parse_data_flexivel(etapa["inicio_pagamento"])

        if chave == "financiamento":
            continue

        if data_informada is not None:
            cursor_data = data_informada
        elif cursor_data is not None:
            if chave == "ato":
                cursor_data = data_base
            elif chave in ETAPAS_ENTRADA_PRAZO_CHAVES:
                cursor_data = _adicionar_meses(cursor_data, 1)
            elif chave == "mensais_a":
                cursor_data = _adicionar_meses(cursor_data, 1)
            elif chave == "anual_1":
                cursor_data = _adicionar_meses(cursor_data, 12)
            elif chave == "mensais_b":
                cursor_data = _adicionar_meses(cursor_data, max(prazo_obra_meses, 1))
            elif chave == "anual_2":
                cursor_data = _adicionar_meses(cursor_data, 12)
            elif chave == "anual_3":
                cursor_data = _adicionar_meses(cursor_data, 12)
            elif chave == "mensal_pos":
                cursor_data = _adicionar_meses(cursor_data, 1)

            etapa["inicio_pagamento"] = cursor_data.isoformat()

        if chave in ETAPAS_ENTRADA_CHAVES and cursor_data is not None:
            if maior_data_entradas is None or cursor_data > maior_data_entradas:
                maior_data_entradas = cursor_data
            if chave == "entrada_3" and (etapa["valor_total"] > 0.0 or etapa["qtd_parcelas"] > 0):
                tem_entrada_3 = True

    for etapa in etapas_ordenadas:
        if etapa["chave"] == "financiamento":
            data_fin = _parse_data_flexivel(etapa["inicio_pagamento"])
            if data_fin is None and maior_data_entradas is not None:
                deslocamento_meses = 2 if tem_entrada_3 else 1
                data_fin = _adicionar_meses(maior_data_entradas, deslocamento_meses)
                etapa["inicio_pagamento"] = data_fin.isoformat()
            break

    # Validação bottom-up de alçadas e violação por etapa.
    soma_demais_etapas = sum(
        etapa["valor_total"]
        for etapa in etapas_ordenadas
        if etapa["chave"] not in ("financiamento", "ato")
    )
    restante_para_ato = max(saldo_construtora - soma_demais_etapas, 0.0)

    for etapa in reversed(etapas_ordenadas):
        chave = etapa["chave"]
        if chave == "financiamento" or not base_alcada_ativa:
            etapa["valor_minimo_parcela"] = 0.0
            etapa["limite_alcada_valor"] = 0.0
            etapa["violacao"] = False
            etapa["motivo_violacao"] = "sem_avaliacao"
            continue

        min_parcela = 0.0
        limite_valor = 0.0

        if chave == "ato":
            min_parcela = 1000.0
            limite_valor = restante_para_ato
        elif chave in ETAPAS_ANUAIS_CHAVES:
            min_parcela = renda_mensal * 0.30
            limite_valor = min(renda_mensal, saldo_construtora)
        elif chave == "mensais_b":
            piso_renda = renda_mensal * 0.25
            teto_renda = renda_mensal * 0.27
            qtd = max(etapa["qtd_parcelas"], 0)
            base_diluida = (saldo_construtora / qtd) if qtd > 0 else saldo_construtora
            min_parcela = min(piso_renda, max(base_diluida * 0.50, 800.0))
            limite_valor = min(teto_renda, saldo_construtora)
        else:
            piso_renda = renda_mensal * 0.28
            teto_renda = renda_mensal * 0.30
            qtd = max(etapa["qtd_parcelas"], 0)
            base_diluida = (saldo_construtora / qtd) if qtd > 0 else saldo_construtora
            min_parcela = min(piso_renda, max(base_diluida * 0.50, 800.0))
            limite_valor = min(teto_renda, saldo_construtora)

        violacao, motivo = _avaliar_violacao_etapa(
            chave=chave,
            parcela_atual=etapa["valor_parcela"],
            min_parcela=min_parcela,
            limite_valor=limite_valor,
        )

        etapa["valor_minimo_parcela"] = round(min_parcela, 2)
        etapa["limite_alcada_valor"] = round(limite_valor, 2)
        etapa["violacao"] = violacao
        etapa["motivo_violacao"] = motivo

    return etapas_ordenadas


def calcular_entrada(
    valor_imovel: Any,
    entrada_valor: Any = None,
    entrada_pct: Any = None,
    fgts: Any = 0.0,
    subsidio: Any = 0.0,
) -> dict[str, Any]:
    """Calcula entrada, percentual, saldo financiável e eventual excesso de cobertura."""
    valor = max(_to_float(valor_imovel), 0.0)
    fgts_val = max(_to_float(fgts), 0.0)
    subsidio_val = max(_to_float(subsidio), 0.0)

    if entrada_valor is not None and str(entrada_valor).strip() != "":
        entrada_val = max(_to_float(entrada_valor), 0.0)
        pct = (entrada_val / valor * 100.0) if valor > 0.0 else 0.0
    else:
        pct = max(_to_float(entrada_pct), 0.0)
        entrada_val = valor * (pct / 100.0)

    cobertura_previa = entrada_val + fgts_val + subsidio_val
    saldo_financiavel = max(valor - cobertura_previa, 0.0)
    excedeu_valor = cobertura_previa > valor

    return {
        "entrada_valor": round(entrada_val, 2),
        "entrada_pct": round(pct, 2),
        "fgts": round(fgts_val, 2),
        "subsidio": round(subsidio_val, 2),
        "saldo_financiavel": round(saldo_financiavel, 2),
        "excedeu_valor": excedeu_valor,
        "status_cobertura": "excedeu_valor" if excedeu_valor else "ok",
    }


def calcular_amortizacao(
    principal: Any,
    taxa_anual_pct: Any,
    prazo_meses: Any,
    sistema: str = "PRICE",
) -> dict[str, Any]:
    """Calcula parcelas, juros totais e resumo do cronograma em PRICE ou SAC."""
    pv = max(_to_float(principal), 0.0)
    prazo_raw = max(int(_to_float(prazo_meses, PRAZO_MAXIMO_MESES)), 1)
    prazo = min(prazo_raw, PRAZO_MAXIMO_MESES)
    taxa_anual = max(_to_float(taxa_anual_pct), 0.0)
    taxa_mensal = taxa_anual / 100.0 / 12.0
    sistema_norm = "SAC" if (sistema or "PRICE").strip().upper() == "SAC" else "PRICE"

    if pv == 0.0:
        return {
            "sistema": sistema_norm,
            "taxa_juros_anual": round(taxa_anual, 2),
            "prazo_meses": prazo,
            "parcela_inicial": 0.0,
            "parcela_final": 0.0,
            "total_juros": 0.0,
            "total_pago": 0.0,
            "cronograma": [],
        }

    cronograma: list[dict[str, float]] = []
    saldo = pv
    total_juros = 0.0

    if sistema_norm == "SAC":
        amortizacao_constante = pv / prazo
        mes = 1
        while mes <= prazo:
            juros = saldo * taxa_mensal
            parcela = amortizacao_constante + juros
            saldo = max(saldo - amortizacao_constante, 0.0)
            total_juros += juros
            if mes <= 12 or mes == prazo:
                cronograma.append(
                    {
                        "mes": mes,
                        "parcela": round(parcela, 2),
                        "amortizacao": round(amortizacao_constante, 2),
                        "juros": round(juros, 2),
                        "saldo": round(saldo, 2),
                    }
                )
            mes += 1
        parcela_inicial = amortizacao_constante + (pv * taxa_mensal)
        parcela_final = amortizacao_constante + (amortizacao_constante * taxa_mensal)
        total_pago = pv + total_juros
    else:
        if taxa_mensal == 0.0:
            parcela_fixa = pv / prazo
        else:
            fator = (1.0 + taxa_mensal) ** prazo
            parcela_fixa = pv * (taxa_mensal * fator) / (fator - 1.0)

        mes = 1
        while mes <= prazo:
            juros = saldo * taxa_mensal
            amortizacao = parcela_fixa - juros
            saldo = max(saldo - amortizacao, 0.0)
            total_juros += juros
            if mes <= 12 or mes == prazo:
                cronograma.append(
                    {
                        "mes": mes,
                        "parcela": round(parcela_fixa, 2),
                        "amortizacao": round(amortizacao, 2),
                        "juros": round(juros, 2),
                        "saldo": round(saldo, 2),
                    }
                )
            mes += 1
        parcela_inicial = parcela_fixa
        parcela_final = parcela_fixa
        total_pago = parcela_fixa * prazo

    return {
        "sistema": sistema_norm,
        "taxa_juros_anual": round(taxa_anual, 2),
        "prazo_meses": prazo,
        "parcela_inicial": round(parcela_inicial, 2),
        "parcela_final": round(parcela_final, 2),
        "total_juros": round(total_juros, 2),
        "total_pago": round(total_pago, 2),
        "cronograma": cronograma,
    }


def validar_alcada_credito(
    parcela_calculada: Any,
    limite_alcada: Any,
    limite_minimo: Any = 0.0,
    idioma: str = "pt-BR",
) -> dict[str, Any]:
    """Valida um valor contra limites mínimo e máximo com rótulos em todos os idiomas."""
    idioma_norm = _normalizar_idioma(idioma)
    parcela = _to_float(parcela_calculada)
    limite_max = _to_float(limite_alcada)
    limite_min = _to_float(limite_minimo)

    violacao, violacao_min, violacao_max, status_codigo, diferenca = _classificar_alcada(
        valor=parcela,
        limite_minimo=limite_min,
        limite_maximo=limite_max,
    )

    labels_ativos = _labels_idioma(idioma_norm)
    status_i18n = {
        codigo: (
            LABELS_I18N[codigo]["status_violacao"]
            if violacao
            else LABELS_I18N[codigo]["status_ok"]
        )
        for codigo in IDIOMAS_SUPORTADOS
    }

    return {
        "idioma": idioma_norm,
        "parcela": round(parcela, 2),
        "limite_minimo": round(limite_min, 2),
        "limite_alcada": round(limite_max, 2),
        "violacao": violacao,
        "violacao_minimo": violacao_min,
        "violacao_maximo": violacao_max,
        "status": "violacao" if violacao else "ok",
        "status_codigo": status_codigo,
        "status_label": labels_ativos["status_violacao"] if violacao else labels_ativos["status_ok"],
        "status_i18n": status_i18n,
        "cor_indicador": "vermelho" if violacao else "verde",
        "diferenca": round(diferenca, 2),
    }


def calcular_repasse_comissoes(
    valor_negociado: Any,
    taxas_comissao_pct: dict[str, Any] | None = None,
    premiacao_corretor_pct: Any = 0.0,
    idioma: str = "pt-BR",
) -> dict[str, Any]:
    """Calcula comissões diretas sobre o valor negociado e premiação exclusiva do corretor."""
    idioma_norm = _normalizar_idioma(idioma)
    base = max(_to_float(valor_negociado), 0.0)
    taxas = taxas_comissao_pct or {}
    participantes: dict[str, dict[str, Any]] = {}
    total_comissoes = 0.0

    for papel in PAPEIS_REPASSE:
        pct = max(_to_float(taxas.get(papel, 0.0)), 0.0)
        comissao_valor = base * (pct / 100.0)
        total_comissoes += comissao_valor
        chave_papel = f"papel_{papel}"
        participantes[papel] = {
            "nome_i18n": {
                codigo: LABELS_I18N[codigo][chave_papel]
                for codigo in IDIOMAS_SUPORTADOS
            },
            "percentual_comissao": round(pct, 4),
            "valor_comissao": round(comissao_valor, 2),
            "premiacao_valor": 0.0,
            "total_receber": round(comissao_valor, 2),
        }

    premiacao_pct = max(_to_float(premiacao_corretor_pct), 0.0)
    premiacao_corretor = base * (premiacao_pct / 100.0)
    participantes["corretor"]["premiacao_valor"] = round(premiacao_corretor, 2)
    participantes["corretor"]["total_receber"] = round(
        participantes["corretor"]["valor_comissao"] + premiacao_corretor, 2
    )

    for papel in PAPEIS_COMISSAO_APENAS:
        participantes[papel]["premiacao_valor"] = 0.0
        participantes[papel]["total_receber"] = participantes[papel]["valor_comissao"]

    total_demais_participantes = sum(
        participantes[papel]["valor_comissao"] for papel in PAPEIS_COMISSAO_APENAS
    )
    total_geral_repasse = total_comissoes + premiacao_corretor

    return {
        "idioma": idioma_norm,
        "valor_base_repasse": round(base, 2),
        "participantes": participantes,
        "premiacao_corretor_pct": round(premiacao_pct, 4),
        "premiacao_corretor_valor": round(premiacao_corretor, 2),
        "total_comissoes": round(total_comissoes, 2),
        "total_demais_participantes": round(total_demais_participantes, 2),
        "total_corretor": participantes["corretor"]["total_receber"],
        "total_geral_repasse": round(total_geral_repasse, 2),
    }


def calcular_fluxo_completo(dados: dict[str, Any]) -> dict[str, Any]:
    """Consolida abatimento de financiamento, amortização, indicadores, VPL e repasses."""
    payload = dados or {}
    idioma_norm = _normalizar_idioma(payload.get("idioma", "pt-BR"))

    valor_imovel = max(
        _to_float(payload.get("valor_imovel", payload.get("valor_negociado", 0.0))),
        0.0,
    )
    valor_negociado = max(
        _to_float(payload.get("valor_negociado", valor_imovel)),
        0.0,
    )
    abatimento_financiamento = max(
        _to_float(payload.get("financiamento_valor", 0.0)),
        0.0,
    )
    parcela_financiamento = max(
        _to_float(
            payload.get(
                "financiamento_parcela",
                payload.get(
                    "parcela_financiamento",
                    payload.get("valor_parcela_financiamento", 0.0),
                ),
            )
        ),
        0.0,
    )
    valor_liquido_abatido = max(valor_imovel - abatimento_financiamento, 0.0)

    entrada = calcular_entrada(
        valor_imovel=valor_liquido_abatido if abatimento_financiamento > 0.0 else valor_imovel,
        entrada_valor=payload.get("entrada_valor"),
        entrada_pct=payload.get("entrada_pct"),
        fgts=payload.get("fgts", 0.0),
        subsidio=payload.get("subsidio", 0.0),
    )

    validacao_prazo_idade = _validar_prazo_e_idade(
        payload.get("prazo_meses", PRAZO_MAXIMO_MESES),
        payload.get("cliente_nascimento"),
    )
    prazo_calculo = (
        validacao_prazo_idade["prazo_efetivo_meses"]
        if validacao_prazo_idade["prazo_efetivo_meses"] > 0
        else PRAZO_MAXIMO_MESES
    )

    principal = entrada["saldo_financiavel"]
    amortizacao = calcular_amortizacao(
        principal=principal,
        taxa_anual_pct=payload.get("taxa_juros_anual", payload.get("taxa_juros", 0.0)),
        prazo_meses=prazo_calculo,
        sistema=payload.get("sistema_amortizacao", payload.get("sistema", "PRICE")),
    )

    aluguel_mensal = _to_float(
        payload.get("aluguel_estimado", payload.get("aluguel_mensal", 0.0))
    )
    tx_adm = _to_float(payload.get("tx_adm", 0.0))
    iptu = _to_float(payload.get("iptu", 0.0))
    condominio = _to_float(payload.get("condominio", 0.0))
    manutencao = _to_float(payload.get("manutencao", 0.0))

    despesas_operacionais = tx_adm + iptu + condominio + manutencao
    noi_mensal = aluguel_mensal - despesas_operacionais
    noi_anual = noi_mensal * 12.0
    cap_rate = (noi_anual / valor_imovel * 100.0) if valor_imovel > 0.0 else 0.0
    yield_bruto = (
        (aluguel_mensal * 12.0) / valor_imovel * 100.0
    ) if valor_imovel > 0.0 else 0.0
    fluxo_caixa_mensal = noi_mensal - amortizacao["parcela_inicial"]

    fin_min = max(_to_float(payload.get("financiamento_min", 0.0)), 0.0)
    fin_max = max(_to_float(payload.get("financiamento_max", 0.0)), 0.0)
    limite_parcela_max = max(_to_float(payload.get("limite_alcada", 0.0)), 0.0)
    limite_parcela_min = max(_to_float(payload.get("limite_minimo_parcela", 0.0)), 0.0)

    alcada = validar_alcada_credito(
        parcela_calculada=amortizacao["parcela_inicial"],
        limite_alcada=limite_parcela_max,
        limite_minimo=limite_parcela_min,
        idioma=idioma_norm,
    )
    alcada_financiamento = validar_alcada_credito(
        parcela_calculada=abatimento_financiamento,
        limite_alcada=fin_max,
        limite_minimo=fin_min,
        idioma=idioma_norm,
    )

    amortizacao["valor_financiado"] = round(abatimento_financiamento, 2)
    amortizacao["parcela_informada"] = round(parcela_financiamento, 2)
    amortizacao["valor_liquido_abatido"] = round(valor_liquido_abatido, 2)
    amortizacao["financiamento_min"] = round(fin_min, 2)
    amortizacao["financiamento_max"] = round(fin_max, 2)
    alcada["financiamento_min"] = round(fin_min, 2)
    alcada["financiamento_max"] = round(fin_max, 2)

    vp_tabela = _to_float(payload.get("vp_tabela", 0.0))
    vp_proposta = _to_float(payload.get("vp_proposta", 0.0))
    vp_diferenca = vp_proposta - vp_tabela
    vp_variacao_pct = (vp_diferenca / vp_tabela * 100.0) if vp_tabela > 0.0 else 0.0
    chave_alerta = _classificar_alerta_vp(vp_tabela, vp_proposta, vp_variacao_pct)

    sem_juros_tabela = max(
        _to_float(payload.get("sem_juros_tabela", payload.get("valor_tabela", valor_imovel))),
        0.0,
    )
    sem_juros_proposta = max(
        _to_float(payload.get("sem_juros_proposta", valor_negociado)),
        0.0,
    )
    sem_juros_diferenca = sem_juros_proposta - sem_juros_tabela
    sem_juros_variacao_pct = (
        (sem_juros_diferenca / sem_juros_tabela * 100.0) if sem_juros_tabela > 0.0 else 0.0
    )

    taxas_comissao = {
        "corretor": payload.get("comissao_corretor_pct", 0.0),
        "gerente": payload.get("comissao_gerente_pct", 0.0),
        "gestor": payload.get("comissao_gestor_pct", 0.0),
        "superintendente": payload.get("comissao_superintendente_pct", 0.0),
        "construtora": payload.get("comissao_construtora_pct", 0.0),
    }
    if isinstance(payload.get("taxas_comissao_pct"), dict):
        taxas_comissao.update(payload["taxas_comissao_pct"])
    if isinstance(payload.get("comissoes_pct"), dict):
        taxas_comissao.update(payload["comissoes_pct"])

    repasse = calcular_repasse_comissoes(
        valor_negociado=valor_negociado,
        taxas_comissao_pct=taxas_comissao,
        premiacao_corretor_pct=payload.get("premiacao_corretor_pct", 0.0),
        idioma=idioma_norm,
    )
    bonus_cliente_valor = max(
        _to_float(
            payload.get("bonus_cliente_valor", payload.get("parcela_bonus_cliente", 0.0))
        ),
        0.0,
    )
    repasse["bonus_cliente_valor"] = round(bonus_cliente_valor, 2)
    repasse["valor_pretendido"] = round(
        max(_to_float(payload.get("valor_pretendido", 0.0)), 0.0), 2
    )
    repasse["valor_proposta_com_bonus"] = round(
        max(_to_float(payload.get("valor_proposta_com_bonus", 0.0)), 0.0), 2
    )
    repasse["valor_bonus"] = round(
        max(_to_float(payload.get("valor_bonus", bonus_cliente_valor)), 0.0), 2
    )
    repasse["valor_proposta_sem_bonus"] = round(
        max(_to_float(payload.get("valor_proposta_sem_bonus", 0.0)), 0.0), 2
    )
    repasse["pro_soluto"] = round(
        max(_to_float(payload.get("pro_soluto", 0.0)), 0.0), 2
    )
    repasse["pro_soluto_pre_chaves"] = round(
        max(_to_float(payload.get("pro_soluto_pre_chaves", 0.0)), 0.0), 2
    )
    repasse["pro_soluto_pos_chaves"] = round(
        max(_to_float(payload.get("pro_soluto_pos_chaves", 0.0)), 0.0), 2
    )

    etapas_enviadas = _extrair_etapas_reais(payload)
    fluxo_etapas = _aplicar_cascata_datas_e_alcadas(
        etapas_enviadas=etapas_enviadas,
        payload=payload,
        valor_imovel=valor_imovel,
        abatimento_financiamento=abatimento_financiamento,
    )

    return {
        "idioma": idioma_norm,
        "idiomas_suportados": list(IDIOMAS_SUPORTADOS),
        "labels_i18n": LABELS_I18N,
        "valor_imovel": round(valor_imovel, 2),
        "valor_negociado": round(valor_negociado, 2),
        "financiamento_abatimento": round(abatimento_financiamento, 2),
        "financiamento_parcela": round(parcela_financiamento, 2),
        "validacao_prazo_idade": validacao_prazo_idade,
        "entrada": entrada,
        "amortizacao": amortizacao,
        "indicadores": {
            "aluguel_mensal": round(aluguel_mensal, 2),
            "despesas_operacionais": round(despesas_operacionais, 2),
            "noi_mensal": round(noi_mensal, 2),
            "noi_anual": round(noi_anual, 2),
            "cap_rate_pct": round(cap_rate, 2),
            "yield_bruto_pct": round(yield_bruto, 2),
            "fluxo_caixa_mensal": round(fluxo_caixa_mensal, 2),
        },
        "alcada": alcada,
        "alcada_financiamento": alcada_financiamento,
        "comparativo_vp": {
            "vp_tabela": round(vp_tabela, 2),
            "vp_proposta": round(vp_proposta, 2),
            "diferenca": round(vp_diferenca, 2),
            "variacao_pct": round(vp_variacao_pct, 2),
            "alerta_chave": chave_alerta,
            "alerta_i18n": {
                codigo: LABELS_I18N[codigo][chave_alerta]
                for codigo in IDIOMAS_SUPORTADOS
            },
        },
        "comparativo_sem_juros": {
            "tabela": round(sem_juros_tabela, 2),
            "proposta": round(sem_juros_proposta, 2),
            "diferenca": round(sem_juros_diferenca, 2),
            "variacao_pct": round(sem_juros_variacao_pct, 2),
        },
        "repasse": repasse,
        "fluxo_etapas": fluxo_etapas,
    }
