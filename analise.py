"""
Projeto: Imóvel Analytics
Arquivo: analise.py
Autor: vanusagomes-dev-full-stack

Aplicação web Flask responsável por servir a Single Page Application (SPA)
e expor os endpoints REST da plataforma de análise imobiliária:
  - GET / e /health: renderização da interface principal e verificação de saúde.
  - POST /api/calcular-fluxo: consolidação de financiamento, fluxo, alçadas e repasse.
  - POST /api/simular-investimento: cálculo de NOI, Cap Rate, fluxo de caixa e retorno.
  - POST /api/indicadores: montagem estruturada dos cards executivos.
  - GET/POST /api/simulacoes: persistência e listagem de cenários no banco local.
"""

from __future__ import annotations

import logging
import os
import time
from typing import Any

from flask import Flask, jsonify, render_template, request

from calculos import (
    calcular_amortizacao,
    calcular_fluxo_completo,
    calcular_valor_presente,
    validar_alcada,
)
from database import init_db, listar_simulacoes, obter_simulacao, salvar_simulacao
from indicadores import montar_cards_indicadores
from investimentos import simular_investimento

# ============================================================================
# SEÇÃO 1: INICIALIZAÇÃO DA APLICAÇÃO FLASK E CONSTANTES
# ============================================================================

logger = logging.getLogger(__name__)

app = Flask(
    __name__,
    template_folder="templates",
    static_folder="static",
)
app.config["JSON_AS_ASCII"] = False
app.config["JSON_SORT_KEYS"] = False

# Garante a criação idempotente do esquema SQLite na inicialização do processo.
init_db()

# ============================================================================
# SEÇÃO 2: FUNÇÕES AUXILIARES DE VALIDAÇÃO E PERSISTÊNCIA
# ============================================================================


def _to_float(valor: Any, default: float = 0.0) -> float:
    """Converte entradas numéricas ou monetárias para float seguro."""
    if valor is None or valor == "":
        return default
    if isinstance(valor, (int, float)):
        return float(valor)
    texto = str(valor).strip().replace("R$", "").replace(" ", "")
    if "," in texto and "." in texto:
        texto = texto.replace(".", "").replace(",", ".")
    elif "," in texto:
        texto = texto.replace(",", ".")
    try:
        return float(texto)
    except ValueError:
        return default


def _parse_flag_salvar(valor: Any) -> bool:
    """Interpreta flags booleanas vindas do payload JSON."""
    if isinstance(valor, bool):
        return valor
    if isinstance(valor, (int, float)):
        return valor != 0
    if isinstance(valor, str):
        return valor.strip().lower() in {"1", "true", "sim", "yes", "on"}
    return False


def _payload_e_invalido_para_persistencia(payload: dict[str, Any]) -> tuple[bool, str]:
    """Valida se há valores econômicos mínimos antes de gravar no banco."""
    valor_imovel = _to_float(payload.get("valor_imovel"))
    valor_negociado = _to_float(payload.get("valor_negociado"))
    financiamento_valor = _to_float(payload.get("financiamento_valor"))
    aluguel_estimado = _to_float(payload.get("aluguel_estimado"))
    fluxo_etapas = payload.get("fluxo_etapas")

    tem_etapa_positiva = False
    if isinstance(fluxo_etapas, list):
        for item in fluxo_etapas:
            if isinstance(item, dict) and (
                _to_float(item.get("valor_total")) > 0.0
                or _to_float(item.get("valor_parcela")) > 0.0
            ):
                tem_etapa_positiva = True
                break

    if (
        valor_imovel <= 0.0
        and valor_negociado <= 0.0
        and financiamento_valor <= 0.0
        and aluguel_estimado <= 0.0
        and not tem_etapa_positiva
    ):
        return True, "Payload zerado: informe valores antes de salvar a simulação."

    return False, ""


def _salvar_simulacao_segura(
    payload: dict[str, Any],
    resultado: dict[str, Any],
) -> int | None:
    """Persiste uma simulação no SQLite sem interromper a resposta HTTP em caso de falha."""
    try:
        return salvar_simulacao(payload, resultado)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Falha ao persistir simulação no banco local: %s", exc)
        return None


# ============================================================================
# SEÇÃO 3: ROTAS DE INTERFACE (SPA) E SAÚDE DO SERVIÇO
# ============================================================================


@app.get("/")
def index() -> str:
    """Renderiza a Single Page Application (SPA) principal."""
    return render_template("index.html")


@app.get("/health")
def health() -> Any:
    """Endpoint leve de monitoramento e verificação de disponibilidade."""
    return jsonify(
        {
            "status": "ok",
            "service": "imovel-analytics",
            "timestamp": int(time.time()),
        }
    )


# ============================================================================
# SEÇÃO 4: ENDPOINTS DA API DE CÁLCULOS FINANCEIROS E INDICADORES
# ============================================================================


@app.post("/api/calcular-fluxo")
def api_calcular_fluxo() -> Any:
    """Consolida fluxo financeiro, amortização, alçadas, repasse e indicadores."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    fluxo = calcular_fluxo_completo(payload)
    investimento = simular_investimento(payload)
    painel_indicadores = montar_cards_indicadores(
        payload,
        resumo_investimento=investimento,
    )

    resposta: dict[str, Any] = dict(fluxo)
    resposta["investimento"] = investimento
    resposta["painel_indicadores"] = painel_indicadores

    if _parse_flag_salvar(payload.get("salvar")):
        invalido, _ = _payload_e_invalido_para_persistencia(payload)
        if not invalido:
            simulacao_id = _salvar_simulacao_segura(payload, resposta)
            if simulacao_id is not None:
                resposta["simulacao_id"] = simulacao_id

    return jsonify(resposta)


@app.post("/api/simular-investimento")
def api_simular_investimento() -> Any:
    """Calcula indicadores operacionais de locação, NOI, Cap Rate e fluxo de caixa."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    resultado = simular_investimento(payload)
    if _parse_flag_salvar(payload.get("salvar")):
        invalido, _ = _payload_e_invalido_para_persistencia(payload)
        if not invalido:
            simulacao_id = _salvar_simulacao_segura(payload, resultado)
            if simulacao_id is not None:
                resultado["simulacao_id"] = simulacao_id

    return jsonify(resultado)


@app.post("/api/indicadores")
def api_indicadores() -> Any:
    """Retorna os cartões executivos consolidados para o painel principal."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    investimento = simular_investimento(payload)
    painel = montar_cards_indicadores(payload, resumo_investimento=investimento)
    return jsonify(painel)


@app.post("/api/amortizacao")
def api_amortizacao() -> Any:
    """Calcula a tabela e parcelas de financiamento nos sistemas PRICE ou SAC."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    principal = _to_float(payload.get("financiamento_valor"))
    taxa_anual = _to_float(payload.get("taxa_juros_anual") or payload.get("taxa_juros"))
    prazo_meses = int(_to_float(payload.get("prazo_meses")))
    sistema = str(payload.get("sistema_amortizacao") or "PRICE").upper()

    resultado = calcular_amortizacao(
        principal=principal,
        taxa_juros_anual=taxa_anual,
        prazo_meses=prazo_meses,
        sistema=sistema,
    )
    return jsonify(resultado)


@app.post("/api/valor-presente")
def api_valor_presente() -> Any:
    """Calcula o Valor Presente (VPL) de uma série de parcelas futuras."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    parcelas = payload.get("parcelas") or []
    taxa_anual = _to_float(payload.get("taxa_desconto_anual") or payload.get("taxa_juros"))
    vpl = calcular_valor_presente(parcelas=parcelas, taxa_anual=taxa_anual)
    return jsonify({"valor_presente": round(vpl, 2)})


@app.post("/api/validar-alcada")
def api_validar_alcada() -> Any:
    """Valida se o valor proposto está dentro do limite mínimo e máximo permitido."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    resultado = validar_alcada(
        valor_proposto=_to_float(payload.get("valor_proposto")),
        limite_minimo=_to_float(payload.get("limite_minimo")),
        limite_maximo=_to_float(payload.get("limite_maximo")),
    )
    return jsonify(resultado)


# ============================================================================
# SEÇÃO 5: ENDPOINTS DE HISTÓRICO E SIMULAÇÕES SALVAS (SQLITE)
# ============================================================================


@app.get("/api/simulacoes")
def api_listar_simulacoes() -> Any:
    """Lista o histórico recente de simulações gravadas localmente."""
    limite = request.args.get("limite", default=20, type=int)
    registros = listar_simulacoes(limite=max(1, min(limite, 100)))
    return jsonify({"simulacoes": registros})


@app.get("/api/simulacoes/<int:simulacao_id>")
def api_obter_simulacao(simulacao_id: int) -> Any:
    """Recupera uma simulação específica pelo identificador."""
    registro = obter_simulacao(simulacao_id)
    if registro is None:
        return jsonify({"erro": "Simulação não encontrada."}), 404
    return jsonify(registro)


@app.post("/api/simulacoes")
def api_salvar_simulacao() -> Any:
    """Salva explicitamente um cenário de simulação completo."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"erro": "Payload JSON inválido."}), 400

    invalido, motivo = _payload_e_invalido_para_persistencia(payload)
    if invalido:
        return jsonify({"erro": motivo}), 400

    fluxo = calcular_fluxo_completo(payload)
    investimento = simular_investimento(payload)
    painel = montar_cards_indicadores(payload, resumo_investimento=investimento)
    resultado = {
        **fluxo,
        "investimento": investimento,
        "painel_indicadores": painel,
    }
    simulacao_id = _salvar_simulacao_segura(payload, resultado)
    if simulacao_id is None:
        return jsonify({"erro": "Não foi possível salvar a simulação."}), 500

    return jsonify({"simulacao_id": simulacao_id, "resultado": resultado}), 201


# ============================================================================
# SEÇÃO 6: PONTO DE ENTRADA PARA EXECUÇÃO LOCAL
# ============================================================================

if __name__ == "__main__":
    porta = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    app.run(host="0.0.0.0", port=porta, debug=debug)

    