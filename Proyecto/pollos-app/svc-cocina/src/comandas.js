// Rutas de comandas. El ciclo es recibido -> preparando -> listo -> entregado
// y solo avanza hacia adelante (AGENTS.md §6.2).
import { tiempoPreparacion } from "./metrics.js";
import { SERVICIO } from "./log.js";

const ESTADOS = ["recibido", "preparando", "listo", "entregado"];

export function registrarRutasComandas(app, pool) {
  // POST /comandas — lo llama el subscriber order-placed de svc-tienda.
  // Idempotente por order_id: el subscriber reintenta hasta 3 veces y no debe
  // dejar comandas duplicadas.
  app.post("/comandas", async (request, reply) => {
    const { orderId, customerId, total, platillos } = request.body ?? {};

    if (!orderId || typeof orderId !== "string") {
      return reply.code(400).send({ error: "orderId es obligatorio" });
    }

    const { rows } = await pool.query(
      `INSERT INTO comandas (order_id, customer_id, total, platillos)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (order_id) DO NOTHING
       RETURNING order_id, customer_id, total, platillos, estado, creada_en, actualizada_en`,
      [orderId, customerId ?? null, total ?? null, JSON.stringify(platillos ?? [])],
    );

    // Sin filas devueltas = ya existía. Se responde 200 con el estado actual,
    // no un error: para el subscriber el reintento fue exitoso.
    if (rows.length === 0) {
      const existente = await pool.query(
        `SELECT order_id, customer_id, total, platillos, estado, creada_en, actualizada_en
           FROM comandas WHERE order_id = $1`,
        [orderId],
      );
      request.log.info({ orderId, duplicado: true }, "comanda ya registrada");
      return reply.code(200).send({ ...mapear(existente.rows[0]), duplicada: true });
    }

    request.log.info({ orderId }, "comanda registrada");
    return reply.code(201).send(mapear(rows[0]));
  });

  // GET /comandas/:orderId — lo consulta la página "¿dónde está mi pedido?".
  app.get("/comandas/:orderId", async (request, reply) => {
    const { orderId } = request.params;

    // Chaos para la Demo 3: 500 con log de error enlazado a su traza.
    const tasa = Number(process.env.CHAOS_ERROR_RATE || "0");
    if (tasa > 0 && Math.random() < tasa) {
      request.log.error(
        { orderId, chaos: true, chaos_error_rate: tasa },
        "fallo inyectado al consultar la comanda",
      );
      return reply.code(500).send({ error: "error al consultar la comanda" });
    }

    const { rows } = await pool.query(
      `SELECT order_id, customer_id, total, platillos, estado, creada_en, actualizada_en
         FROM comandas WHERE order_id = $1`,
      [orderId],
    );
    if (rows.length === 0) return reply.code(404).send({ error: "comanda no encontrada" });
    return reply.send(mapear(rows[0]));
  });

  // PATCH /comandas/:orderId — avance del ciclo. Lo usa la cocina (y la demo)
  // para mover la comanda; es lo que alimenta cocina_tiempo_preparacion_seconds.
  app.patch("/comandas/:orderId", async (request, reply) => {
    const { orderId } = request.params;
    const { estado } = request.body ?? {};

    if (!ESTADOS.includes(estado)) {
      return reply.code(400).send({ error: `estado inválido, use: ${ESTADOS.join(", ")}` });
    }

    const actual = await pool.query("SELECT estado FROM comandas WHERE order_id = $1", [orderId]);
    if (actual.rows.length === 0) return reply.code(404).send({ error: "comanda no encontrada" });

    // El ciclo no retrocede: "listo" nunca vuelve a "recibido".
    if (ESTADOS.indexOf(estado) < ESTADOS.indexOf(actual.rows[0].estado)) {
      return reply
        .code(409)
        .send({ error: `no se puede pasar de ${actual.rows[0].estado} a ${estado}` });
    }

    const { rows } = await pool.query(
      `UPDATE comandas
          SET estado         = $2,
              actualizada_en = now(),
              preparando_en  = CASE WHEN $2 = 'preparando' AND preparando_en IS NULL
                                    THEN now() ELSE preparando_en END,
              lista_en       = CASE WHEN $2 = 'listo' AND lista_en IS NULL
                                    THEN now() ELSE lista_en END
        WHERE order_id = $1
        RETURNING order_id, customer_id, total, platillos, estado, creada_en, actualizada_en,
                  EXTRACT(EPOCH FROM (lista_en - preparando_en)) AS segundos_preparacion`,
      [orderId, estado],
    );

    const fila = rows[0];
    if (estado === "listo" && fila.segundos_preparacion != null) {
      tiempoPreparacion.observe({ service: SERVICIO }, Number(fila.segundos_preparacion));
    }

    request.log.info({ orderId, estado }, "comanda actualizada");
    return reply.send(mapear(fila));
  });
}

function mapear(fila) {
  return {
    orderId: fila.order_id,
    customerId: fila.customer_id,
    total: fila.total != null ? Number(fila.total) : null,
    platillos: fila.platillos,
    estado: fila.estado,
    creadaEn: fila.creada_en,
    actualizadaEn: fila.actualizada_en,
  };
}
