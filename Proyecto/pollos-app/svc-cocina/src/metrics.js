// Métricas Prometheus (contrato del Rol C, AGENTS.md §10).
//
// Obligatorias para los dashboards y las alertas:
//   http_requests_total{service,method,route,status}
//   http_request_duration_seconds{service,route}   (histograma, para el p95)
//   cocina_comandas_pendientes                     (gauge)
//   cocina_tiempo_preparacion_seconds              (histograma)
import { Registry, collectDefaultMetrics, Counter, Histogram, Gauge } from "prom-client";
import { SERVICIO } from "./log.js";

export const registry = new Registry();
collectDefaultMetrics({ register: registry });

export const peticiones = new Counter({
  name: "http_requests_total",
  help: "Peticiones HTTP atendidas",
  // "route" es SIEMPRE el patrón de la ruta (/comandas/:orderId), nunca la URL
  // real: cada orderId distinto crearía una serie nueva en Prometheus.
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

export const tiempoPreparacion = new Histogram({
  name: "cocina_tiempo_preparacion_seconds",
  help: "Tiempo entre que la comanda pasa a preparando y queda lista",
  labelNames: ["service"],
  buckets: [10, 30, 60, 120, 300, 600, 1200],
  registers: [registry],
});

// prom-client no publica un histograma hasta su primera observación, y el
// panel de tiempos quedaría vacío hasta la primera comanda lista. zero() crea
// la serie en ceros desde que arranca el pod.
tiempoPreparacion.zero({ service: SERVICIO });

export const comandasPendientes = new Gauge({
  name: "cocina_comandas_pendientes",
  help: "Comandas que todavía no se entregan",
  labelNames: ["service"],
  registers: [registry],
});

// El gauge se lee de la BD, no de un contador en memoria: con 2 réplicas cada
// pod ve solo sus propias peticiones, y al reiniciarse perdería la cuenta.
// Caché de 15 s para no consultar la base en cada scrape (misma regla que
// restaurante_pedidos_total en svc-tienda).
const TTL_MS = 15_000;

export function registrarLectorDePendientes(pool) {
  let ultima = 0;
  let valor = 0;

  comandasPendientes.collect = async function () {
    const ahora = Date.now();
    if (ahora - ultima > TTL_MS) {
      try {
        const { rows } = await pool.query(
          "SELECT count(*)::int AS n FROM comandas WHERE estado <> 'entregado'",
        );
        valor = rows[0]?.n ?? 0;
        ultima = ahora;
      } catch {
        // Si la BD no responde, se conserva el último valor conocido: el
        // scrape no debe fallar por esto (MicroservicioCaido mide otra cosa).
      }
    }
    this.set({ service: SERVICIO }, valor);
  };
}

export function observarPeticion({ method, route, status, segundos }) {
  const etiquetas = { service: SERVICIO, method, route, status: String(status) };
  peticiones.inc(etiquetas);
  duracion.observe(etiquetas, segundos);
}
