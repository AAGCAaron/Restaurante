// Reglas de puntos. 1 punto por cada $10 MXN del total, redondeado hacia
// abajo (AGENTS.md §6.3).
import { puntosOtorgados } from "./metrics.js";
import { SERVICIO } from "./log.js";

export function calcularPuntos(total) {
  const monto = Number(total);
  if (!Number.isFinite(monto) || monto <= 0) return 0;
  return Math.floor(monto / 10);
}

export function registrarRutasPuntos(app, pool) {
  // POST /puntos — lo llama el subscriber order-placed de svc-tienda.
  // Idempotente por order_id: el subscriber reintenta hasta 3 veces y los
  // puntos no se pueden otorgar dos veces por el mismo pedido.
  app.post("/puntos", async (request, reply) => {
    const { orderId, customerId, total } = request.body ?? {};

    if (!orderId || typeof orderId !== "string") {
      return reply.code(400).send({ error: "orderId es obligatorio" });
    }
    if (!customerId || typeof customerId !== "string") {
      return reply.code(400).send({ error: "customerId es obligatorio" });
    }
    if (total == null || !Number.isFinite(Number(total)) || Number(total) < 0) {
      return reply.code(400).send({ error: "total debe ser un número no negativo" });
    }

    const puntos = calcularPuntos(total);

    const { rows } = await pool.query(
      `INSERT INTO puntos (order_id, customer_id, total, puntos)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (order_id) DO NOTHING
       RETURNING order_id, customer_id, total, puntos, creada_en`,
      [orderId, customerId, total, puntos],
    );

    // Sin filas = el pedido ya había sumado puntos. Se responde 200 con lo que
    // ya estaba, no un error: para el subscriber el reintento fue exitoso.
    if (rows.length === 0) {
      const existente = await pool.query(
        "SELECT order_id, customer_id, total, puntos, creada_en FROM puntos WHERE order_id = $1",
        [orderId],
      );
      request.log.info({ orderId, duplicado: true }, "pedido ya había otorgado puntos");
      return reply.code(200).send({ ...mapear(existente.rows[0]), duplicada: true });
    }

    // El contador solo sube cuando de verdad se insertó: así nunca cuenta de
    // más por un reintento.
    puntosOtorgados.inc({ service: SERVICIO }, puntos);
    request.log.info({ orderId, customerId, puntos }, "puntos otorgados");
    return reply.code(201).send(mapear(rows[0]));
  });

  // GET /puntos/:customerId — saldo del cliente.
  app.get("/puntos/:customerId", async (request, reply) => {
    const { customerId } = request.params;
    const { rows } = await pool.query(
      `SELECT coalesce(sum(puntos), 0)::int AS saldo, count(*)::int AS pedidos
         FROM puntos WHERE customer_id = $1`,
      [customerId],
    );
    return reply.send({
      customerId,
      saldo: rows[0].saldo,
      pedidos: rows[0].pedidos,
    });
  });
}

function mapear(fila) {
  return {
    orderId: fila.order_id,
    customerId: fila.customer_id,
    total: fila.total != null ? Number(fila.total) : null,
    puntos: fila.puntos,
    creadaEn: fila.creada_en,
  };
}
