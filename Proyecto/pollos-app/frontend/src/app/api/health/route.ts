// GET /api/health — sondas de liveness y readiness del frontend.
//
// Es la misma ruta para las dos (AGENTS.md §5 y §13.4): el frontend no tiene
// base de datos propia, así que "listo" significa únicamente que el proceso
// de Next responde. Comprobar aquí el backend sería un error: si svc-tienda
// se cayera, Kubernetes sacaría de servicio también al frontend y el usuario
// vería una pantalla de error del Ingress en vez de la página de la tienda.
import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: process.env.OTEL_SERVICE_NAME || "frontend",
  })
}
