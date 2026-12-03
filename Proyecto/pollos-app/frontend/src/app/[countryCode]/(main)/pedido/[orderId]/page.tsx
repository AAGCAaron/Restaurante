// "¿Dónde está mi pedido?" — consulta el estado de la comanda a svc-cocina.
//
// Es la página que cierra el recorrido del cliente y la que se usa en la
// Demo 3: cuando svc-cocina responde 500 por CHAOS_ERROR_RATE, aquí se ve el
// error y en Grafana aparece la alerta, el log y la traza.
import { Metadata } from "next"
import { Heading, Text, Badge } from "@medusajs/ui"
import { logger } from "@lib/logger"

// Kaniko construye sin backend vivo y el estado cambia a cada minuto.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Tu pedido | Los Pollos Hermanos",
  description: "Sigue la preparación de tu pedido en tiempo real.",
}

type Comanda = {
  orderId: string
  estado: "recibido" | "preparando" | "listo" | "entregado"
  platillos?: { nombre: string; cantidad: number }[]
  creadaEn?: string
}

const PASOS: Comanda["estado"][] = ["recibido", "preparando", "listo", "entregado"]

const TEXTO: Record<Comanda["estado"], string> = {
  recibido: "Recibimos tu pedido",
  preparando: "En la cocina",
  listo: "Listo para recoger",
  entregado: "Entregado",
}

async function obtenerComanda(orderId: string): Promise<Comanda | null | "error"> {
  // COCINA_URL llega del ConfigMap en runtime: la imagen no sabe en qué
  // clúster corre.
  const base = process.env.COCINA_URL
  if (!base) {
    logger.error({ orderId }, "falta COCINA_URL en el ConfigMap")
    return "error"
  }

  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}/comandas/${orderId}`, {
      // Sin caché: el estado de la comanda cambia mientras el cliente mira.
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    })
    if (res.status === 404) return null
    if (!res.ok) {
      // El 500 de la Demo 3 (CHAOS_ERROR_RATE) entra por aquí: queda
      // registrado con su trace_id, que es el salto a Tempo.
      logger.error({ orderId, status: res.status }, "svc-cocina respondió con error")
      return "error"
    }
    const comanda = (await res.json()) as Comanda
    // Una línea por consulta: es una página de bajo tráfico y, con su
    // trace_id, deja la traza completa frontend -> svc-cocina a mano cuando
    // un cliente reclama que su pedido "no avanza".
    logger.info({ orderId, estado: comanda.estado }, "consulta de pedido")
    return comanda
  } catch (e) {
    logger.error(
      { orderId, err: e instanceof Error ? e.message : String(e) },
      "no se pudo consultar svc-cocina",
    )
    return "error"
  }
}

export default async function PaginaPedido({
  params,
}: {
  params: Promise<{ orderId: string }>
}) {
  const { orderId } = await params
  const comanda = await obtenerComanda(orderId)

  if (comanda === "error") {
    return (
      <div className="content-container py-12">
        <Heading level="h1" className="text-2xl-semi mb-4">
          No pudimos consultar tu pedido
        </Heading>
        <Text className="text-ui-fg-subtle">
          El servicio de cocina no está respondiendo. Vuelve a intentarlo en unos
          segundos; tu pedido sigue registrado.
        </Text>
      </div>
    )
  }

  if (!comanda) {
    return (
      <div className="content-container py-12">
        <Heading level="h1" className="text-2xl-semi mb-4">
          No encontramos ese pedido
        </Heading>
        <Text className="text-ui-fg-subtle">
          Revisa el número de pedido: <span className="font-mono">{orderId}</span>
        </Text>
      </div>
    )
  }

  const pasoActual = PASOS.indexOf(comanda.estado)

  return (
    <div className="content-container py-12 max-w-3xl">
      <Heading level="h1" className="text-2xl-semi mb-2">
        Tu pedido va en camino
      </Heading>
      <Text className="text-ui-fg-subtle mb-8 font-mono text-sm">{comanda.orderId}</Text>

      <ol className="flex flex-col gap-4">
        {PASOS.map((paso, i) => (
          <li key={paso} className="flex items-center gap-4">
            <span
              className={
                i <= pasoActual
                  ? "h-3 w-3 rounded-full bg-ui-fg-base"
                  : "h-3 w-3 rounded-full bg-ui-border-base"
              }
            />
            <Text className={i <= pasoActual ? "font-semibold" : "text-ui-fg-muted"}>
              {TEXTO[paso]}
            </Text>
            {i === pasoActual && <Badge color="green">Ahora</Badge>}
          </li>
        ))}
      </ol>

      {comanda.platillos?.length ? (
        <div className="mt-10">
          <Heading level="h2" className="text-xl-semi mb-3">
            Lo que pediste
          </Heading>
          <ul className="flex flex-col gap-1">
            {comanda.platillos.map((p, i) => (
              <li key={i}>
                <Text>
                  {p.cantidad} × {p.nombre}
                </Text>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
