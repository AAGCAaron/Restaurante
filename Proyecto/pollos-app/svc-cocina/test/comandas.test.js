// Pruebas de svc-cocina. Corren en Tekton (paso "test" del pipeline) sin
// PostgreSQL disponible, así que el pool se sustituye por un doble que
// responde a las mismas consultas.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { construirServidor } from "../src/server.js";

function poolFalso({ comandas = new Map(), falla = false } = {}) {
  return {
    comandas,
    async query(sql, params = []) {
      if (falla) throw new Error("sin base de datos");
      if (sql.includes("SELECT 1")) return { rows: [{ "?column?": 1 }] };

      if (sql.startsWith("\n    CREATE TABLE") || sql.includes("CREATE TABLE IF NOT EXISTS")) {
        return { rows: [] };
      }

      if (sql.includes("INSERT INTO comandas")) {
        const [orderId, customerId, total] = params;
        if (comandas.has(orderId)) return { rows: [] }; // ON CONFLICT DO NOTHING
        const fila = {
          order_id: orderId,
          customer_id: customerId,
          total,
          platillos: [],
          estado: "recibido",
          creada_en: new Date(),
          actualizada_en: new Date(),
        };
        comandas.set(orderId, fila);
        return { rows: [fila] };
      }

      if (sql.includes("SELECT estado FROM comandas")) {
        const fila = comandas.get(params[0]);
        return { rows: fila ? [{ estado: fila.estado }] : [] };
      }

      if (sql.includes("UPDATE comandas")) {
        const [orderId, estado] = params;
        const fila = comandas.get(orderId);
        fila.estado = estado;
        fila.actualizada_en = new Date();
        return { rows: [{ ...fila, segundos_preparacion: estado === "listo" ? 42 : null }] };
      }

      if (sql.includes("FROM comandas WHERE order_id")) {
        const fila = comandas.get(params[0]);
        return { rows: fila ? [fila] : [] };
      }

      if (sql.includes("count(*)")) return { rows: [{ n: comandas.size }] };
      return { rows: [] };
    },
  };
}

describe("sondas", () => {
  it("GET /health responde 200 sin tocar la base de datos", async () => {
    // El pool falla a propósito: la liveness no debe consultarlo.
    const app = construirServidor(poolFalso({ falla: true }));
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("ok");
  });

  it("GET /health?ready=1 responde 503 si la base no contesta", async () => {
    const app = construirServidor(poolFalso({ falla: true }));
    const res = await app.inject({ method: "GET", url: "/health?ready=1" });
    expect(res.statusCode).toBe(503);
  });

  it("GET /health?ready=1 responde 200 con la base viva", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({ method: "GET", url: "/health?ready=1" });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("ready");
  });
});

describe("POST /comandas", () => {
  it("registra una comanda nueva en estado recibido", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({
      method: "POST",
      url: "/comandas",
      payload: { orderId: "order_1", customerId: "cus_1", total: 250 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ orderId: "order_1", estado: "recibido" });
  });

  it("es idempotente: el reintento del subscriber no duplica", async () => {
    const pool = poolFalso();
    const app = construirServidor(pool);
    const payload = { orderId: "order_2", customerId: "cus_2", total: 100 };

    const primera = await app.inject({ method: "POST", url: "/comandas", payload });
    const segunda = await app.inject({ method: "POST", url: "/comandas", payload });

    expect(primera.statusCode).toBe(201);
    expect(segunda.statusCode).toBe(200);
    expect(segunda.json().duplicada).toBe(true);
    expect(pool.comandas.size).toBe(1);
  });

  it("rechaza una petición sin orderId", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({ method: "POST", url: "/comandas", payload: { total: 10 } });
    expect(res.statusCode).toBe(400);
  });
});

describe("GET /comandas/:orderId", () => {
  it("devuelve 404 si la comanda no existe", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({ method: "GET", url: "/comandas/no_existe" });
    expect(res.statusCode).toBe(404);
  });

  it("con CHAOS_ERROR_RATE=1 responde 500 (Demo 3)", async () => {
    vi.stubEnv("CHAOS_ERROR_RATE", "1");
    const pool = poolFalso();
    const app = construirServidor(pool);
    await app.inject({ method: "POST", url: "/comandas", payload: { orderId: "order_3" } });
    const res = await app.inject({ method: "GET", url: "/comandas/order_3" });
    expect(res.statusCode).toBe(500);
    vi.unstubAllEnvs();
  });
});

describe("PATCH /comandas/:orderId", () => {
  let app;
  let pool;

  beforeEach(async () => {
    pool = poolFalso();
    app = construirServidor(pool);
    await app.inject({ method: "POST", url: "/comandas", payload: { orderId: "order_4" } });
  });

  it("avanza el ciclo recibido -> preparando -> listo", async () => {
    for (const estado of ["preparando", "listo"]) {
      const res = await app.inject({
        method: "PATCH",
        url: "/comandas/order_4",
        payload: { estado },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().estado).toBe(estado);
    }
  });

  it("no deja retroceder el ciclo", async () => {
    await app.inject({ method: "PATCH", url: "/comandas/order_4", payload: { estado: "listo" } });
    const res = await app.inject({
      method: "PATCH",
      url: "/comandas/order_4",
      payload: { estado: "recibido" },
    });
    expect(res.statusCode).toBe(409);
  });

  it("rechaza un estado que no existe", async () => {
    const res = await app.inject({
      method: "PATCH",
      url: "/comandas/order_4",
      payload: { estado: "quemado" },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("métricas", () => {
  it("expone http_requests_total con route en patrón, no la URL real", async () => {
    const app = construirServidor(poolFalso());
    await app.inject({ method: "GET", url: "/comandas/order_abc123" });

    const res = await app.inject({ method: "GET", url: "/metrics" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('route="/comandas/:orderId"');
    expect(res.body).not.toContain("order_abc123");
  });

  it("no cuenta las sondas en http_requests_total", async () => {
    const app = construirServidor(poolFalso());
    await app.inject({ method: "GET", url: "/health" });
    const res = await app.inject({ method: "GET", url: "/metrics" });
    expect(res.body).not.toContain('route="/health"');
  });
});
