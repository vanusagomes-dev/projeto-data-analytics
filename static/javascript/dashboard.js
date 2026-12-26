/**
 * Projeto: Imóvel Analytics 
 * Arquivo: static/javascript/dashboard.js
 * Autor: vanusagomes-dev-full-stack
 *
 * Controlador principal da SPA para análise de imóveis: gerencia idioma
 * (pt-BR, en-US, es-ES), navegação de seções, perfil Investidor/Morador,
 * KPIs, 10 torres, legendas de gráficos e sincronização com o cálculo.
 */

// ============================================================================
// SEÇÃO 1: DICIONÁRIO TRILINGUE E CONSTANTES DE ESTADO
// ============================================================================

const STORAGE_LANG_KEY = "imovel_analytics_lang";

const IDIOMAS = {
  "pt-BR": {
    htmlLang: "pt-BR",
    locale: "pt-BR",
    currency: "BRL",
    titulo: "Imóvel Analytics",
    subtitulo: "Análise completa, decisão inteligente",
    nav_dashboard: "Dashboard",
    nav_cadastro: "Cadastro",
    nav_investidor: "Investidor",
    nav_graficos: "Gráficos",
    nav_relatorios: "Relatórios",
    nav_configuracoes: "Configurações",
    nav_ajuda: "Ajuda",
    modo_investidor: "Investidor",
    modo_morador: "Morador",
    kpi_valor_imovel: "Valor do Imóvel",
    kpi_aquisicao: "Aquisição",
    kpi_noi: "NOI Mensal",
    kpi_rentabilidade: "Rentabilidade",
    kpi_cap_rate: "Cap Rate",
    kpi_retorno: "Retorno",
    kpi_fluxo_caixa: "Fluxo de Caixa",
    kpi_mensal: "Mensal",
    grafico_composicao: "Composição do Investimento",
    grafico_evolucao: "Evolução Financeira",
    grafico_rentabilidade: "Rentabilidade",
    cadastro_titulo: "Cadastro do Imóvel e Financiamento",
    campo_valor_imovel: "Valor do Imóvel (R$)",
    campo_valor_negociado: "Valor Negociado (R$)",
    campo_financiamento: "Financiamento (R$)",
  },
  "en-US": {
    htmlLang: "en-US",
    locale: "en-US",
    currency: "USD",
    titulo: "Imóvel Analytics",
    subtitulo: "Complete analysis, smart decision",
    nav_dashboard: "Dashboard",
    nav_cadastro: "Registration",
    nav_investidor: "Investor",
    nav_graficos: "Charts",
    nav_relatorios: "Reports",
    nav_configuracoes: "Settings",
    nav_ajuda: "Help",
    modo_investidor: "Investor",
    modo_morador: "Resident",
    kpi_valor_imovel: "Property Value",
    kpi_aquisicao: "Acquisition",
    kpi_noi: "Monthly NOI",
    kpi_rentabilidade: "Profitability",
    kpi_cap_rate: "Cap Rate",
    kpi_retorno: "Return",
    kpi_fluxo_caixa: "Cash Flow",
    kpi_mensal: "Monthly",
    grafico_composicao: "Investment Breakdown",
    grafico_evolucao: "Financial Evolution",
    grafico_rentabilidade: "Profitability",
    cadastro_titulo: "Property & Financing Registration",
    campo_valor_imovel: "Property Value",
    campo_valor_negociado: "Negotiated Value",
    campo_financiamento: "Financing",
  },
  "es-ES": {
    htmlLang: "es-ES",
    locale: "es-ES",
    currency: "EUR",
    titulo: "Imóvel Analytics",
    subtitulo: "Análisis completo, decisión inteligente",
    nav_dashboard: "Dashboard",
    nav_cadastro: "Registro",
    nav_investidor: "Inversor",
    nav_graficos: "Gráficos",
    nav_relatorios: "Informes",
    nav_configuracoes: "Configuración",
    nav_ajuda: "Ayuda",
    modo_investidor: "Inversor",
    modo_morador: "Residente",
    kpi_valor_imovel: "Valor del Inmueble",
    kpi_aquisicao: "Adquisición",
    kpi_noi: "NOI Mensual",
    kpi_rentabilidade: "Rentabilidad",
    kpi_cap_rate: "Cap Rate",
    kpi_retorno: "Retorno",
    kpi_fluxo_caixa: "Flujo de Caja",
    kpi_mensal: "Mensual",
    grafico_composicao: "Composición de la Inversión",
    grafico_evolucao: "Evolución Financiera",
    grafico_rentabilidade: "Rentabilidad",
    cadastro_titulo: "Registro del Inmueble y Financiación",
    campo_valor_imovel: "Valor del Inmueble",
    campo_valor_negociado: "Valor Negociado",
    campo_financiamento: "Financiación",
  },
};

const estadoDashboard = {
  idioma: "pt-BR",
  modo: "investidor",
  secaoAtiva: "dashboard",
  ultimoCalculo: null,
  ultimoPayload: null,
};

// ============================================================================
// SEÇÃO 2: FORMATAÇÃO NUMÉRICA E NORMALIZAÇÃO
// ============================================================================

function normalizarIdioma(idioma) {
  if (!idioma) return "pt-BR";
  const codigo = String(idioma).trim().toLowerCase().replace("_", "-");
  if (codigo.startsWith("en")) return "en-US";
  if (codigo.startsWith("es")) return "es-ES";
  return "pt-BR";
}

function parseNumero(valor) {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
  if (valor === null || valor === undefined || valor === "") return 0;

  let texto = String(valor).trim().replace(/[R$€US\s]/gi, "");
  if (!texto) return 0;
  if (texto.includes(",") && texto.includes(".")) {
    texto = texto.replace(/\./g, "").replace(",", ".");
  } else if (texto.includes(",")) {
    texto = texto.replace(",", ".");
  }
  const numero = Number(texto);
  return Number.isFinite(numero) ? numero : 0;
}

function formatarMoeda(valor, idioma = estadoDashboard.idioma) {
  const cfg = IDIOMAS[normalizarIdioma(idioma)] || IDIOMAS["pt-BR"];
  return (Number(valor) || 0).toLocaleString(cfg.locale, {
    style: "currency",
    currency: cfg.currency,
  });
}

function formatarPercentual(valor, idioma = estadoDashboard.idioma, casas = 2) {
  const cfg = IDIOMAS[normalizarIdioma(idioma)] || IDIOMAS["pt-BR"];
  return `${(Number(valor) || 0).toLocaleString(cfg.locale, {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })}%`;
}

// ============================================================================
// SEÇÃO 3: INTERNACIONALIZAÇÃO (I18N) E PERSISTÊNCIA
// ============================================================================

function aplicarIdioma(idioma) {
  const lang = normalizarIdioma(idioma);
  const cfg = IDIOMAS[lang];
  estadoDashboard.idioma = lang;
  document.documentElement.lang = cfg.htmlLang;
  localStorage.setItem(STORAGE_LANG_KEY, lang);

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    const ativo = btn.dataset.lang === lang;
    btn.classList.toggle("is-active", ativo);
    btn.setAttribute("aria-pressed", String(ativo));
  });

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const chave = el.dataset.i18n;
    if (chave && Object.prototype.hasOwnProperty.call(cfg, chave)) {
      el.textContent = cfg[chave];
    }
  });

  if (estadoDashboard.ultimoCalculo) {
    renderizarResumoCalculo(
      estadoDashboard.ultimoCalculo,
      estadoDashboard.ultimoPayload || {}
    );
  }

  document.dispatchEvent(
    new CustomEvent("imovel:idiomaAlterado", { detail: { idioma: lang } })
  );
}

// ============================================================================
// SEÇÃO 4: NAVEGAÇÃO DA SPA E PERFIL (INVESTIDOR / MORADOR)
// ============================================================================

function alternarSecao(secaoId) {
  const alvo = secaoId || "dashboard";
  estadoDashboard.secaoAtiva = alvo;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.section === alvo);
  });

  document.querySelectorAll(".spa-section").forEach((sec) => {
    const nome = sec.id.replace(/^sec-/, "");
    sec.classList.toggle("is-active", nome === alvo);
  });
}

function alternarModoPerfil(modo) {
  const modoNorm = modo === "morador" ? "morador" : "investidor";
  estadoDashboard.modo = modoNorm;
  document.body.dataset.perfilModo = modoNorm;

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.mode === modoNorm);
  });
}

// ============================================================================
// SEÇÃO 5: ATUALIZAÇÃO DE KPIS, 10 TORRES, COMPOSIÇÃO E LEGENDAS
// ============================================================================

function setTexto(id, texto) {
  const el = document.getElementById(id);
  if (el) el.textContent = texto;
}

function atualizarAlturaTorres(resultado = {}) {
  const indicadores = resultado.indicadores || {};
  const amortizacao = resultado.amortizacao || {};
  const entrada = resultado.entrada || {};
  const valorBase = Math.max(parseNumero(resultado.valor_imovel), 1);

  const alturas = {
    price: Math.min(148, Math.max(64, 64 + (parseNumero(amortizacao.parcela_inicial) / valorBase) * 4200)),
    entrada: Math.min(148, Math.max(64, 64 + (parseNumero(entrada.entrada_valor) / valorBase) * 140)),
    financiamento: Math.min(156, Math.max(70, 70 + (parseNumero(amortizacao.total_pago) / valorBase) * 90)),
    taxa_juros: Math.min(140, Math.max(62, 62 + parseNumero(resultado.taxa_juros_anual ?? resultado.taxa_juros) * 5)),
    fgts: Math.min(138, Math.max(60, 60 + (parseNumero(entrada.fgts) / valorBase) * 150)),
    tx_adm: Math.min(126, Math.max(58, 58 + (parseNumero(resultado.tx_adm) / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    iptu: Math.min(126, Math.max(58, 58 + (parseNumero(resultado.iptu) / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    condominio: Math.min(132, Math.max(60, 60 + (parseNumero(resultado.condominio) / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    manutencao: Math.min(122, Math.max(56, 56 + (parseNumero(resultado.manutencao) / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    aluguel_estimado: Math.min(144, Math.max(64, 64 + (parseNumero(indicadores.aluguel_mensal) / Math.max(valorBase * 0.01, 1)) * 45)),
  };

  Object.entries(alturas).forEach(([chave, px]) => {
    const torre = document.querySelector(`.tower-visual[data-tower="${chave}"]`);
    if (torre) {
      torre.style.setProperty("--tower-h", `${Math.round(px)}px`);
    }
  });
}

function atualizarComposicaoLegenda(resultado = {}, payload = {}) {
  const entrada = resultado.entrada || {};
  const valorBase = parseNumero(resultado.valor_imovel) || parseNumero(payload.valor_imovel);
  const entradaVal = parseNumero(entrada.entrada_valor);
  const finVal = parseNumero(
    entrada.saldo_financiavel ??
      resultado.amortizacao?.valor_financiado ??
      payload.financiamento_valor
  );
  const fgtsVal = parseNumero(entrada.fgts);
  const subVal = parseNumero(entrada.subsidio ?? resultado.subsidio);
  const repasse = resultado.repasse || {};
  const construtoraVal = parseNumero(repasse.participantes?.construtora?.total_receber);

  const total = valorBase > 0 ? valorBase : entradaVal + finVal + fgtsVal + subVal + construtoraVal;
  const pct = (val) => (total > 0 ? (val / total) * 100 : 0);

  setTexto("comp-entrada", formatarPercentual(pct(entradaVal), estadoDashboard.idioma, 1));
  setTexto("comp-financiamento", formatarPercentual(pct(finVal), estadoDashboard.idioma, 1));
  setTexto("comp-fgts", formatarPercentual(pct(fgtsVal), estadoDashboard.idioma, 1));
  setTexto("comp-subsidio", formatarPercentual(pct(subVal), estadoDashboard.idioma, 1));
  setTexto("comp-construtora", formatarPercentual(pct(construtoraVal), estadoDashboard.idioma, 1));
}

function renderizarResumoCalculo(resultado = {}, payload = {}) {
  const lang = estadoDashboard.idioma;
  const payloadEfetivo = { ...(estadoDashboard.ultimoPayload || {}), ...(payload || {}) };
  const indicadores = resultado.indicadores || {};
  const amortizacao = resultado.amortizacao || {};
  const entrada = resultado.entrada || {};
  const taxaAnual = parseNumero(
    resultado.taxa_juros_anual ??
      resultado.taxa_juros ??
      payloadEfetivo.taxa_juros_anual ??
      payloadEfetivo.taxa_juros
  );

  const txAdm = parseNumero(payloadEfetivo.tx_adm ?? resultado.tx_adm ?? 0);
  const iptu = parseNumero(payloadEfetivo.iptu ?? resultado.iptu ?? 0);
  const condominio = parseNumero(payloadEfetivo.condominio ?? resultado.condominio ?? 0);
  const manutencao = parseNumero(payloadEfetivo.manutencao ?? resultado.manutencao ?? 0);

  setTexto("kpi-valor-imovel", formatarMoeda(resultado.valor_imovel || 0, lang));
  setTexto("kpi-noi-mensal", formatarMoeda(indicadores.noi_mensal || 0, lang));
  setTexto("kpi-cap-rate", formatarPercentual(indicadores.cap_rate_pct || 0, lang));
  setTexto("kpi-fluxo-caixa", formatarMoeda(indicadores.fluxo_caixa_mensal || 0, lang));

  setTexto("torre-price", formatarMoeda(amortizacao.parcela_inicial || 0, lang));
  setTexto("torre-entrada", formatarMoeda(entrada.entrada_valor || 0, lang));
  setTexto("torre-financiamento", formatarMoeda(amortizacao.total_pago || 0, lang));
  setTexto("torre-taxa-juros", `${formatarPercentual(taxaAnual, lang)} a.a.`);
  setTexto("torre-fgts", formatarMoeda(entrada.fgts || 0, lang));

  setTexto("torre-tx-adm", formatarMoeda(txAdm, lang));
  setTexto("torre-iptu", formatarMoeda(iptu, lang));
  setTexto("torre-condominio", formatarMoeda(condominio, lang));
  setTexto("torre-manutencao", formatarMoeda(manutencao, lang));
  setTexto("torre-aluguel", formatarMoeda(indicadores.aluguel_mensal || 0, lang));

  atualizarAlturaTorres({
    ...resultado,
    taxa_juros_anual: taxaAnual,
    tx_adm: txAdm,
    iptu,
    condominio,
    manutencao,
  });
  atualizarComposicaoLegenda(resultado, payloadEfetivo);

  setTexto("rent-noi", formatarMoeda(indicadores.noi_mensal || 0, lang));
  setTexto("rent-aluguel", formatarMoeda(indicadores.aluguel_mensal || 0, lang));
  setTexto("rent-despesas", formatarMoeda(indicadores.despesas_operacionais || 0, lang));
  setTexto("rent-retorno", formatarPercentual(indicadores.cap_rate_pct || 0, lang));
}

// ============================================================================
// SEÇÃO 6: COLETA DE PAYLOAD E EVENTOS DO CADASTRO
// ============================================================================

function coletarPayloadFormulario() {
  const form = document.getElementById("form-cadastro-imovel");
  if (!form) return {};

  const dados = Object.fromEntries(new FormData(form).entries());
  const rendaMensal = parseNumero(dados.cliente_renda);
  const prazoObra = Math.max(parseNumero(dados.prazo_obra_meses) || 0, 0);
  const taxaJuros = parseNumero(dados.taxa_juros);
  const valorImovel = parseNumero(dados.valor_imovel);

  return {
    ...dados,
    renda_mensal: rendaMensal,
    valor_imovel: valorImovel,
    valor_negociado: parseNumero(dados.valor_negociado) || valorImovel,
    financiamento_valor: parseNumero(dados.financiamento_valor),
    taxa_juros: taxaJuros,
    taxa_juros_anual: taxaJuros,
    prazo_meses: parseNumero(dados.prazo_meses) || 360,
    prazo_obra_meses: prazoObra,
    idioma: estadoDashboard.idioma,
  };
}

// ============================================================================
// SEÇÃO 7: INICIALIZAÇÃO E REGISTRO DE EVENTOS
// ============================================================================

function sincronizarCamposDataCamuflados() {
  document.querySelectorAll('input[type="date"], .input-data-copiavel').forEach((input) => {
    input.classList.toggle("has-value", Boolean(input.value));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const idiomaSalvo = localStorage.getItem(STORAGE_LANG_KEY) || "pt-BR";
  aplicarIdioma(idiomaSalvo);
  alternarSecao("dashboard");
  alternarModoPerfil("investidor");
  sincronizarCamposDataCamuflados();

  document.addEventListener("change", (ev) => {
    const alvo = ev.target;
    if (
      alvo instanceof HTMLInputElement &&
      (alvo.type === "date" || alvo.classList.contains("input-data-copiavel"))
    ) {
      alvo.classList.toggle("has-value", Boolean(alvo.value));
    }
  });

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => aplicarIdioma(btn.dataset.lang));
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => alternarSecao(btn.dataset.section));
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => alternarModoPerfil(btn.dataset.mode));
  });

  const form = document.getElementById("form-cadastro-imovel");
  if (form && !form.dataset.dashboardSubmitBound) {
    form.dataset.dashboardSubmitBound = "1";
    form.addEventListener("reset", () => {
      estadoDashboard.ultimoCalculo = null;
      estadoDashboard.ultimoPayload = null;
      setTimeout(() => {
        sincronizarCamposDataCamuflados();
        document.dispatchEvent(new CustomEvent("imovel:fluxoFechado"));
      }, 0);
    });

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      sincronizarCamposDataCamuflados();
      const payload = coletarPayloadFormulario();
      estadoDashboard.ultimoPayload = payload;
      document.dispatchEvent(
        new CustomEvent("imovel:cadastroAtualizado", {
          detail: { cadastro: payload, repasse: {} },
        })
      );
    });
  }

  document.addEventListener("imovel:calculoConcluido", (ev) => {
    if (ev.detail) {
      estadoDashboard.ultimoCalculo = ev.detail;
      renderizarResumoCalculo(ev.detail, estadoDashboard.ultimoPayload || {});
    }
  });
});
