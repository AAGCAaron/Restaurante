// Subscriber del evento order.placed (AGENTS.md §6.1).
//
// Es el fan-out asíncrono del pedido: avisa a svc-cocina y a svc-lealtad.
// Corre en el pod con MEDUSA_WORKER_MODE=worker, que escucha el bus de
// eventos en Redis.
//
// Resiliencia obligatoria: 2 s de timeout por intento, 3 intentos con backoff
// exponencial y, si todo falla, un log de error con su trace_id. Nunca lanza:
// una excepción no controlada dejaría el evento reintentándose para siempre y
// bloquearía la cola del worker.
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { logger } from "../lib/logger"

const TIMEOUT_MS = 2_000
const INTENTOS = 3

type Destino = { nombre: string; url: string | undefined; ruta: string }

export default async function manejarPedidoCreado({ event, container }: SubscriberArgs<{ id: string }>) {
  const orderId = event.data.id

  const query = container.resolve("query")
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "total", "customer_id", "email", "items.title", "items.quantity", "items.unit_price"],
    filters: { id: orderId },
  })

  const pedido = data?.[0]
  if (!pedido) {
    logger.error({ orderId }, "order.placed: el pedido no existe")
    return
  }

  const platillos = (pedido.items ?? []).map((i: any) => ({
    nombre: i.title,
    cantidad: i.quantity,
    precio: i.unit_price,
  }))

  const cuerpoComun = {
    orderId: pedido.id,
    customerId: pedido.customer_id ?? pedido.email ?? "invitado",
    total: Number(pedido.total ?? 0),
  }

  const destinos: Destino[] = [
    { nombre: "svc-cocina", url: process.env.COCINA_URL, ruta: "/comandas" },
    { nombre: "svc-lealtad", url: process.env.LEALTAD_URL, ruta: "/puntos" },
  ]

  // Los dos envíos van en paralelo y por separado: que lealtad esté caído no
  // debe impedir que la comanda llegue a la cocina.
  await Promise.all(
    destinos.map((d) =>
      enviarConReintentos(d, d.nombre === "svc-cocina" ? { ...cuerpoComun, platillos } : cuerpoComun),
    ),
  )
}

// Exportada para poder probar la resiliencia sin levantar Medusa.
export async function enviarConReintentos(destino: Destino, cuerpo: Record<string, unknown>) {
  if (!destino.url) {
    logger.error({ destino: destino.nombre }, "falta la URL del servicio en el ConfigMap")
    return
  }

  const url = `${destino.url.replace(/\/+$/, "")}${destino.ruta}`

  for (let intento = 1; intento <= INTENTOS; intento++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })

      // 4xx es culpa nuestra (payload inválido): reintentar no lo arregla y
      // solo retrasa el resto de la cola.
      if (res.status >= 400 && res.status < 500) {
        logger.error(
          { destino: destino.nombre, url, status: res.status, orderId: cuerpo.orderId },
          "el servicio rechazó la petición, no se reintenta",
        )
        return
      }

      if (res.ok) {
        logger.info({ destino: destino.nombre, orderId: cuerpo.orderId, intento }, "pedido notificado")
        return
      }

      throw new Error(`HTTP ${res.status}`)
    } catch (e) {
      const ultimo = intento === INTENTOS
      const motivo = e instanceof Error ? e.message : String(e)

      if (ultimo) {
        // Último intento fallido: queda registrado con su trace_id para que
        // desde Grafana se pueda saltar a la traza completa del pedido.
        logger.error(
          { destino: destino.nombre, url, orderId: cuerpo.orderId, intentos: INTENTOS, motivo },
          "no se pudo notificar al servicio tras agotar los reintentos",
        )
        return
      }

      // Backoff exponencial: 200 ms, 400 ms. Si el servicio se está
      // reiniciando, darle tiempo sirve más que insistir de inmediato.
      const espera = 200 * 2 ** (intento - 1)
      logger.warn(
        { destino: destino.nombre, orderId: cuerpo.orderId, intento, motivo, espera_ms: espera },
        "fallo al notificar, reintentando",
      )
      await new Promise((r) => setTimeout(r, espera))
    }
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
