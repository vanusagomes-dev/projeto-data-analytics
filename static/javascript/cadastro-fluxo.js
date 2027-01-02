/*
 * Projeto: Imóvel Analytics
 * Arquivo: static/javascript/cadastro-fluxo.js
 * Autor: vanusagomes-dev-full-stack
 *
 * Orquestrador financeiro da proposta na SPA: normaliza e valida etapas,
 * calcula quantidades e datas automáticas em cascata, sincroniza alçadas e
 * amortização, recalcula repasse, comparativos de VPL/sem juros e comissões
 * sobre a base líquida sem parcela bônus.
 */

// ============================================================================
// SEÇÃO 1: CONSTANTES, REGRAS DE RÉGUA E ESTADO DO FLUXO
// ============================================================================

const ETAPAS_FLUXO_PADRAO = [
  { chave: "ato", label: "Ato", aliases: ["ato", "entrada_ato"] },
  { chave: "entrada_1", label: "Entrada", aliases: ["entrada", "entrada_1", "entrada_obra"] },
  { chave: "entrada_2", label: "Entrada", aliases: ["entrada_2", "intermediarias", "intermediaria_1"] },
  { chave: "entrada_3", label: "Entrada", aliases: ["entrada_3", "chaves", "intermediaria_2"] },
  { chave: "financiamento", label: "Financiamento", aliases: ["financiamento"] },
  { chave: "mensais_a", label: "Mensais A", aliases: ["mensais_a", "mensais", "mensais_obra"] },
  { chave: "anual_1", label: "Anual", aliases: ["anual_1", "anual"] },
  { chave: "mensais_b", label: "Mensais B", aliases: ["mensais_b", "mensais_pos_obra"] },
  { chave: "anual_2", label: "Anual", aliases: ["anual_2"] },
  { chave: "anual_3", label: "Anual", aliases: ["anual_3"] },
  { chave: "mensal_pos", label: "Mensal Pós", aliases: ["mensal_pos", "pos_obra", "pos_chaves"] },
];

const ETAPAS_MENSAIS_MULTIPLICATIVAS = ["mensais_a", "mensais_b", "mensal_pos"];
const PISO_FINANCIAMENTO_MCMV = 50000;

const REGRA_DIAS_PADRAO = {
  entradas: 10,
  mensais: 10,
  financiamento: 30,
  anuais: 20,
};

const PAPEIS_COMISSAO_FLUXO = [
  "corretor",
  "gerente",
  "gestor",
  "superintendente",
  "construtora",
];

const PARAMETROS_REFERENCIA_FINANCIAMENTO = {
  prazoMaximoMeses: 420,
  comprometimentoRendaPct: 30,
  quotaPadraoPct: 80,
  quotaSacReferenciaPct: 90,
  trMensalPct: 0,
  mipDfiMensalPct: 0,
  taxaAdmMensal: 0,
  atoMinimoFallback: 1000,
  avisoNaoOficial:
    "Simulação preliminar sujeita a INCC contratual, aprovação bancária mediante documentação e contrato comercial com a construtora.",
};

const estadoFluxo = {
  ultimoResultado: null,
  ultimoPayload: null,
  controllerAtivo: null,
  ultimaAssinaturaEnvio: "",
  timestampUltimoEnvio: 0,
  debounceCalculoTimer: null,
  financiamentoEscolhidoManual: null,
  financiamentoEditadoPeloUsuario: false,
  financiamentoParcelaSimulada: null,
  datasManuaisPorEtapa: {},
  qtdManuaisPorEtapa: {},
  parcelasManuaisPorEtapa: {},
  totaisManuaisPorEtapa: {},
  ultimaDataBaseBr: "",
  parametrosReferencia: { ...PARAMETROS_REFERENCIA_FINANCIAMENTO },
  sincronizandoCiclo: false,
};

// ============================================================================
// SEÇÃO 2: PARSING NUMÉRICO, DATAS BR/ISO E FORMATAÇÃO I18N
// ============================================================================

function parseValorFluxo(valor) {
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

function normalizarDataBr(valor) {
  if (!valor) return "";
  const texto = String(valor).trim();

  let match = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;

  match = texto.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (match) return `${match[1]}/${match[2]}/${match[3]}`;

  const digitos = texto.replace(/\D/g, "").slice(0, 8);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 4) return `${digitos.slice(0, 2)}/${digitos.slice(2)}`;
  return `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`;
}

function parseDataBrParaDate(valor) {
  const br = normalizarDataBr(valor);
  const match = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const dia = Number(match[1]);
  const mes = Number(match[2]);
  const ano = Number(match[3]);
  const data = new Date(ano, mes - 1, dia);
  if (
    data.getFullYear() !== ano ||
    data.getMonth() !== mes - 1 ||
    data.getDate() !== dia
  ) {
    return null;
  }
  return data;
}

function formatarDateParaBr(data) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return "";
  const dia = String(data.getDate()).padStart(2, "0");
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const ano = String(data.getFullYear());
  return `${dia}/${mes}/${ano}`;
}

function construirDataComDiaValido(ano, mesZeroBased, diaDesejado) {
  const ultimoDiaMes = new Date(ano, mesZeroBased + 1, 0).getDate();
  const diaSeguro = Math.min(Math.max(Number(diaDesejado) || 1, 1), ultimoDiaMes);
  return new Date(ano, mesZeroBased, diaSeguro);
}

function adicionarMesesComRegua(dataBase, deslocamentoMeses, diaRegua) {
  const anoBase = dataBase.getFullYear();
  const mesBase = dataBase.getMonth();
  const alvo = new Date(anoBase, mesBase + deslocamentoMeses, 1);
  return construirDataComDiaValido(alvo.getFullYear(), alvo.getMonth(), diaRegua);
}

function dataBrParaIso(valor) {
  const data = parseDataBrParaDate(valor);
  if (!data) return "";
  const dia = String(data.getDate()).padStart(2, "0");
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const ano = String(data.getFullYear());
  return `${ano}-${mes}-${dia}`;
}

function aplicarMascaraDataCopiavel(input) {
  if (!input) return;
  input.addEventListener("paste", (ev) => {
    const texto = (ev.clipboardData || window.clipboardData)?.getData("text") || "";
    const normalizada = normalizarDataBr(texto);
    if (normalizada) {
      ev.preventDefault();
      input.value = normalizada;
      input.classList.toggle("has-value", Boolean(normalizada));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  input.addEventListener("input", () => {
    const formatada = normalizarDataBr(input.value);
    if (input.value !== formatada) input.value = formatada;
    input.classList.toggle("has-value", Boolean(formatada));
  });
}

function obterIdiomaAtivoFluxo() {
  const htmlLang = document.documentElement.lang || "pt-BR";
  if (htmlLang.toLowerCase().startsWith("en")) return "en-US";
  if (htmlLang.toLowerCase().startsWith("es")) return "es-ES";
  return "pt-BR";
}

function formatarMoedaFluxo(valor) {
  const lang = obterIdiomaAtivoFluxo();
  const moeda = lang === "en-US" ? "USD" : lang === "es-ES" ? "EUR" : "BRL";
  const num = Number(valor);
  return (Number.isFinite(num) ? num : 0).toLocaleString(lang, {
    style: "currency",
    currency: moeda,
  });
}

function formatarPercentualFluxo(valor, casas = 2, options = {}) {
  const lang = obterIdiomaAtivoFluxo();
  const num = Number(valor);
  const seguro = Number.isFinite(num) ? num : 0;
  const formatado = `${seguro.toLocaleString(lang, {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })}%`;
  if (options.comSinal && seguro > 0) {
    return `+${formatado}`;
  }
  return formatado;
}

// ============================================================================
// SEÇÃO 3: HELPERS DE DOM, ÍCONES SVG E LEITURA DE CAMPOS
// ============================================================================

function setTextoFluxo(id, texto) {
  const el = document.getElementById(id);
  if (el) el.textContent = texto;
}

function setValorComissaoFluxo(papel, texto) {
  const td = document.getElementById(`com-val-${papel}`);
  if (!td) return;
  let span = td.querySelector(".valor-comissao-campo");
  if (!span) {
    span = document.createElement("span");
    span.className = "valor-comissao-campo";
    td.textContent = "";
    td.appendChild(span);
  }
  span.textContent = texto;
}

function garantirSlotPremioCorretor() {
  const inputPremPct = document.getElementById("prem-pct-corretor");
  if (!inputPremPct) return null;

  const row = inputPremPct.closest("tr") || inputPremPct.parentElement;
  if (!row) return null;

  let slot =
    row.querySelector(
      '[data-campo="premio_valor"], [data-prem-valor], #prem-val-corretor, #prem-valor-corretor'
    ) || null;

  if (!slot && inputPremPct.tagName === "INPUT") {
    const tdPct = inputPremPct.closest("td");
    const tdTot = document.getElementById("com-tot-corretor")?.closest("td");
    const candidato = tdPct?.nextElementSibling;
    if (candidato && candidato !== tdTot) {
      slot = candidato;
    } else if (tdPct && tdTot && tdPct.parentElement === tdTot.parentElement) {
      const novoTd = document.createElement("td");
      novoTd.id = "prem-val-corretor";
      novoTd.className = "col-amount col-premio-valor";
      novoTd.dataset.campo = "premio_valor";
      tdPct.parentElement.insertBefore(novoTd, tdTot);
      slot = novoTd;
    }
  }

  return slot;
}

function setPremiacaoComissaoFluxo(papel, texto) {
  if (papel !== "corretor") {
    const elOutro = document.getElementById(`prem-val-${papel}`);
    if (elOutro) elOutro.textContent = "—";
    return;
  }

  const slot = garantirSlotPremioCorretor() || document.getElementById("prem-val-corretor");
  if (!slot) return;

  if (slot.tagName === "INPUT" && "value" in slot) {
    slot.value = texto;
    return;
  }

  let span = slot.querySelector(".valor-premiacao-campo");
  if (!span) {
    span = document.createElement("span");
    span.className = "valor-premiacao-campo";
    slot.textContent = "";
    slot.appendChild(span);
  }
  span.textContent = texto;
}

function criarSvgViolacao(temViolacao, ativo = true) {
  const svgNS = "http://w3.org";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  if (!ativo) {
    svg.classList.add("svg-violacao-neutro");
    return svg;
  }
  svg.classList.add(temViolacao ? "svg-violacao-erro" : "svg-violacao-ok");

  const circle = document.createElementNS(svgNS, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "8.5");
  circle.setAttribute("fill", "none");
  circle.setAttribute("stroke", temViolacao ? "#ef4444" : "#22c55e");
  circle.setAttribute("stroke-width", "2.2");
  svg.appendChild(circle);

  if (temViolacao) {
    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", "6.2");
    line.setAttribute("y1", "17.8");
    line.setAttribute("x2", "17.8");
    line.setAttribute("y2", "6.2");
    line.setAttribute("stroke", "#ef4444");
    line.setAttribute("stroke-width", "2.2");
    line.setAttribute("stroke-linecap", "round");
    svg.appendChild(line);
    return svg;
  }

  const check = document.createElementNS(svgNS, "path");
  check.setAttribute("fill", "none");
  check.setAttribute("stroke", "#ffffff");
  check.setAttribute("stroke-width", "2.2");
  check.setAttribute("stroke-linecap", "round");
  check.setAttribute("stroke-linejoin", "round");
  check.setAttribute("d", "M8.2 12.3l2.5 2.5 5.3-5.4");
  svg.appendChild(check);
  return svg;
}

function primeiroValorPositivo(...candidatos) {
  for (const candidato of candidatos) {
    const num = parseValorFluxo(candidato);
    if (num > 0) return num;
  }
  return 0;
}

function obterInputParcelaFinanciamentoCadastro() {
  const ids = [
    "input-financiamento-parcela",
    "input-parcela-financiamento",
    "financiamento-parcela",
  ];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) return el;
  }
  return document.querySelector(
    '[name="financiamento_parcela"], [name="parcela_financiamento"], [name="valor_parcela_financiamento"]'
  );
}

function obterParcelaFinanciamentoCadastro(resultado = {}, payload = {}) {
  const input = obterInputParcelaFinanciamentoCadastro();
  return primeiroValorPositivo(
    estadoFluxo.financiamentoParcelaSimulada,
    payload.financiamento_parcela,
    payload.parcela_financiamento,
    payload.valor_parcela_financiamento,
    input ? input.value : 0,
    resultado.financiamento_parcela
  );
}

function obterValorImovelReferencia(resultado = {}, payload = {}) {
  return primeiroValorPositivo(
    payload.valor_imovel,
    resultado.valor_imovel,
    document.getElementById("input-valor-imovel")?.value
  );
}

function obterRendaReferenciaFluxo(resultado = {}, payload = {}) {
  return primeiroValorPositivo(
    payload.renda_mensal,
    resultado.renda_mensal,
    document.getElementById("input-cliente-renda")?.value,
    document.getElementById("input-renda")?.value,
    document.querySelector('[name="cliente_renda"]')?.value
  );
}

function coletarSubsidiosPayload() {
  const mcmvAtivo = Boolean(document.getElementById("sub-toggle-mcmv")?.checked);
  const mcmvValor = parseValorFluxo(document.getElementById("sub-valor-mcmv")?.value);
  const cpAtivo = Boolean(document.getElementById("sub-toggle-cp")?.checked);
  const cpValor = parseValorFluxo(document.getElementById("sub-valor-cp")?.value);
  const cpFaixa = document.getElementById("sub-faixa-cp")?.value || "";
  return {
    subsidio_mcmv_aplicado: mcmvAtivo,
    subsidio_mcmv_valor: mcmvAtivo ? mcmvValor : 0,
    subsidio_cp_aplicado: cpAtivo,
    subsidio_cp_valor: cpAtivo ? cpValor : 0,
    subsidio_cp_faixa: cpFaixa,
    subsidio_total: (mcmvAtivo ? mcmvValor : 0) + (cpAtivo ? cpValor : 0),
  };
}

function coletarCamposComplementaresFluxo() {
  const fgts = Math.max(parseValorFluxo(document.getElementById("input-fgts")?.value), 0);
  const proSolutoPre = Math.max(
    parseValorFluxo(document.getElementById("input-pro-soluto-pre")?.value),
    0
  );
  const proSolutoPos = Math.max(
    parseValorFluxo(document.getElementById("input-pro-soluto-pos")?.value),
    0
  );
  const parcelaBonus = Math.max(
    parseValorFluxo(document.getElementById("input-parcela-bonus")?.value),
    0
  );
  const aluguelEstimado = Math.max(
    parseValorFluxo(document.getElementById("input-aluguel-estimado")?.value),
    0
  );
  const txAdm = Math.max(parseValorFluxo(document.getElementById("input-tx-adm")?.value), 0);
  const iptu = Math.max(parseValorFluxo(document.getElementById("input-iptu")?.value), 0);
  const condominio = Math.max(
    parseValorFluxo(document.getElementById("input-condominio")?.value),
    0
  );
  const manutencao = Math.max(
    parseValorFluxo(document.getElementById("input-manutencao")?.value),
    0
  );

  return {
    fgts,
    pro_soluto: proSolutoPre + proSolutoPos,
    pro_soluto_pre_chaves: proSolutoPre,
    pro_soluto_pos_chaves: proSolutoPos,
    parcela_bonus_cliente: parcelaBonus,
    valor_bonus: parcelaBonus,
    aluguel_estimado: aluguelEstimado,
    tx_adm: txAdm,
    iptu,
    condominio,
    manutencao,
  };
}

// ============================================================================
// SEÇÃO 4: AMORTIZAÇÃO DE REFERÊNCIA E ALÇADA DE FINANCIAMENTO
// ============================================================================

function obterSistemaAmortizacaoAtivo() {
  const raw =
    document.getElementById("input-sistema")?.value ||
    estadoFluxo.ultimoPayload?.sistema_amortizacao ||
    estadoFluxo.ultimoResultado?.amortizacao?.sistema ||
    "PRICE";
  return String(raw).toUpperCase() === "SAC" ? "SAC" : "PRICE";
}

function obterParametrosReferenciaBanco(resultado = {}, payload = {}) {
  const base = estadoFluxo.parametrosReferencia;
  const rawPrazo =
    payload.prazo_meses ??
    document.getElementById("input-prazo")?.value ??
    resultado.amortizacao?.prazo_meses ??
    0;
  const prazoInformado = Math.max(parseValorFluxo(rawPrazo), 0);
  const prazoMeses =
    prazoInformado > 0
      ? Math.min(Math.round(prazoInformado), base.prazoMaximoMeses)
      : 0;

  return {
    sistema: obterSistemaAmortizacaoAtivo(),
    taxaJurosAnual: Math.max(
      parseValorFluxo(
        payload.taxa_juros ??
          document.getElementById("input-taxa-juros")?.value ??
          resultado.amortizacao?.taxa_juros_anual
      ),
      0
    ),
    prazoMeses,
    comprometimentoRendaPct: Math.max(
      parseValorFluxo(payload.comprometimento_renda_pct ?? base.comprometimentoRendaPct),
      0
    ),
    trMensalPct: Math.max(parseValorFluxo(payload.tr_mensal_pct ?? base.trMensalPct), 0),
    mipDfiMensalPct: Math.max(
      parseValorFluxo(payload.mip_dfi_mensal_pct ?? base.mipDfiMensalPct),
      0
    ),
    taxaAdmMensal: Math.max(
      parseValorFluxo(payload.taxa_adm_mensal ?? base.taxaAdmMensal),
      0
    ),
  };
}

function calcularEstimativaAmortizacaoBanco(valorFinanciado, resultado = {}, payload = {}) {
  const params = obterParametrosReferenciaBanco(resultado, payload);
  const parcelaInformada = obterParcelaFinanciamentoCadastro(resultado, payload);
  if (parcelaInformada > 0) {
    return {
      sistema: params.sistema,
      parcelaEstimada: parcelaInformada,
      prazoMeses: params.prazoMeses,
    };
  }

  const principal = Math.max(parseValorFluxo(valorFinanciado), 0);
  if (principal <= 0 || params.prazoMeses <= 0) {
    return { sistema: params.sistema, parcelaEstimada: 0, prazoMeses: params.prazoMeses };
  }

  const taxaMensal = params.taxaJurosAnual / 100 / 12;
  const amortizacaoMensal = principal / params.prazoMeses;
  const jurosInicial = principal * taxaMensal;

  let parcelaBase = 0;
  if (params.sistema === "SAC") {
    parcelaBase = amortizacaoMensal + jurosInicial;
  } else if (taxaMensal === 0) {
    parcelaBase = principal / params.prazoMeses;
  } else {
    const fator = (1 + taxaMensal) ** params.prazoMeses;
    parcelaBase = (principal * (taxaMensal * fator)) / (fator - 1);
  }

  return {
    sistema: params.sistema,
    parcelaEstimada: parcelaBase,
    prazoMeses: params.prazoMeses,
  };
}

function resolverLimitesFinanciamentoFluxo(resultado = {}, payload = {}) {
  const alcadaFin = resultado.alcada_financiamento || {};
  const alcada = resultado.alcada || {};
  const amortizacao = resultado.amortizacao || {};
  const sistema = obterSistemaAmortizacaoAtivo();
  const valorImovel = obterValorImovelReferencia(resultado, payload);

  const max = primeiroValorPositivo(
    alcadaFin.limite_alcada,
    alcadaFin.limite_maximo,
    alcadaFin.maximo,
    amortizacao.financiamento_max,
    alcada.financiamento_max,
    payload.financiamento_max,
    valorImovel > 0
      ? valorImovel * (PARAMETROS_REFERENCIA_FINANCIAMENTO.quotaPadraoPct / 100)
      : 0
  );

  const min = primeiroValorPositivo(
    alcadaFin.limite_minimo,
    alcadaFin.minimo,
    amortizacao.financiamento_min,
    alcada.financiamento_min,
    payload.financiamento_min,
    valorImovel > 0 ? Math.min(PISO_FINANCIAMENTO_MCMV, max || PISO_FINANCIAMENTO_MCMV) : 0
  );

  const valorEscolhido =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : primeiroValorPositivo(
          payload.financiamento_valor,
          document.getElementById("input-financiamento")?.value,
          amortizacao.valor_financiado
        );

  return { valor: valorEscolhido, min, max, sistema };
}

function criarFaixaMinMaxDiscreta(minVal, maxVal) {
  const minNum = Math.max(parseValorFluxo(minVal), 0);
  const maxNum = Math.max(parseValorFluxo(maxVal), 0);

  const box = document.createElement("div");
  box.className = "faixa-minmax-compacta";
  box.title = PARAMETROS_REFERENCIA_FINANCIAMENTO.avisoNaoOficial;
  box.style.display = "inline-flex";
  box.style.alignItems = "center";
  box.style.gap = "6px";
  box.style.whiteSpace = "nowrap";
  box.style.minWidth = "190px";

  const criarParte = (rotulo, valor) => {
    const wrap = document.createElement("span");
    wrap.style.display = "inline-flex";
    wrap.style.alignItems = "baseline";
    wrap.style.gap = "3px";

    const lbl = document.createElement("small");
    lbl.textContent = rotulo;
    lbl.style.fontSize = "0.68rem";
    lbl.style.textTransform = "lowercase";
    lbl.style.opacity = "0.72";

    const val = document.createElement("span");
    val.textContent = valor > 0 ? formatarMoedaFluxo(valor) : "—";
    val.style.fontSize = "0.85rem";

    wrap.append(lbl, val);
    return wrap;
  };

  const sep = document.createElement("span");
  sep.textContent = "/";
  sep.style.opacity = "0.55";

  box.append(criarParte("min.", minNum), sep, criarParte("máx.", maxNum));
  return box;
}

function sincronizarAvisoContratoFluxo() {
  const avisoEl = document.getElementById("aviso-contrato-fluxo");
  if (!avisoEl) return;
  avisoEl.textContent =
    "Valores, datas das cotas e condições de alçada são referenciais; tudo será especificado em contrato comercial com a construtora.";
}

function renderizarFaixaAlcadaFinanciamento(resultado = {}, payload = {}) {
  const limites = resolverLimitesFinanciamentoFluxo(resultado, payload);
  setTextoFluxo("alcada-fin-valor", formatarMoedaFluxo(limites.valor));
  setTextoFluxo("alcada-fin-min", limites.min > 0 ? formatarMoedaFluxo(limites.min) : "—");
  setTextoFluxo("alcada-fin-max", limites.max > 0 ? formatarMoedaFluxo(limites.max) : "—");
  sincronizarAvisoContratoFluxo();

  const badge = document.getElementById("financiamento-status-violacao");
  if (!badge) return;
  badge.className = "badge-alerta is-neutro";
  badge.textContent = limites.valor > 0 ? "1 financiamento (ref.)" : "Aguardando valor";
}

// ============================================================================
// SEÇÃO 5: RÉGUA DE QUANTIDADES, VENCIMENTOS E NORMALIZAÇÃO DE ETAPAS
// ============================================================================

function sugerirQuantidadesPorPrazoObra(prazoObraMeses) {
  const prazo = Math.max(Number(prazoObraMeses) || 0, 0);
  if (prazo <= 0) {
    return {
      ato: 1,
      entrada_1: 0,
      entrada_2: 0,
      entrada_3: 0,
      mensais_a: 0,
      anual_1: 0,
      mensais_b: 0,
      anual_2: 0,
      anual_3: 0,
      mensal_pos: 0,
    };
  }
  const entrada1 = prazo >= 2 ? 1 : 0;
  const mesesMensais = Math.max(prazo - entrada1, 1);
  const mensaisA = mesesMensais <= 6 ? mesesMensais : Math.ceil(mesesMensais / 2);
  const mensaisB = mesesMensais <= 6 ? 0 : Math.max(mesesMensais - mensaisA, 0);

  return {
    ato: 1,
    entrada_1: entrada1,
    entrada_2: 0,
    entrada_3: 0,
    mensais_a: mensaisA,
    anual_1: prazo >= 12 ? 1 : 0,
    mensais_b: mensaisB,
    anual_2: prazo >= 24 ? 1 : 0,
    anual_3: prazo >= 36 ? 1 : 0,
    mensal_pos: 0,
  };
}

function criarInputNumericoFluxo(
  valorInicial,
  classesInput = ["input-numero-fluxo"],
  datasetAttrs = {},
  options = {}
) {
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.className = ["input-numero-fluxo", ...classesInput].join(" ");
  Object.entries(datasetAttrs).forEach(([k, v]) => {
    input.dataset[k] = String(v);
  });

  const isInteiro = Boolean(options.inteiro);
  const num = parseValorFluxo(valorInicial);
  if (options.textoInicial) {
    input.value = options.textoInicial;
    input.placeholder = options.textoInicial;
    input.classList.add("has-value");
  } else if (options.zeradoInicial && num === 0) {
    input.value = "";
    input.placeholder = isInteiro ? "0" : "R$ 0,00";
    input.classList.remove("has-value");
  } else {
    input.value = num > 0 ? (isInteiro ? String(Math.round(num)) : formatarMoedaFluxo(num)) : "";
    input.placeholder = isInteiro ? "0" : "R$ 0,00";
    input.classList.toggle("has-value", num > 0);
  }

  if (options.somenteLeitura) {
    input.readOnly = true;
    input.tabIndex = -1;
  }

  input.addEventListener("focus", () => {
    if (options.somenteLeitura) return;
    const atual = parseValorFluxo(input.value);
    if (atual > 0) {
      input.value = isInteiro
        ? String(Math.round(atual))
        : atual.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else {
      input.value = "";
    }
  });

  input.addEventListener("blur", () => {
    if (options.somenteLeitura) return;
    const atual = parseValorFluxo(input.value);
    if (atual > 0) {
      input.value = isInteiro ? String(Math.round(atual)) : formatarMoedaFluxo(atual);
      input.classList.add("has-value");
    } else {
      input.value = "";
      input.classList.remove("has-value");
    }
  });

  return input;
}

function encontrarItemBackend(mapa, base) {
  if (mapa.has(base.chave)) return mapa.get(base.chave);
  for (const alias of base.aliases || []) {
    if (mapa.has(alias)) return mapa.get(alias);
  }
  return {};
}

function sincronizarDataBaseOverride() {
  const dataBaseBr = normalizarDataBr(document.getElementById("input-data-base")?.value || "");
  if (dataBaseBr && dataBaseBr !== estadoFluxo.ultimaDataBaseBr) {
    estadoFluxo.datasManuaisPorEtapa = {};
    estadoFluxo.ultimaDataBaseBr = dataBaseBr;
  }
  return parseDataBrParaDate(dataBaseBr);
}

function calcularDatasAutomaticasPorEtapa(etapas = []) {
  const dataBase = sincronizarDataBaseOverride();
  const mapaDatas = {};
  if (!dataBase) return mapaDatas;

  mapaDatas.ato = formatarDateParaBr(dataBase);
  let cursorEntradas = parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.ato) || dataBase;

  ["entrada_1", "entrada_2", "entrada_3"].forEach((chaveEnt) => {
    const dtCalc = adicionarMesesComRegua(cursorEntradas, 1, REGRA_DIAS_PADRAO.entradas);
    const dtManual = parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa[chaveEnt]);
    const dtEfetiva = dtManual || dtCalc;
    mapaDatas[chaveEnt] = formatarDateParaBr(dtEfetiva);

    const refEtapa = etapas.find((e) => e.chave === chaveEnt);
    const estaAtiva =
      refEtapa &&
      (refEtapa.qtdParcelas > 0 || refEtapa.valorParcela > 0 || refEtapa.valorTotal > 0);

    if (estaAtiva) {
      cursorEntradas = dtEfetiva;
    }
  });

  const dtFinCalc = adicionarMesesComRegua(cursorEntradas, 1, REGRA_DIAS_PADRAO.financiamento);
  const dtFinEfetiva =
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.financiamento) || dtFinCalc;
  mapaDatas.financiamento = formatarDateParaBr(dtFinEfetiva);

  const dtMensaisACalc = adicionarMesesComRegua(dtFinEfetiva, 1, REGRA_DIAS_PADRAO.mensais);
  const dtMensaisAEfetiva =
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.mensais_a) || dtMensaisACalc;
  mapaDatas.mensais_a = formatarDateParaBr(dtMensaisAEfetiva);

  const etapaA = etapas.find((e) => e.chave === "mensais_a");
  const qtdA = Math.max(
    Number(estadoFluxo.qtdManuaisPorEtapa.mensais_a ?? etapaA?.qtdParcelas ?? 0) || 0,
    0
  );
  const deslocamentoB = qtdA > 0 ? qtdA : 1;
  const dtMensaisBCalc = adicionarMesesComRegua(
    dtMensaisAEfetiva,
    deslocamentoB,
    REGRA_DIAS_PADRAO.mensais
  );
  const dtMensaisBEfetiva =
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.mensais_b) || dtMensaisBCalc;
  mapaDatas.mensais_b = formatarDateParaBr(dtMensaisBEfetiva);

  const anoInicialAnual =
    dataBase.getMonth() === 11 && dataBase.getDate() > REGRA_DIAS_PADRAO.anuais
      ? dataBase.getFullYear() + 1
      : dataBase.getFullYear();

  const anual1 = construirDataComDiaValido(anoInicialAnual, 11, REGRA_DIAS_PADRAO.anuais);
  const anual2 = construirDataComDiaValido(anoInicialAnual + 1, 11, REGRA_DIAS_PADRAO.anuais);
  const anual3 = construirDataComDiaValido(anoInicialAnual + 2, 11, REGRA_DIAS_PADRAO.anuais);
  mapaDatas.anual_1 =
    estadoFluxo.datasManuaisPorEtapa.anual_1 || formatarDateParaBr(anual1);
  mapaDatas.anual_2 =
    estadoFluxo.datasManuaisPorEtapa.anual_2 || formatarDateParaBr(anual2);
  mapaDatas.anual_3 =
    estadoFluxo.datasManuaisPorEtapa.anual_3 || formatarDateParaBr(anual3);

  const etapaB = etapas.find((e) => e.chave === "mensais_b");
  const qtdB = Math.max(
    Number(estadoFluxo.qtdManuaisPorEtapa.mensais_b ?? etapaB?.qtdParcelas ?? 0) || 0,
    0
  );
  const fimMensais =
    qtdB > 0
      ? adicionarMesesComRegua(dtMensaisBEfetiva, qtdB, REGRA_DIAS_PADRAO.mensais)
      : dtMensaisBEfetiva;

  const prazoObraMeses = Math.max(
    Number(
      estadoFluxo.ultimoPayload?.prazo_obra_meses ??
        document.getElementById("input-prazo-obra")?.value ??
        0
    ) || 0,
    0
  );
  const fimObra =
    prazoObraMeses > 0
      ? adicionarMesesComRegua(dataBase, prazoObraMeses, REGRA_DIAS_PADRAO.mensais)
      : fimMensais;

  const marcoPos = fimObra.getTime() > fimMensais.getTime() ? fimObra : fimMensais;
  mapaDatas.mensal_pos =
    estadoFluxo.datasManuaisPorEtapa.mensal_pos ||
    formatarDateParaBr(adicionarMesesComRegua(marcoPos, 1, REGRA_DIAS_PADRAO.mensais));

  return mapaDatas;
}

function calcularDataAutomaticaFinanciamento(etapasNormalizadas = []) {
  if (estadoFluxo.datasManuaisPorEtapa.financiamento) {
    return estadoFluxo.datasManuaisPorEtapa.financiamento;
  }
  const mapaDatas = calcularDatasAutomaticasPorEtapa(etapasNormalizadas);
  return mapaDatas.financiamento || "";
}

function atualizarDatasCascataNaTabela(tbody) {
  if (!tbody) return;
  const etapasAtuais = Array.from(tbody.querySelectorAll("tr")).map((row) => {
    const chave = row.dataset.etapa || "";
    const qtdParcelas = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value),
      0
    );
    const valorParcela = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value),
      0
    );
    const valorTotal = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value),
      0
    );
    return { chave, qtdParcelas, valorParcela, valorTotal };
  });

  const mapaDatas = calcularDatasAutomaticasPorEtapa(etapasAtuais);
  Object.entries(mapaDatas).forEach(([chave, dataBr]) => {
    if (estadoFluxo.datasManuaisPorEtapa[chave]) return;
    const inputData = tbody.querySelector(`input.input-data-fluxo[data-etapa="${chave}"]`);
    if (inputData && document.activeElement !== inputData) {
      inputData.value = dataBr;
      inputData.classList.toggle("has-value", Boolean(dataBr));
    }
  });
}

function atualizarLinhaFinanciamentoAutomatica() {
  const tbody = document.getElementById("fluxo-linhas-corpo");
  if (!tbody) return;
  const tr = tbody.querySelector('tr[data-etapa="financiamento"]');
  if (!tr) return;

  const inputQtd = tr.querySelector('input[data-campo="qtd"]');
  const inputData = tr.querySelector('input.input-data-fluxo[data-etapa="financiamento"]');
  const inputParcela = tr.querySelector('input[data-campo="parcela"]');
  const inputTotal = tr.querySelector('input[data-campo="total"]');
  const tdAlcada = tr.querySelector("td.col-fin-fluxo");

  const valorEscolhido =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : 0;

  if (inputQtd) {
    inputQtd.value = "1";
    inputQtd.classList.add("has-value");
  }

  const dataAuto = calcularDataAutomaticaFinanciamento([]);
  if (inputData && dataAuto && document.activeElement !== inputData) {
    inputData.value = dataAuto;
    inputData.classList.add("has-value");
  }

  const estimativa = calcularEstimativaAmortizacaoBanco(
    valorEscolhido,
    estadoFluxo.ultimoResultado || {},
    estadoFluxo.ultimoPayload || {}
  );

  if (inputParcela && document.activeElement !== inputParcela) {
    inputParcela.value =
      estimativa.parcelaEstimada > 0 ? formatarMoedaFluxo(estimativa.parcelaEstimada) : "";
    inputParcela.classList.toggle("has-value", estimativa.parcelaEstimada > 0);
  }

  if (inputTotal && document.activeElement !== inputTotal) {
    inputTotal.value = valorEscolhido > 0 ? formatarMoedaFluxo(valorEscolhido) : "";
    inputTotal.classList.toggle("has-value", valorEscolhido > 0);
  }

  const payloadRef = {
    ...(estadoFluxo.ultimoPayload || {}),
    valor_imovel: obterValorImovelReferencia(
      estadoFluxo.ultimoResultado || {},
      estadoFluxo.ultimoPayload || {}
    ),
  };
  renderizarFaixaAlcadaFinanciamento(estadoFluxo.ultimoResultado || {}, payloadRef);

  if (tdAlcada) {
    const limites = resolverLimitesFinanciamentoFluxo(
      estadoFluxo.ultimoResultado || {},
      payloadRef
    );
    tdAlcada.innerHTML = "";
    tdAlcada.appendChild(criarFaixaMinMaxDiscreta(limites.min, limites.max));
  }
}

function sincronizarSimulacaoFinanciamento(dadosSimulacao = {}) {
  const inputParcelaCad = obterInputParcelaFinanciamentoCadastro();
  const parcela = primeiroValorPositivo(
    dadosSimulacao.financiamento_parcela,
    dadosSimulacao.parcela_financiamento,
    dadosSimulacao.valor_parcela,
    inputParcelaCad ? inputParcelaCad.value : 0
  );

  const finCadastro = parseValorFluxo(
    dadosSimulacao.financiamento_valor ??
      document.getElementById("input-financiamento")?.value
  );
  if (finCadastro > 0 && !estadoFluxo.financiamentoEditadoPeloUsuario) {
    estadoFluxo.financiamentoEscolhidoManual = finCadastro;
  }

  estadoFluxo.financiamentoParcelaSimulada = parcela > 0 ? parcela : null;

  atualizarLinhaFinanciamentoAutomatica();
  recalcularRepasseLocalComTabela();
}

function calcularTotalLinhaFluxo(chave, qtd, parcela, totalBackend = 0) {
  if (chave === "financiamento") {
    return totalBackend > 0 ? totalBackend : 0;
  }
  if (ETAPAS_MENSAIS_MULTIPLICATIVAS.includes(chave)) {
    return qtd > 0 && parcela > 0 ? qtd * parcela : totalBackend;
  }
  if (qtd > 0 && parcela > 0) {
    return qtd * parcela;
  }
  if (totalBackend > 0) return totalBackend;
  return parcela;
}

function resolverMinimoAtoConfigurado(resultado = {}, payload = {}) {
  const candidato = primeiroValorPositivo(
    payload.ato_minimo,
    payload.minimo_ato,
    resultado.ato_minimo,
    estadoFluxo.parametrosReferencia.atoMinimoFallback
  );
  return candidato > 0 ? candidato : PARAMETROS_REFERENCIA_FINANCIAMENTO.atoMinimoFallback;
}

function calcularCascataAlcadaFluxo(etapas, resultado = {}, payload = {}) {
  const limitesPayload =
    payload.limites_etapas && typeof payload.limites_etapas === "object"
      ? payload.limites_etapas
      : {};
  const limitesResultado =
    resultado.limites_etapas && typeof resultado.limites_etapas === "object"
      ? resultado.limites_etapas
      : resultado.alcadas && typeof resultado.alcadas === "object"
      ? resultado.alcadas
      : {};
  const minimoAto = resolverMinimoAtoConfigurado(resultado, payload);

  const valorImovel = obterValorImovelReferencia(resultado, payload);
  const finEscolhido =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : primeiroValorPositivo(
          payload.financiamento_valor,
          document.getElementById("input-financiamento")?.value
        );
  const comp = coletarCamposComplementaresFluxo();
  const subs = coletarSubsidiosPayload();
  const saldoConstrutora = Math.max(
    valorImovel - finEscolhido - comp.fgts - subs.subsidio_total,
    0
  );
  const prazoObra = Math.max(
    Number(
      payload.prazo_obra_meses ??
        document.getElementById("input-prazo-obra")?.value ??
        0
    ) || 0,
    1
  );
  const mediaMensalObra = saldoConstrutora > 0 ? saldoConstrutora / prazoObra : 0;

  return etapas.map((etapa) => {
    if (etapa.isFin) {
      return { ...etapa, ativo: false, minParcela: 0, limiteValor: 0, violacao: false };
    }

    const qtd = Math.max(Number(etapa.qtdParcelas) || 0, 0);
    const parcelaAtual = Math.max(parseValorFluxo(etapa.valorParcela), 0);
    const totalAtual = Math.max(parseValorFluxo(etapa.valorTotal), 0);
    const ativo =
      etapa.chave === "ato"
        ? saldoConstrutora > 0 || totalAtual > 0
        : qtd > 0 || parcelaAtual > 0 || totalAtual > 0;

    if (!ativo) {
      return { ...etapa, ativo: false, minParcela: 0, limiteValor: 0, violacao: false };
    }

    const cfg = limitesResultado[etapa.chave] || limitesPayload[etapa.chave] || {};
    let minParcela = Math.max(
      parseValorFluxo(cfg.minimo ?? cfg.min_parcela ?? etapa.minParcela),
      0
    );
    let limiteValor = Math.max(
      parseValorFluxo(cfg.maximo ?? cfg.limite_alcada ?? etapa.limiteValor),
      0
    );

    if (etapa.chave === "ato") {
      minParcela = minParcela > 0 ? minParcela : minimoAto;
      if (limiteValor <= 0 && saldoConstrutora > 0) {
        limiteValor = Math.max(saldoConstrutora * 0.5, minParcela);
      }
    } else if (etapa.chave.startsWith("entrada_")) {
      if (minParcela <= 0 && saldoConstrutora > 0) minParcela = 200;
      if (limiteValor <= 0 && saldoConstrutora > 0) {
        limiteValor = Math.max(saldoConstrutora * 0.4, 200);
      }
    } else if (etapa.chave.startsWith("anual_")) {
      if (minParcela <= 0 && mediaMensalObra > 0) {
        minParcela = Math.round(mediaMensalObra * 1.5 * 100) / 100;
      }
      if (limiteValor <= 0 && saldoConstrutora > 0) {
        limiteValor = Math.max(saldoConstrutora * 0.35, minParcela);
      }
    } else if (ETAPAS_MENSAIS_MULTIPLICATIVAS.includes(etapa.chave)) {
      if (minParcela <= 0 && mediaMensalObra > 0) {
        minParcela = Math.round(mediaMensalObra * 0.5 * 100) / 100;
      }
      if (limiteValor <= 0 && mediaMensalObra > 0) {
        limiteValor = Math.round(Math.max(mediaMensalObra * 1.8, minParcela) * 100) / 100;
      }
    }

    const refValor =
      etapa.chave === "ato"
        ? totalAtual > 0
          ? totalAtual
          : parcelaAtual
        : parcelaAtual > 0
        ? parcelaAtual
        : totalAtual;

    if (refValor <= 0) {
      return { ...etapa, ativo: true, minParcela, limiteValor, violacao: false };
    }

    const violacaoMin = minParcela > 0 && refValor < minParcela - 0.01;
    const violacaoMax = limiteValor > 0 && refValor > limiteValor + 0.01;

    return {
      ...etapa,
      ativo: true,
      minParcela,
      limiteValor,
      violacao: Boolean(violacaoMin || violacaoMax),
    };
  });
}

function normalizarEtapasFluxo(resultado = {}) {
  const origem = Array.isArray(resultado.fluxo_etapas)
    ? resultado.fluxo_etapas
    : Array.isArray(resultado.etapas)
    ? resultado.etapas
    : [];

  const mapa = new Map();
  origem.forEach((item) => {
    if (item && item.chave && !mapa.has(item.chave)) {
      mapa.set(item.chave, item);
    }
  });

  const valorEscolhido =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : 0;

  const estimativaFin = calcularEstimativaAmortizacaoBanco(
    valorEscolhido,
    resultado,
    estadoFluxo.ultimoPayload || {}
  );

  const prazoObraAtual = Math.max(
    Number(
      estadoFluxo.ultimoPayload?.prazo_obra_meses ??
        document.getElementById("input-prazo-obra")?.value ??
        0
    ) || 0,
    0
  );
  const sugestaoQtd = sugerirQuantidadesPorPrazoObra(prazoObraAtual);

  const baseEtapas = ETAPAS_FLUXO_PADRAO.map((base) => {
    const raw = encontrarItemBackend(mapa, base);
    const isFin = base.chave === "financiamento";

    const qtdManual = estadoFluxo.qtdManuaisPorEtapa[base.chave];
    const qtdParcelas = isFin
      ? 1
      : qtdManual !== undefined
      ? qtdManual
      : Number(raw.qtd_parcelas ?? raw.quantidade ?? 0) || sugestaoQtd[base.chave] || 0;

    const parcelaManual = estadoFluxo.parcelasManuaisPorEtapa[base.chave];
    const valorParcela = isFin
      ? estimativaFin.parcelaEstimada
      : parcelaManual !== undefined
      ? parcelaManual
      : 0;

    const totalManual = estadoFluxo.totaisManuaisPorEtapa[base.chave];
    const valorTotal = isFin
      ? valorEscolhido
      : totalManual !== undefined
      ? totalManual
      : calcularTotalLinhaFluxo(base.chave, qtdParcelas, valorParcela, 0);

    return {
      chave: base.chave,
      label: base.label,
      qtdParcelas,
      inicioBrBackend: normalizarDataBr(raw.inicio_pagamento || raw.inicio || ""),
      valorParcela,
      valorTotal,
      minParcela: parseValorFluxo(
        raw.valor_minimo_parcela ?? raw.min_parcela ?? raw.minimo
      ),
      limiteValor: parseValorFluxo(
        raw.limite_alcada_valor ?? raw.limite_alcada ?? raw.maximo
      ),
      violacao: false,
      ativo: false,
      isFin,
    };
  });

  const mapaDatasAuto = calcularDatasAutomaticasPorEtapa(baseEtapas);

  const etapas = baseEtapas.map((etapa) => {
    const dataManual = estadoFluxo.datasManuaisPorEtapa[etapa.chave];
    const inicioNormalizado =
      dataManual || mapaDatasAuto[etapa.chave] || etapa.inicioBrBackend || "";

    return {
      chave: etapa.chave,
      label: etapa.label,
      qtdParcelas: etapa.qtdParcelas,
      inicio: inicioNormalizado,
      valorParcela: etapa.valorParcela,
      valorTotal: etapa.valorTotal,
      minParcela: etapa.minParcela,
      limiteValor: etapa.limiteValor,
      violacao: etapa.violacao,
      ativo: etapa.ativo,
      isFin: etapa.isFin,
    };
  });

  return calcularCascataAlcadaFluxo(
    etapas,
    resultado,
    estadoFluxo.ultimoPayload || {}
  );
}
// ============================================================================
// SEÇÃO 6: RECÁLCULO LOCAL, COMISSÕES, COMPARATIVOS E RENDERIZAÇÃO
// ============================================================================

function vincularAtualizacaoDataFinanciamento(tbody) {
  if (!tbody || tbody.dataset.finDataBound === "1") return;
  tbody.dataset.finDataBound = "1";

  const disparar = (ev) => {
    const alvo = ev.target;
    if (!(alvo instanceof HTMLInputElement)) return;
    if (!alvo.classList.contains("input-data-fluxo")) return;
    const etapa = alvo.dataset.etapa || "";
    if (!etapa) return;

    const br = normalizarDataBr(alvo.value);
    if (parseDataBrParaDate(br)) {
      estadoFluxo.datasManuaisPorEtapa[etapa] = br;
    } else if (!br) {
      delete estadoFluxo.datasManuaisPorEtapa[etapa];
    }

    atualizarDatasCascataNaTabela(tbody);
    agendarCalculoFluxoReativo();
  };

  tbody.addEventListener("input", disparar);
  tbody.addEventListener("change", disparar);
}

function calcularSomaFluxoTabelaAtual(tbody) {
  if (!tbody) return 0;
  let soma = 0;
  tbody.querySelectorAll("tr").forEach((row) => {
    const chave = row.dataset.etapa || "";
    if (chave === "financiamento") return;
    const qtd = Math.max(parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value), 0);
    const parcela = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value),
      0
    );
    const totalInput = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value),
      0
    );
    const totalCalculado = calcularTotalLinhaFluxo(chave, qtd, parcela, totalInput);
    soma += totalCalculado;
  });
  return soma;
}

function recalcularRepasseLocalComTabela() {
  if (estadoFluxo.sincronizandoCiclo) return;
  estadoFluxo.sincronizandoCiclo = true;
  try {
    const tbody = document.getElementById("fluxo-linhas-corpo");
    if (!tbody) return;

    const somaFluxoConstrutora = calcularSomaFluxoTabelaAtual(tbody);
    const resultadoAtual = estadoFluxo.ultimoResultado || {};
    const repasseAtual = resultadoAtual.repasse || {};
    const comp = coletarCamposComplementaresFluxo();
    const subsidios = coletarSubsidiosPayload();
    const valorImovel = obterValorImovelReferencia(
      resultadoAtual,
      estadoFluxo.ultimoPayload || {}
    );

    const finAtivo =
      estadoFluxo.financiamentoEscolhidoManual !== null
        ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
        : Math.max(parseValorFluxo(estadoFluxo.ultimoPayload?.financiamento_valor), 0);

    const bonus = comp.parcela_bonus_cliente;
    const valorPretendido =
      valorImovel > 0
        ? Math.max(valorImovel - finAtivo - comp.fgts - subsidios.subsidio_total, 0)
        : 0;

    const valorPropostaSemBonus = somaFluxoConstrutora;
    const valorPropostaComBonus = somaFluxoConstrutora + bonus;
    const diferencaPretendido =
      valorPretendido > 0 ? valorPretendido - valorPropostaSemBonus : 0;

    const semJurosTabela = valorImovel;
    const semJurosProposta =
      somaFluxoConstrutora > 0 || finAtivo > 0
        ? somaFluxoConstrutora + finAtivo + comp.fgts + subsidios.subsidio_total
        : 0;
    const semJurosDiferenca =
      semJurosTabela > 0 && semJurosProposta > 0 ? semJurosProposta - semJurosTabela : 0;
    const semJurosVariacaoPct =
      semJurosTabela > 0 && semJurosProposta > 0
        ? (semJurosDiferenca / semJurosTabela) * 100
        : 0;

    const vpAtual = resultadoAtual.comparativo_vp || {};
    const vpTabela = parseValorFluxo(vpAtual.vp_tabela) || semJurosTabela;
    const vpProposta = parseValorFluxo(vpAtual.vp_proposta) || semJurosProposta;
    const vpDiferenca = vpTabela > 0 && vpProposta > 0 ? vpProposta - vpTabela : 0;
    const vpVariacaoPct = vpTabela > 0 && vpProposta > 0 ? (vpDiferenca / vpTabela) * 100 : 0;

    const proSolutoExtra = comp.pro_soluto_pre_chaves + comp.pro_soluto_pos_chaves;
    const baseComissoes =
      semJurosProposta > 0 ? semJurosProposta + proSolutoExtra : obterBaseNegociadaReal();

    const { taxas, premioCorretor } = coletarTaxasComissoes();
    const participantes = {};
    let totalComissoes = 0;

    PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
      const pct = Math.max(parseValorFluxo(taxas[papel]), 0);
      const valorComissao = baseComissoes > 0 ? baseComissoes * (pct / 100) : 0;
      const premio =
        papel === "corretor" && baseComissoes > 0 ? baseComissoes * (premioCorretor / 100) : 0;
      totalComissoes += valorComissao;
      participantes[papel] = {
        percentual_comissao: pct,
        valor_comissao: valorComissao,
        premiacao_valor: premio,
        total_receber: valorComissao + premio,
      };
    });

    estadoFluxo.ultimoResultado = {
      ...resultadoAtual,
      valor_imovel: valorImovel,
      valor_negociado: semJurosProposta || valorImovel,
      fgts: comp.fgts,
      subsidio: subsidios.subsidio_total,
      tx_adm: comp.tx_adm,
      iptu: comp.iptu,
      condominio: comp.condominio,
      manutencao: comp.manutencao,
      comparativo_vp: {
        ...vpAtual,
        vp_tabela: vpTabela,
        vp_proposta: vpProposta,
        diferenca: vpDiferenca,
        variacao_pct: vpVariacaoPct,
      },
      comparativo_sem_juros: {
        tabela: semJurosTabela,
        proposta: semJurosProposta,
        diferenca: semJurosDiferenca,
        variacao_pct: semJurosVariacaoPct,
      },
      repasse: {
        ...repasseAtual,
        valor_base_repasse: baseComissoes,
        valor_pretendido: valorPretendido,
        valor_proposta_sem_bonus: valorPropostaSemBonus,
        valor_proposta_com_bonus: valorPropostaComBonus,
        valor_bonus: bonus,
        bonus_cliente_valor: bonus,
        pro_soluto: comp.pro_soluto,
        pro_soluto_pre_chaves: comp.pro_soluto_pre_chaves,
        pro_soluto_pos_chaves: comp.pro_soluto_pos_chaves,
        falta_pretendido: Math.max(diferencaPretendido, 0),
        excede_pretendido: Math.max(-diferencaPretendido, 0),
        fechado_pretendido: valorPretendido > 0 && Math.abs(diferencaPretendido) < 0.01,
        participantes,
        premiacao_corretor_pct: premioCorretor,
        premiacao_corretor_valor: participantes.corretor?.premiacao_valor || 0,
        total_comissoes: totalComissoes,
      },
    };
    renderizarRepasseEComparativo(estadoFluxo.ultimoResultado);
  } finally {
    estadoFluxo.sincronizandoCiclo = false;
  }
}

function vincularCalculoAutomaticoTabelaFluxo(tbody) {
  if (!tbody || tbody.dataset.calcTotalBound === "1") return;
  tbody.dataset.calcTotalBound = "1";

  const reavaliarIconesAlcadaAgora = () => {
    const baseAtual = estadoFluxo.ultimoResultado || {};
    const etapasAtuais = Array.from(tbody.querySelectorAll("tr")).map((row) => {
      const chave = row.dataset.etapa || "";
      const q = Math.max(parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value), 0);
      const p = Math.max(
        parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value),
        0
      );
      const t = Math.max(
        parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value),
        0
      );
      const dt = normalizarDataBr(row.querySelector("input.input-data-fluxo")?.value || "");
      return { chave, qtd_parcelas: q, valor_parcela: p, valor_total: t, inicio_pagamento: dt };
    });

    const avaliadas = calcularCascataAlcadaFluxo(
      normalizarEtapasFluxo({ ...baseAtual, fluxo_etapas: etapasAtuais }),
      baseAtual,
      estadoFluxo.ultimoPayload || {}
    );

    avaliadas.forEach((et) => {
      const row = tbody.querySelector(`tr[data-etapa="${et.chave}"]`);
      if (!row || et.isFin) return;
      const inpMin = row.querySelector('input[data-campo="min_parcela"]');
      const inpLim = row.querySelector('input[data-campo="limite_alcada"]');
      const tdViol = row.querySelector("td.col-violacao");
      const temValorDigitado = et.valorParcela > 0 || et.valorTotal > 0;

      if (inpMin && document.activeElement !== inpMin) {
        inpMin.value = et.ativo && et.minParcela > 0 ? formatarMoedaFluxo(et.minParcela) : "";
        inpMin.classList.toggle("has-value", et.ativo && et.minParcela > 0);
      }
      if (inpLim && document.activeElement !== inpLim) {
        inpLim.value = et.ativo && et.limiteValor > 0 ? formatarMoedaFluxo(et.limiteValor) : "";
        inpLim.classList.toggle("has-value", et.ativo && et.limiteValor > 0);
      }
      if (tdViol) {
        tdViol.innerHTML = "";
        tdViol.appendChild(
          criarSvgViolacao(et.violacao, et.ativo && temValorDigitado)
        );
      }
    });
  };

  const atualizarLinha = (alvo, dispararBackend = false) => {
    if (!(alvo instanceof HTMLInputElement)) return;
    const campo = alvo.dataset.campo;
    const etapa = alvo.dataset.etapa;
    if (!etapa) return;

    if (etapa === "financiamento") {
      if (campo === "total") {
        const texto = alvo.value.trim();
        estadoFluxo.financiamentoEscolhidoManual =
          texto === "" ? null : Math.max(parseValorFluxo(texto), 0);
        estadoFluxo.financiamentoEditadoPeloUsuario = texto !== "";
        atualizarLinhaFinanciamentoAutomatica();
        reavaliarIconesAlcadaAgora();
        recalcularRepasseLocalComTabela();
        if (dispararBackend) agendarCalculoFluxoReativo();
      }
      return;
    }

    if (campo !== "qtd" && campo !== "parcela" && campo !== "total") return;
    const tr = alvo.closest("tr");
    if (!tr) return;

    const inputQtd = tr.querySelector('input[data-campo="qtd"]');
    const inputParcela = tr.querySelector('input[data-campo="parcela"]');
    const inputTotal = tr.querySelector('input[data-campo="total"]');
    if (!inputQtd || !inputParcela || !inputTotal) return;

    if (campo === "qtd") {
      const limpo = alvo.value.replace(/\D/g, "");
      if (limpo === "") {
        delete estadoFluxo.qtdManuaisPorEtapa[etapa];
      } else {
        estadoFluxo.qtdManuaisPorEtapa[etapa] = Math.max(parseInt(limpo, 10) || 0, 0);
      }
      atualizarDatasCascataNaTabela(tbody);
    } else if (campo === "parcela") {
      const valParcela = Math.max(parseValorFluxo(alvo.value), 0);
      if (alvo.value.trim() === "") {
        delete estadoFluxo.parcelasManuaisPorEtapa[etapa];
      } else {
        estadoFluxo.parcelasManuaisPorEtapa[etapa] = valParcela;
      }
      delete estadoFluxo.totaisManuaisPorEtapa[etapa];
   // ============================================================================
// SEÇÃO 6: RECÁLCULO LOCAL, COMISSÕES, COMPARATIVOS E RENDERIZAÇÃO
// ============================================================================

function renderizarIconeStatusAlcada(violacao, exibir = true) {
  const wrap = document.createElement("span");
  wrap.className = "icone-violacao-alcada";
  wrap.style.display = "inline-flex";
  wrap.style.alignItems = "center";
  wrap.style.justifyContent = "center";
  if (!exibir) return wrap;

  if (violacao) {
    wrap.title = "Fora do limite de alçada (mínimo ou máximo)";
    wrap.innerHTML = `
      <svg class="svg-violacao-erro" width="20" height="20" viewBox="0 0 24 24" aria-label="Violação de alçada">
        <circle cx="12" cy="12" r="10" fill="#ef4444"/>
        <line x1="7.5" y1="7.5" x2="16.5" y2="16.5" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`;
  } else {
    wrap.title = "Dentro do limite de alçada";
    wrap.innerHTML = `
      <svg class="svg-violacao-ok" width="20" height="20" viewBox="0 0 24 24" aria-label="Dentro da alçada">
        <circle cx="12" cy="12" r="10" fill="#22c55e"/>
        <polyline points="7.5 12.5 10.5 15.5 16.5 9" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  return wrap;
}

function vincularAtualizacaoDataFinanciamento(tbody) {
  if (!tbody || tbody.dataset.finDataBound === "1") return;
  tbody.dataset.finDataBound = "1";

  const disparar = (ev) => {
    const alvo = ev.target;
    if (!(alvo instanceof HTMLInputElement)) return;
    if (!alvo.classList.contains("input-data-fluxo")) return;
    const etapa = alvo.dataset.etapa || "";
    if (!etapa) return;

    const br = normalizarDataBr(alvo.value);
    if (parseDataBrParaDate(br)) {
      estadoFluxo.datasManuaisPorEtapa[etapa] = br;
    } else if (!br) {
      delete estadoFluxo.datasManuaisPorEtapa[etapa];
    }

    atualizarDatasCascataNaTabela(tbody);
    agendarCalculoFluxoReativo();
  };

  tbody.addEventListener("input", disparar);
  tbody.addEventListener("change", disparar);
}

function calcularSomaFluxoTabelaAtual(tbody) {
  if (!tbody) return 0;
  let soma = 0;
  tbody.querySelectorAll("tr").forEach((row) => {
    const chave = row.dataset.etapa || "";
    if (chave === "financiamento") return;
    const qtd = Math.max(parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value), 0);
    const parcela = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value),
      0
    );
    const totalInput = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value),
      0
    );
    const totalCalculado = calcularTotalLinhaFluxo(chave, qtd, parcela, totalInput);
    soma += totalCalculado;
  });
  return soma;
}

function recalcularRepasseLocalComTabela() {
  if (estadoFluxo.sincronizandoCiclo) return;
  estadoFluxo.sincronizandoCiclo = true;
  try {
    const tbody = document.getElementById("fluxo-linhas-corpo");
    if (!tbody) return;

    const somaFluxoConstrutora = calcularSomaFluxoTabelaAtual(tbody);
    const resultadoAtual = estadoFluxo.ultimoResultado || {};
    const repasseAtual = resultadoAtual.repasse || {};
    const comp = coletarCamposComplementaresFluxo();
    const subsidios = coletarSubsidiosPayload();
    const valorImovel = obterValorImovelReferencia(
      resultadoAtual,
      estadoFluxo.ultimoPayload || {}
    );

    const finAtivo =
      estadoFluxo.financiamentoEscolhidoManual !== null
        ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
        : Math.max(parseValorFluxo(estadoFluxo.ultimoPayload?.financiamento_valor), 0);

    const bonus = comp.parcela_bonus_cliente;
    const valorPretendido =
      valorImovel > 0
        ? Math.max(valorImovel - finAtivo - comp.fgts - subsidios.subsidio_total, 0)
        : 0;

    const valorPropostaSemBonus = somaFluxoConstrutora;
    const valorPropostaComBonus = somaFluxoConstrutora + bonus;
    const diferencaPretendido =
      valorPretendido > 0 ? valorPretendido - valorPropostaSemBonus : 0;

    const semJurosTabela = valorImovel;
    const semJurosProposta =
      somaFluxoConstrutora > 0 || finAtivo > 0
        ? somaFluxoConstrutora + finAtivo + comp.fgts + subsidios.subsidio_total
        : 0;
    const semJurosDiferenca =
      semJurosTabela > 0 && semJurosProposta > 0 ? semJurosProposta - semJurosTabela : 0;
    const semJurosVariacaoPct =
      semJurosTabela > 0 && semJurosProposta > 0
        ? (semJurosDiferenca / semJurosTabela) * 100
        : 0;

    const vpAtual = resultadoAtual.comparativo_vp || {};
    const vpTabela = parseValorFluxo(vpAtual.vp_tabela) || semJurosTabela;
    const vpProposta = parseValorFluxo(vpAtual.vp_proposta) || semJurosProposta;
    const vpDiferenca = vpTabela > 0 && vpProposta > 0 ? vpProposta - vpTabela : 0;
    const vpVariacaoPct = vpTabela > 0 && vpProposta > 0 ? (vpDiferenca / vpTabela) * 100 : 0;

    const proSolutoExtra = comp.pro_soluto_pre_chaves + comp.pro_soluto_pos_chaves;
    const baseComissoes =
      semJurosProposta > 0 ? semJurosProposta + proSolutoExtra : obterBaseNegociadaReal();

    const { taxas, premioCorretor } = coletarTaxasComissoes();
    const participantes = {};
    let totalComissoes = 0;

    PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
      const pct = Math.max(parseValorFluxo(taxas[papel]), 0);
      const valorComissao = baseComissoes > 0 ? baseComissoes * (pct / 100) : 0;
      const premio =
        papel === "corretor" && baseComissoes > 0 ? baseComissoes * (premioCorretor / 100) : 0;
      totalComissoes += valorComissao;
      participantes[papel] = {
        percentual_comissao: pct,
        valor_comissao: valorComissao,
        premiacao_valor: premio,
        total_receber: valorComissao + premio,
      };
    });

    estadoFluxo.ultimoResultado = {
      ...resultadoAtual,
      valor_imovel: valorImovel,
      valor_negociado: semJurosProposta || valorImovel,
      fgts: comp.fgts,
      subsidio: subsidios.subsidio_total,
      tx_adm: comp.tx_adm,
      iptu: comp.iptu,
      condominio: comp.condominio,
      manutencao: comp.manutencao,
      comparativo_vp: {
        ...vpAtual,
        vp_tabela: vpTabela,
        vp_proposta: vpProposta,
        diferenca: vpDiferenca,
        variacao_pct: vpVariacaoPct,
      },
      comparativo_sem_juros: {
        tabela: semJurosTabela,
        proposta: semJurosProposta,
        diferenca: semJurosDiferenca,
        variacao_pct: semJurosVariacaoPct,
      },
      repasse: {
        ...repasseAtual,
        valor_base_repasse: baseComissoes,
        valor_pretendido: valorPretendido,
        valor_proposta_sem_bonus: valorPropostaSemBonus,
        valor_proposta_com_bonus: valorPropostaComBonus,
        valor_bonus: bonus,
        bonus_cliente_valor: bonus,
        pro_soluto: comp.pro_soluto,
        pro_soluto_pre_chaves: comp.pro_soluto_pre_chaves,
        pro_soluto_pos_chaves: comp.pro_soluto_pos_chaves,
        falta_pretendido: Math.max(diferencaPretendido, 0),
        excede_pretendido: Math.max(-diferencaPretendido, 0),
        fechado_pretendido: valorPretendido > 0 && Math.abs(diferencaPretendido) < 0.01,
        participantes,
        premiacao_corretor_pct: premioCorretor,
        premiacao_corretor_valor: participantes.corretor?.premiacao_valor || 0,
        total_comissoes: totalComissoes,
      },
    };
    renderizarRepasseEComparativo(estadoFluxo.ultimoResultado);
  } finally {
    estadoFluxo.sincronizandoCiclo = false;
  }
}

function vincularCalculoAutomaticoTabelaFluxo(tbody) {
  if (!tbody || tbody.dataset.calcTotalBound === "1") return;
  tbody.dataset.calcTotalBound = "1";

  const reavaliarIconesAlcadaAgora = () => {
    const baseAtual = estadoFluxo.ultimoResultado || {};
    const etapasAtuais = Array.from(tbody.querySelectorAll("tr")).map((row) => {
      const chave = row.dataset.etapa || "";
      const q = Math.max(parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value), 0);
      const p = Math.max(
        parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value),
        0
      );
      const t = Math.max(
        parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value),
        0
      );
      const dt = normalizarDataBr(row.querySelector("input.input-data-fluxo")?.value || "");
      return { chave, qtd_parcelas: q, valor_parcela: p, valor_total: t, inicio_pagamento: dt };
    });

    const avaliadas = calcularCascataAlcadaFluxo(
      normalizarEtapasFluxo({ ...baseAtual, fluxo_etapas: etapasAtuais }),
      baseAtual,
      estadoFluxo.ultimoPayload || {}
    );

    avaliadas.forEach((et) => {
      const row = tbody.querySelector(`tr[data-etapa="${et.chave}"]`);
      if (!row || et.isFin) return;
      const inpMin = row.querySelector('input[data-campo="min_parcela"]');
      const inpLim = row.querySelector('input[data-campo="limite_alcada"]');
      const tdViol = row.querySelector("td.col-violacao");
      const temValorDigitado = et.valorParcela > 0 || et.valorTotal > 0;

      if (inpMin && document.activeElement !== inpMin) {
        inpMin.value = et.ativo && et.minParcela > 0 ? formatarMoedaFluxo(et.minParcela) : "";
        inpMin.classList.toggle("has-value", et.ativo && et.minParcela > 0);
      }
      if (inpLim && document.activeElement !== inpLim) {
        inpLim.value = et.ativo && et.limiteValor > 0 ? formatarMoedaFluxo(et.limiteValor) : "";
        inpLim.classList.toggle("has-value", et.ativo && et.limiteValor > 0);
      }
      if (tdViol) {
        tdViol.innerHTML = "";
        tdViol.appendChild(
          renderizarIconeStatusAlcada(et.violacao, et.ativo && temValorDigitado)
        );
      }
    });
  };

  const atualizarLinha = (alvo, dispararBackend = false) => {
    if (!(alvo instanceof HTMLInputElement)) return;
    const campo = alvo.dataset.campo;
    const etapa = alvo.dataset.etapa;
    if (!etapa) return;

    if (etapa === "financiamento") {
      if (campo === "total") {
        const texto = alvo.value.trim();
        estadoFluxo.financiamentoEscolhidoManual =
          texto === "" ? null : Math.max(parseValorFluxo(texto), 0);
        estadoFluxo.financiamentoEditadoPeloUsuario = texto !== "";
        atualizarLinhaFinanciamentoAutomatica();
        reavaliarIconesAlcadaAgora();
        recalcularRepasseLocalComTabela();
        if (dispararBackend) agendarCalculoFluxoReativo();
      }
      return;
    }

    if (campo !== "qtd" && campo !== "parcela" && campo !== "total") return;
    const tr = alvo.closest("tr");
    if (!tr) return;

    const inputQtd = tr.querySelector('input[data-campo="qtd"]');
    const inputParcela = tr.querySelector('input[data-campo="parcela"]');
    const inputTotal = tr.querySelector('input[data-campo="total"]');
    if (!inputQtd || !inputParcela || !inputTotal) return;

    if (campo === "qtd") {
      const limpo = alvo.value.replace(/\D/g, "");
      if (limpo === "") {
        delete estadoFluxo.qtdManuaisPorEtapa[etapa];
      } else {
        estadoFluxo.qtdManuaisPorEtapa[etapa] = Math.max(parseInt(limpo, 10) || 0, 0);
      }
      atualizarDatasCascataNaTabela(tbody);
    } else if (campo === "parcela") {
      const valParcela = Math.max(parseValorFluxo(alvo.value), 0);
      if (alvo.value.trim() === "") {
        delete estadoFluxo.parcelasManuaisPorEtapa[etapa];
      } else {
        estadoFluxo.parcelasManuaisPorEtapa[etapa] = valParcela;
      }
      delete estadoFluxo.totaisManuaisPorEtapa[etapa];
    } else if (campo === "total") {
      const valTotal = Math.max(parseValorFluxo(alvo.value), 0);
      if (alvo.value.trim() === "") {
        delete estadoFluxo.totaisManuaisPorEtapa[etapa];
      } else {
        estadoFluxo.totaisManuaisPorEtapa[etapa] = valTotal;
      }
    }

    const qtd = Math.max(parseValorFluxo(inputQtd.value), 0);
    const parcela = Math.max(parseValorFluxo(inputParcela.value), 0);
    const totalAtual = Math.max(parseValorFluxo(inputTotal.value), 0);
    const total =
      campo === "total"
        ? totalAtual
        : qtd > 0 && parcela > 0
        ? qtd * parcela
        : etapa === "ato" && parcela > 0
        ? parcela
        : 0;

    if (campo !== "total" && document.activeElement !== inputTotal) {
      inputTotal.value = total > 0 ? formatarMoedaFluxo(total) : "";
      inputTotal.classList.toggle("has-value", total > 0);
    }

    if (etapa.startsWith("entrada_")) {
      atualizarDatasCascataNaTabela(tbody);
    }

    reavaliarIconesAlcadaAgora();
    recalcularRepasseLocalComTabela();
    if (dispararBackend) {
      agendarCalculoFluxoReativo();
    }
  };

  tbody.addEventListener("input", (ev) => atualizarLinha(ev.target, false));
  tbody.addEventListener("change", (ev) => atualizarLinha(ev.target, true));
}

function renderizarTabelaFluxo(resultado = {}) {
  const tbody = document.getElementById("fluxo-linhas-corpo");
  if (!tbody) return;

  const limitesFin = resolverLimitesFinanciamentoFluxo(
    resultado,
    estadoFluxo.ultimoPayload || {}
  );
  const etapas = normalizarEtapasFluxo(resultado);
  tbody.innerHTML = "";

  etapas.forEach((etapa, idx) => {
    const tr = document.createElement("tr");
    tr.dataset.etapa = etapa.chave;
    tr.dataset.linhaIndex = String(idx);
    if (etapa.isFin) tr.classList.add("linha-financiamento");

    const tdEtapa = document.createElement("td");
    tdEtapa.textContent = etapa.label;

    const tdQtd = document.createElement("td");
    tdQtd.appendChild(
      criarInputNumericoFluxo(
        etapa.qtdParcelas,
        ["input-qtd-fluxo"],
        { campo: "qtd", etapa: etapa.chave },
        { inteiro: true, somenteLeitura: etapa.isFin }
      )
    );

    const tdInicio = document.createElement("td");
    const inputData = document.createElement("input");
    inputData.type = "text";
    inputData.inputMode = "numeric";
    inputData.placeholder = "dd/mm/aaaa";
    inputData.maxLength = 10;
    inputData.autocomplete = "off";
    inputData.className = "input-data-fluxo input-data-copiavel";
    inputData.dataset.campo = "inicio";
    inputData.dataset.etapa = etapa.chave;
    if (etapa.inicio) {
      inputData.value = etapa.inicio;
      inputData.classList.add("has-value");
    }
    aplicarMascaraDataCopiavel(inputData);
    tdInicio.appendChild(inputData);

    const tdParcela = document.createElement("td");
    tdParcela.className = "col-amount col-fluxo-parcela";
    tdParcela.appendChild(
      criarInputNumericoFluxo(
        etapa.valorParcela,
        [],
        { campo: "parcela", etapa: etapa.chave },
        { somenteLeitura: etapa.isFin, zeradoInicial: true }
      )
    );

    const tdTotal = document.createElement("td");
    tdTotal.className = "col-amount";
    tdTotal.appendChild(
      criarInputNumericoFluxo(
        etapa.valorTotal,
        [],
        { campo: "total", etapa: etapa.chave },
        { zeradoInicial: true }
      )
    );

    const tdAlcadaCampo = document.createElement("td");
    tdAlcadaCampo.className = "col-fin-fluxo";
    tdAlcadaCampo.style.minWidth = "205px";
    if (etapa.isFin) {
      tdAlcadaCampo.classList.add("is-active-fin");
      tdAlcadaCampo.appendChild(
        criarFaixaMinMaxDiscreta(limitesFin.min, limitesFin.max)
      );
    }

    const tdMinParcela = document.createElement("td");
    tdMinParcela.className = "col-amount col-fluxo-min-parcela";
    if (!etapa.isFin) {
      tdMinParcela.appendChild(
        criarInputNumericoFluxo(
          etapa.minParcela,
          [],
          { campo: "min_parcela", etapa: etapa.chave },
          { zeradoInicial: !etapa.ativo, somenteLeitura: true }
        )
      );
    }

    const tdLimite = document.createElement("td");
    tdLimite.className = "col-fin-fluxo";
    if (!etapa.isFin) {
      tdLimite.appendChild(
        criarInputNumericoFluxo(
          etapa.limiteValor,
          ["input-limite-fluxo"],
          { campo: "limite_alcada", etapa: etapa.chave },
          { zeradoInicial: !etapa.ativo, somenteLeitura: true }
        )
      );
    }

    const tdViolacao = document.createElement("td");
    tdViolacao.className = "col-violacao";
    const temValorDigitado = etapa.valorParcela > 0 || etapa.valorTotal > 0;
    tdViolacao.appendChild(
      renderizarIconeStatusAlcada(etapa.violacao, !etapa.isFin && etapa.ativo && temValorDigitado)
    );

    tr.append(
      tdEtapa,
      tdQtd,
      tdInicio,
      tdParcela,
      tdTotal,
      tdAlcadaCampo,
      tdMinParcela,
      tdLimite,
      tdViolacao
    );
    tbody.appendChild(tr);
  });

  vincularAtualizacaoDataFinanciamento(tbody);
  vincularCalculoAutomaticoTabelaFluxo(tbody);
}

function aplicarClasseSemanticaRepasse(el, valor) {
  if (!el) return;
  el.classList.remove("is-negativo", "is-positivo", "is-neutro");
  const num = Number(valor) || 0;
  if (num < 0) el.classList.add("is-negativo");
  else if (num > 0) el.classList.add("is-positivo");
  else el.classList.add("is-neutro");
}

function sincronizarEspacoAlertaRepasse(texto = "", estadoClasse = "is-neutro", ocultar = false) {
  const alertaEl = document.getElementById("alerta-valor-pretendido");
  if (!alertaEl) return;
  const msg = String(texto || "").trim();
  alertaEl.textContent = msg;
  alertaEl.classList.remove("is-negativo", "is-positivo", "is-neutro");
  alertaEl.classList.add(estadoClasse);
  alertaEl.hidden = Boolean(ocultar || !msg);
}

function obterValorPretendidoNegociado(resultado = {}) {
  const repasse = resultado.repasse || {};
  const valorBackend = parseValorFluxo(
    repasse.valor_pretendido ?? resultado.valor_pretendido
  );
  if (valorBackend > 0) return valorBackend;

  const valorImovel = obterValorImovelReferencia(resultado, estadoFluxo.ultimoPayload || {});
  const valorFinanciamento =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : Math.max(parseValorFluxo(estadoFluxo.ultimoPayload?.financiamento_valor), 0);

  if (valorImovel > 0) {
    return Math.max(valorImovel - valorFinanciamento, 0);
  }

  return 0;
}

function montarTextoAlertaValorPretendido(resultado = {}) {
  const repasse = resultado.repasse || {};
  const valorPretendido = obterValorPretendidoNegociado(resultado);
  const valorPropostaSemBonus = parseValorFluxo(repasse.valor_proposta_sem_bonus);

  if (valorPretendido <= 0 || valorPropostaSemBonus <= 0) {
    return { texto: "", classe: "is-neutro" };
  }

  const diferenca = valorPretendido - valorPropostaSemBonus;
  if (diferenca > 0.009) {
    return {
      texto: `Falta ${formatarMoedaFluxo(diferenca)} no Valor da Proposta p/ o Valor Pretendido.`,
      classe: "is-negativo",
    };
  }
  if (diferenca < -0.009) {
    const excesso = Math.abs(diferenca);
    return {
      texto: `Excedeu ${formatarMoedaFluxo(excesso)} no Valor da Proposta p/ o Valor Pretendido.`,
      classe: "is-positivo",
    };
  }
  return { texto: "", classe: "is-neutro" };
}

function fecharFluxoELimparPretendido() {
  if (estadoFluxo.debounceCalculoTimer) {
    clearTimeout(estadoFluxo.debounceCalculoTimer);
    estadoFluxo.debounceCalculoTimer = null;
  }
  estadoFluxo.ultimoResultado = null;
  estadoFluxo.ultimoPayload = null;
  estadoFluxo.ultimaAssinaturaEnvio = "";
  estadoFluxo.financiamentoEscolhidoManual = null;
  estadoFluxo.financiamentoEditadoPeloUsuario = false;
  estadoFluxo.financiamentoParcelaSimulada = null;
  estadoFluxo.datasManuaisPorEtapa = {};
  estadoFluxo.qtdManuaisPorEtapa = {};
  estadoFluxo.parcelasManuaisPorEtapa = {};
  estadoFluxo.totaisManuaisPorEtapa = {};
  estadoFluxo.ultimaDataBaseBr = "";
  estadoFluxo.parametrosReferencia = { ...PARAMETROS_REFERENCIA_FINANCIAMENTO };
  if (estadoFluxo.controllerAtivo) {
    estadoFluxo.controllerAtivo.abort();
    estadoFluxo.controllerAtivo = null;
  }
  renderizarFaixaAlcadaFinanciamento({}, {});
  renderizarTabelaFluxo({});
  renderizarRepasseEComparativo({});
  sincronizarEspacoAlertaRepasse("", "is-neutro", true);
}

function resolverTaxaPerdaSincronizada(resultado = {}) {
  const repasse = resultado.repasse || {};
  const vp = resultado.comparativo_vp || {};
  const semJuros = resultado.comparativo_sem_juros || {};

  if (vp.variacao_pct !== undefined && vp.variacao_pct !== null && vp.variacao_pct !== "") {
    const taxaVp = Number(vp.variacao_pct) || 0;
    if (taxaVp !== 0) return taxaVp;
  }
  if (
    semJuros.variacao_pct !== undefined &&
    semJuros.variacao_pct !== null &&
    semJuros.variacao_pct !== ""
  ) {
    const taxaSemJuros = Number(semJuros.variacao_pct) || 0;
    if (taxaSemJuros !== 0) return taxaSemJuros;
  }

  const base = obterValorPretendidoNegociado(resultado);
  const proposta = parseValorFluxo(
    repasse.valor_proposta_sem_bonus ?? repasse.valor_proposta_com_bonus
  );
  return base > 0 && proposta > 0 ? ((proposta - base) / base) * 100 : 0;
}

function renderizarRepasseEComparativo(resultado = {}) {
  const repasse = resultado.repasse || {};
  setTextoFluxo("repasse-com-bonus", formatarMoedaFluxo(repasse.valor_proposta_com_bonus));
  setTextoFluxo("repasse-bonus", formatarMoedaFluxo(repasse.valor_bonus));
  setTextoFluxo("repasse-sem-bonus", formatarMoedaFluxo(repasse.valor_proposta_sem_bonus));
  setTextoFluxo("repasse-pro-soluto", formatarMoedaFluxo(repasse.pro_soluto));
  setTextoFluxo("repasse-pro-soluto-pre", formatarMoedaFluxo(repasse.pro_soluto_pre_chaves));
  setTextoFluxo("repasse-pro-soluto-pos", formatarMoedaFluxo(repasse.pro_soluto_pos_chaves));

  const alerta = montarTextoAlertaValorPretendido(resultado);
  sincronizarEspacoAlertaRepasse(alerta.texto, alerta.classe, !alerta.texto);

  const vp = resultado.comparativo_vp || {};
  setTextoFluxo("vp-tabela", formatarMoedaFluxo(vp.vp_tabela ?? vp.tabela ?? 0));
  setTextoFluxo("vp-proposta", formatarMoedaFluxo(vp.vp_proposta ?? vp.proposta ?? 0));
  setTextoFluxo("vp-diferenca", formatarMoedaFluxo(vp.diferenca));
  setTextoFluxo("vp-variacao", formatarPercentualFluxo(vp.variacao_pct, 2, { comSinal: true }));

  aplicarClasseSemanticaRepasse(document.getElementById("vp-diferenca"), vp.diferenca);
  aplicarClasseSemanticaRepasse(document.getElementById("vp-variacao"), vp.variacao_pct);

  const semJuros = resultado.comparativo_sem_juros || {};
  setTextoFluxo("sem-juros-tabela", formatarMoedaFluxo(semJuros.tabela));
  setTextoFluxo("sem-juros-proposta", formatarMoedaFluxo(semJuros.proposta));
  setTextoFluxo("sem-juros-diferenca", formatarMoedaFluxo(semJuros.diferenca));
  setTextoFluxo(
    "sem-juros-variacao",
    formatarPercentualFluxo(semJuros.variacao_pct, 2, { comSinal: true })
  );

  aplicarClasseSemanticaRepasse(document.getElementById("sem-juros-diferenca"), semJuros.diferenca);
  aplicarClasseSemanticaRepasse(document.getElementById("sem-juros-variacao"), semJuros.variacao_pct);

  const badgeVp = document.getElementById("badge-variacao-vp");
  if (badgeVp) {
    const taxaSincronizada = resolverTaxaPerdaSincronizada(resultado);
    badgeVp.className = "badge-alerta";
    if (taxaSincronizada <= -10) {
      badgeVp.textContent = "Perda acima de 10%";
      badgeVp.classList.add("is-alerta");
    } else if (taxaSincronizada < 0) {
      badgeVp.textContent = `Perda de ${formatarPercentualFluxo(Math.abs(taxaSincronizada), 1)}`;
      badgeVp.classList.add("is-alerta");
    } else if (taxaSincronizada > 0) {
      badgeVp.textContent = `Ganho de ${formatarPercentualFluxo(taxaSincronizada, 1)}`;
      badgeVp.classList.add("is-positivo");
    } else {
      badgeVp.textContent = "Sem variação (0%)";
      badgeVp.classList.add("is-neutro");
    }
  }

  const participantes = repasse.participantes || {};
  PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
    const dadosPapel = participantes[papel] || {};
    const valorComissao = parseValorFluxo(dadosPapel.valor_comissao);
    const valorPremio = papel === "corretor" ? parseValorFluxo(dadosPapel.premiacao_valor) : 0;
    const totalReceber = valorComissao + valorPremio;

    setValorComissaoFluxo(papel, formatarMoedaFluxo(valorComissao));
    setPremiacaoComissaoFluxo(papel, formatarMoedaFluxo(valorPremio));
    setTextoFluxo(`com-tot-${papel}`, formatarMoedaFluxo(totalReceber));
  });
}

function coletarTaxasComissoes() {
  const taxas = {};
  PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
    const el = document.getElementById(`com-pct-${papel}`);
    taxas[papel] = parseValorFluxo(el ? el.value : 0);
  });
  const premioCorretor = parseValorFluxo(
    document.getElementById("prem-pct-corretor")?.value || 0
  );
  return { taxas, premioCorretor };
}

function obterBaseNegociadaReal() {
  const somaTabela = calcularSomaFluxoTabelaAtual(
    document.getElementById("fluxo-linhas-corpo")
  );
  const finAtivo =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : Math.max(parseValorFluxo(estadoFluxo.ultimoPayload?.financiamento_valor), 0);
  const subsidios = coletarSubsidiosPayload();
  const comp = coletarCamposComplementaresFluxo();
  const baseComFluxo =
    somaTabela + finAtivo + comp.fgts + subsidios.subsidio_total + comp.pro_soluto;
  if (baseComFluxo > 0) return baseComFluxo;

  const valorResultado = parseValorFluxo(
    estadoFluxo.ultimoResultado?.valor_negociado ??
      estadoFluxo.ultimoResultado?.repasse?.valor_base_repasse
  );
  if (valorResultado > 0) return valorResultado;

  const valorPayload = parseValorFluxo(estadoFluxo.ultimoPayload?.valor_negociado);
  if (valorPayload > 0) return valorPayload;

  return parseValorFluxo(document.getElementById("input-valor-imovel")?.value);
}

function recalcularComissoesEmTempoReal() {
  recalcularRepasseLocalComTabela();
}

// ============================================================================
// SEÇÃO 7: PAYLOAD HTTP, INTEGRAÇÃO /api/calcular-fluxo E EVENTOS
// ============================================================================

function coletarFluxoEtapasPayload() {
  const tbody = document.getElementById("fluxo-linhas-corpo");
  if (!tbody) return [];
  return Array.from(tbody.querySelectorAll("tr")).map((row) => {
    const chave = row.dataset.etapa || "";
    const qtd = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value),
      0
    );
    const inicioBr = normalizarDataBr(
      row.querySelector("input.input-data-fluxo")?.value || ""
    );
    const parcela = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value),
      0
    );
    const total = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value),
      0
    );
    const minParcela = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="min_parcela"]')?.value),
      0
    );
    const limiteAlcada = Math.max(
      parseValorFluxo(row.querySelector('input[data-campo="limite_alcada"]')?.value),
      0
    );
    return {
      chave,
      data_manual: Boolean(estadoFluxo.datasManuaisPorEtapa[chave]),
      qtd_manual: estadoFluxo.qtdManuaisPorEtapa[chave] !== undefined,
      qtd_parcelas: qtd,
      inicio_pagamento: dataBrParaIso(inicioBr) || inicioBr,
      valor_parcela: parcela,
      valor_total: total,
      min_parcela: minParcela,
      limite_alcada: limiteAlcada,
    };
  });
}

function montarPayloadFluxo(payloadBase = {}) {
  const form = document.getElementById("form-cadastro-imovel");
  const dadosForm = form ? Object.fromEntries(new FormData(form).entries()) : {};
  const comissoes = coletarTaxasComissoes();
  const subsidios = coletarSubsidiosPayload();
  const comp = coletarCamposComplementaresFluxo();
  const endEl = document.getElementById("input-empreendimento-endereco");
  const valorImovel = parseValorFluxo(payloadBase.valor_imovel ?? dadosForm.valor_imovel);
  const parcelaFinanciamento = obterParcelaFinanciamentoCadastro({}, payloadBase);
  const rendaMensal = obterRendaReferenciaFluxo({}, { ...dadosForm, ...payloadBase });

  const financiamentoValor =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : estadoFluxo.financiamentoEditadoPeloUsuario
      ? 0
      : parseValorFluxo(payloadBase.financiamento_valor ?? dadosForm.financiamento_valor);

  const params = obterParametrosReferenciaBanco({}, payloadBase);
  const fluxoEtapas = payloadBase.fluxo_etapas ?? coletarFluxoEtapasPayload();
  const limitesFin = resolverLimitesFinanciamentoFluxo(estadoFluxo.ultimoResultado || {}, {
    ...dadosForm,
    ...payloadBase,
    valor_imovel: valorImovel,
  });

  const somaFluxo = calcularSomaFluxoTabelaAtual(document.getElementById("fluxo-linhas-corpo"));
  const propostaTotal =
    somaFluxo > 0 || financiamentoValor > 0
      ? somaFluxo + financiamentoValor + comp.fgts + subsidios.subsidio_total
      : valorImovel;

  const vpAtual = estadoFluxo.ultimoResultado?.comparativo_vp || {};
  const vpTabela = parseValorFluxo(payloadBase.vp_tabela ?? vpAtual.vp_tabela ?? valorImovel);
  const vpProposta = parseValorFluxo(payloadBase.vp_proposta ?? vpAtual.vp_proposta ?? propostaTotal);

  return {
    ...dadosForm,
    ...payloadBase,
    ...subsidios,
    ...comp,
    cliente_cpf: String(payloadBase.cliente_cpf ?? dadosForm.cliente_cpf ?? "").trim(),
    cliente_nascimento: dataBrParaIso(
      payloadBase.cliente_nascimento ?? dadosForm.cliente_nascimento
    ),
    data_base: dataBrParaIso(payloadBase.data_base ?? dadosForm.data_base),
    empreendimento_nome: String(
      payloadBase.empreendimento_nome ?? dadosForm.empreendimento_nome ?? ""
    ).trim(),
    empreendimento_endereco: String(
      payloadBase.empreendimento_endereco ?? dadosForm.empreendimento_endereco ?? ""
    ).trim(),
    empreendimento_cidade_uf: String(
      payloadBase.empreendimento_cidade_uf ?? dadosForm.empreendimento_cidade_uf ?? "São Paulo / SP"
    ).trim(),
    empreendimento_regiao: String(
      payloadBase.empreendimento_regiao ?? dadosForm.empreendimento_regiao ?? ""
    ).trim(),
    empreendimento_bairro: String(
      payloadBase.empreendimento_bairro ?? dadosForm.empreendimento_bairro ?? ""
    ).trim(),
    empreendimento_lat: endEl?.dataset.lat || "",
    empreendimento_lng: endEl?.dataset.lng || "",
    renda_mensal: rendaMensal,
    valor_imovel: valorImovel,
    valor_negociado: propostaTotal,
    financiamento_valor: financiamentoValor,
    financiamento_min: limitesFin.min,
    financiamento_max: limitesFin.max,
    financiamento_parcela: parcelaFinanciamento,
    vp_tabela: vpTabela,
    vp_proposta: vpProposta,
    sistema_amortizacao: params.sistema,
    taxa_juros: params.taxaJurosAnual,
    prazo_meses: params.prazoMeses,
    prazo_obra_meses: Math.max(
      Number(payloadBase.prazo_obra_meses ?? dadosForm.prazo_obra_meses) || 0,
      0
    ),
    indice_correcao: String(
      payloadBase.indice_correcao ?? dadosForm.indice_correcao ?? "NENHUM"
    )
      .trim()
      .toUpperCase(),
    taxa_correcao_anual_pct: Math.max(
      parseValorFluxo(
        payloadBase.taxa_correcao_anual_pct ?? dadosForm.taxa_correcao_anual_pct
      ),
      0
    ),
    fluxo_etapas: fluxoEtapas,
    taxas_comissao_pct: comissoes.taxas,
    premiacao_corretor_pct: comissoes.premioCorretor,
    idioma: obterIdiomaAtivoFluxo(),
  };
}

async function calcularFluxoUnico(payloadBase = {}) {
  const payload = montarPayloadFluxo(payloadBase);
  const assinatura = JSON.stringify(payload);
  const agora = Date.now();

  if (
    assinatura === estadoFluxo.ultimaAssinaturaEnvio &&
    agora - estadoFluxo.timestampUltimoEnvio < 300
  ) {
    return estadoFluxo.ultimoResultado;
  }

  if (estadoFluxo.controllerAtivo) estadoFluxo.controllerAtivo.abort();

  const controller = new AbortController();
  estadoFluxo.controllerAtivo = controller;
  estadoFluxo.ultimaAssinaturaEnvio = assinatura;
  estadoFluxo.timestampUltimoEnvio = agora;
  estadoFluxo.ultimoPayload = payload;

  try {
    const resposta = await fetch("/api/calcular-fluxo", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Idioma": payload.idioma,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

    const dados = await resposta.json();
    estadoFluxo.ultimoResultado = dados;

    renderizarFaixaAlcadaFinanciamento(dados, payload);
    renderizarTabelaFluxo(dados);
    recalcularRepasseLocalComTabela();
    atualizarLinhaFinanciamentoAutomatica();

    document.dispatchEvent(
      new CustomEvent("imovel:calculoConcluido", { detail: estadoFluxo.ultimoResultado })
    );
    return estadoFluxo.ultimoResultado;
  } catch (err) {
    if (err && err.name === "AbortError") return null;
    renderizarFaixaAlcadaFinanciamento(estadoFluxo.ultimoResultado || {}, payload);
    renderizarTabelaFluxo(estadoFluxo.ultimoResultado || {});
    recalcularRepasseLocalComTabela();
    atualizarLinhaFinanciamentoAutomatica();
    return null;
  } finally {
    if (estadoFluxo.controllerAtivo === controller) {
      estadoFluxo.controllerAtivo = null;
    }
  }
}

function agendarCalculoFluxoReativo(payloadBase = {}) {
  if (estadoFluxo.debounceCalculoTimer) {
    clearTimeout(estadoFluxo.debounceCalculoTimer);
  }
  estadoFluxo.debounceCalculoTimer = setTimeout(() => {
    calcularFluxoUnico(payloadBase);
  }, 250);
}

window.ImovelFluxo = Object.freeze({
  fecharFluxo: fecharFluxoELimparPretendido,
  sincronizarAlerta: sincronizarEspacoAlertaRepasse,
  sincronizarSimulacao: sincronizarSimulacaoFinanciamento,
  calcularFluxo: calcularFluxoUnico,
});

// ============================================================================
// SEÇÃO 8: BOOTSTRAP E REGISTRO DE LISTENERS
// ============================================================================

document.addEventListener("DOMContentLoaded", () => {
  const BANDEIRAS_DDI_SVG = {
    "+55": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="14" rx="2" fill="#009b3a"/><polygon points="10,2 18,7 10,12 2,7" fill="#fedf00"/><circle cx="10" cy="7" r="3" fill="#002776"/></svg>',
    "+1": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="14" rx="2" fill="#b22234"/><rect y="2" width="20" height="2" fill="#fff"/><rect y="6" width="20" height="2" fill="#fff"/><rect y="10" width="20" height="2" fill="#fff"/><rect width="9" height="8" fill="#3c3b6e"/></svg>',
    "+351": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="8" height="14" rx="2" fill="#006600"/><rect x="8" width="12" height="14" rx="2" fill="#ff0000"/><circle cx="8" cy="7" r="2.5" fill="#ffcc00"/></svg>',
    "+54": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="14" rx="2" fill="#74acdf"/><rect y="4.5" width="20" height="5" fill="#fff"/><circle cx="10" cy="7" r="1.5" fill="#f6b40e"/></svg>',
    "+34": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="14" rx="2" fill="#aa151b"/><rect y="3.5" width="20" height="7" fill="#f1bf00"/></svg>',
    "+39": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="6.6" height="14" rx="2" fill="#009246"/><rect x="6.6" width="6.8" height="14" fill="#fff"/><rect x="13.4" width="6.6" height="14" rx="2" fill="#ce2b37"/></svg>',
    "+44": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="14" rx="2" fill="#012169"/><path d="M0,0 L20,14 M20,0 L0,14" stroke="#fff" stroke-width="2.5"/><path d="M10,0 V14 M0,7 H20" stroke="#fff" stroke-width="4"/><path d="M10,0 V14 M0,7 H20" stroke="#c8102e" stroke-width="2.4"/></svg>',
    "+49": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="4.6" rx="2" fill="#000"/><rect y="4.6" width="20" height="4.8" fill="#dd0000"/><rect y="9.4" width="20" height="4.6" rx="2" fill="#ffce00"/></svg>',
    "+33": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="6.6" height="14" rx="2" fill="#002395"/><rect x="6.6" width="6.8" height="14" fill="#fff"/><rect x="13.4" width="6.6" height="14" rx="2" fill="#ed2939"/></svg>',
    "+81": '<svg width="20" height="14" viewBox="0 0 20 14"><rect width="20" height="14" rx="2" fill="#fff"/><circle cx="10" cy="7" r="3.5" fill="#bc002d"/></svg>',
  };

  const selectDdi = document.getElementById("input-cliente-ddi");
  const flagBadge = document.getElementById("ddi-flag-badge");
  if (selectDdi && flagBadge) {
    const atualizarBandeiraDdi = () => {
      flagBadge.innerHTML =
        BANDEIRAS_DDI_SVG[selectDdi.value] ||
        '<span style="font-size:12px;">🌐</span>';
    };
    atualizarBandeiraDdi();
    selectDdi.addEventListener("change", atualizarBandeiraDdi);
  }

  document.querySelectorAll(".input-data-copiavel").forEach((input) => {
    aplicarMascaraDataCopiavel(input);
  });

  garantirSlotPremioCorretor();
  renderizarFaixaAlcadaFinanciamento({}, {});
  renderizarTabelaFluxo({});
  atualizarLinhaFinanciamentoAutomatica();
  sincronizarEspacoAlertaRepasse("", "is-neutro", true);

  const atualizarTabelaComBase = () => {
    atualizarLinhaFinanciamentoAutomatica();
    renderizarTabelaFluxo(estadoFluxo.ultimoResultado || {});
    recalcularRepasseLocalComTabela();
    agendarCalculoFluxoReativo();
  };

  const dispararCalculoImediato = () => {
    if (estadoFluxo.debounceCalculoTimer) {
      clearTimeout(estadoFluxo.debounceCalculoTimer);
      estadoFluxo.debounceCalculoTimer = null;
    }
    sincronizarSimulacaoFinanciamento();
    calcularFluxoUnico();
  };

  const inputFinanciamento = document.getElementById("input-financiamento");
  if (inputFinanciamento) {
    const syncFin = () => {
      const texto = inputFinanciamento.value.trim();
      estadoFluxo.financiamentoEscolhidoManual =
        texto === "" ? null : Math.max(parseValorFluxo(texto), 0);
      estadoFluxo.financiamentoEditadoPeloUsuario = texto !== "";
      atualizarTabelaComBase();
    };
    inputFinanciamento.addEventListener("input", syncFin);
    inputFinanciamento.addEventListener("change", syncFin);
  }

  const inputValorImovel = document.getElementById("input-valor-imovel");
  if (inputValorImovel) {
    inputValorImovel.addEventListener("input", atualizarTabelaComBase);
    inputValorImovel.addEventListener("change", dispararCalculoImediato);
  }

  const inputDataBase = document.getElementById("input-data-base");
  if (inputDataBase) {
    const syncDataBase = () => {
      const tbody = document.getElementById("fluxo-linhas-corpo");
      if (tbody) atualizarDatasCascataNaTabela(tbody);
      recalcularRepasseLocalComTabela();
    };
    inputDataBase.addEventListener("input", syncDataBase);
    inputDataBase.addEventListener("change", dispararCalculoImediato);
  }

  const inputPrazoObra =
    document.getElementById("input-prazo-obra") ||
    document.querySelector('[name="prazo_obra_meses"]');
  if (inputPrazoObra) {
    inputPrazoObra.addEventListener("input", atualizarTabelaComBase);
    inputPrazoObra.addEventListener("change", dispararCalculoImediato);
  }

  [
    "input-sistema",
    "input-indice",
    "input-taxa-correcao",
    "input-taxa-juros",
    "input-prazo",
    "input-cliente-renda",
    "input-renda",
    "input-fgts",
    "input-pro-soluto-pre",
    "input-pro-soluto-pos",
    "input-parcela-bonus",
    "input-aluguel-estimado",
    "input-tx-adm",
    "input-iptu",
    "input-condominio",
    "input-manutencao",
    "sub-valor-mcmv",
    "sub-valor-cp",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", atualizarTabelaComBase);
      el.addEventListener("change", dispararCalculoImediato);
    }
  });

  ["sub-toggle-mcmv", "sub-toggle-cp", "sub-faixa-cp"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("change", dispararCalculoImediato);
    }
  });

  PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
    const inputPct = document.getElementById(`com-pct-${papel}`);
    if (inputPct) {
      inputPct.addEventListener("input", recalcularComissoesEmTempoReal);
      inputPct.addEventListener("change", recalcularComissoesEmTempoReal);
    }
  });

  const inputPremio = document.getElementById("prem-pct-corretor");
  if (inputPremio) {
    inputPremio.addEventListener("input", recalcularComissoesEmTempoReal);
    inputPremio.addEventListener("change", recalcularComissoesEmTempoReal);
  }

  const form = document.getElementById("form-cadastro-imovel");
  if (form && !form.dataset.fluxoSubmitBound) {
    form.dataset.fluxoSubmitBound = "1";
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      dispararCalculoImediato();
    });

    form.addEventListener("reset", () => {
      setTimeout(() => {
        fecharFluxoELimparPretendido();
        if (selectDdi && flagBadge) {
          flagBadge.innerHTML = BANDEIRAS_DDI_SVG[selectDdi.value] || '<span style="font-size:12px;">🌐</span>';
        }
      }, 0);
    });
  }

  document.addEventListener("imovel:fluxoFechado", fecharFluxoELimparPretendido);
  document.addEventListener("imovel:idiomaAlterado", () => {
    if (estadoFluxo.ultimoResultado) {
      renderizarFaixaAlcadaFinanciamento(
        estadoFluxo.ultimoResultado,
        estadoFluxo.ultimoPayload || {}
      );
      renderizarTabelaFluxo(estadoFluxo.ultimoResultado);
      renderizarRepasseEComparativo(estadoFluxo.ultimoResultado);
      atualizarLinhaFinanciamentoAutomatica();
    } else {
      atualizarLinhaFinanciamentoAutomatica();
      const alerta = montarTextoAlertaValorPretendido({});
      sincronizarEspacoAlertaRepasse(alerta.texto, alerta.classe, !alerta.texto);
    }
  });
});









