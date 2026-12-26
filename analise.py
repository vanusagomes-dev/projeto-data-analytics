"""
File: analise.py
Author: vanusagomes-dev-full-stack
Scope: Serves the single-page application template, initializes SQLite/DB
       persistence safely, and exposes trilingual endpoints (PT/EN/ES) for
       cashflow, credit limit validation, transfers, commissions, and saved
       simulations.
"""

from __future__ import annotations

import os
from typing import Any

from flask import Flask, jsonify, render_template, request

from calculos import (
    _normalizar_idioma,
    _to_float,
    calcular_fluxo_completo,
    calcular_repasse_comissoes,
    validar_alcada_credito,
)
import database as db_modulo

# Diretório base para resolução de templates, estáticos e banco SQLite.
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Instância principal da aplicação SPA com preservação da ordem de chaves no JSON.
app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
)
app.json.sort_keys = False
app.secret_key = os.environ.get("SECRET_KEY") or os.urandom(32).hex()


def inicializar_persistencia() -> None:
    """Inicializa o schema do banco usando o primeiro hook compatível em database.py."""
    for nome_funcao in ("init_db", "criar_tabelas", "inicializar_banco"):
        funcao = getattr(db_modulo, nome_funcao, None)
        if callable(funcao):
            funcao()
            break


def _salvar_simulacao_segura(payload: dict[str, Any], resultado: dict[str, Any]) -> Any:
    """Persiste simulação e resultado mantendo compatibilidade com assinaturas legadas."""
    for nome_funcao in ("salvar_simulacao", "inserir_simulacao", "registrar_simulacao"):
        funcao = getattr(db_modulo, nome_funcao, None)
        if callable(funcao):
            try:
                return funcao(payload, resultado)
            except TypeError:
                return funcao({"entrada": payload, "resultado": resultado})
    return None


def _listar_simulacoes_segura(limite: int = 20) -> list[Any]:
    """Lista simulações recentes com tolerância a assinaturas sem parâmetros."""
    for nome_funcao in ("listar_simulacoes", "obter_simulacoes", "buscar_simulacoes"):
        funcao = getattr(db_modulo, nome_funcao, None)
        if callable(funcao):
            try:
                dados = funcao(limite)
            except TypeError:
                dados = funcao()
            return list(dados or [])
    return []


# Garante a criação das tabelas antes de atender requisições.
inicializar_persistencia()


@app.route("/", methods=["GET"])
@app.route("/dashboard", methods=["GET"])
@app.route("/cadastro", methods=["GET"])
@app.route("/investidor", methods=["GET"])
@app.route("/graficos", methods=["GET"])
@app.route("/relatorios", methods=["GET"])
@app.route("/configuracoes", methods=["GET"])
@app.route("/ajuda", methods=["GET"])
def pagina_unica() -> str:
    """Renderiza o shell da SPA para todas as rotas navegadas no cliente."""
    return render_template("index.html")


@app.route("/api/health", methods=["GET"])
def healthcheck() -> Any:
    """Retorna status operacional do serviço e os locales suportados."""
    return jsonify(
        {
            "status": "ok",
            "projeto": "Imóvel Analytics",
            "modo": "spa",
            "idiomas_suportados": ["pt-BR", "en-US", "es-ES"],
        }
    )


@app.route("/api/calcular-fluxo", methods=["POST"])
def api_calcular_fluxo() -> Any:
    """Calcula fluxo consolidado, alçadas, VPL e repasses no idioma solicitado."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"erro": "Payload JSON inválido."}), 400

    idioma_origem = (
        payload.get("idioma")
        or request.headers.get("X-Idioma")
        or request.args.get("idioma")
        or "pt-BR"
    )
    payload["idioma"] = _normalizar_idioma(idioma_origem)

    try:
        resultado = calcular_fluxo_completo(payload)
        if bool(payload.get("salvar")):
            registro_id = _salvar_simulacao_segura(payload, resultado)
            if registro_id is not None:
                resultado["simulacao_id"] = registro_id
        return jsonify(resultado), 200
    except ValueError as exc:
        return jsonify({"erro": str(exc)}), 400
    except Exception as exc:
        return jsonify({"erro": f"Falha ao calcular fluxo: {exc}"}), 500


@app.route("/api/validar-alcada", methods=["POST"])
def api_validar_alcada() -> Any:
    """Valida limites mínimo e máximo de crédito em pt-BR, en-US e es-ES."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"erro": "Payload JSON inválido."}), 400

    idioma = _normalizar_idioma(payload.get("idioma", "pt-BR"))

    try:
        resposta = validar_alcada_credito(
            parcela_calculada=payload.get("parcela_calculada", payload.get("valor", 0.0)),
            limite_alcada=payload.get("limite_alcada", payload.get("limite_maximo", 0.0)),
            limite_minimo=payload.get("limite_minimo", 0.0),
            idioma=idioma,
        )
        return jsonify(resposta), 200
    except ValueError as exc:
        return jsonify({"erro": str(exc)}), 400
    except Exception as exc:
        return jsonify({"erro": f"Falha ao validar alçada: {exc}"}), 500


@app.route("/api/calcular-repasse", methods=["POST"])
def api_calcular_repasse() -> Any:
    """Calcula comissões diretas sobre o valor negociado e premiação do corretor."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"erro": "Payload JSON inválido."}), 400

    idioma = _normalizar_idioma(payload.get("idioma", "pt-BR"))

    taxas_raw = payload.get("taxas_comissao_pct")
    if isinstance(taxas_raw, dict):
        taxas = {
            "corretor": _to_float(taxas_raw.get("corretor", 0.0)),
            "gerente": _to_float(taxas_raw.get("gerente", 0.0)),
            "gestor": _to_float(taxas_raw.get("gestor", 0.0)),
            "superintendente": _to_float(taxas_raw.get("superintendente", 0.0)),
            "construtora": _to_float(taxas_raw.get("construtora", 0.0)),
        }
    else:
        taxas = {
            "corretor": _to_float(payload.get("comissao_corretor_pct", 0.0)),
            "gerente": _to_float(payload.get("comissao_gerente_pct", 0.0)),
            "gestor": _to_float(payload.get("comissao_gestor_pct", 0.0)),
            "superintendente": _to_float(payload.get("comissao_superintendente_pct", 0.0)),
            "construtora": _to_float(payload.get("comissao_construtora_pct", 0.0)),
        }

    try:
        resultado = calcular_repasse_comissoes(
            valor_negociado=payload.get("valor_negociado", 0.0),
            taxas_comissao_pct=taxas,
            premiacao_corretor_pct=payload.get("premiacao_corretor_pct", 0.0),
            idioma=idioma,
        )
        return jsonify(resultado), 200
    except ValueError as exc:
        return jsonify({"erro": str(exc)}), 400
    except Exception as exc:
        return jsonify({"erro": f"Falha ao calcular repasse: {exc}"}), 500


@app.route("/api/simulacoes", methods=["GET", "POST"])
def api_simulacoes() -> Any:
    """Lista simulações persistidas ou calcula e salva uma nova simulação."""
    if request.method == "GET":
        limite = max(1, min(int(request.args.get("limite", "20")), 100))
        return jsonify({"simulacoes": _listar_simulacoes_segura(limite)}), 200

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"erro": "Payload JSON inválido."}), 400

    payload["idioma"] = _normalizar_idioma(payload.get("idioma", "pt-BR"))

    try:
        resultado = calcular_fluxo_completo(payload)
        registro_id = _salvar_simulacao_segura(payload, resultado)
        if registro_id is None:
            return jsonify({"erro": "Função de persistência indisponível em database.py."}), 501
        return jsonify({"id": registro_id, "resultado": resultado}), 201
    except ValueError as exc:
        return jsonify({"erro": str(exc)}), 400
    except Exception as exc:
        return jsonify({"erro": f"Falha ao salvar simulação: {exc}"}), 500


if __name__ == "__main__":
    inicializar_persistencia()

    porta = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    app.run(host="127.0.0.1", port=porta, debug=debug)

    