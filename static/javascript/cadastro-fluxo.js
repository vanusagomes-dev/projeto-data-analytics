/*
 * Projeto: Imóvel Analytics
 * Arquivo: static/javascript/cadastro-fluxo.js
 * Autor: vanusagomes-dev-full-stack
 *
 * Orquestra o fluxo financeiro da proposta: normalização e validação de etapas,
 * geração automática de vencimentos por régua de dias, sincronização de alçadas
 * e amortização, recálculo de repasse e valor pretendido, comparativos de VPL
 * e juros, distribuição de comissões e envio a /api/calcular-fluxo.
 */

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

const ETAPAS_ENTRADA_CHAVES = ["ato", "entrada_1", "entrada_2", "entrada_3"];
const ETAPAS_MENSAIS_MULTIPLICATIVAS = ["mensais_a", "mensais_b", "mensal_pos"];
const ETAPAS_ANUAIS_CHAVES = ["anual_1", "anual_2", "anual_3"];
const ETAPAS_ENTRADA_PRAZO_CHAVES = ["entrada_1", "entrada_2", "entrada_3"];

const REGRA_DIAS_PADRAO = {
  entradas: 5,
  financiamento: 25,
  anuais: 20,
  mensaisPos: 10,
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
  avisoNaoOficial:
    "Simulação preliminar sujeita a INCC contratual, aprovação bancária mediante documentação e contrato comercial com a construtora.",
};

/* Estado centralizado do módulo para preservar overrides manuais e requisições ativas. */
const estadoFluxo = {
  ultimoResultado: null,
  ultimoPayload: null,
  controllerAtivo: null,
  ultimaAssinaturaEnvio: "",
  timestampUltimoEnvio: 0,
  financiamentoEscolhidoManual: null,
  financiamentoEditadoPeloUsuario: false,
  financiamentoParcelaSimulada: null,
  datasManuaisPorEtapa: {},
  qtdManuaisPorEtapa: {},
  parcelasManuaisPorEtapa: {},
  totaisManuaisPorEtapa: {},
  ultimaDataBaseBr: "",
  parametrosReferencia: { ...PARAMETROS_REFERENCIA_FINANCIAMENTO },
};

/* Converte valores monetários ou numéricos em pt-BR/en-US para número finito. */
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

/* Normaliza datas ISO ou parciais para o padrão brasileiro DD/MM/AAAA. */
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

/* Valida e converte uma data DD/MM/AAAA em instância Date local. */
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

/* Constrói data válida no mês/ano informado respeitando o último dia do mês. */
function construirDataComDiaValido(ano, mesZeroBased, diaDesejado) {
  const ultimoDiaMes = new Date(ano, mesZeroBased + 1, 0).getDate();
  const diaSeguro = Math.min(Math.max(Number(diaDesejado) || 1, 1), ultimoDiaMes);
  return new Date(ano, mesZeroBased, diaSeguro);
}

/* Avança meses mantendo a régua de dia configurada (ex.: 5, 10, 20 ou 25). */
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

/* Aplica máscara e suporte a colagem de datas sem quebrar a digitação. */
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

/* Formata percentuais respeitando o locale ativo e sinal explícito quando solicitado. */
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

/* Renderiza o indicador SVG de conformidade ou violação de alçada por etapa. */
function criarSvgViolacao(temViolacao) {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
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
    document.getElementById("input-renda")?.value,
    document.querySelector('[name="cliente_renda"]')?.value
  );
}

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
  const prazoInformado =
    parseValorFluxo(
      payload.prazo_meses ??
        document.getElementById("input-prazo")?.value ??
        resultado.amortizacao?.prazo_meses
    ) || base.prazoMaximoMeses;
  const prazoMeses = Math.min(
    Math.max(Math.round(prazoInformado), 1),
    base.prazoMaximoMeses
  );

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

/* Estima a parcela inicial de referência em PRICE ou SAC quando não há simulação explícita. */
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
  if (principal <= 0) {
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
  const valorImovelRef = obterValorImovelReferencia(resultado, payload);
  const sistema = obterSistemaAmortizacaoAtivo();
  const quotaRef =
    sistema === "SAC"
      ? estadoFluxo.parametrosReferencia.quotaSacReferenciaPct
      : estadoFluxo.parametrosReferencia.quotaPadraoPct;

  const maxBackend = primeiroValorPositivo(
    alcadaFin.limite_alcada,
    alcadaFin.limite_maximo,
    alcadaFin.maximo,
    amortizacao.financiamento_max,
    alcada.financiamento_max,
    payload.financiamento_max
  );
  const max = maxBackend > 0 ? maxBackend : valorImovelRef * (quotaRef / 100);

  const minBackend = primeiroValorPositivo(
    alcadaFin.limite_minimo,
    alcadaFin.minimo,
    amortizacao.financiamento_min,
    alcada.financiamento_min,
    payload.financiamento_min
  );
  const min = minBackend > 0 ? minBackend : max > 0 ? max * 0.5 : 0;

  const valorEscolhido =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : 0;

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
    val.textContent = formatarMoedaFluxo(valor);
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
  setTextoFluxo("alcada-fin-min", formatarMoedaFluxo(limites.min));
  setTextoFluxo("alcada-fin-max", formatarMoedaFluxo(limites.max));
  sincronizarAvisoContratoFluxo();

  const badge = document.getElementById("financiamento-status-violacao");
  if (!badge) return;
  badge.className = "badge-alerta is-neutro";
  badge.textContent = limites.valor > 0 ? "1 financiamento (ref.)" : "Aguardando valor";
}

/* Cria inputs numéricos com máscara monetária ou inteira e foco editável. */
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
    input.value = atual > 0 ? String(atual) : "";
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

/* Gera as datas automáticas seguindo a régua de dias por etapa e o prazo de obra informado. */
function calcularDatasAutomaticasPorEtapa(etapas = []) {
  const dataBase = sincronizarDataBaseOverride();
  const mapaDatas = {};
  if (!dataBase) return mapaDatas;

  mapaDatas.ato = formatarDateParaBr(dataBase);

  const entrada1 = adicionarMesesComRegua(dataBase, 1, REGRA_DIAS_PADRAO.entradas);
  const entrada2 = adicionarMesesComRegua(dataBase, 2, REGRA_DIAS_PADRAO.entradas);
  const entrada3 = adicionarMesesComRegua(dataBase, 3, REGRA_DIAS_PADRAO.entradas);
  mapaDatas.entrada_1 = formatarDateParaBr(entrada1);
  mapaDatas.entrada_2 = formatarDateParaBr(entrada2);
  mapaDatas.entrada_3 = formatarDateParaBr(entrada3);

  let maiorEntrada = entrada1;
  [entrada2, entrada3].forEach((dt) => {
    const etapaRef = etapas.find((e) =>
      (dt === entrada2 && e.chave === "entrada_2") ||
      (dt === entrada3 && e.chave === "entrada_3")
    );
    if (etapaRef && (etapaRef.valorTotal > 0 || etapaRef.valorParcela > 0 || etapaRef.qtdParcelas > 0)) {
      maiorEntrada = dt;
    }
  });

  const deslocamentoFin = maiorEntrada.getDate() >= REGRA_DIAS_PADRAO.financiamento ? 1 : 1;
  const dataFin = adicionarMesesComRegua(maiorEntrada, deslocamentoFin, REGRA_DIAS_PADRAO.financiamento);
  mapaDatas.financiamento = formatarDateParaBr(dataFin);

  const anoInicialAnual =
    dataBase.getMonth() === 11 && dataBase.getDate() > REGRA_DIAS_PADRAO.anuais
      ? dataBase.getFullYear() + 1
      : dataBase.getFullYear();

  const anual1 = construirDataComDiaValido(anoInicialAnual, 11, REGRA_DIAS_PADRAO.anuais);
  const anual2 = construirDataComDiaValido(anoInicialAnual + 1, 11, REGRA_DIAS_PADRAO.anuais);
  const anual3 = construirDataComDiaValido(anoInicialAnual + 2, 11, REGRA_DIAS_PADRAO.anuais);
  mapaDatas.anual_1 = formatarDateParaBr(anual1);
  mapaDatas.anual_2 = formatarDateParaBr(anual2);
  mapaDatas.anual_3 = formatarDateParaBr(anual3);

  /* Encadeia mensais_a na régua das entradas e mensais_b após o término efetivo de mensais_a. */
  mapaDatas.mensais_a = mapaDatas.entrada_1;
  const etapaMensaisA = etapas.find((e) => e.chave === "mensais_a");
  const qtdMensaisA = Math.max(
    Number(
      estadoFluxo.qtdManuaisPorEtapa.mensais_a ??
        etapaMensaisA?.qtdParcelas ??
        0
    ) || 0,
    0
  );
  const dataBaseMensaisA =
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.mensais_a) ||
    parseDataBrParaDate(mapaDatas.mensais_a) ||
    entrada1;
  const diaReguaMensaisB =
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.mensais_b)?.getDate() ||
    REGRA_DIAS_PADRAO.entradas;
  const dataMensaisB =
    qtdMensaisA > 0
      ? adicionarMesesComRegua(dataBaseMensaisA, qtdMensaisA, diaReguaMensaisB)
      : adicionarMesesComRegua(dataFin, 1, REGRA_DIAS_PADRAO.entradas);
  mapaDatas.mensais_b = formatarDateParaBr(dataMensaisB);

  /* Ancora mensal_pos sempre após o maior marco entre prazo de obra, séries mensais e anuais. */
  const prazoObraMeses = Math.max(
    Number(
      estadoFluxo.ultimoPayload?.prazo_obra_meses ??
        estadoFluxo.ultimoResultado?.prazo_obra_meses ??
        document.getElementById("input-prazo-obra")?.value ??
        document.querySelector('[name="prazo_obra_meses"]')?.value ??
        0
    ) || 0,
    0
  );
  const qtdMensaisB = Math.max(
    Number(
      estadoFluxo.qtdManuaisPorEtapa.mensais_b ??
        etapas.find((e) => e.chave === "mensais_b")?.qtdParcelas ??
        0
    ) || 0,
    0
  );
  const dataFimMensaisA =
    qtdMensaisA > 0
      ? adicionarMesesComRegua(dataBaseMensaisA, qtdMensaisA, diaReguaMensaisB)
      : dataFin;
  const dataBaseMensaisB =
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.mensais_b) || dataMensaisB;
  const dataFimMensaisB =
    qtdMensaisB > 0
      ? adicionarMesesComRegua(dataBaseMensaisB, qtdMensaisB, diaReguaMensaisB)
      : dataFimMensaisA;
  const dataFimObra =
    prazoObraMeses > 0
      ? adicionarMesesComRegua(dataBase, prazoObraMeses, REGRA_DIAS_PADRAO.mensaisPos)
      : dataFin;

  const ultimaAnual = [
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.anual_1) || anual1,
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.anual_2) || anual2,
    parseDataBrParaDate(estadoFluxo.datasManuaisPorEtapa.anual_3) || anual3,
  ].reduce((maior, atual) => (atual.getTime() > maior.getTime() ? atual : maior), anual3);

  const marcoPosChaves = [
    dataFin,
    dataFimObra,
    dataFimMensaisA,
    dataFimMensaisB,
    ultimaAnual,
  ].reduce((maior, atual) => (atual.getTime() > maior.getTime() ? atual : maior), dataFin);

  mapaDatas.mensal_pos = formatarDateParaBr(
    adicionarMesesComRegua(marcoPosChaves, 1, REGRA_DIAS_PADRAO.mensaisPos)
  );

  return mapaDatas;
}

/* Calcula a data do financiamento preservando qualquer edição manual feita pelo usuário. */
function calcularDataAutomaticaFinanciamento(etapasNormalizadas = []) {
  if (estadoFluxo.datasManuaisPorEtapa.financiamento) {
    return estadoFluxo.datasManuaisPorEtapa.financiamento;
  }
  const mapaDatas = calcularDatasAutomaticasPorEtapa(etapasNormalizadas);
  return mapaDatas.financiamento || "";
}

/* Atualiza metadados, data e parcela do financiamento sem sobrescrever o total manual. */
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
      estimativa.parcelaEstimada > 0
        ? formatarMoedaFluxo(estimativa.parcelaEstimada)
        : "";
    inputParcela.classList.toggle("has-value", estimativa.parcelaEstimada > 0);
  }

  if (
    inputTotal &&
    document.activeElement !== inputTotal &&
    !estadoFluxo.financiamentoEditadoPeloUsuario
  ) {
    inputTotal.value = "";
    inputTotal.classList.remove("has-value");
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

  estadoFluxo.financiamentoParcelaSimulada = parcela > 0 ? parcela : null;

  atualizarLinhaFinanciamentoAutomatica();
  recalcularRepasseLocalComTabela();
}

/* Consolida o total de cada etapa, multiplicando quantidade e parcela nas séries mensais. */
function calcularTotalLinhaFluxo(chave, qtd, parcela, totalBackend = 0) {
  if (chave === "financiamento") {
    return totalBackend > 0 ? totalBackend : 0;
  }
  if (ETAPAS_MENSAIS_MULTIPLICATIVAS.includes(chave)) {
    return qtd > 0 && parcela > 0 ? qtd * parcela : totalBackend;
  }
  if (totalBackend > 0) return totalBackend;
  return parcela;
}

/* Calcula piso de parcela e limite de alçada em cascata para todas as etapas do fluxo. */
function calcularCascataAlcadaFluxo(etapas, resultado = {}, payload = {}) {
  const valorImovel = obterValorImovelReferencia(resultado, payload);
  const valorFinanciamento =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : Math.max(parseValorFluxo(payload.financiamento_valor), 0);
  const rendaMensal = obterRendaReferenciaFluxo(resultado, payload);

  const saldoConstrutora = Math.max(valorImovel - valorFinanciamento, 0);
  const baseReferencia = saldoConstrutora > 0 ? saldoConstrutora : valorImovel;
  const somaTotalEtapas = etapas.reduce((acc, etapa) => {
    if (etapa.isFin) return acc;
    return acc + Math.max(parseValorFluxo(etapa.valorTotal), 0);
  }, 0);
  const excedeBaseReferencia = baseReferencia > 0 && somaTotalEtapas > baseReferencia + 0.01;
  const temBaseAtiva =
    (valorImovel > 0 && baseReferencia > 0) ||
    etapas.some((e) => !e.isFin && (e.qtdParcelas > 0 || e.valorParcela > 0 || e.valorTotal > 0));

  if (!temBaseAtiva) {
    return etapas.map((etapa) => ({
      ...etapa,
      ativo: false,
      minParcela: 0,
      limiteValor: 0,
      violacao: false,
    }));
  }

  const somaDemaisEtapas = etapas.reduce((acc, etapa) => {
    if (etapa.isFin || etapa.chave === "ato") return acc;
    return acc + Math.max(parseValorFluxo(etapa.valorTotal), 0);
  }, 0);
  const restanteParaAto = Math.max(baseReferencia - somaDemaisEtapas, 0);

  return etapas.map((etapa) => {
    if (etapa.isFin) {
      return { ...etapa, ativo: false, minParcela: 0, limiteValor: 0, violacao: false };
    }

    let minParcela = 0;
    let limiteValor = 0;
    const qtd = Math.max(Number(etapa.qtdParcelas) || 0, 0);
    const parcelaAtual = Math.max(parseValorFluxo(etapa.valorParcela), 0);
    const totalAtual = Math.max(parseValorFluxo(etapa.valorTotal), 0);
    const baseDiluida =
      qtd > 0 ? Math.max(baseReferencia - totalAtual + parcelaAtual, 0) / qtd : baseReferencia;

    if (etapa.chave === "ato") {
      minParcela = 1000;
      limiteValor = restanteParaAto;
    } else if (ETAPAS_ANUAIS_CHAVES.includes(etapa.chave)) {
      const pisoAnual = rendaMensal > 0 ? rendaMensal * 0.28 : Math.min(baseDiluida * 0.5, 5000);
      const tetoAnual = rendaMensal > 0 ? rendaMensal * 0.3 : baseReferencia;
      minParcela = pisoAnual;
      limiteValor = Math.min(tetoAnual, baseReferencia);
    } else if (etapa.chave === "mensal_pos") {
      /* Garante mínimo e máximo da mensal_pos mesmo sem qtd/renda preenchida ainda. */
      const qtdEfetiva = qtd > 0 ? qtd : 1;
      const parcelaFin = obterParcelaFinanciamentoCadastro(resultado, payload);
      const margemMensalLivre =
        rendaMensal > 0
          ? Math.max(rendaMensal * 0.3 - parcelaFin, 0)
          : baseReferencia > 0
          ? baseReferencia
          : 1000;
      const maxTotalPos =
        baseReferencia > 0
          ? Math.min(Math.max(margemMensalLivre * qtdEfetiva, baseReferencia * 0.1), baseReferencia)
          : Math.max(margemMensalLivre * qtdEfetiva, 1000);
      const minTotalPos = Math.min(
        Math.max(Math.min(margemMensalLivre * 0.2, 500) * qtdEfetiva, 100),
        maxTotalPos
      );
      minParcela = Math.max(minTotalPos, 0);
      limiteValor = Math.max(maxTotalPos, minParcela);
    } else if (etapa.chave === "mensais_b") {
      const tetoRenda = rendaMensal > 0 ? rendaMensal * 0.27 : baseReferencia;
      const pisoRenda = rendaMensal > 0 ? rendaMensal * 0.25 : Math.max(baseDiluida * 0.5, 800);
      minParcela = Math.min(pisoRenda, Math.max(baseDiluida * 0.5, 800));
      limiteValor = Math.min(tetoRenda, baseReferencia);
    } else if (
      etapa.chave === "mensais_a" ||
      ETAPAS_ENTRADA_PRAZO_CHAVES.includes(etapa.chave)
    ) {
      const tetoRenda = rendaMensal > 0 ? rendaMensal * 0.3 : baseReferencia;
      const pisoRenda = rendaMensal > 0 ? rendaMensal * 0.28 : Math.max(baseDiluida * 0.5, 800);
      minParcela = Math.min(pisoRenda, Math.max(baseDiluida * 0.5, 800));
      limiteValor = Math.min(tetoRenda, baseReferencia);
    }

    const temRegraAtiva = minParcela > 0 || limiteValor > 0;
    const violacaoParcela =
      etapa.chave === "mensal_pos"
        ? qtd > 0 &&
          totalAtual > 0 &&
          ((minParcela > 0 && totalAtual < minParcela - 0.01) ||
            (limiteValor > 0 && totalAtual > limiteValor + 0.01))
        : temRegraAtiva &&
          parcelaAtual > 0 &&
          ((etapa.chave !== "ato" && minParcela > 0 && parcelaAtual < minParcela) ||
            (limiteValor > 0 && parcelaAtual > limiteValor));
    const violacaoTotal =
      excedeBaseReferencia &&
      totalAtual > 0 &&
      (etapa.chave === "ato"
        ? totalAtual > restanteParaAto + 0.01
        : totalAtual > baseReferencia + 0.01);

    return {
      ...etapa,
      ativo: true,
      minParcela,
      limiteValor,
      violacao: Boolean(violacaoParcela || violacaoTotal),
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

  const baseEtapas = ETAPAS_FLUXO_PADRAO.map((base) => {
    const raw = encontrarItemBackend(mapa, base);
    const isFin = base.chave === "financiamento";

    const qtdManual = estadoFluxo.qtdManuaisPorEtapa[base.chave];
    const qtdParcelas = isFin
      ? 1
      : qtdManual !== undefined
      ? qtdManual
      : Number(raw.qtd_parcelas ?? raw.quantidade ?? 0) || 0;

    const parcelaManual = estadoFluxo.parcelasManuaisPorEtapa[base.chave];
    const valorParcela = isFin
      ? estimativaFin.parcelaEstimada
      : parcelaManual !== undefined
      ? parcelaManual
      : parseValorFluxo(raw.valor_parcela ?? raw.parcela);

    const totalManual = estadoFluxo.totaisManuaisPorEtapa[base.chave];
    const totalBackend = isFin
      ? valorEscolhido
      : totalManual !== undefined
      ? totalManual
      : parseValorFluxo(raw.valor_total ?? raw.total);

    const valorTotal = isFin
      ? valorEscolhido
      : calcularTotalLinhaFluxo(base.chave, qtdParcelas, valorParcela, totalBackend);

    return {
      chave: base.chave,
      label: base.label,
      qtdParcelas,
      inicioBrBackend: normalizarDataBr(raw.inicio_pagamento || raw.inicio || ""),
      valorParcela,
      valorTotal,
      minParcela: 0,
      limiteValor: 0,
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

    if (etapa !== "financiamento") {
      atualizarLinhaFinanciamentoAutomatica();
    }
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
    const parcela = Math.max(parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value), 0);
    const totalInput = Math.max(parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value), 0);
    const totalCalculado = calcularTotalLinhaFluxo(chave, qtd, parcela, totalInput);
    soma += totalCalculado;
  });
  return soma;
}

function recalcularRepasseLocalComTabela() {
  const tbody = document.getElementById("fluxo-linhas-corpo");
  if (!tbody) return;
  const somaFluxo = calcularSomaFluxoTabelaAtual(tbody);
  const repasseAtual = estadoFluxo.ultimoResultado?.repasse || {};
  const bonus = parseValorFluxo(repasseAtual.valor_bonus);

  estadoFluxo.ultimoResultado = {
    ...(estadoFluxo.ultimoResultado || {}),
    repasse: {
      ...repasseAtual,
      valor_proposta_sem_bonus: somaFluxo,
      valor_proposta_com_bonus: somaFluxo + bonus,
    },
  };
  renderizarRepasseEComparativo(estadoFluxo.ultimoResultado);
}

/* Recalcula totais e repasse em tempo real e reaplica a cascata de alçadas ao confirmar. */
function vincularCalculoAutomaticoTabelaFluxo(tbody) {
  if (!tbody || tbody.dataset.calcTotalBound === "1") return;
  tbody.dataset.calcTotalBound = "1";

  const atualizarLinha = (alvo, tipoEvento) => {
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
        recalcularRepasseLocalComTabela();
        if (tipoEvento === "change") {
          renderizarTabelaFluxo(estadoFluxo.ultimoResultado || {});
        }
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
    const total = calcularTotalLinhaFluxo(etapa, qtd, parcela, campo === "total" ? totalAtual : 0);

    if (campo !== "total" && document.activeElement !== inputTotal) {
      inputTotal.value = total > 0 ? formatarMoedaFluxo(total) : "";
      inputTotal.classList.toggle("has-value", total > 0);
    }

    recalcularRepasseLocalComTabela();

    if (tipoEvento === "change" || (etapa === "mensais_a" && campo === "qtd")) {
      const baseAtual = estadoFluxo.ultimoResultado || {};
      const etapasAtuais = Array.from(tbody.querySelectorAll("tr")).map((row) => {
        const chave = row.dataset.etapa || "";
        const q = Math.max(parseValorFluxo(row.querySelector('input[data-campo="qtd"]')?.value), 0);
        const p = Math.max(parseValorFluxo(row.querySelector('input[data-campo="parcela"]')?.value), 0);
        const t = Math.max(parseValorFluxo(row.querySelector('input[data-campo="total"]')?.value), 0);
        const dt = normalizarDataBr(row.querySelector("input.input-data-fluxo")?.value || "");
        return { chave, qtd_parcelas: q, valor_parcela: p, valor_total: t, inicio_pagamento: dt };
      });
      renderizarTabelaFluxo({ ...baseAtual, fluxo_etapas: etapasAtuais });
    }
  };

  tbody.addEventListener("input", (ev) => atualizarLinha(ev.target, "input"));
  tbody.addEventListener("change", (ev) => atualizarLinha(ev.target, "change"));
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
        { somenteLeitura: etapa.isFin, zeradoInicial: etapa.isFin }
      )
    );

    const tdTotal = document.createElement("td");
    tdTotal.className = "col-amount";
    tdTotal.appendChild(
      criarInputNumericoFluxo(
        etapa.valorTotal,
        [],
        { campo: "total", etapa: etapa.chave },
        { zeradoInicial: etapa.isFin }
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
          { zeradoInicial: !etapa.ativo }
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
          { zeradoInicial: !etapa.ativo }
        )
      );
    }

    const tdViolacao = document.createElement("td");
    tdViolacao.className = "col-violacao";
    tdViolacao.appendChild(criarSvgViolacao(etapa.violacao));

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
  const valorImovel = obterValorImovelReferencia(resultado, estadoFluxo.ultimoPayload || {});
  const valorFinanciamento =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : Math.max(parseValorFluxo(estadoFluxo.ultimoPayload?.financiamento_valor), 0);

  if (valorImovel > 0 && valorFinanciamento > 0) {
    return Math.max(valorImovel - valorFinanciamento, 0);
  }

  const valorBackend = parseValorFluxo(
    repasse.valor_pretendido ?? resultado.valor_pretendido
  );
  if (valorBackend > 0) return valorBackend;

  const valorPayload = parseValorFluxo(estadoFluxo.ultimoPayload?.valor_negociado);
  if (valorPayload > 0) return valorPayload;

  return valorImovel;
}

function montarTextoAlertaValorPretendido(resultado = {}) {
  const repasse = resultado.repasse || {};
  const valorPretendido = obterValorPretendidoNegociado(resultado);
  const valorPropostaSemBonus = parseValorFluxo(repasse.valor_proposta_sem_bonus);

  if (valorPretendido <= 0) return { texto: "", classe: "is-neutro" };
  if (valorPropostaSemBonus <= 0) {
    return {
      texto: `Valor Pretendido: ${formatarMoedaFluxo(valorPretendido)}`,
      classe: "is-neutro",
    };
  }

  const diferenca = valorPretendido - valorPropostaSemBonus;
  if (diferenca > 0) {
    const pctFaltante = (diferenca / valorPretendido) * 100;
    return {
      texto: `Falta ${formatarMoedaFluxo(diferenca)} (${formatarPercentualFluxo(pctFaltante)}) no Valor da Proposta p/ o Valor Pretendido.`,
      classe: "is-negativo",
    };
  }
  if (diferenca < 0) {
    const excesso = Math.abs(diferenca);
    const pctExcesso = (excesso / valorPretendido) * 100;
    return {
      texto: `Excede ${formatarMoedaFluxo(excesso)} (${formatarPercentualFluxo(pctExcesso)}) no Valor da Proposta em relação ao Valor Pretendido.`,
      classe: "is-positivo",
    };
  }
  return {
    texto: `Valor Pretendido: ${formatarMoedaFluxo(valorPretendido)}`,
    classe: "is-neutro",
  };
}

function fecharFluxoELimparPretendido() {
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

/* Consolida a taxa exibida no badge de perda a partir de VPL, Sem Juros ou base negociada. */
function resolverTaxaPerdaSincronizada(resultado = {}) {
  const repasse = resultado.repasse || {};
  const vp = resultado.comparativo_vp || {};
  const semJuros = resultado.comparativo_sem_juros || {};

  const base = obterValorPretendidoNegociado(resultado);
  const proposta = parseValorFluxo(
    repasse.valor_proposta_sem_bonus ?? repasse.valor_proposta_com_bonus
  );
  const variacaoRealProposta =
    base > 0 && proposta > 0 ? ((proposta - base) / base) * 100 : 0;

  if (vp.variacao_pct !== undefined && vp.variacao_pct !== null && vp.variacao_pct !== "") {
    const taxaVp = Number(vp.variacao_pct) || 0;
    if (taxaVp !== 0 || variacaoRealProposta === 0) return taxaVp;
  }
  if (
    semJuros.variacao_pct !== undefined &&
    semJuros.variacao_pct !== null &&
    semJuros.variacao_pct !== ""
  ) {
    const taxaSemJuros = Number(semJuros.variacao_pct) || 0;
    if (taxaSemJuros !== 0 || variacaoRealProposta === 0) return taxaSemJuros;
  }

  return variacaoRealProposta;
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
  setTextoFluxo("sem-juros-variacao", formatarPercentualFluxo(semJuros.variacao_pct, 2, { comSinal: true }));

  aplicarClasseSemanticaRepasse(document.getElementById("sem-juros-diferenca"), semJuros.diferenca);
  aplicarClasseSemanticaRepasse(document.getElementById("sem-juros-variacao"), semJuros.variacao_pct);

  const badgeVp = document.getElementById("badge-variacao-vp");
  if (badgeVp) {
    const taxaSincronizada = resolverTaxaPerdaSincronizada(resultado);
    badgeVp.textContent = `Perda: ${formatarPercentualFluxo(taxaSincronizada, 2, { comSinal: true })}`;
    badgeVp.className = "badge-alerta";
    if (taxaSincronizada < 0) badgeVp.classList.add("is-alerta");
    else if (taxaSincronizada > 0) badgeVp.classList.add("is-positivo");
    else badgeVp.classList.add("is-neutro");
  }

  const participantes = repasse.participantes || {};
  PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
    const dadosPapel = participantes[papel] || {};
    setValorComissaoFluxo(papel, formatarMoedaFluxo(dadosPapel.valor_comissao));
    setTextoFluxo(`com-tot-${papel}`, formatarMoedaFluxo(dadosPapel.total_receber));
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
  const valorResultado = parseValorFluxo(
    estadoFluxo.ultimoResultado?.valor_negociado ??
      estadoFluxo.ultimoResultado?.repasse?.valor_base_repasse
  );
  if (valorResultado > 0) return valorResultado;

  const valorPayload = parseValorFluxo(estadoFluxo.ultimoPayload?.valor_negociado);
  if (valorPayload > 0) return valorPayload;

  return parseValorFluxo(document.getElementById("input-valor-imovel")?.value);
}

/* Recalcula comissões e premiação do corretor sobre a base negociada ativa. */
function recalcularComissoesEmTempoReal() {
  const baseReal = obterBaseNegociadaReal();
  const { taxas, premioCorretor } = coletarTaxasComissoes();

  const participantes = {};
  let totalComissoes = 0;

  PAPEIS_COMISSAO_FLUXO.forEach((papel) => {
    const pct = Math.max(parseValorFluxo(taxas[papel]), 0);
    const valorComissao = baseReal > 0 ? baseReal * (pct / 100) : 0;
    const premio = papel === "corretor" && baseReal > 0 ? baseReal * (premioCorretor / 100) : 0;
    const totalReceber = valorComissao + premio;

    totalComissoes += valorComissao;
    participantes[papel] = {
      percentual_comissao: pct,
      valor_comissao: valorComissao,
      premiacao_valor: premio,
      total_receber: totalReceber,
    };

    setValorComissaoFluxo(papel, formatarMoedaFluxo(valorComissao));
    setTextoFluxo(`com-tot-${papel}`, formatarMoedaFluxo(totalReceber));
  });

  if (estadoFluxo.ultimoResultado) {
    estadoFluxo.ultimoResultado = {
      ...estadoFluxo.ultimoResultado,
      repasse: {
        ...(estadoFluxo.ultimoResultado.repasse || {}),
        valor_base_repasse: baseReal,
        participantes,
        premiacao_corretor_pct: premioCorretor,
        premiacao_corretor_valor: participantes.corretor?.premiacao_valor || 0,
        total_comissoes: totalComissoes,
      },
    };
  }
}

/* Serializa as linhas atuais da tabela para envio ao backend preservando overrides. */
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
  const endEl = document.getElementById("input-empreendimento-endereco");
  const valorImovel = parseValorFluxo(payloadBase.valor_imovel ?? dadosForm.valor_imovel);
  const parcelaFinanciamento = obterParcelaFinanciamentoCadastro({}, payloadBase);

  const financiamentoValor =
    estadoFluxo.financiamentoEscolhidoManual !== null
      ? Math.max(parseValorFluxo(estadoFluxo.financiamentoEscolhidoManual), 0)
      : estadoFluxo.financiamentoEditadoPeloUsuario
      ? 0
      : parseValorFluxo(payloadBase.financiamento_valor ?? dadosForm.financiamento_valor);

  const params = obterParametrosReferenciaBanco({}, payloadBase);
  const fluxoEtapas = payloadBase.fluxo_etapas ?? coletarFluxoEtapasPayload();

  return {
    ...dadosForm,
    ...payloadBase,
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
    renda_mensal: parseValorFluxo(payloadBase.renda_mensal ?? dadosForm.cliente_renda),
    valor_imovel: valorImovel,
    valor_negociado: parseValorFluxo(
      payloadBase.valor_negociado ??
        estadoFluxo.ultimoResultado?.valor_negociado ??
        estadoFluxo.ultimoResultado?.repasse?.valor_base_repasse ??
        valorImovel
    ),
    financiamento_valor: financiamentoValor,
    financiamento_parcela: parcelaFinanciamento,
    sistema_amortizacao: params.sistema,
    taxa_juros: params.taxaJurosAnual,
    prazo_meses: params.prazoMeses,
    prazo_obra_meses: Math.max(
      Number(payloadBase.prazo_obra_meses ?? dadosForm.prazo_obra_meses) || 0,
      0
    ),
    fluxo_etapas: fluxoEtapas,
    taxas_comissao_pct: comissoes.taxas,
    premiacao_corretor_pct: comissoes.premioCorretor,
    idioma: obterIdiomaAtivoFluxo(),
  };
}

/* Envia o payload deduplicado para /api/calcular-fluxo e notifica o restante da SPA. */
async function calcularFluxoUnico(payloadBase = {}) {
  const payload = montarPayloadFluxo(payloadBase);
  const assinatura = JSON.stringify(payload);
  const agora = Date.now();

  if (
    assinatura === estadoFluxo.ultimaAssinaturaEnvio &&
    agora - estadoFluxo.timestampUltimoEnvio < 400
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
    renderizarRepasseEComparativo(dados);
    atualizarLinhaFinanciamentoAutomatica();

    document.dispatchEvent(
      new CustomEvent("imovel:calculoConcluido", { detail: dados })
    );
    return dados;
  } catch (err) {
    if (err && err.name === "AbortError") return null;
    renderizarFaixaAlcadaFinanciamento(estadoFluxo.ultimoResultado || {}, payload);
    renderizarTabelaFluxo(estadoFluxo.ultimoResultado || {});
    atualizarLinhaFinanciamentoAutomatica();
    return null;
  } finally {
    if (estadoFluxo.controllerAtivo === controller) {
      estadoFluxo.controllerAtivo = null;
    }
  }
}

window.ImovelFluxo = Object.freeze({
  fecharFluxo: fecharFluxoELimparPretendido,
  sincronizarAlerta: sincronizarEspacoAlertaRepasse,
  sincronizarSimulacao: sincronizarSimulacaoFinanciamento,
});

/* Inicializa máscaras, tabela base e listeners reativos do formulário e da SPA. */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".input-data-copiavel").forEach((input) => {
    aplicarMascaraDataCopiavel(input);
  });

  renderizarFaixaAlcadaFinanciamento({}, {});
  renderizarTabelaFluxo({});
  atualizarLinhaFinanciamentoAutomatica();
  sincronizarEspacoAlertaRepasse("", "is-neutro", true);

  const atualizarTabelaComBase = () => {
    atualizarLinhaFinanciamentoAutomatica();
    renderizarTabelaFluxo(estadoFluxo.ultimoResultado || {});
    recalcularRepasseLocalComTabela();
  };

  const inputValorImovel = document.getElementById("input-valor-imovel");
  if (inputValorImovel) {
    inputValorImovel.addEventListener("input", atualizarTabelaComBase);
    inputValorImovel.addEventListener("change", atualizarTabelaComBase);
  }

  const inputDataBase = document.getElementById("input-data-base");
  if (inputDataBase) {
    inputDataBase.addEventListener("input", atualizarLinhaFinanciamentoAutomatica);
    inputDataBase.addEventListener("change", atualizarLinhaFinanciamentoAutomatica);
  }

  const inputPrazoObra =
    document.getElementById("input-prazo-obra") ||
    document.querySelector('[name="prazo_obra_meses"]');
  if (inputPrazoObra) {
    inputPrazoObra.addEventListener("input", atualizarTabelaComBase);
    inputPrazoObra.addEventListener("change", atualizarTabelaComBase);
  }

  ["input-sistema", "input-taxa-juros", "input-prazo", "input-renda"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", atualizarTabelaComBase);
      el.addEventListener("change", atualizarTabelaComBase);
    }
  });

  const btnSimular =
    document.getElementById("btn-simular-financiamento") ||
    document.querySelector('[data-acao="simular-financiamento"]');
  if (btnSimular) {
    btnSimular.addEventListener("click", () => {
      sincronizarSimulacaoFinanciamento();
      calcularFluxoUnico();
    });
  }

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
      sincronizarSimulacaoFinanciamento();
      calcularFluxoUnico();
    });

    form.addEventListener("reset", () => {
      setTimeout(() => fecharFluxoELimparPretendido(), 0);
    });
  }

  document.addEventListener("imovel:fluxoFechado", fecharFluxoELimparPretendido);
  document.addEventListener("imovel:simularFinanciamento", (ev) => {
    sincronizarSimulacaoFinanciamento(ev.detail || {});
    calcularFluxoUnico(ev.detail || {});
  });
  document.addEventListener("imovel:cadastroAtualizado", (ev) => {
    const cadastro = ev.detail?.cadastro || {};
    sincronizarSimulacaoFinanciamento(cadastro);
    calcularFluxoUnico(cadastro);
  });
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


