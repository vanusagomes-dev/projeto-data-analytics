"""
Projeto: Imóvel Analytics
Arquivo: calculos.py
Autor: vanusagomes-dev-full-stack

Motor puro de cálculos financeiros, regras comerciais e internacionalização.
"""

from __future__ import annotations

import math
from calendar import monthrange
from datetime import date, datetime
from typing import Any

# ============================================================================
# SEÇÃO 1: CONSTANTES DE DOMÍNIO E ORDEM CANÔNICA DAS ETAPAS
# ============================================================================

ORDEM_ETAPAS_FLUXO: list[tuple[str, str]] = [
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
]

ETAPAS_ENTRADA_PRAZO_CHAVES: tuple[str, ...] = ("entrada_1", "entrada_2", "entrada_3")
ETAPAS_MENSAIS_CHAVES: tuple[str, ...] = ("mensais_a", "mensais_b", "mensal_pos")
ETAPAS_ANUAIS_CHAVES: tuple[str, ...] = ("anual_1", "anual_2", "anual_3")

PAPEIS_COMISSAO: tuple[str, ...] = (
    "corretor",
    "gerente",
    "gestor",
    "superintendente",
    "construtora",
)

MINIMO_ATO_PADRAO: float = 1000.0
PISO_MCMV_PADRAO: float = 50000.0
TETO_IMOVEL_MCMV_PADRAO: float = 350000.0
COMPROMETIMENTO_RENDA_PADRAO_PCT: float = 30.0
PRAZO_MAXIMO_FINANCIAMENTO_MESES: int = 420
PERDA_VPL_ALERTA_PCT: float = -10.0

# ============================================================================
# SEÇÃO 2: FUNÇÕES AUXILIARES DE PARSING NUMÉRICO E CALENDÁRIO
# ============================================================================

def _to_float(valor: Any, default: float = 0.0) -> float:
    """Converte strings monetárias (pt-BR/en-US) ou números em float seguro."""
    if valor is None or valor == "":
        return default
    if isinstance(valor, bool):
        return float(int(valor))
    if isinstance(valor, (int, float)):
        return float(valor) if math.isfinite(float(valor)) else default

    texto = str(valor).strip()
    for simbolo in ("R$", "US$", "€", "$", "%", " "):
        texto = texto.replace(simbolo, "")
    if not texto:
        return default

    if "," in texto and "." in texto:
        texto = texto.replace(".", "").replace(",", ".")
    elif "," in texto:
        texto = texto.replace(",", ".")

    try:
        numero = float(texto)
        return numero if math.isfinite(numero) else default
    except ValueError:
        return default


def _to_int(valor: Any, default: int = 0) -> int:
    """Converte entradas numéricas em inteiro não negativo seguro."""
    return int(round(_to_float(valor, float(default))))


def _to_bool(valor: Any) -> bool:
    """Interpreta flags booleanas em diferentes representações."""
    if isinstance(valor, bool):
        return valor
    if isinstance(valor, (int, float)):
        return valor != 0
    if isinstance(valor, str):
        return valor.strip().lower() in {"1", "true", "sim", "yes", "on"}
    return False


def _parse_data_flexivel(valor: Any) -> date | None:
    """Converte datas nos formatos YYYY-MM-DD ou DD/MM/YYYY para datetime.date."""
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    if not valor:
        return None

    texto = str(valor).strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(texto[:10], fmt).date()
        except ValueError:
            continue
    return None


def _formatar_data_iso(dt: date | None) -> str:
    """Formata um objeto date como YYYY-MM-DD ou string vazia."""
    return dt.isoformat() if isinstance(dt, date) else ""


def _adicionar_meses(dt: date, meses: int) -> date:
    """Soma meses a uma data mantendo o dia válido dentro do mês de destino."""
    total_meses = (dt.year * 12 + (dt.month - 1)) + int(meses)
    ano = total_meses // 12
    mes = (total_meses % 12) + 1
    ultimo_dia = monthrange(ano, mes)[1]
    return date(ano, mes, min(dt.day, ultimo_dia))


def _data_no_dia_alvo(dt_ref: date, meses_add: int, dia_alvo: int) -> date:
    """Avança meses e fixa no dia comercial alvo (ex: dia 10 ou dia 30/último dia)."""
    base_mes = _adicionar_meses(dt_ref, meses_add)
    ultimo_dia = monthrange(base_mes.year, base_mes.month)[1]
    return date(base_mes.year, base_mes.month, min(max(int(dia_alvo), 1), ultimo_dia))


# ============================================================================
# SEÇÃO 3: TAXAS EQUIVALENTES, VALOR PRESENTE (VPL) E AMORTIZAÇÃO
# ============================================================================

def taxa_anual_para_mensal(taxa_anual_pct: float) -> float:
    """Converte taxa efetiva anual (%) em taxa equivalente mensal (decimal)."""
    taxa = max(float(taxa_anual_pct), 0.0) / 100.0
    if taxa == 0.0:
        return 0.0
    return (1.0 + taxa) ** (1.0 / 12.0) - 1.0


def calcular_valor_presente(parcelas: list[float], taxa_anual: float) -> float:
    """Calcula o Valor Presente Líquido (VPL) de uma série mensal de parcelas."""
    if not parcelas:
        return 0.0
    i_mensal = taxa_anual_para_mensal(taxa_anual)
    vpl = 0.0
    for idx, valor in enumerate(parcelas, start=1):
        v = max(_to_float(valor), 0.0)
        if v == 0.0:
            continue
        vpl += v if i_mensal == 0.0 else v / ((1.0 + i_mensal) ** idx)
    return vpl


def calcular_amortizacao(
    principal: float,
    taxa_juros_anual: float,
    prazo_meses: int,
    sistema: str = "PRICE",
) -> dict[str, Any]:
    """Calcula parcelas, juros totais e saldo de financiamento em PRICE ou SAC."""
    valor_financiado = max(float(principal), 0.0)
    prazo = max(int(prazo_meses), 0)
    taxa_anual = max(float(taxa_juros_anual), 0.0)
    sistema_norm = "SAC" if str(sistema).strip().upper() == "SAC" else "PRICE"

    if valor_financiado <= 0.0 or prazo <= 0:
        return {
            "sistema": sistema_norm,
            "valor_financiado": round(valor_financiado, 2),
            "taxa_juros_anual": round(taxa_anual, 4),
            "prazo_meses": prazo,
            "parcela_inicial": 0.0,
            "parcela_final": 0.0,
            "parcela_media": 0.0,
            "total_pago": 0.0,
            "total_juros": 0.0,
        }

    i_mensal = (taxa_anual / 100.0) / 12.0

    if sistema_norm == "SAC":
        amortizacao_constante = valor_financiado / prazo
        parcela_inicial = amortizacao_constante + (valor_financiado * i_mensal)
        parcela_final = amortizacao_constante + (amortizacao_constante * i_mensal)
        total_juros = valor_financiado * i_mensal * (prazo + 1) / 2.0
        total_pago = valor_financiado + total_juros
        parcela_media = total_pago / prazo
    else:
        if i_mensal == 0.0:
            parcela_inicial = valor_financiado / prazo
        else:
            fator = (1.0 + i_mensal) ** prazo
            parcela_inicial = valor_financiado * (i_mensal * fator) / (fator - 1.0)
        parcela_final = parcela_inicial
        parcela_media = parcela_inicial
        total_pago = parcela_inicial * prazo
        total_juros = max(total_pago - valor_financiado, 0.0)

    return {
        "sistema": sistema_norm,
        "valor_financiado": round(valor_financiado, 2),
        "taxa_juros_anual": round(taxa_anual, 4),
        "prazo_meses": prazo,
        "parcela_inicial": round(parcela_inicial, 2),
        "parcela_final": round(parcela_final, 2),
        "parcela_media": round(parcela_media, 2),
        "total_pago": round(total_pago, 2),
        "total_juros": round(total_juros, 2),
    }


# ============================================================================
# SEÇÃO 4: VALIDAÇÃO DE ALÇADA E ENQUADRAMENTO DE LINHA DE CRÉDITO
# ============================================================================

def validar_alcada(
    valor_proposto: float,
    limite_minimo: float,
    limite_maximo: float,
) -> dict[str, Any]:
    """Verifica se o valor proposto respeita os limites mínimo e máximo da alçada."""
    valor = max(float(valor_proposto), 0.0)
    minimo = max(float(limite_minimo), 0.0)
    maximo = max(float(limite_maximo), 0.0)

    abaixo_minimo = minimo > 0.0 and valor < (minimo - 0.01)
    acima_maximo = maximo > 0.0 and valor > (maximo + 0.01)
    dentro_alcada = not abaixo_minimo and not acima_maximo

    if abaixo_minimo:
        motivo = f"Valor abaixo do mínimo permitido ({minimo:.2f})."
    elif acima_maximo:
        motivo = f"Valor acima do teto da alçada ({maximo:.2f})."
    else:
        motivo = "Dentro da alçada comercial."

    return {
        "dentro_alcada": dentro_alcada,
        "violacao": not dentro_alcada,
        "abaixo_minimo": abaixo_minimo,
        "acima_maximo": acima_maximo,
        "valor_proposto": round(valor, 2),
        "limite_minimo": round(minimo, 2),
        "limite_maximo": round(maximo, 2),
        "motivo": motivo,
    }


def _classificar_enquadramento_imovel(
    payload: dict[str, Any],
    valor_imovel: float,
) -> tuple[str, str]:
    """Classifica a tipologia e a linha de crédito (MCMV, SBPE ou A_VISTA)."""
    enquadramento_raw = str(
        payload.get("enquadramento_imovel")
        or payload.get("tipologia_imovel")
        or payload.get("enquadramento")
        or ""
    ).strip().upper()

    linha_raw = str(
        payload.get("linha_credito")
        or payload.get("programa_habitacional")
        or ""
    ).strip().upper()

    teto_mcmv = max(_to_float(payload.get("teto_mcmv"), TETO_IMOVEL_MCMV_PADRAO), 0.0)

    if linha_raw in {"A_VISTA", "AVISTA", "À VISTA"}:
        return (enquadramento_raw or "A_VISTA"), "A_VISTA"

    if enquadramento_raw in {"HIS", "HIS1", "HIS2", "HMP", "R2V"}:
        enquadramento = "HIS" if enquadramento_raw.startswith("HIS") else enquadramento_raw
    elif valor_imovel > 0.0 and valor_imovel <= teto_mcmv:
        enquadramento = "HMP"
    elif valor_imovel > teto_mcmv:
        enquadramento = "SBPE"
    else:
        enquadramento = "NAO_INFORMADO"

    if linha_raw in {"MCMV", "SBPE"}:
        linha_credito = linha_raw
    elif enquadramento in {"HIS", "HMP", "R2V"}:
        linha_credito = "MCMV"
    elif enquadramento == "SBPE":
        linha_credito = "SBPE"
    else:
        linha_credito = "MCMV"

    return enquadramento, linha_credito


# ============================================================================
# SEÇÃO 5: CAPACIDADE DE FINANCIAMENTO E COMPOSIÇÃO DE ENTRADA
# ============================================================================

def _resolver_faixa_financiamento_modalidade(
    payload: dict[str, Any],
    valor_imovel: float,
    enquadramento: str,
    linha_credito: str,
) -> dict[str, Any]:
    """Resolve faixa bancária sem herdar o piso de R$ 1.000 do Ato."""
    imovel = max(float(valor_imovel), 0.0)
    min_informado = max(_to_float(payload.get("financiamento_min", 0.0)), 0.0)
    max_informado = max(_to_float(payload.get("financiamento_max", 0.0)), 0.0)
    piso_configuravel = max(_to_float(payload.get("piso_financiamento_configuravel", 0.0)), 0.0)

    if linha_credito == "A_VISTA" or imovel <= 0.0:
        piso_sugerido = 0.0
        teto_sugerido = 0.0
        elegivel_subsidio = False
    else:
        piso_sugerido = piso_configuravel if piso_configuravel > 0.0 else PISO_MCMV_PADRAO
        teto_sugerido = imovel * 0.80
        elegivel_subsidio = linha_credito == "MCMV"

    min_efetivo = min_informado if min_informado > 0.0 else piso_sugerido
    max_efetivo = max_informado if max_informado > 0.0 else teto_sugerido

    return {
        "enquadramento_imovel": enquadramento,
        "linha_credito": linha_credito,
        "elegivel_subsidio_mcmv": elegivel_subsidio,
        "piso_configuravel": round(piso_sugerido, 2),
        "limite_minimo": round(min_efetivo, 2),
        "limite_maximo": round(max_efetivo, 2),
        "modo_calculo": "abatimento_imovel",
    }


def calcular_capacidade_financiamento_renda(
    renda_mensal: float,
    taxa_juros_anual: float,
    prazo_meses: int,
    sistema: str = "PRICE",
    comprometimento_pct: float = COMPROMETIMENTO_RENDA_PADRAO_PCT,
) -> dict[str, Any]:
    """Calcula a parcela máxima suportada pela renda e o principal equivalente."""
    renda = max(float(renda_mensal), 0.0)
    prazo = min(max(int(prazo_meses), 0), PRAZO_MAXIMO_FINANCIAMENTO_MESES)
    taxa_anual = max(float(taxa_juros_anual), 0.0)
    comp_pct = max(float(comprometimento_pct), 0.0)
    sistema_norm = "SAC" if str(sistema).strip().upper() == "SAC" else "PRICE"

    parcela_maxima = renda * (comp_pct / 100.0)
    if parcela_maxima <= 0.0 or prazo <= 0:
        return {
            "renda_mensal": round(renda, 2),
            "comprometimento_pct": round(comp_pct, 2),
            "parcela_maxima_permitida": round(parcela_maxima, 2),
            "valor_maximo_financiavel": 0.0,
            "prazo_meses": prazo,
            "sistema": sistema_norm,
        }

    i_mensal = (taxa_anual / 100.0) / 12.0
    if sistema_norm == "SAC":
        divisor = (1.0 / prazo) + i_mensal
        principal_max = parcela_maxima / divisor if divisor > 0.0 else 0.0
    else:
        if i_mensal == 0.0:
            principal_max = parcela_maxima * prazo
        else:
            fator = (1.0 + i_mensal) ** prazo
            principal_max = parcela_maxima * (fator - 1.0) / (i_mensal * fator)

    return {
        "renda_mensal": round(renda, 2),
        "comprometimento_pct": round(comp_pct, 2),
        "parcela_maxima_permitida": round(parcela_maxima, 2),
        "valor_maximo_financiavel": round(principal_max, 2),
        "prazo_meses": prazo,
        "sistema": sistema_norm,
    }


def _resolver_subsidios(payload: dict[str, Any], elegivel_mcmv: bool = True) -> dict[str, float]:
    """Consolida subsídios MCMV e Casa Paulista respeitando os toggles ativos."""
    mcmv_ativo = _to_bool(payload.get("subsidio_mcmv_aplicado", True))
    cp_ativo = _to_bool(payload.get("subsidio_cp_aplicado", True))

    mcmv_val = max(_to_float(payload.get("subsidio_mcmv_valor")), 0.0) if mcmv_ativo else 0.0
    cp_val = max(_to_float(payload.get("subsidio_cp_valor")), 0.0) if cp_ativo else 0.0

    if "subsidio" in payload and mcmv_val == 0.0 and cp_val == 0.0:
        direto = max(_to_float(payload.get("subsidio")), 0.0)
        mcmv_val = direto

    if not elegivel_mcmv:
        mcmv_val = 0.0

    return {
        "mcmv": round(mcmv_val, 2),
        "casa_paulista": round(cp_val, 2),
        "total": round(mcmv_val + cp_val, 2),
    }


def calcular_composicao_entrada(
    valor_imovel: float,
    financiamento_valor: float,
    fgts: float = 0.0,
    subsidio: float = 0.0,
    pro_soluto: float = 0.0,
) -> dict[str, float]:
    """Calcula a entrada própria necessária após deduzir financiamento, FGTS e subsídios."""
    imovel = max(float(valor_imovel), 0.0)
    fin = max(float(financiamento_valor), 0.0)
    fgts_val = max(float(fgts), 0.0)
    sub_val = max(float(subsidio), 0.0)
    ps_val = max(float(pro_soluto), 0.0)

    cobertura_externa = fin + fgts_val + sub_val
    entrada_propria = max(imovel - cobertura_externa, 0.0)
    entrada_liquida_apos_pro_soluto = max(entrada_propria - ps_val, 0.0)

    return {
        "valor_imovel": round(imovel, 2),
        "saldo_financiavel": round(fin, 2),
        "fgts": round(fgts_val, 2),
        "subsidio": round(sub_val, 2),
        "pro_soluto": round(ps_val, 2),
        "entrada_valor": round(entrada_propria, 2),
        "entrada_liquida_dinheiro": round(entrada_liquida_apos_pro_soluto, 2),
    }


# ============================================================================
# SEÇÃO 6: NORMALIZAÇÃO DE ETAPAS E PROJEÇÃO CRONOLÓGICA PARA VPL
# ============================================================================

def _extrair_etapas_payload(payload: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Indexa as etapas enviadas no payload pela chave canônica."""
    bruto = payload.get("fluxo_etapas") or payload.get("etapas") or []
    mapa: dict[str, dict[str, Any]] = {}
    if not isinstance(bruto, list):
        return mapa

    for item in bruto:
        if not isinstance(item, dict):
            continue
        chave = str(item.get("chave") or "").strip()
        if chave:
            mapa[chave] = item
    return mapa


def _sugerir_quantidades_por_prazo_obra(prazo_obra_meses: int) -> dict[str, int]:
    """Sugere quantidades proporcionais ao prazo de obra mantendo edição manual."""
    prazo = max(int(prazo_obra_meses), 0)
    if prazo <= 0:
        return {chave: (1 if chave == "ato" else 0) for chave, _ in ORDEM_ETAPAS_FLUXO}

    entrada_1 = 1 if prazo >= 2 else 0
    meses_mensais = max(prazo - entrada_1, 1)
    if meses_mensais <= 6:
        mensais_a = meses_mensais
        mensais_b = 0
    else:
        mensais_a = math.ceil(meses_mensais / 2)
        mensais_b = max(meses_mensais - mensais_a, 0)

    return {
        "ato": 1,
        "entrada_1": entrada_1,
        "entrada_2": 0,
        "entrada_3": 0,
        "financiamento": 1,
        "mensais_a": mensais_a,
        "anual_1": 1 if prazo >= 12 else 0,
        "mensais_b": mensais_b,
        "anual_2": 1 if prazo >= 24 else 0,
        "anual_3": 1 if prazo >= 36 else 0,
        "mensal_pos": 0,
    }


def _etapa_possui_valor_ativo(chave: str, raw: dict[str, Any]) -> bool:
    """Identifica se uma etapa possui quantidade ou valores financeiros informados."""
    if chave == "ato":
        return True
    qtd = max(_to_int(raw.get("qtd_parcelas", raw.get("quantidade", 0))), 0)
    parcela = max(_to_float(raw.get("valor_parcela", raw.get("parcela", 0.0))), 0.0)
    total = max(_to_float(raw.get("valor_total", raw.get("total", 0.0))), 0.0)
    return qtd > 0 or parcela > 0.0 or total > 0.0


def _expandir_fluxo_mensal_para_vpl(
    etapas: list[dict[str, Any]],
    data_base: date | None,
) -> list[float]:
    """Converte as etapas da construtora em série mensal para cálculo de VPL."""
    eventos_por_mes: dict[int, float] = {}

    for idx_etapa, etapa in enumerate(etapas):
        chave = etapa["chave"]
        if chave == "financiamento":
            continue

        total = max(_to_float(etapa.get("valor_total")), 0.0)
        parcela = max(_to_float(etapa.get("valor_parcela")), 0.0)
        qtd = max(_to_int(etapa.get("qtd_parcelas")), 0)

        if total <= 0.0 and parcela <= 0.0:
            continue

        dt_inicio = _parse_data_flexivel(etapa.get("inicio_pagamento"))
        if data_base is not None and dt_inicio is not None:
            mes_inicio = max(
                (dt_inicio.year - data_base.year) * 12 + (dt_inicio.month - data_base.month),
                0,
            )
        else:
            mes_inicio = idx_etapa

        if chave in ETAPAS_MENSAIS_CHAVES and qtd > 1:
            valor_unit = parcela if parcela > 0.0 else (total / qtd)
            for k in range(qtd):
                m = mes_inicio + k
                eventos_por_mes[m] = eventos_por_mes.get(m, 0.0) + valor_unit
        else:
            valor_unico = total if total > 0.0 else parcela
            eventos_por_mes[mes_inicio] = eventos_por_mes.get(mes_inicio, 0.0) + valor_unico

    if not eventos_por_mes:
        return []

    ultimo_mes = max(eventos_por_mes.keys())
    return [eventos_por_mes.get(m, 0.0) for m in range(ultimo_mes + 1)]


def _calcular_vpl_serie_indexada_zero(serie: list[float], taxa_anual: float) -> float:
    """Calcula VPL considerando índice 0 como pagamento à vista (t = 0)."""
    if not serie:
        return 0.0
    i_mensal = taxa_anual_para_mensal(taxa_anual)
    vpl = 0.0
    for t, valor in enumerate(serie):
        if valor == 0.0:
            continue
        vpl += valor if i_mensal == 0.0 else valor / ((1.0 + i_mensal) ** t)
    return vpl


# ============================================================================
# SEÇÃO 7: COMPARATIVOS DE VALOR PRESENTE (VPL) E SEM JUROS
# ============================================================================

def calcular_comparativo_vpl(
    vp_tabela: float,
    vp_proposta: float,
    alerta_limite_pct: float = PERDA_VPL_ALERTA_PCT,
) -> dict[str, Any]:
    """Compara o VPL da proposta contra o VPL de tabela e sinaliza perda acima de 10%."""
    tabela = max(float(vp_tabela), 0.0)
    proposta = max(float(vp_proposta), 0.0)
    diferenca = proposta - tabela
    variacao_pct = ((proposta - tabela) / tabela * 100.0) if tabela > 0.0 else 0.0
    alerta_perda = tabela > 0.0 and variacao_pct <= float(alerta_limite_pct)

    return {
        "vp_tabela": round(tabela, 2),
        "vp_proposta": round(proposta, 2),
        "diferenca": round(diferenca, 2),
        "variacao_pct": round(variacao_pct, 2),
        "alerta_perda_acima_10": alerta_perda,
        "status_alerta": "Perda acima de 10%" if alerta_perda else "Dentro da faixa",
    }


def calcular_comparativo_sem_juros(
    valor_tabela: float,
    valor_proposta_sem_bonus: float,
) -> dict[str, float]:
    """Compara o valor nominal da unidade sem juros entre tabela e proposta."""
    tabela = max(float(valor_tabela), 0.0)
    proposta = max(float(valor_proposta_sem_bonus), 0.0)
    diferenca = proposta - tabela
    variacao_pct = ((proposta - tabela) / tabela * 100.0) if tabela > 0.0 else 0.0

    return {
        "tabela": round(tabela, 2),
        "proposta": round(proposta, 2),
        "diferenca": round(diferenca, 2),
        "variacao_pct": round(variacao_pct, 2),
    }


# ============================================================================
# SEÇÃO 8: REPASSE, PARCELA BÔNUS E COMISSÕES SEM CASCATA
# ============================================================================

def calcular_repasse_e_comissoes(
    valor_base_comissao: float,
    valor_pretendido: float,
    valor_proposta_sem_bonus: float,
    valor_bonus: float,
    pro_soluto_pre_chaves: float,
    pro_soluto_pos_chaves: float,
    taxas_comissao_pct: dict[str, Any],
    premiacao_corretor_pct: float = 0.0,
    composicao_base: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Calcula repasse, diferença para o valor pretendido e comissões sem cascata."""
    base_comissao = max(float(valor_base_comissao), 0.0)
    pretendido = max(float(valor_pretendido), 0.0)
    sem_bonus = max(float(valor_proposta_sem_bonus), 0.0)
    bonus = max(float(valor_bonus), 0.0)
    com_bonus = sem_bonus + bonus
    ps_pre = max(float(pro_soluto_pre_chaves), 0.0)
    ps_pos = max(float(pro_soluto_pos_chaves), 0.0)
    premio_pct = max(float(premiacao_corretor_pct), 0.0)

    participantes: dict[str, dict[str, float]] = {}
    total_comissoes = 0.0

    for papel in PAPEIS_COMISSAO:
        pct = max(_to_float(taxas_comissao_pct.get(papel)), 0.0)
        valor_comissao = base_comissao * (pct / 100.0)
        premio_val = (base_comissao * (premio_pct / 100.0)) if papel == "corretor" else 0.0
        total_papel = valor_comissao + premio_val
        total_comissoes += valor_comissao

        participantes[papel] = {
            "percentual_comissao": round(pct, 4),
            "valor_comissao": round(valor_comissao, 2),
            "premiacao_valor": round(premio_val, 2),
            "total_receber": round(total_papel, 2),
        }

    diferenca_pretendido = pretendido - sem_bonus if pretendido > 0.0 else 0.0
    falta_pretendido = max(diferenca_pretendido, 0.0)
    excede_pretendido = max(-diferenca_pretendido, 0.0)
    fechado_pretendido = pretendido > 0.0 and abs(diferenca_pretendido) < 0.01

    return {
        "valor_base_repasse": round(base_comissao, 2),
        "base_comissao": round(base_comissao, 2),
        "bonus_excluido_base": True,
        "composicao_base_comissao": composicao_base or {},
        "valor_pretendido": round(pretendido, 2),
        "valor_proposta_sem_bonus": round(sem_bonus, 2),
        "valor_proposta_com_bonus": round(com_bonus, 2),
        "valor_bonus": round(bonus, 2),
        "bonus_cliente_valor": round(bonus, 2),
        "pro_soluto": round(ps_pre + ps_pos, 2),
        "pro_soluto_pre_chaves": round(ps_pre, 2),
        "pro_soluto_pos_chaves": round(ps_pos, 2),
        "falta_pretendido": round(falta_pretendido, 2),
        "excede_pretendido": round(excede_pretendido, 2),
        "fechado_pretendido": fechado_pretendido,
        "participantes": participantes,
        "premiacao_corretor_pct": round(premio_pct, 4),
        "premiacao_corretor_valor": participantes["corretor"]["premiacao_valor"],
        "total_comissoes": round(total_comissoes, 2),
    }


# ============================================================================
# SEÇÃO 9: PROJEÇÃO DE CORREÇÃO MONETÁRIA (INCC / IPCA / IGPM)
# ============================================================================

def _calcular_projecao_correcao(
    payload: dict[str, Any],
    etapas: list[dict[str, Any]],
    prazo_obra_meses: int,
) -> dict[str, Any]:
    """Estima o impacto da correção monetária pré-chaves e pós-chaves."""
    indice = str(payload.get("indice_correcao") or "NENHUM").strip().upper()
    taxa_anual = max(_to_float(payload.get("taxa_correcao_anual_pct")), 0.0)
    i_mensal = taxa_anual_para_mensal(taxa_anual)

    saldo_pre_chaves = 0.0
    saldo_pos_chaves = 0.0
    for etapa in etapas:
        chave = etapa["chave"]
        if chave == "financiamento":
            continue
        total = max(_to_float(etapa.get("valor_total")), 0.0)
        if chave == "mensal_pos":
            saldo_pos_chaves += total
        else:
            saldo_pre_chaves += total

    meses_pre = max(int(prazo_obra_meses), 0)
    fator_pre = ((1.0 + i_mensal) ** (meses_pre / 2.0)) - 1.0 if i_mensal > 0.0 and meses_pre > 0 else 0.0
    correcao_pre = saldo_pre_chaves * fator_pre
    correcao_pos = saldo_pos_chaves * (i_mensal * 6.0) if i_mensal > 0.0 else 0.0

    return {
        "indice": indice,
        "taxa_anual_pct": round(taxa_anual, 4),
        "taxa_mensal_equivalente_pct": round(i_mensal * 100.0, 4),
        "saldo_sujeito_pre_chaves": round(saldo_pre_chaves, 2),
        "saldo_sujeito_pos_chaves": round(saldo_pos_chaves, 2),
        "correcao_estimada_pre_chaves": round(correcao_pre, 2),
        "correcao_estimada_pos_chaves": round(correcao_pos, 2),
        "correcao_total_estimada": round(correcao_pre + correcao_pos, 2),
    }


# ============================================================================
# SEÇÃO 10: CASCATA DE DATAS (DIA 10 / 30 / 20-12) E ALÇADAS POR ETAPA
# ============================================================================

def _aplicar_cascata_datas_e_alcadas(
    payload: dict[str, Any],
    valor_imovel: float,
    abatimento_financiamento: float,
    data_base: date | None,
    prazo_obra_meses: int,
) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Normaliza etapas, aplica datas em cascata e calcula alçadas sobre o saldo da construtora."""
    mapa_enviadas = _extrair_etapas_payload(payload)
    limites_payload = payload.get("limites_etapas") if isinstance(payload.get("limites_etapas"), dict) else {}
    minimo_ato_config = max(_to_float(payload.get("ato_minimo"), MINIMO_ATO_PADRAO), 0.0)
    sugestao_qtd = _sugerir_quantidades_por_prazo_obra(prazo_obra_meses)

    saldo_construtora = max(valor_imovel - abatimento_financiamento, 0.0)
    prazo_efetivo_obra = max(prazo_obra_meses, 1) if saldo_construtora > 0.0 else 0
    parcela_media_obra = (saldo_construtora / prazo_efetivo_obra) if prazo_efetivo_obra > 0 else 0.0

    etapas_ordenadas: list[dict[str, Any]] = []
    for chave, label in ORDEM_ETAPAS_FLUXO:
        raw = mapa_enviadas.get(chave, {})
        is_fin = chave == "financiamento"
        qtd_manual = _to_bool(raw.get("qtd_manual"))

        if is_fin:
            qtd = 1
            parcela = max(_to_float(payload.get("financiamento_parcela")), 0.0)
            total = max(abatimento_financiamento, 0.0)
            ativa = total > 0.0
        else:
            qtd_raw = max(_to_int(raw.get("qtd_parcelas", raw.get("quantidade", 0))), 0)
            qtd = qtd_raw if (qtd_manual or qtd_raw > 0) else sugestao_qtd.get(chave, 0)
            parcela = max(_to_float(raw.get("valor_parcela", raw.get("parcela", 0.0))), 0.0)
            total_raw = max(_to_float(raw.get("valor_total", raw.get("total", 0.0))), 0.0)

            if qtd > 0 and parcela > 0.0:
                total = qtd * parcela
            elif total_raw > 0.0:
                total = total_raw
            else:
                total = parcela

            ativa = _etapa_possui_valor_ativo(chave, {**raw, "qtd_parcelas": qtd, "valor_total": total})

        etapas_ordenadas.append(
            {
                "chave": chave,
                "label": label,
                "is_fin": is_fin,
                "ativa": ativa,
                "data_manual": _to_bool(raw.get("data_manual")),
                "qtd_parcelas": qtd,
                "inicio_pagamento": str(raw.get("inicio_pagamento") or raw.get("inicio") or "").strip(),
                "valor_parcela": round(parcela, 2),
                "valor_total": round(total, 2),
                "min_parcela_raw": max(_to_float(raw.get("min_parcela")), 0.0),
                "limite_alcada_raw": max(_to_float(raw.get("limite_alcada")), 0.0),
            }
        )

    mapa = {item["chave"]: item for item in etapas_ordenadas}
    datas: dict[str, date | None] = {chave: None for chave, _ in ORDEM_ETAPAS_FLUXO}
    cursor_entradas = data_base

    def data_manual(chave: str) -> date | None:
        etapa = mapa[chave]
        if not etapa["data_manual"]:
            return None
        return _parse_data_flexivel(etapa["inicio_pagamento"])

    if mapa["ato"]["ativa"]:
        datas["ato"] = data_manual("ato") or data_base
        if datas["ato"] is not None:
            cursor_entradas = datas["ato"]

    for chave in ETAPAS_ENTRADA_PRAZO_CHAVES:
        etapa = mapa[chave]
        manual = data_manual(chave)
        if manual is not None:
            datas[chave] = manual
        elif cursor_entradas is not None:
            datas[chave] = _data_no_dia_alvo(cursor_entradas, 1, 10)
        if etapa["ativa"] and datas[chave] is not None:
            cursor_entradas = datas[chave]

    manual_fin = data_manual("financiamento")
    if manual_fin is not None:
        datas["financiamento"] = manual_fin
    elif cursor_entradas is not None:
        datas["financiamento"] = _data_no_dia_alvo(cursor_entradas, 1, 30)

    datas["mensais_a"] = data_manual("mensais_a") or (
        _data_no_dia_alvo(datas["financiamento"], 1, 10)
        if datas["financiamento"] is not None
        else None
    )

    if data_manual("mensais_b") is not None:
        datas["mensais_b"] = data_manual("mensais_b")
    elif datas["mensais_a"] is not None:
        qtd_a = max(int(mapa["mensais_a"]["qtd_parcelas"]), 1)
        datas["mensais_b"] = _data_no_dia_alvo(datas["mensais_a"], qtd_a, 10)

    if data_base is not None:
        ano_anual = data_base.year
        if date(ano_anual, 12, 20) < data_base:
            ano_anual += 1
        for indice, chave in enumerate(ETAPAS_ANUAIS_CHAVES):
            datas[chave] = data_manual(chave) or date(ano_anual + indice, 12, 20)

    manual_pos = data_manual("mensal_pos")
    if manual_pos is not None:
        datas["mensal_pos"] = manual_pos
    else:
        marcos: list[date] = []
        if data_base is not None and prazo_obra_meses > 0:
            marcos.append(_data_no_dia_alvo(data_base, prazo_obra_meses, 10))
        for chave in ("mensais_a", "mensais_b"):
            if datas[chave] is not None:
                qtd = max(int(mapa[chave]["qtd_parcelas"]), 0)
                if qtd > 0:
                    marcos.append(_data_no_dia_alvo(datas[chave], qtd, 10))
        marco = max(marcos) if marcos else datas["financiamento"]
        if marco is not None:
            datas["mensal_pos"] = _data_no_dia_alvo(marco, 1, 10)

    limites_etapas: dict[str, dict[str, Any]] = {}
    violacoes: list[dict[str, Any]] = []
    etapas_finais: list[dict[str, Any]] = []

    for etapa in etapas_ordenadas:
        chave = etapa["chave"]
        dt_calc = datas.get(chave)
        inicio_iso = _formatar_data_iso(dt_calc) or etapa["inicio_pagamento"]

        if etapa["is_fin"]:
            etapas_finais.append(
                {
                    "chave": chave,
                    "label": etapa["label"],
                    "qtd_parcelas": 1,
                    "inicio_pagamento": inicio_iso,
                    "valor_parcela": etapa["valor_parcela"],
                    "valor_total": etapa["valor_total"],
                    "valor_minimo_parcela": 0.0,
                    "limite_alcada_valor": 0.0,
                    "violacao": False,
                }
            )
            continue

        cfg_limite = limites_payload.get(chave) if isinstance(limites_payload.get(chave), dict) else {}
        min_parcela = max(
            _to_float(cfg_limite.get("minimo", cfg_limite.get("min_parcela", etapa["min_parcela_raw"]))),
            0.0,
        )
        limite_valor = max(
            _to_float(cfg_limite.get("maximo", cfg_limite.get("limite_alcada", etapa["limite_alcada_raw"]))),
            0.0,
        )

        if chave == "ato":
            if min_parcela <= 0.0:
                min_parcela = minimo_ato_config
            if limite_valor <= 0.0 and saldo_construtora > 0.0:
                limite_valor = max(saldo_construtora * 0.50, min_parcela)
        elif chave in ETAPAS_ENTRADA_PRAZO_CHAVES:
            if min_parcela <= 0.0 and saldo_construtora > 0.0:
                min_parcela = 200.0
            if limite_valor <= 0.0 and saldo_construtora > 0.0:
                limite_valor = max(saldo_construtora * 0.40, min_parcela)
        elif chave in ETAPAS_ANUAIS_CHAVES:
            if min_parcela <= 0.0 and parcela_media_obra > 0.0:
                min_parcela = round(parcela_media_obra * 1.5, 2)
            if limite_valor <= 0.0 and saldo_construtora > 0.0:
                limite_valor = max(saldo_construtora * 0.35, min_parcela)
        elif chave in ETAPAS_MENSAIS_CHAVES:
            if min_parcela <= 0.0 and parcela_media_obra > 0.0:
                min_parcela = round(parcela_media_obra * 0.50, 2)
            if limite_valor <= 0.0 and parcela_media_obra > 0.0:
                limite_valor = round(max(parcela_media_obra * 1.80, min_parcela), 2)

        ref_valor = (
            etapa["valor_total"] if etapa["valor_total"] > 0.0 else etapa["valor_parcela"]
        ) if chave == "ato" else (
            etapa["valor_parcela"] if etapa["valor_parcela"] > 0.0 else etapa["valor_total"]
        )

        if etapa["ativa"] and ref_valor > 0.0:
            validacao = validar_alcada(ref_valor, min_parcela, limite_valor)
            tem_violacao = validacao["violacao"]
        else:
            validacao = {
                "dentro_alcada": True,
                "violacao": False,
                "abaixo_minimo": False,
                "acima_maximo": False,
                "valor_proposto": 0.0,
                "limite_minimo": round(min_parcela, 2),
                "limite_maximo": round(limite_valor, 2),
                "motivo": "Etapa inativa.",
            }
            tem_violacao = False

        limites_etapas[chave] = {
            "minimo": round(min_parcela, 2),
            "maximo": round(limite_valor, 2),
            "dentro_alcada": validacao["dentro_alcada"],
            "violacao": tem_violacao,
        }

        if tem_violacao:
            violacoes.append(
                {
                    "chave": chave,
                    "label": etapa["label"],
                    "valor_proposto": round(ref_valor, 2),
                    "limite_minimo": round(min_parcela, 2),
                    "limite_maximo": round(limite_valor, 2),
                    "motivo": validacao["motivo"],
                }
            )

        etapas_finais.append(
            {
                "chave": chave,
                "label": etapa["label"],
                "qtd_parcelas": etapa["qtd_parcelas"],
                "inicio_pagamento": inicio_iso,
                "valor_parcela": etapa["valor_parcela"],
                "valor_total": etapa["valor_total"],
                "valor_minimo_parcela": round(min_parcela, 2),
                "limite_alcada_valor": round(limite_valor, 2),
                "violacao": tem_violacao,
            }
        )

    return etapas_finais, limites_etapas, violacoes


# ============================================================================
# SEÇÃO 11: COMPOSIÇÃO DE SALDO DA CONSTRUTORA E COBERTURA TOTAL
# ============================================================================

def _calcular_composicao_construtora(
    valor_imovel: float,
    abatimento_financiamento: float,
    fgts: float,
    subsidio: float,
    pro_soluto_pre_chaves: float,
    pro_soluto_pos_chaves: float,
    soma_fluxo_construtora: float,
) -> dict[str, Any]:
    """Consolida o saldo residual devido à construtora após deduções bancárias."""
    imovel = max(float(valor_imovel), 0.0)
    fin = max(float(abatimento_financiamento), 0.0)
    fgts_val = max(float(fgts), 0.0)
    sub_val = max(float(subsidio), 0.0)
    ps_pre = max(float(pro_soluto_pre_chaves), 0.0)
    ps_pos = max(float(pro_soluto_pos_chaves), 0.0)
    fluxo = max(float(soma_fluxo_construtora), 0.0)

    cobertura_bancaria = fin + fgts_val + sub_val
    saldo_construtora = max(imovel - cobertura_bancaria, 0.0)
    cobertura_fluxo = fluxo + ps_pre + ps_pos
    diferenca_saldo = saldo_construtora - cobertura_fluxo

    return {
        "valor_imovel": round(imovel, 2),
        "abatimento_financiamento": round(fin, 2),
        "fgts": round(fgts_val, 2),
        "subsidio": round(sub_val, 2),
        "saldo_construtora": round(saldo_construtora, 2),
        "fluxo_construtora_distribuido": round(fluxo, 2),
        "pro_soluto_pre_chaves": round(ps_pre, 2),
        "pro_soluto_pos_chaves": round(ps_pos, 2),
        "saldo_nao_distribuido": round(max(diferenca_saldo, 0.0), 2),
        "excesso_distribuido": round(max(-diferenca_saldo, 0.0), 2),
    }


# ============================================================================
# SEÇÃO 12: ORQUESTRADOR COMPLETO DO FLUXO FINANCEIRO
# ============================================================================

def calcular_fluxo_completo(payload: dict[str, Any]) -> dict[str, Any]:
    """Executa toda a cadeia de cálculo da proposta e retorna o contrato consolidado."""
    dados = payload if isinstance(payload, dict) else {}

    valor_imovel = max(_to_float(dados.get("valor_imovel")), 0.0)
    renda_mensal = max(_to_float(dados.get("renda_mensal", dados.get("cliente_renda"))), 0.0)
    taxa_juros = max(_to_float(dados.get("taxa_juros_anual", dados.get("taxa_juros"))), 0.0)
    prazo_meses = max(_to_int(dados.get("prazo_meses")), 0)
    prazo_obra_meses = max(_to_int(dados.get("prazo_obra_meses")), 0)
    sistema = "SAC" if str(dados.get("sistema_amortizacao") or "PRICE").strip().upper() == "SAC" else "PRICE"
    data_base = _parse_data_flexivel(dados.get("data_base"))

    enquadramento, linha_credito = _classificar_enquadramento_imovel(dados, valor_imovel)
    alcada_fin = _resolver_faixa_financiamento_modalidade(
        dados,
        valor_imovel=valor_imovel,
        enquadramento=enquadramento,
        linha_credito=linha_credito,
    )

    financiamento_escolhido = max(_to_float(dados.get("financiamento_valor")), 0.0)
    if linha_credito == "A_VISTA":
        financiamento_escolhido = 0.0

    subsidios = _resolver_subsidios(dados, elegivel_mcmv=alcada_fin["elegivel_subsidio_mcmv"])
    fgts = max(_to_float(dados.get("fgts")), 0.0)

    ps_pre = max(_to_float(dados.get("pro_soluto_pre_chaves")), 0.0)
    ps_pos = max(_to_float(dados.get("pro_soluto_pos_chaves")), 0.0)
    ps_total_informado = max(_to_float(dados.get("pro_soluto")), 0.0)
    if ps_pre == 0.0 and ps_pos == 0.0 and ps_total_informado > 0.0:
        ps_pre = ps_total_informado

    bonus = max(
        _to_float(dados.get("parcela_bonus_cliente", dados.get("valor_bonus"))),
        0.0,
    )

    capacidade = calcular_capacidade_financiamento_renda(
        renda_mensal=renda_mensal,
        taxa_juros_anual=taxa_juros,
        prazo_meses=prazo_meses,
        sistema=sistema,
    )

    amortizacao = calcular_amortizacao(
        principal=financiamento_escolhido,
        taxa_juros_anual=taxa_juros,
        prazo_meses=prazo_meses,
        sistema=sistema,
    )
    parcela_fin_informada = max(_to_float(dados.get("financiamento_parcela")), 0.0)
    if parcela_fin_informada > 0.0:
        amortizacao["parcela_inicial"] = round(parcela_fin_informada, 2)

    amortizacao["financiamento_min"] = alcada_fin["limite_minimo"]
    amortizacao["financiamento_max"] = alcada_fin["limite_maximo"]

    validacao_fin = (
        validar_alcada(
            financiamento_escolhido,
            alcada_fin["limite_minimo"],
            alcada_fin["limite_maximo"],
        )
        if financiamento_escolhido > 0.0
        else {
            "dentro_alcada": True,
            "violacao": False,
            "abaixo_minimo": False,
            "acima_maximo": False,
            "valor_proposto": 0.0,
            "limite_minimo": alcada_fin["limite_minimo"],
            "limite_maximo": alcada_fin["limite_maximo"],
            "motivo": "Financiamento ainda não informado.",
        }
    )

    alcada_fin_completa = {
        **alcada_fin,
        "valor_escolhido": round(financiamento_escolhido, 2),
        "limite_alcada": alcada_fin["limite_maximo"],
        "dentro_alcada": validacao_fin["dentro_alcada"],
        "violacao": validacao_fin["violacao"],
        "motivo": validacao_fin["motivo"],
    }

    etapas_finais, limites_etapas, violacoes = _aplicar_cascata_datas_e_alcadas(
        dados,
        valor_imovel=valor_imovel,
        abatimento_financiamento=financiamento_escolhido,
        data_base=data_base,
        prazo_obra_meses=prazo_obra_meses,
    )

    soma_fluxo_construtora = sum(
        _to_float(et["valor_total"])
        for et in etapas_finais
        if et["chave"] != "financiamento"
    )
    pos_chaves_no_fluxo = sum(
        _to_float(et["valor_total"])
        for et in etapas_finais
        if et["chave"] == "mensal_pos"
    )
    ps_pos_adicional = max(ps_pos - pos_chaves_no_fluxo, 0.0)

    entrada = calcular_composicao_entrada(
        valor_imovel=valor_imovel,
        financiamento_valor=financiamento_escolhido,
        fgts=fgts,
        subsidio=subsidios["total"],
        pro_soluto=ps_pre + ps_pos,
    )

    composicao_construtora = _calcular_composicao_construtora(
        valor_imovel=valor_imovel,
        abatimento_financiamento=financiamento_escolhido,
        fgts=fgts,
        subsidio=subsidios["total"],
        pro_soluto_pre_chaves=ps_pre,
        pro_soluto_pos_chaves=ps_pos_adicional,
        soma_fluxo_construtora=soma_fluxo_construtora,
    )

    valor_proposta_sem_bonus = soma_fluxo_construtora
    valor_pretendido = max(
        valor_imovel - financiamento_escolhido - fgts - subsidios["total"],
        0.0,
    )

    total_negociado_efetivo = (
        soma_fluxo_construtora
        + financiamento_escolhido
        + fgts
        + subsidios["total"]
        + ps_pre
        + ps_pos_adicional
    )
    base_comissao = total_negociado_efetivo if total_negociado_efetivo > 0.0 else valor_imovel

    composicao_base = {
        "fluxo_construtora": round(soma_fluxo_construtora, 2),
        "financiamento": round(financiamento_escolhido, 2),
        "fgts": round(fgts, 2),
        "subsidio": round(subsidios["total"], 2),
        "pro_soluto_pre_chaves": round(ps_pre, 2),
        "pro_soluto_pos_chaves_adicional": round(ps_pos_adicional, 2),
    }

    taxas_comissao = (
        dados.get("taxas_comissao_pct")
        if isinstance(dados.get("taxas_comissao_pct"), dict)
        else {}
    )
    premio_corretor_pct = max(_to_float(dados.get("premiacao_corretor_pct")), 0.0)

    repasse = calcular_repasse_e_comissoes(
        valor_base_comissao=base_comissao,
        valor_pretendido=valor_pretendido,
        valor_proposta_sem_bonus=valor_proposta_sem_bonus,
        valor_bonus=bonus,
        pro_soluto_pre_chaves=ps_pre,
        pro_soluto_pos_chaves=ps_pos,
        taxas_comissao_pct=taxas_comissao,
        premiacao_corretor_pct=premio_corretor_pct,
        composicao_base=composicao_base,
    )

    serie_mensal_vpl = _expandir_fluxo_mensal_para_vpl(etapas_finais, data_base)
    taxa_desconto_vpl = taxa_juros if taxa_juros > 0.0 else 10.0
    vp_proposta_informado = max(_to_float(dados.get("vp_proposta")), 0.0)
    vp_tabela_informado = max(_to_float(dados.get("vp_tabela")), 0.0)

    if serie_mensal_vpl:
        vp_fluxo_calc = _calcular_vpl_serie_indexada_zero(serie_mensal_vpl, taxa_desconto_vpl)
        vp_proposta = vp_fluxo_calc + financiamento_escolhido + fgts + subsidios["total"]
    else:
        vp_proposta = vp_proposta_informado if vp_proposta_informado > 0.0 else base_comissao

    vp_tabela = vp_tabela_informado if vp_tabela_informado > 0.0 else valor_imovel

    comparativo_vp = calcular_comparativo_vpl(vp_tabela=vp_tabela, vp_proposta=vp_proposta)
    comparativo_sem_juros = calcular_comparativo_sem_juros(
        valor_tabela=valor_imovel,
        valor_proposta_sem_bonus=base_comissao,
    )
    projecao_correcao = _calcular_projecao_correcao(
        dados,
        etapas=etapas_finais,
        prazo_obra_meses=prazo_obra_meses,
    )

    return {
        "valor_imovel": round(valor_imovel, 2),
        "valor_negociado": round(base_comissao, 2),
        "renda_mensal": round(renda_mensal, 2),
        "taxa_juros_anual": round(taxa_juros, 4),
        "prazo_meses": prazo_meses,
        "prazo_obra_meses": prazo_obra_meses,
        "enquadramento_imovel": enquadramento,
        "linha_credito": linha_credito,
        "fgts": round(fgts, 2),
        "subsidio": subsidios["total"],
        "subsidios": subsidios,
        "capacidade_financiamento": capacidade,
        "alcada_financiamento": alcada_fin_completa,
        "amortizacao": amortizacao,
        "entrada": entrada,
        "composicao_construtora": composicao_construtora,
        "fluxo_etapas": etapas_finais,
        "limites_etapas": limites_etapas,
        "violacoes": violacoes,
        "possui_violacao": bool(violacoes or validacao_fin["violacao"]),
        "repasse": repasse,
        "comparativo_vp": comparativo_vp,
        "comparativo_sem_juros": comparativo_sem_juros,
        "projecao_correcao": projecao_correcao,
    }


# ============================================================================
# SEÇÃO 13: EXPORTS DE INTERNACIONALIZAÇÃO PARA INDICADORES E RELATÓRIOS
# ============================================================================

IDIOMAS_SUPORTADOS: tuple[str, ...] = ("pt-BR", "en-US", "es-ES")

LABELS_I18N: dict[str, dict[str, str]] = {
    "pt-BR": {
        "valor_imovel": "Valor do Imóvel",
        "valor_negociado": "Valor Negociado",
        "noi_mensal": "NOI Mensal",
        "cap_rate": "Cap Rate",
        "fluxo_caixa": "Fluxo de Caixa Mensal",
        "roi_anual": "ROI Anual",
        "payback": "Payback Estimado",
        "parcela_financiamento": "Parcela Financiamento",
        "entrada_necessaria": "Entrada Necessária",
        "saldo_construtora": "Saldo Construtora",
    },
    "en-US": {
        "valor_imovel": "Property Value",
        "valor_negociado": "Negotiated Value",
        "noi_mensal": "Monthly NOI",
        "cap_rate": "Cap Rate",
        "fluxo_caixa": "Monthly Cash Flow",
        "roi_anual": "Annual ROI",
        "payback": "Estimated Payback",
        "parcela_financiamento": "Financing Installment",
        "entrada_necessaria": "Required Down Payment",
        "saldo_construtora": "Builder Balance",
    },
    "es-ES": {
        "valor_imovel": "Valor del Inmueble",
        "valor_negociado": "Valor Negociado",
        "noi_mensal": "NOI Mensual",
        "cap_rate": "Cap Rate",
        "fluxo_caixa": "Flujo de Caja Mensual",
        "roi_anual": "ROI Anual",
        "payback": "Payback Estimado",
        "parcela_financiamento": "Cuota de Financiación",
        "entrada_necessaria": "Entrada Necesaria",
        "saldo_construtora": "Saldo Constructora",
    },
}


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

PAPEIS_REPASSE: tuple[str, ...] = PAPEIS_COMISSAO

