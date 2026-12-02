// Métricas Prometheus (contrato del Rol C, AGENTS.md §10).
//
//   http_requests_total{service,method,route,status}
//   http_request_duration_seconds{service,route}   (histograma, para el p95)
//   lealtad_puntos_otorgados_total                 (counter)
import { Registry, collectDefaultMetrics, Counter, Histogram } from "prom-client";
import { SERVICIO } from "./log.js";

export const registry = new Registry();
collectDefaultMetrics({ register: registry });

export const peticiones = new Counter({
  name: "http_requests_total",
  help: "Peticiones HTTP atendidas",
  // "route" es SIEMPRE el patrón de la ruta (/puntos/:customerId), nunca la
  // URL real: cada cliente distinto crearía una serie nueva en Prometheus.
  labelNames: ["service", "method", "route", "status"],
  registers: [registry],
});

export const duracion = new Histogram({
  name: "http_request_duration_seconds",
  help: "Duración de las peticiones HTTP",
  labelNames: ["service", "method", "route", "status"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});

export const puntosOtorgados = new Counter({
  name: "lealtad_puntos_otorgados_total",
  help: "Puntos de lealtad otorgados",
  labelNames: ["service"],
  registers: [registry],
});

// Sin esto la serie no existe hasta el primer pedido y el panel de negocio
// arranca vacío en vez de en cero.
puntosOtorgados.inc({ service: SERVICIO }, 0);

export function observarPeticion({ method, route, status, segundos }) {
  const etiquetas = { service: SERVICIO, method, route, status: String(status) };
  peticiones.inc(etiquetas);
  duracion.observe(etiquetas, segundos);
}
