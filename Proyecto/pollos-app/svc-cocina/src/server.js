// svc-cocina — cola de comandas (Fastify + PostgreSQL).
//
// Contrato (AGENTS.md §5, §6.2 y §13.4):
//   PORT 3000 en el clúster (3001 en local), escucha en 0.0.0.0
//   GET /health           -> solo el proceso, nunca la BD
//   GET /health?ready=1   -> proceso + PostgreSQL
//   GET /metrics          -> Prometheus
import Fastify, { LogController } from "fastify";
import { crearPool, esperarBaseDeDatos, inicializarEsquema, conexionViva } from "./db.js";
import { registrarRutasComandas } from "./comandas.js";
import { registry, observarPeticion, registrarLectorDePendientes } from "./metrics.js";
import { opcionesLogger, SERVICIO } from "./log.js";

// Plan B de la Demo 3: CrashLoopBackOff controlado por GitOps, que dispara
// MicroservicioCaido y PodReiniciandose.
if (process.env.CRASH_ON_START === "true") {
  console.error(
    JSON.stringify({
      level: 60,
      service: SERVICIO,
      msg: "CRASH_ON_START=true: fallo fatal al arrancar (Plan B de la Demo 3)",
    }),
  );
  process.exit(1);
}

const SONDAS = /^\/(health|metrics)/;

// Fastify registra una línea por petición. Las sondas de Kubernetes pegan cada
// 5 segundos y el scrape de Prometheus cada 30: sin filtrarlas, el 95 % de los
// logs en Loki serían ruido. El resto del tráfico sí se registra.
class ControlDeLogs extends LogController {
  isLogDisabled(request) {
    return SONDAS.test(request.url || "");
  }
}

export function construirServidor(pool) {
  const app = Fastify({
    logger: opcionesLogger,
    // Sin esto, un proxy intermedio oculta la IP real en los logs.
    trustProxy: true,
    logController: new ControlDeLogs({}),
  });

  // Métricas HTTP. Se excluyen /health y /metrics a propósito: contarlas
  // diluye el porcentaje de 5xx del que depende la Demo 3.
  app.addHook("onRequest", async (request) => {
    request.inicio = process.hrtime.bigint();
  });

  app.addHook("onResponse", async (request, reply) => {
    // routeOptions.url es el patrón declarado ("/comandas/:orderId"), que es
    // justo lo que exige el contrato de cardinalidad.
    const route = request.routeOptions?.url;
    if (!route || SONDAS.test(route)) return;
    const segundos = Number(process.hrtime.bigint() - request.inicio) / 1e9;
    observarPeticion({
      method: request.method,
      route,
      status: reply.statusCode,
      segundos,
    });
  });

  app.get("/health", async (request, reply) => {
    // ?ready=1 es la readiness: comprueba la BD.
    if (request.query?.ready === "1") {
      const viva = await conexionViva(pool);
      if (!viva) {
        return reply.code(503).send({ status: "sin base de datos", service: SERVICIO });
      }
      return reply.send({ status: "ready", service: SERVICIO });
    }
    // Liveness: solo el proceso. Si consultara PostgreSQL, una caída de la BD
    // reiniciaría en cascada todos los pods (AGENTS.md §5).
    return reply.send({ status: "ok", service: SERVICIO });
  });

  app.get("/metrics", async (_request, reply) => {
    reply.header("Content-Type", registry.contentType);
    return reply.send(await registry.metrics());
  });

  registrarRutasComandas(app, pool);

  return app;
}

export async function iniciar() {
  const pool = crearPool();
  await esperarBaseDeDatos(pool);
  await inicializarEsquema(pool);
  registrarLectorDePendientes(pool);

  const app = construirServidor(pool);
  const port = Number(process.env.PORT || 3000);

  // 0.0.0.0: en un contenedor, escuchar en localhost deja al pod inalcanzable.
  await app.listen({ port, host: "0.0.0.0" });

  const cerrar = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGTERM", cerrar);
  process.on("SIGINT", cerrar);

  return { app, pool };
}

// Solo arranca si se ejecuta directamente: las pruebas importan el módulo.
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  iniciar().catch((e) => {
    console.error(JSON.stringify({ level: 60, service: SERVICIO, msg: `no arrancó: ${e.message}` }));
    process.exit(1);
  });
}
