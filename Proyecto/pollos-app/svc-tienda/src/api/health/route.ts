// GET /health            -> liveness: solo el proceso
// GET /health?ready=1    -> readiness: proceso + PostgreSQL + Redis
//
// La liveness tiene prohibido consultar la base: si lo hiciera, una caída de
// PostgreSQL reiniciaría en cascada los pods de los cuatro servicios
// (AGENTS.md §5).
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { logger, SERVICIO } from "../../lib/logger"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (req.query.ready !== "1") {
    res.json({ status: "ok", service: SERVICIO })
    return
  }

  try {
    const manager = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
    await manager.raw("SELECT 1")
  } catch (e) {
    logger.error({ err: String(e) }, "readiness: PostgreSQL no responde")
    res.status(503).json({ status: "sin base de datos", service: SERVICIO })
    return
  }

  try {
    // El bus de eventos vive en Redis: sin él los subscribers no corren y el
    // pedido nunca llegaría a cocina ni a lealtad.
    const cache = req.scope.resolve("cache")
    await cache.set("health:ready", "1", 5)
  } catch (e) {
    logger.error({ err: String(e) }, "readiness: Redis no responde")
    res.status(503).json({ status: "sin redis", service: SERVICIO })
    return
  }

  res.json({ status: "ready", service: SERVICIO })
}
