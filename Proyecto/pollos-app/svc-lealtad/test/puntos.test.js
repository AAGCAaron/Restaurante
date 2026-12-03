// Pruebas de svc-lealtad. Corren en Tekton sin PostgreSQL, así que el pool se
// sustituye por un doble que responde a las mismas consultas.
import { describe, it, expect } from "vitest";
import { construirServidor } from "../src/server.js";
import { calcularPuntos } from "../src/puntos.js";

function poolFalso({ movimientos = new Map(), falla = false } = {}) {
  return {
    movimientos,
    async query(sql, params = []) {
      if (falla) throw new Error("sin base de datos");
      if (sql.includes("SELECT 1")) return { rows: [{ "?column?": 1 }] };
      if (sql.includes("CREATE TABLE IF NOT EXISTS")) return { rows: [] };

      if (sql.includes("INSERT INTO puntos")) {
        const [orderId, customerId, total, puntos] = params;
        if (movimientos.has(orderId)) return { rows: [] }; // ON CONFLICT DO NOTHING
        const fila = { order_id: orderId, customer_id: customerId, total, puntos, creada_en: new Date() };
        movimientos.set(orderId, fila);
        return { rows: [fila] };
      }

      if (sql.includes("WHERE order_id = $1")) {
        const fila = movimientos.get(params[0]);
        return { rows: fila ? [fila] : [] };
      }

      if (sql.includes("sum(puntos)")) {
        const propias = [...movimientos.values()].filter((m) => m.customer_id === params[0]);
        return {
          rows: [{ saldo: propias.reduce((t, m) => t + m.puntos, 0), pedidos: propias.length }],
        };
      }
      return { rows: [] };
    },
  };
}

describe("regla de negocio", () => {
  it("otorga 1 punto por cada $10 MXN, redondeando hacia abajo", () => {
    expect(calcularPuntos(100)).toBe(10);
    expect(calcularPuntos(199.99)).toBe(19);
    expect(calcularPuntos(9)).toBe(0);
    expect(calcularPuntos(0)).toBe(0);
  });

  it("no otorga puntos negativos ni con datos basura", () => {
    expect(calcularPuntos(-50)).toBe(0);
    expect(calcularPuntos("hola")).toBe(0);
    expect(calcularPuntos(null)).toBe(0);
  });
});

describe("sondas", () => {
  it("GET /health responde 200 sin tocar la base de datos", async () => {
    const app = construirServidor(poolFalso({ falla: true }));
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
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
  });
});

describe("POST /puntos", () => {
  it("otorga puntos por el pedido", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({
      method: "POST",
      url: "/puntos",
      payload: { orderId: "order_1", customerId: "cus_1", total: 430 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().puntos).toBe(43);
  });

  it("es idempotente: el reintento del subscriber no duplica los puntos", async () => {
    const pool = poolFalso();
    const app = construirServidor(pool);
    const payload = { orderId: "order_2", customerId: "cus_2", total: 250 };

    const primera = await app.inject({ method: "POST", url: "/puntos", payload });
    const segunda = await app.inject({ method: "POST", url: "/puntos", payload });

    expect(primera.statusCode).toBe(201);
    expect(segunda.statusCode).toBe(200);
    expect(segunda.json().duplicada).toBe(true);
    expect(pool.movimientos.size).toBe(1);

    const saldo = await app.inject({ method: "GET", url: "/puntos/cus_2" });
    expect(saldo.json().saldo).toBe(25);
  });

  it("rechaza peticiones incompletas o con total inválido", async () => {
    const app = construirServidor(poolFalso());
    for (const payload of [
      { customerId: "cus_3", total: 10 },
      { orderId: "order_3", total: 10 },
      { orderId: "order_3", customerId: "cus_3", total: -1 },
    ]) {
      const res = await app.inject({ method: "POST", url: "/puntos", payload });
      expect(res.statusCode).toBe(400);
    }
  });
});

describe("GET /puntos/:customerId", () => {
  it("suma los puntos de todos los pedidos del cliente", async () => {
    const app = construirServidor(poolFalso());
    await app.inject({
      method: "POST",
      url: "/puntos",
      payload: { orderId: "order_4", customerId: "cus_4", total: 100 },
    });
    await app.inject({
      method: "POST",
      url: "/puntos",
      payload: { orderId: "order_5", customerId: "cus_4", total: 55 },
    });

    const res = await app.inject({ method: "GET", url: "/puntos/cus_4" });
    expect(res.json()).toMatchObject({ customerId: "cus_4", saldo: 15, pedidos: 2 });
  });

  it("devuelve saldo 0 para un cliente sin pedidos", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({ method: "GET", url: "/puntos/cus_nuevo" });
    expect(res.json().saldo).toBe(0);
  });
});

describe("métricas", () => {
  it("expone route en patrón, no el customerId real", async () => {
    const app = construirServidor(poolFalso());
    await app.inject({ method: "GET", url: "/puntos/cus_abc123" });
    const res = await app.inject({ method: "GET", url: "/metrics" });
    expect(res.body).toContain('route="/puntos/:customerId"');
    expect(res.body).not.toContain("cus_abc123");
  });

  it("expone lealtad_puntos_otorgados_total desde el arranque", async () => {
    const app = construirServidor(poolFalso());
    const res = await app.inject({ method: "GET", url: "/metrics" });
    expect(res.body).toContain("lealtad_puntos_otorgados_total");
  });
});
