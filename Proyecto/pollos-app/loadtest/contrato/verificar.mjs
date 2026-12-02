#!/usr/bin/env node
// Verificador del contrato de observabilidad (Rol C -> Rol A).
//
// Le pega a un servicio corriendo en local y revisa que exponga lo que
// necesitan los ServiceMonitors, las 6 alertas, los 3 dashboards y la
// correlación log -> traza (AGENTS.md §5, §6 y §10).
//
// Uso (Node 22, sin dependencias):
//   node loadtest/contrato/verificar.mjs <servicio> [--url URL] [--logs archivo.log]
//
//   <servicio>  frontend | svc-tienda | svc-cocina | svc-lealtad
//   --url       Por defecto, los puertos locales sugeridos:
//               frontend :8000, svc-tienda :9000, svc-cocina :3001, svc-lealtad :3002
//   --logs      Archivo con la salida (stdout) del servicio, para revisar
//               los logs JSON. Ej.: npm start 2>&1 | tee servicio.log
//
// Sale con código 1 si algún punto obligatorio falla (sirve en CI).

import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── Contrato por servicio ────────────────────────────────────────────────────
const SERVICIOS = {
  frontend: {
    url: "http://localhost:8000",
    health: "/api/health",
    ready: null,
    metrics: "/api/metrics",
    // El req/s y los 5xx del frontend vienen del Ingress controller, así que
    // aquí solo se exigen las métricas por defecto de Node (prom-client).
    http: false,
    negocio: [],
    trafico: null,
    serviciosLog: ["frontend"],
  },
  "svc-tienda": {
    url: "http://localhost:9000",
    health: "/health",
    ready: "/health?ready=1",
    metrics: "/metrics",
    http: true,
    negocio: [{ nombre: "restaurante_pedidos_total", tipo: "counter" }],
    trafico: (id) => `/store/products/prod_${id}`,
    serviciosLog: ["svc-tienda", "svc-tienda-worker"],
  },
  "svc-cocina": {
    url: "http://localhost:3001",
    health: "/health",
    ready: "/health?ready=1",
    metrics: "/metrics",
    http: true,
    negocio: [
      { nombre: "cocina_comandas_pendientes", tipo: "gauge" },
      { nombre: "cocina_tiempo_preparacion_seconds", tipo: "histogram" },
    ],
    trafico: (id) => `/comandas/${id}`,
    serviciosLog: ["svc-cocina"],
  },
  "svc-lealtad": {
    url: "http://localhost:3002",
    health: "/health",
    ready: "/health?ready=1",
    metrics: "/metrics",
    http: true,
    negocio: [{ nombre: "lealtad_puntos_otorgados_total", tipo: "counter" }],
    trafico: (id) => `/puntos/${id}`,
    serviciosLog: ["svc-lealtad"],
  },
};

// ── Argumentos ───────────────────────────────────────────────────────────────
function leerArgs(argv) {
  const args = { servicio: null, url: null, logs: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url") args.url = argv[++i];
    else if (a === "--logs") args.logs = argv[++i];
    else if (a === "-h" || a === "--help") args.ayuda = true;
    else if (!args.servicio) args.servicio = a;
  }
  return args;
}

const args = leerArgs(process.argv.slice(2));
if (args.ayuda || !args.servicio || !SERVICIOS[args.servicio]) {
  console.log(
    "Uso: node loadtest/contrato/verificar.mjs <servicio> [--url URL] [--logs archivo.log]\n" +
      `Servicios: ${Object.keys(SERVICIOS).join(", ")}`,
  );
  process.exit(args.ayuda ? 0 : 2);
}

const servicio = args.servicio;
const spec = SERVICIOS[servicio];
const base = (args.url || spec.url).replace(/\/+$/, "");

// ── Reporte ──────────────────────────────────────────────────────────────────
let fallas = 0;
let avisos = 0;
const ok = (msg) => console.log(`  ✅ ${msg}`);
const falla = (msg, pista) => {
  fallas++;
  console.log(`  ❌ ${msg}`);
  if (pista) console.log(`     ↳ ${pista}`);
};
const aviso = (msg, pista) => {
  avisos++;
  console.log(`  ⚠️  ${msg}`);
  if (pista) console.log(`     ↳ ${pista}`);
};
const seccion = (titulo) => console.log(`\n${titulo}`);

// ── HTTP ─────────────────────────────────────────────────────────────────────
async function pedir(ruta, timeoutMs = 5000) {
  const inicio = performance.now();
  try {
    const res = await fetch(base + ruta, { signal: AbortSignal.timeout(timeoutMs) });
    const cuerpo = await res.text();
    return { status: res.status, tipo: res.headers.get("content-type") || "", cuerpo, ms: performance.now() - inicio };
  } catch (e) {
    return { error: e.cause?.code || e.name || String(e), ms: performance.now() - inicio };
  }
}

// ── Parser mínimo del formato de exposición de Prometheus ───────────────────
function parsearMetricas(texto) {
  const tipos = new Map(); // familia -> tipo
  const muestras = []; // { nombre, etiquetas }
  for (const linea of texto.split("\n")) {
    const l = linea.trim();
    if (!l) continue;
    if (l.startsWith("# TYPE ")) {
      const [, , familia, tipo] = l.split(/\s+/);
      tipos.set(familia, tipo);
      continue;
    }
    if (l.startsWith("#")) continue;
    const m = l.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{(.*)\})?\s+\S+/);
    if (!m) continue;
    muestras.push({ nombre: m[1], etiquetas: parsearEtiquetas(m[3] || "") });
  }
  return { tipos, muestras };
}

function parsearEtiquetas(s) {
  const etiquetas = {};
  const re = /([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(s))) etiquetas[m[1]] = m[2].replace(/\\(.)/g, (_, c) => (c === "n" ? "\n" : c));
  return etiquetas;
}

// IDs concretos en la etiqueta route = explosión de cardinalidad.
const PATRON_ID = [
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, // UUID
  /\/\d+(\/|$)/, // /123
  /\/[A-Za-z]+_[0-9A-Z]{20,}/, // ids de Medusa: /prod_01J...
  /\/[0-9a-f]{16,}(\/|$)/i, // hashes largos
];

// ── 1. Salud ─────────────────────────────────────────────────────────────────
async function revisarSalud() {
  seccion(`1. Sondas (${base})`);
  const h = await pedir(spec.health, 3000);
  if (h.error) {
    falla(`GET ${spec.health} no responde (${h.error})`, `¿Está corriendo ${servicio} en ${base}? Usa --url si usa otro puerto.`);
    return false;
  }
  if (h.status === 200) ok(`GET ${spec.health} → 200 (${Math.round(h.ms)} ms)`);
  else falla(`GET ${spec.health} → ${h.status}, se esperaba 200`, "La liveness probe del Deployment reiniciaría el pod.");
  if (h.ms > 1000) aviso(`GET ${spec.health} tardó ${Math.round(h.ms)} ms`, "La liveness solo debe revisar el proceso, sin tocar BD ni Redis.");

  if (spec.ready) {
    const r = await pedir(spec.ready, 5000);
    if (r.error) falla(`GET ${spec.ready} no responde (${r.error})`);
    else if (r.status === 200) ok(`GET ${spec.ready} → 200`);
    else
      falla(
        `GET ${spec.ready} → ${r.status}, se esperaba 200`,
        servicio === "svc-tienda"
          ? "Debe responder 200 solo si conecta a PostgreSQL y Redis. ¿Están arriba (compose.dev.yaml)?"
          : "Debe responder 200 solo si conecta a PostgreSQL. ¿Está arriba (compose.dev.yaml)?",
      );
  }
  return true;
}

// ── 2. Métricas ──────────────────────────────────────────────────────────────
async function revisarMetricas() {
  seccion(`2. Métricas (${spec.metrics})`);

  // Tráfico con un ID concreto: si aparece tal cual en route, la etiqueta no
  // usa el patrón de la ruta.
  const id = randomUUID();
  if (spec.trafico) {
    const ruta = spec.trafico(id);
    for (let i = 0; i < 3; i++) await pedir(ruta, 3000);
    console.log(`  · Tráfico de prueba: 3 × GET ${ruta}`);
  }

  const m = await pedir(spec.metrics);
  if (m.error || m.status !== 200) {
    falla(`GET ${spec.metrics} → ${m.error || m.status}, se esperaba 200`, "Sin esto el ServiceMonitor marca el target DOWN y dispara MicroservicioCaido.");
    return;
  }
  ok(`GET ${spec.metrics} → 200`);
  if (!/text\/plain|openmetrics/.test(m.tipo)) aviso(`Content-Type "${m.tipo}"`, "prom-client usa register.contentType (text/plain; version=0.0.4).");

  const { tipos, muestras } = parsearMetricas(m.cuerpo);
  const de = (nombre) => muestras.filter((s) => s.nombre === nombre);

  // Métricas por defecto de Node.
  if (de("process_cpu_seconds_total").length || de("nodejs_heap_size_used_bytes").length) ok("Métricas por defecto de Node (collectDefaultMetrics)");
  else aviso("No se ven métricas por defecto de Node", "Llama a collectDefaultMetrics() de prom-client.");

  if (spec.http) revisarHttp(de, tipos, id);

  for (const n of spec.negocio) {
    const nombreMuestra = n.tipo === "histogram" ? `${n.nombre}_bucket` : n.nombre;
    const s = de(nombreMuestra);
    if (!s.length) {
      falla(`Falta la métrica de negocio ${n.nombre} (${n.tipo})`, "La usan el dashboard de Negocio y/o las alertas.");
      continue;
    }
    const tipo = tipos.get(n.nombre);
    if (tipo && tipo !== n.tipo) aviso(`${n.nombre} es ${tipo}, el contrato dice ${n.tipo}`);
    else ok(`${n.nombre} (${n.tipo})`);
  }
}

function revisarHttp(de, tipos, id) {
  const req = de("http_requests_total");
  if (!req.length) {
    falla("Falta http_requests_total", "La usan Errores5xxAltos y el dashboard de Aplicación. Debe tener al menos una muestra (haz una petición antes).");
  } else {
    ok(`http_requests_total (${req.length} series)`);
    const faltan = ["service", "method", "route", "status"].filter((e) => req.some((s) => !(e in s.etiquetas)));
    if (faltan.length) falla(`http_requests_total sin etiquetas: ${faltan.join(", ")}`, "Contrato: http_requests_total{service,method,route,status}.");
    else ok("Etiquetas service, method, route y status");

    const servicios = [...new Set(req.map((s) => s.etiquetas.service).filter(Boolean))];
    if (servicios.length && !servicios.every((s) => s === servicio))
      falla(`service="${servicios.join('", "')}", se esperaba "${servicio}"`, "Los dashboards filtran por service = nombre del Service de Kubernetes.");

    const malStatus = req.filter((s) => s.etiquetas.status && !/^\d{3}$/.test(s.etiquetas.status));
    if (malStatus.length) falla(`status con formato inválido: "${malStatus[0].etiquetas.status}"`, 'Debe ser el código HTTP de 3 dígitos ("200", "500"), no "2xx".');

    const rutas = [...new Set(req.map((s) => s.etiquetas.route).filter((r) => r !== undefined))];
    const conId = rutas.filter((r) => r.includes(id) || PATRON_ID.some((p) => p.test(r)));
    if (conId.length)
      falla(
        `route con IDs concretos: ${conId.slice(0, 3).join(", ")}`,
        'Usa el patrón de la ruta (p. ej. "/comandas/:orderId"), nunca la URL real: cada ID crea una serie nueva en Prometheus.',
      );
    else if (spec.trafico) ok(`route usa patrones (${rutas.length} rutas distintas)`);

    const sondas = rutas.filter((r) => /^\/(api\/)?(health|metrics)/.test(r));
    if (sondas.length)
      aviso(`Se cuentan las sondas en http_requests_total: ${sondas.join(", ")}`, "Recomendado excluirlas: diluyen el % de 5xx de la Demo 3.");
  }

  const hist = de("http_request_duration_seconds_bucket");
  if (!hist.length) falla("Falta el histograma http_request_duration_seconds", "Lo usa el panel de latencia p95.");
  else {
    const faltan = ["service", "route", "le"].filter((e) => hist.some((s) => !(e in s.etiquetas)));
    if (faltan.length) falla(`http_request_duration_seconds sin etiquetas: ${faltan.join(", ")}`);
    else ok("http_request_duration_seconds (histograma con service y route)");
    if (tipos.get("http_request_duration_seconds") === "summary") falla("http_request_duration_seconds es summary", "Debe ser histogram para histogram_quantile().");
  }
}

// ── 3. Logs ──────────────────────────────────────────────────────────────────
const NIVELES = new Set(["trace", "debug", "info", "warn", "warning", "error", "fatal", "10", "20", "30", "40", "50", "60"]);

function revisarLogs(archivo) {
  seccion(`3. Logs JSON (${archivo})`);
  let texto;
  try {
    texto = readFileSync(archivo, "utf8").replace(/^﻿/, "");
  } catch (e) {
    falla(`No se pudo leer ${archivo} (${e.code || e.message})`);
    return;
  }
  // PowerShell 5.1 escribe UTF-16 con "| Out-File" y ">".
  if (texto.includes("\u0000")) {
    falla("El archivo parece UTF-16", 'Genéralo desde Git Bash con "| tee archivo.log", o en PowerShell con "| Out-File -Encoding utf8".');
    return;
  }
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (!lineas.length) {
    falla("El archivo está vacío");
    return;
  }

  let json = 0;
  let conTrace = 0;
  const noJson = [];
  const sinCampos = new Map();
  const otrosServicios = new Set();
  const nivelesRaros = new Set();
  let traceInvalido = null;

  for (const l of lineas) {
    let o;
    try {
      o = JSON.parse(l);
    } catch {
      // Banners de npm ("> svc@1.0.0 start") no cuentan como logs del servicio.
      if (!/^\s*>/.test(l)) noJson.push(l);
      continue;
    }
    if (typeof o !== "object" || o === null) continue;
    json++;
    for (const c of ["level", "service", "msg"]) if (!(c in o)) sinCampos.set(c, (sinCampos.get(c) || 0) + 1);
    if (o.service && !spec.serviciosLog.includes(o.service)) otrosServicios.add(o.service);
    if (o.level !== undefined && !NIVELES.has(String(o.level).toLowerCase())) nivelesRaros.add(o.level);
    if (o.trace_id) {
      conTrace++;
      if (!/^[0-9a-f]{32}$/.test(o.trace_id) && !traceInvalido) traceInvalido = o.trace_id;
      if (!o.span_id) sinCampos.set("span_id", (sinCampos.get("span_id") || 0) + 1);
    }
  }

  if (!json) {
    falla("Ninguna línea es JSON", "Los logs deben ir a stdout en JSON (pino). Con pino-pretty activo no son JSON.");
    return;
  }
  ok(`${json} líneas JSON de ${lineas.length}`);
  if (noJson.length)
    aviso(`${noJson.length} líneas no son JSON (p. ej. "${noJson[0].slice(0, 70)}")`, "Loki las guarda, pero sin level ni trace_id.");

  for (const [campo, n] of sinCampos) {
    const pista =
      campo === "msg"
        ? 'winston usa "message"; el contrato pide "msg" (pino).'
        : campo === "service"
          ? "Agrega service en el logger base: pino({ base: { service: process.env.OTEL_SERVICE_NAME } })."
          : campo === "span_id"
            ? "trace_id y span_id van juntos."
            : undefined;
    falla(`${n} líneas sin "${campo}"`, pista);
  }
  if (otrosServicios.size) falla(`service inesperado: ${[...otrosServicios].join(", ")}`, `Se esperaba ${spec.serviciosLog.join(" o ")}.`);
  if (nivelesRaros.size) aviso(`Niveles no reconocidos: ${[...nivelesRaros].join(", ")}`, "Alloy normaliza trace/debug/info/warn/error/fatal y los números de pino.");

  if (!conTrace)
    falla(
      "Ninguna línea trae trace_id",
      "Haz al menos una petición con OTel activo (node --import ./otel.js) y vuelve a correr. Sin trace_id no hay salto log → traza en Grafana.",
    );
  else {
    ok(`${conTrace} líneas con trace_id`);
    if (traceInvalido) falla(`trace_id con formato inválido: "${traceInvalido}"`, "Debe ser el trace_id W3C: 32 caracteres hex en minúsculas.");
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────
console.log(`Contrato de observabilidad · ${servicio}`);
if (await revisarSalud()) await revisarMetricas();
if (args.logs) revisarLogs(args.logs);
else {
  seccion("3. Logs JSON");
  aviso("Sin revisar: pasa --logs <archivo> con la salida del servicio", "Ej.: npm start 2>&1 | tee servicio.log");
}

console.log(`\nResultado: ${fallas ? "❌" : "✅"} ${fallas} fallas, ${avisos} avisos`);
process.exit(fallas ? 1 : 0);
