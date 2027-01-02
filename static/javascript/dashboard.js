/**
 * Projeto: Imóvel Analytics
 * Arquivo: static/javascript/dashboard.js
 * Autor: vanusagomes-dev-full-stack
 *
 * Controlador principal da SPA para análise imobiliária: gerencia localização
 * trilingue (pt-BR, en-US, es-ES), navegação de seções, alternância de perfil
 * (Investidor/Morador), KPIs, matriz de 10 torres arquitetônicas 3D, gráficos
 * em Canvas HiDPI e sincronização reativa com o motor de cálculo financeiro.
 */

/* ============================================================================
 * SEÇÃO 1: CONSTANTES, DICIONÁRIO I18N E ESTADO DA APLICAÇÃO
 * ============================================================================ */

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
  ultimoResumoOperacional: null,
};

/* ============================================================================
 * SEÇÃO 2: PARSING, FORMATAÇÃO E CONTROLE DE IDIOMA / NAVEGAÇÃO
 * ============================================================================ */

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
  } else if (estadoDashboard.ultimoResumoOperacional) {
    renderizarResumoOperacionalModo(estadoDashboard.ultimoResumoOperacional);
  } else {
    renderizarGraficosDashboard({}, {});
  }

  document.dispatchEvent(
    new CustomEvent("imovel:idiomaAlterado", { detail: { idioma: lang } })
  );
}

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

  if (alvo === "dashboard") {
    renderizarGraficosDashboard(
      estadoDashboard.ultimoCalculo || {},
      estadoDashboard.ultimoPayload || {}
    );
  }
}

function alternarModoPerfil(modo) {
  const modoNorm = modo === "morador" ? "morador" : "investidor";
  estadoDashboard.modo = modoNorm;
  document.body.dataset.perfilModo = modoNorm;

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.mode === modoNorm);
  });

  const lblNoi = document.querySelector('[data-i18n="kpi_noi"]');
  const lblCap = document.querySelector('[data-i18n="kpi_cap_rate"]');
  const lblFluxo = document.querySelector('[data-i18n="kpi_fluxo_caixa"]');
  if (lblNoi) lblNoi.textContent = modoNorm === "morador" ? "Despesas Mensais" : IDIOMAS[estadoDashboard.idioma].kpi_noi;
  if (lblCap) lblCap.textContent = modoNorm === "morador" ? "Renda Comprometida" : IDIOMAS[estadoDashboard.idioma].kpi_cap_rate;
  if (lblFluxo) lblFluxo.textContent = modoNorm === "morador" ? "Custo Total Moradia" : IDIOMAS[estadoDashboard.idioma].kpi_fluxo_caixa;

  if (estadoDashboard.ultimoCalculo) {
    renderizarResumoCalculo(
      estadoDashboard.ultimoCalculo,
      estadoDashboard.ultimoPayload || {}
    );
  } else if (estadoDashboard.ultimoResumoOperacional) {
    renderizarResumoOperacionalModo({
      ...estadoDashboard.ultimoResumoOperacional,
      modo: modoNorm,
    });
  } else {
    renderizarGraficosDashboard({}, {});
    renderizarPaineisSecundarios({});
  }
}

/* ============================================================================
 * SEÇÃO 3: RENDERIZAÇÃO DE KPIs, TORRES 3D ARQUITETÔNICAS, GRÁFICOS E PAINÉIS
 * ============================================================================ */

function setTexto(id, texto) {
  const el = document.getElementById(id);
  if (el) el.textContent = texto;
}

function resolverTxAdmValor(indicadores = {}, payload = {}, resultado = {}) {
  const aluguel = Math.max(
    parseNumero(indicadores.aluguel_mensal ?? payload.aluguel_estimado ?? resultado.aluguel_estimado),
    0
  );
  const txAdmCalc = parseNumero(indicadores.tx_adm_valor);
  if (txAdmCalc > 0) return txAdmCalc;

  const pct = parseNumero(
    indicadores.tx_adm_pct ?? payload.tx_adm ?? resultado.tx_adm ?? 0
  );
  if (aluguel > 0 && pct > 0) {
    return aluguel * (pct / 100);
  }
  return txAdmCalc;
}

function renderizarPredios3DTorres() {
  const paletas = {
    price: { luz: "#38bdf8", sombra: "#1d4ed8", janela: "#e0f2fe" },
    entrada: { luz: "#34d399", sombra: "#047857", janela: "#d1fae5" },
    financiamento: { luz: "#60a5fa", sombra: "#1e40af", janela: "#dbeafe" },
    taxa_juros: { luz: "#fb923c", sombra: "#c2410c", janela: "#ffedd5" },
    fgts: { luz: "#2dd4bf", sombra: "#0f766e", janela: "#ccfbf1" },
    tx_adm: { luz: "#f59e0b", sombra: "#b45309", janela: "#fef3c7" },
    iptu: { luz: "#38bdf8", sombra: "#0369a1", janela: "#e0f2fe" },
    condominio: { luz: "#10b981", sombra: "#065f46", janela: "#d1fae5" },
    manutencao: { luz: "#f43f5e", sombra: "#9f1239", janela: "#ffe4e6" },
    aluguel_estimado: { luz: "#22d3ee", sombra: "#0e7490", janela: "#cffafe" },
  };

  document.querySelectorAll(".tower-visual").forEach((torre) => {
    if (torre.querySelector(".tower-building-svg")) return;
    const chave = torre.dataset.tower || "price";
    const cor = paletas[chave] || paletas.price;

    const svgWrap = document.createElement("div");
    svgWrap.className = "tower-building-svg";
    svgWrap.innerHTML = `
      <svg viewBox="0 0 120 155" width="110" height="142" aria-hidden="true">
        <defs>
          <linearGradient id="grad-frente-${chave}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${cor.luz}" stop-opacity="0.95"/>
            <stop offset="100%" stop-color="${cor.sombra}" stop-opacity="0.88"/>
          </linearGradient>
          <linearGradient id="grad-lado-${chave}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${cor.sombra}" stop-opacity="0.92"/>
            <stop offset="100%" stop-color="#061224" stop-opacity="0.96"/>
          </linearGradient>
          <radialGradient id="grad-base-${chave}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="${cor.luz}" stop-opacity="0.48"/>
            <stop offset="100%" stop-color="${cor.luz}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <ellipse cx="60" cy="142" rx="48" ry="10" fill="url(#grad-base-${chave})"/>
        <ellipse cx="60" cy="142" rx="44" ry="8" fill="none" stroke="${cor.luz}" stroke-width="1.8"/>
        <ellipse cx="60" cy="142" rx="32" ry="5" fill="none" stroke="${cor.janela}" stroke-width="0.9" stroke-opacity="0.65"/>
        <polygon points="60,14 92,28 60,40 28,28" fill="${cor.janela}" fill-opacity="0.75"/>
        <polygon points="28,28 60,40 60,136 28,122" fill="url(#grad-frente-${chave})" stroke="${cor.janela}" stroke-width="0.7" stroke-opacity="0.45"/>
        <polygon points="60,40 92,28 92,122 60,136" fill="url(#grad-lado-${chave})" stroke="${cor.luz}" stroke-width="0.7" stroke-opacity="0.35"/>
        <g fill="${cor.janela}" fill-opacity="0.82">
          <polygon points="34,39 42,42 42,47 34,44"/><polygon points="46,44 54,47 54,52 46,49"/>
          <polygon points="34,53 42,56 42,61 34,58"/><polygon points="46,58 54,61 54,66 46,63"/>
          <polygon points="34,67 42,70 42,75 34,72"/><polygon points="46,72 54,75 54,80 46,77"/>
          <polygon points="34,81 42,84 42,89 34,86"/><polygon points="46,86 54,89 54,94 46,91"/>
          <polygon points="34,95 42,98 42,103 34,100"/><polygon points="46,100 54,103 54,108 46,105"/>
          <polygon points="34,109 42,112 42,117 34,114"/><polygon points="46,114 54,117 54,122 46,119"/>
        </g>
        <g fill="${cor.luz}" fill-opacity="0.52">
          <polygon points="66,47 74,44 74,49 66,52"/><polygon points="78,42 86,39 86,44 78,47"/>
          <polygon points="66,61 74,58 74,63 66,66"/><polygon points="78,56 86,53 86,58 78,61"/>
          <polygon points="66,75 74,72 74,77 66,80"/><polygon points="78,70 86,67 86,72 78,75"/>
          <polygon points="66,89 74,86 74,91 66,94"/><polygon points="78,84 86,81 86,86 78,89"/>
          <polygon points="66,103 74,100 74,105 66,108"/><polygon points="78,98 86,95 86,100 78,103"/>
        </g>
      </svg>
    `;
    torre.appendChild(svgWrap);
  });
}

function atualizarAlturaTorres(resultado = {}) {
  const indicadores = resultado.indicadores || {};
  const amortizacao = resultado.amortizacao || {};
  const entrada = resultado.entrada || {};
  const valorBase = Math.max(parseNumero(resultado.valor_imovel), 1);
  const txAdmValor = resolverTxAdmValor(indicadores, {}, resultado);
  const manutencaoValor = parseNumero(indicadores.manutencao ?? resultado.manutencao ?? 0);

  const alturas = {
    price: Math.min(148, Math.max(64, 64 + (parseNumero(amortizacao.parcela_inicial) / valorBase) * 4200)),
    entrada: Math.min(148, Math.max(64, 64 + (parseNumero(entrada.entrada_valor) / valorBase) * 140)),
    financiamento: Math.min(156, Math.max(70, 70 + (parseNumero(amortizacao.total_pago) / valorBase) * 90)),
    taxa_juros: Math.min(140, Math.max(62, 62 + parseNumero(resultado.taxa_juros_anual ?? resultado.taxa_juros) * 5)),
    fgts: Math.min(138, Math.max(60, 60 + (parseNumero(entrada.fgts) / valorBase) * 150)),
    tx_adm: Math.min(126, Math.max(58, 58 + (txAdmValor / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    iptu: Math.min(126, Math.max(58, 58 + (parseNumero(resultado.iptu) / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    condominio: Math.min(132, Math.max(60, 60 + (parseNumero(resultado.condominio) / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    manutencao: Math.min(122, Math.max(56, 56 + (manutencaoValor / Math.max(parseNumero(indicadores.aluguel_mensal), 1)) * 60)),
    aluguel_estimado: Math.min(144, Math.max(64, 64 + (parseNumero(indicadores.aluguel_mensal) / Math.max(valorBase * 0.01, 1)) * 45)),
  };

  Object.entries(alturas).forEach(([chave, px]) => {
    const torre = document.querySelector(`.tower-visual[data-tower="${chave}"]`);
    if (torre) {
      torre.style.setProperty("--tower-h", `${Math.round(px)}px`);
      const svg = torre.querySelector(".tower-building-svg svg");
      if (svg) {
        const escalaY = Math.max(0.76, Math.min(1.16, px / 115));
        svg.style.transformOrigin = "bottom center";
        svg.style.transform = `scaleY(${escalaY.toFixed(3)})`;
      }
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
  const construtoraVal = parseNumero(resultado.composicao_construtora?.saldo_construtora);

  const total = valorBase > 0 ? valorBase : entradaVal + finVal + fgtsVal + subVal + construtoraVal;
  const pct = (val) => (total > 0 ? (val / total) * 100 : 0);

  setTexto("comp-entrada", formatarPercentual(pct(entradaVal), estadoDashboard.idioma, 1));
  setTexto("comp-financiamento", formatarPercentual(pct(finVal), estadoDashboard.idioma, 1));
  setTexto("comp-fgts", formatarPercentual(pct(fgtsVal), estadoDashboard.idioma, 1));
  setTexto("comp-subsidio", formatarPercentual(pct(subVal), estadoDashboard.idioma, 1));
  setTexto("comp-construtora", formatarPercentual(pct(construtoraVal), estadoDashboard.idioma, 1));
}

function prepararCanvasHiDPI(id, alturaCss = 180) {
  const canvas = document.getElementById(id);
  if (!canvas || !canvas.parentElement) return null;
  const rect = canvas.parentElement.getBoundingClientRect();
  const largura = Math.max(Math.floor(rect.width - 32), 220);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = largura * dpr;
  canvas.height = alturaCss * dpr;
  canvas.style.width = `${largura}px`;
  canvas.style.height = `${alturaCss}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, largura, alturaCss);
  return { ctx, largura, altura: alturaCss };
}

function renderizarGraficosDashboard(resultado = {}, payload = {}) {
  const isMorador = estadoDashboard.modo === "morador";
  const entrada = resultado.entrada || {};
  const indicadores = resultado.indicadores || {};
  const amortizacao = resultado.amortizacao || {};

  // 1. Gráfico de Rosca — Composição do Investimento
  const c1 = prepararCanvasHiDPI("chart-composicao", 165);
  if (c1) {
    const { ctx, largura, altura } = c1;
    const cx = largura / 2;
    const cy = altura / 2;
    const raio = Math.min(cx, cy) - 16;
    const valores = [
      parseNumero(entrada.entrada_valor),
      parseNumero(entrada.saldo_financiavel ?? amortizacao.valor_financiado ?? payload.financiamento_valor),
      parseNumero(entrada.fgts),
      parseNumero(entrada.subsidio ?? resultado.subsidio),
      parseNumero(resultado.composicao_construtora?.saldo_construtora),
    ];
    const cores = ["#38bdf8", "#3b82f6", "#10b981", "#f59e0b", "#fb7185"];
    const soma = valores.reduce((a, b) => a + b, 0);

    let angulo = -Math.PI / 2;
    if (soma <= 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, raio, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.lineWidth = 22;
      ctx.stroke();
    } else {
      valores.forEach((v, idx) => {
        if (v <= 0) return;
        const fatia = (v / soma) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, raio, angulo, angulo + fatia);
        ctx.strokeStyle = cores[idx];
        ctx.lineWidth = 22;
        ctx.stroke();
        angulo += fatia;
      });
    }
  }

  // 2. Gráfico de Linhas — Evolução Financeira
  const c2 = prepararCanvasHiDPI("chart-evolucao", 215);
  if (c2) {
    const { ctx, largura, altura } = c2;
    const padL = 42, padR = 16, padT = 20, padB = 28;
    const w = largura - padL - padR;
    const h = altura - padT - padB;
    const meses = ["Mês 1", "Mês 2", "Mês 3", "Mês 4", "Mês 5", "Mês 6"];

    const receitaBase = parseNumero(indicadores.aluguel_mensal);
    const despesaBase =
      parseNumero(indicadores.despesas_operacionais) +
      (isMorador ? parseNumero(amortizacao.parcela_inicial) : 0);
    const fluxoBase = isMorador ? -despesaBase : parseNumero(indicadores.fluxo_caixa_mensal);

    const serie1 = meses.map((_, i) => Math.max(receitaBase * (1 + i * 0.012), 0));
    const serie2 = meses.map((_, i) => Math.max(despesaBase * (1 + i * 0.005), 0));
    const serie3 = meses.map((_, i) => Math.abs(fluxoBase) * (1 + i * 0.018));
    const maxVal = Math.max(...serie1, ...serie2, ...serie3, 1000);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = padT + (h / 3) * i;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + w, y);
      ctx.stroke();
    }

    const desenharSerie = (dados, cor) => {
      ctx.beginPath();
      dados.forEach((val, idx) => {
        const x = padL + (w / (meses.length - 1)) * idx;
        const y = padT + h - (val / maxVal) * h;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = cor;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      dados.forEach((val, idx) => {
        const x = padL + (w / (meses.length - 1)) * idx;
        const y = padT + h - (val / maxVal) * h;
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = cor;
        ctx.fill();
      });
    };

    desenharSerie(serie1, "#10b981");
    desenharSerie(serie2, "#fb7185");
    desenharSerie(serie3, "#38bdf8");

    ctx.fillStyle = "#8fb2d4";
    ctx.font = "11px Inter, sans-serif";
    ctx.textAlign = "center";
    meses.forEach((m, idx) => {
      const x = padL + (w / (meses.length - 1)) * idx;
      ctx.fillText(m, x, altura - 8);
    });
  }

  // 3. Gráfico Donut — Rentabilidade / Comprometimento
  const c3 = prepararCanvasHiDPI("chart-rentabilidade", 165);
  if (c3) {
    const { ctx, largura, altura } = c3;
    const cx = largura / 2;
    const cy = altura / 2;
    const raio = Math.min(cx, cy) - 16;
    const capRate = Math.max(parseNumero(indicadores.cap_rate_pct), 0);
    const renda = parseNumero(
      payload.renda_mensal ??
        payload.cliente_renda ??
        document.getElementById("input-cliente-renda")?.value
    );
    const parcelaTotal =
      parseNumero(amortizacao.parcela_inicial) + parseNumero(indicadores.despesas_operacionais);
    const comprometimento = renda > 0 ? Math.min((parcelaTotal / renda) * 100, 100) : 0;
    const pctDestaque = isMorador ? comprometimento : Math.min(capRate * 5, 100);

    ctx.beginPath();
    ctx.arc(cx, cy, raio, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
    ctx.lineWidth = 18;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, raio, -Math.PI / 2, -Math.PI / 2 + (pctDestaque / 100) * Math.PI * 2);
    ctx.strokeStyle = isMorador ? "#22d3ee" : "#10b981";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.fillStyle = "#eef6ff";
    ctx.font = "bold 18px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      isMorador ? `${comprometimento.toFixed(1)}%` : `${capRate.toFixed(2)}%`,
      cx,
      cy + 2
    );
    ctx.fillStyle = "#8fb2d4";
    ctx.font = "11px Inter, sans-serif";
    ctx.fillText(isMorador ? "Renda Comprom." : "Cap Rate", cx, cy + 18);
  }
}

function renderizarPaineisSecundarios(resultado = {}) {
  const lang = estadoDashboard.idioma;
  const indicadores = resultado.indicadores || {};
  const investimento = resultado.investimento || {};
  const payload = estadoDashboard.ultimoPayload || {};
  const isMorador = estadoDashboard.modo === "morador";

  const aluguelMensal = parseNumero(
    indicadores.aluguel_mensal ?? investimento.aluguel_mensal ?? payload.aluguel_estimado
  );
  const txAdmValor = resolverTxAdmValor(indicadores, payload, resultado);
  const condominio = parseNumero(
    indicadores.condominio ?? investimento.condominio ?? payload.condominio ?? resultado.condominio
  );
  const iptu = parseNumero(
    indicadores.iptu ?? investimento.iptu ?? payload.iptu ?? resultado.iptu
  );
  const manutencao = parseNumero(
    indicadores.manutencao ?? investimento.manutencao ?? payload.manutencao ?? resultado.manutencao
  );
  const despesasTotais =
    parseNumero(indicadores.despesas_operacionais ?? investimento.despesas_operacionais) ||
    txAdmValor + condominio + iptu + manutencao;

  const noiMensal = parseNumero(indicadores.noi_mensal ?? investimento.noi_mensal);
  const capRate = parseNumero(indicadores.cap_rate_pct ?? investimento.cap_rate_pct);
  const fluxoMensal = parseNumero(indicadores.fluxo_caixa_mensal ?? investimento.fluxo_caixa_mensal);
  const roiAnual = parseNumero(indicadores.roi_anual_pct ?? investimento.roi_anual_pct);
  const paybackAnos = parseNumero(indicadores.payback_anos ?? investimento.payback_anos);
  const parcelaFin = parseNumero(resultado.amortizacao?.parcela_inicial);

  const resumoHtml = isMorador
    ? `
      <div class="kpi-grid">
        <div class="kpi-card"><strong>Perfil Morador</strong><span>Fluxo de obra, parcelas e entrega das chaves</span></div>
        <div class="kpi-card"><strong>Parcela Financiamento</strong><span>${formatarMoeda(parcelaFin, lang)} / mês nas chaves</span></div>
        <div class="kpi-card"><strong>Despesas Fixas</strong><span>${formatarMoeda(condominio + iptu + manutencao, lang)} (Cond. + IPTU + Manut.)</span></div>
        <div class="kpi-card"><strong>Custo Mensal Moradia</strong><span>${formatarMoeda(Math.abs(fluxoMensal), lang)}</span></div>
      </div>`
    : `
      <div class="kpi-grid">
        <div class="kpi-card"><strong>Aluguel Estimado</strong><span>${formatarMoeda(aluguelMensal, lang)} / mês</span></div>
        <div class="kpi-card"><strong>Taxa de Administração</strong><span>${formatarMoeda(txAdmValor, lang)} / mês</span></div>
        <div class="kpi-card"><strong>Condomínio</strong><span>${formatarMoeda(condominio, lang)} / mês</span></div>
        <div class="kpi-card"><strong>IPTU + Manutenção</strong><span>${formatarMoeda(iptu, lang)} · ${formatarMoeda(manutencao, lang)}</span></div>
        <div class="kpi-card"><strong>Total Despesas Operac.</strong><span>${formatarMoeda(despesasTotais, lang)} / mês</span></div>
        <div class="kpi-card"><strong>NOI Mensal / Cap Rate</strong><span>${formatarMoeda(noiMensal, lang)} · ${formatarPercentual(capRate, lang)}</span></div>
        <div class="kpi-card"><strong>Fluxo de Caixa Líquido</strong><span>${formatarMoeda(fluxoMensal, lang)} / mês</span></div>
        <div class="kpi-card"><strong>ROI Anual / Payback</strong><span>${formatarPercentual(roiAnual, lang)} · ${paybackAnos > 0 ? `${paybackAnos.toFixed(1)} anos` : "—"}</span></div>
      </div>`;

  ["painel-investidor", "painel-graficos", "painel-relatorios", "painel-configuracoes"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = resumoHtml;
  });

  const painelAjuda = document.getElementById("painel-ajuda");
  if (painelAjuda) {
    painelAjuda.innerHTML = isMorador
      ? `${resumoHtml}<p style="color:var(--text-secondary);margin-top:12px;"><strong>Guia de Negociação (Morador):</strong> Durante o período de obra você paga apenas a entrada e as parcelas diluídas com a construtora dentro da alçada. O financiamento bancário começa somente após a entrega das chaves, e a <em>Parcela Bônus</em> é abonada se todas as parcelas forem pagas em dia.</p>`
      : `${resumoHtml}<p style="color:var(--text-secondary);margin-top:12px;"><strong>Viabilidade para o Investidor:</strong> O NOI Mensal desconta Taxa de Administração, Condomínio, IPTU e Manutenção sobre o Aluguel Estimado. Para um bom investimento, observe se o <strong>Cap Rate</strong> supera o custo de oportunidade e se o <strong>Fluxo de Caixa Líquido</strong> (após a parcela do financiamento) permanece positivo ou dentro da sua estratégia de valorização.</p>`;
  }
}

function renderizarResumoOperacionalModo(resumo = {}) {
  estadoDashboard.ultimoResumoOperacional = resumo;
  const lang = estadoDashboard.idioma;
  const modoEfetivo = resumo.modo === "morador" ? "morador" : estadoDashboard.modo;
  const isMorador = modoEfetivo === "morador";

  const valorImovel = parseNumero(resumo.valor_imovel);
  const finValor = parseNumero(resumo.financiamento_valor);
  const parcelaFin = parseNumero(resumo.parcela_financiamento);
  const fgts = parseNumero(resumo.fgts);
  const subsidio = parseNumero(resumo.subsidio_total);
  const aluguel = parseNumero(resumo.aluguel_estimado);
  const txAdm = resolverTxAdmValor(resumo, resumo, resumo);
  const iptu = parseNumero(resumo.iptu);
  const condominio = parseNumero(resumo.condominio);
  const manutencao = parseNumero(resumo.manutencao);
  const despesas = parseNumero(resumo.despesas_operacionais ?? txAdm + iptu + condominio + manutencao);
  const noi = parseNumero(resumo.noi_mensal ?? aluguel - despesas);
  const capRate = parseNumero(resumo.cap_rate_pct);
  const fluxoInvestidor = parseNumero(resumo.fluxo_caixa_investidor ?? noi - parcelaFin);
  const custoMorador = parseNumero(resumo.custo_mensal_morador ?? despesas + parcelaFin);
  const entradaEstimada = Math.max(valorImovel - finValor - fgts - subsidio, 0);

  const resultadoAdaptado = {
    valor_imovel: valorImovel,
    taxa_juros_anual: parseNumero(resumo.taxa_juros_anual),
    tx_adm: txAdm,
    iptu,
    condominio,
    manutencao,
    subsidio,
    entrada: { entrada_valor: entradaEstimada, saldo_financiavel: finValor, fgts, subsidio },
    amortizacao: { valor_financiado: finValor, parcela_inicial: parcelaFin, total_pago: finValor },
    indicadores: {
      aluguel_mensal: aluguel,
      tx_adm_valor: txAdm,
      condominio,
      iptu,
      manutencao,
      despesas_operacionais: despesas,
      noi_mensal: isMorador ? -despesas : noi,
      cap_rate_pct: capRate,
      fluxo_caixa_mensal: isMorador ? -custoMorador : fluxoInvestidor,
    },
    repasse: estadoDashboard.ultimoCalculo?.repasse || {},
  };

  setTexto("kpi-valor-imovel", formatarMoeda(valorImovel, lang));
  setTexto("kpi-noi-mensal", formatarMoeda(isMorador ? -despesas : noi, lang));
  setTexto("kpi-cap-rate", formatarPercentual(capRate, lang));
  setTexto("kpi-fluxo-caixa", formatarMoeda(isMorador ? -custoMorador : fluxoInvestidor, lang));

  setTexto("torre-price", formatarMoeda(parcelaFin, lang));
  setTexto("torre-entrada", formatarMoeda(entradaEstimada, lang));
  setTexto("torre-financiamento", formatarMoeda(finValor, lang));
  setTexto("torre-fgts", formatarMoeda(fgts, lang));
  setTexto("torre-tx-adm", formatarMoeda(txAdm, lang));
  setTexto("torre-iptu", formatarMoeda(iptu, lang));
  setTexto("torre-condominio", formatarMoeda(condominio, lang));
  setTexto("torre-manutencao", formatarMoeda(manutencao, lang));
  setTexto("torre-aluguel", formatarMoeda(aluguel, lang));

  setTexto("rent-noi", formatarMoeda(noi, lang));
  setTexto("rent-aluguel", formatarMoeda(aluguel, lang));
  setTexto("rent-despesas", formatarMoeda(despesas, lang));
  setTexto("rent-retorno", formatarPercentual(capRate, lang));

  atualizarComposicaoLegenda(resultadoAdaptado, resumo);
  atualizarAlturaTorres(resultadoAdaptado);
  renderizarGraficosDashboard(resultadoAdaptado, resumo);
  renderizarPaineisSecundarios(resultadoAdaptado);
}

function renderizarResumoCalculo(resultado = {}, payload = {}) {
  const lang = estadoDashboard.idioma;
  const payloadEfetivo = { ...(estadoDashboard.ultimoPayload || {}), ...(payload || {}) };
  const indicadores = resultado.indicadores || {};
  const amortizacao = resultado.amortizacao || {};
  const entrada = resultado.entrada || {};
  const isMorador = estadoDashboard.modo === "morador";
  const taxaAnual = parseNumero(
    resultado.taxa_juros_anual ??
      resultado.taxa_juros ??
      payloadEfetivo.taxa_juros_anual ??
      payloadEfetivo.taxa_juros
  );

  const txAdm = resolverTxAdmValor(indicadores, payloadEfetivo, resultado);
  const iptu = parseNumero(payloadEfetivo.iptu ?? resultado.iptu ?? 0);
  const condominio = parseNumero(payloadEfetivo.condominio ?? resultado.condominio ?? 0);
  const manutencao = parseNumero(
    indicadores.manutencao ?? payloadEfetivo.manutencao ?? resultado.manutencao ?? 0
  );
  const despesasCalc =
    parseNumero(indicadores.despesas_operacionais) || txAdm + iptu + condominio + manutencao;
  const parcelaFin = parseNumero(amortizacao.parcela_inicial);
  const noiCalc = parseNumero(indicadores.noi_mensal);
  const renda = parseNumero(
    payloadEfetivo.renda_mensal ??
      payloadEfetivo.cliente_renda ??
      document.getElementById("input-cliente-renda")?.value
  );
  const comprometimento =
    renda > 0 ? Math.min(((parcelaFin + despesasCalc) / renda) * 100, 100) : 0;
  const fluxoCalc = isMorador
    ? -(despesasCalc + parcelaFin)
    : parseNumero(indicadores.fluxo_caixa_mensal);

  setTexto("kpi-valor-imovel", formatarMoeda(resultado.valor_imovel || 0, lang));
  setTexto("kpi-noi-mensal", formatarMoeda(isMorador ? -despesasCalc : noiCalc, lang));
  setTexto(
    "kpi-cap-rate",
    formatarPercentual(isMorador ? comprometimento : indicadores.cap_rate_pct || 0, lang)
  );
  setTexto("kpi-fluxo-caixa", formatarMoeda(fluxoCalc, lang));

  setTexto("torre-price", formatarMoeda(parcelaFin, lang));
  setTexto("torre-entrada", formatarMoeda(entrada.entrada_valor || 0, lang));
  setTexto("torre-financiamento", formatarMoeda(amortizacao.total_pago || 0, lang));
  setTexto("torre-taxa-juros", `${formatarPercentual(taxaAnual, lang)} a.a.`);
  setTexto("torre-fgts", formatarMoeda(entrada.fgts || 0, lang));

  setTexto("torre-tx-adm", formatarMoeda(txAdm, lang));
  setTexto("torre-iptu", formatarMoeda(iptu, lang));
  setTexto("torre-condominio", formatarMoeda(condominio, lang));
  setTexto("torre-manutencao", formatarMoeda(manutencao, lang));
  setTexto("torre-aluguel", formatarMoeda(indicadores.aluguel_mensal || 0, lang));

  const enriquecido = {
    ...resultado,
    taxa_juros_anual: taxaAnual,
    indicadores: {
      ...indicadores,
      tx_adm_valor: txAdm,
      condominio,
      iptu,
      manutencao,
      despesas_operacionais: despesasCalc,
      fluxo_caixa_mensal: fluxoCalc,
    },
    tx_adm: txAdm,
    iptu,
    condominio,
    manutencao,
  };

  atualizarAlturaTorres(enriquecido);
  atualizarComposicaoLegenda(enriquecido, payloadEfetivo);
  renderizarGraficosDashboard(enriquecido, payloadEfetivo);

  setTexto("rent-noi", formatarMoeda(noiCalc, lang));
  setTexto("rent-aluguel", formatarMoeda(indicadores.aluguel_mensal || 0, lang));
  setTexto("rent-despesas", formatarMoeda(despesasCalc, lang));
  setTexto(
    "rent-retorno",
    formatarPercentual(isMorador ? comprometimento : indicadores.cap_rate_pct || 0, lang)
  );

  renderizarPaineisSecundarios(enriquecido);
}

/* ============================================================================
 * SEÇÃO 4: BOOTSTRAP E ESCUTA ÚNICA DOS EVENTOS DA SPA
 * ============================================================================ */

function sincronizarCamposDataCamuflados() {
  document.querySelectorAll('input[type="date"], .input-data-copiavel').forEach((input) => {
    input.classList.toggle("has-value", Boolean(input.value));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const idiomaSalvo = localStorage.getItem(STORAGE_LANG_KEY) || "pt-BR";
  renderizarPredios3DTorres();
  aplicarIdioma(idiomaSalvo);
  alternarSecao("dashboard");
  alternarModoPerfil("investidor");
  sincronizarCamposDataCamuflados();
  renderizarGraficosDashboard({}, {});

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
  if (form && !form.dataset.dashboardResetBound) {
    form.dataset.dashboardResetBound = "1";
    form.addEventListener("reset", () => {
      estadoDashboard.ultimoCalculo = null;
      estadoDashboard.ultimoPayload = null;
      estadoDashboard.ultimoResumoOperacional = null;
      setTimeout(() => {
        sincronizarCamposDataCamuflados();
        renderizarResumoCalculo({}, {});
      }, 0);
    });
  }

  document.addEventListener("imovel:resumoOperacionalAtualizado", (ev) => {
    if (ev.detail) {
      renderizarResumoOperacionalModo(ev.detail);
    }
  });

  document.addEventListener("imovel:calculoConcluido", (ev) => {
    if (ev.detail) {
      estadoDashboard.ultimoCalculo = ev.detail;
      renderizarResumoCalculo(ev.detail, estadoDashboard.ultimoPayload || {});
    }
  });

  window.addEventListener("resize", () => {
    renderizarGraficosDashboard(
      estadoDashboard.ultimoCalculo || {},
      estadoDashboard.ultimoPayload || {}
    );
  });
});
