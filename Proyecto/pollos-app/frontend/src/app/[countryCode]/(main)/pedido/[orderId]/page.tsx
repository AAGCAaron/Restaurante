// "¿Dónde está mi pedido?" — consulta el estado de la comanda a svc-cocina.
//
// Es la página que cierra el recorrido del cliente y la que se usa en la
// Demo 3: cuando svc-cocina responde 500 por CHAOS_ERROR_RATE, aquí se ve el
// error y en Grafana aparece la alerta, el log y la traza.
import { Metadata } from "next"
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

  // Los dos estados que no son el camino feliz también tienen que verse
  // intencionales: explican qué pasó y qué sigue, no solo que falló.
  if (comanda === "error") {
    return (
      <div className="content-container max-w-2xl py-14">
        <p className="eyebrow text-pollos-rojo">La cocina no responde</p>
        <h1 className="mt-2 font-display text-[26px] uppercase leading-[1.05] small:text-[32px]">
          No pudimos consultar tu pedido
        </h1>
        <p className="mt-4 leading-relaxed text-pollos-carbon/70">
          Vuelve a intentarlo en unos segundos. Tu pedido sigue registrado: no
          se perdió ni se duplicó.
        </p>
        <p className="mt-6 font-mono text-[12px] text-pollos-carbon/50">
          Pedido {orderId}
        </p>
      </div>
    )
  }

  if (!comanda) {
    return (
      <div className="content-container max-w-2xl py-14">
        <p className="eyebrow text-pollos-rojo">Sin resultados</p>
        <h1 className="mt-2 font-display text-[26px] uppercase leading-[1.05] small:text-[32px]">
          No encontramos ese pedido
        </h1>
        <p className="mt-4 leading-relaxed text-pollos-carbon/70">
          Revisa el número; lo encuentras en el correo de confirmación.
        </p>
        <p className="mt-6 font-mono text-[12px] text-pollos-carbon/50">
          Buscamos: {orderId}
        </p>
      </div>
    )
  }

  const pasoActual = PASOS.indexOf(comanda.estado)

  return (
    <div className="content-container max-w-2xl py-14">
      <p className="eyebrow text-pollos-rojo">{TEXTO[comanda.estado]}</p>
      <h1 className="mt-2 font-display text-[26px] uppercase leading-[1.05] small:text-[32px]">
        Tu pedido va en camino
      </h1>
      <p className="mt-2 font-mono text-[12px] text-pollos-carbon/50">
        Pedido {comanda.orderId}
      </p>

      {/*
        El avance es una secuencia real, así que aquí la numeración sí dice
        algo: el paso en curso lleva el amarillo del rótulo y los anteriores
        quedan en carbón. La línea que los une es lo que vuelve legible de un
        vistazo cuánto falta.
      */}
      <ol className="mt-10 flex flex-col">
        {PASOS.map((paso, i) => {
          const hecho = i < pasoActual
          const actual = i === pasoActual
          const ultimo = i === PASOS.length - 1

          return (
            <li key={paso} className="flex gap-4">
              <div className="flex flex-col items-center">
                <span
                  className={
                    actual
                      ? "flex h-7 w-7 items-center justify-center rounded-full bg-pollos-amarillo font-mono text-[12px] font-medium text-pollos-carbon ring-4 ring-pollos-amarillo/25"
                      : hecho
                      ? "flex h-7 w-7 items-center justify-center rounded-full bg-pollos-carbon font-mono text-[12px] text-pollos-amarillo"
                      : "flex h-7 w-7 items-center justify-center rounded-full border-2 border-pollos-carbon/25 font-mono text-[12px] text-pollos-carbon/65"
                  }
                >
                  {i + 1}
                </span>
                {!ultimo && (
                  <span
                    aria-hidden="true"
                    className={
                      hecho
                        ? "my-1 w-[2px] flex-1 bg-pollos-carbon"
                        : "my-1 w-[2px] flex-1 bg-pollos-carbon/10"
                    }
                  />
                )}
              </div>

              <div className={ultimo ? "pb-0 pt-0.5" : "pb-7 pt-0.5"}>
                <p
                  className={
                    actual
                      ? "font-display text-[14px] uppercase tracking-[0.03em]"
                      : hecho
                      ? "text-pollos-carbon/75"
                      : "text-pollos-carbon/65"
                  }
                >
                  {TEXTO[paso]}
                </p>
                {actual && (
                  <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-pollos-rojo">
                    Vamos aquí
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      {comanda.platillos?.length ? (
        // La comanda, con la forma de un ticket: cantidad en mono a la
        // izquierda, platillo a la derecha.
        <div className="mt-12 overflow-hidden rounded-xl border-2 border-pollos-carbon/10 bg-white shadow-carta">
          <h2 className="border-b-2 border-pollos-carbon bg-pollos-masa px-4 py-3 font-display text-[13px] uppercase tracking-[0.05em]">
            Lo que pediste
          </h2>
          <ul className="divide-y divide-pollos-carbon/10">
            {comanda.platillos.map((pl, i) => (
              <li key={i} className="flex items-baseline gap-4 px-4 py-3">
                <span className="w-9 shrink-0 font-mono text-[13px] font-medium text-pollos-rojo">
                  {pl.cantidad}&times;
                </span>
                <span>{pl.nombre}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
