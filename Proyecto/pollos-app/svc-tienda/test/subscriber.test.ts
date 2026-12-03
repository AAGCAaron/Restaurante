import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { enviarConReintentos } from "../src/subscribers/order-placed"

const destino = { nombre: "svc-cocina", url: "http://cocina:3000", ruta: "/comandas" }
const cuerpo = { orderId: "order_1", customerId: "cus_1", total: 100 }

describe("resiliencia del subscriber order.placed", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("envía una sola vez cuando el servicio responde bien", async () => {
    const fetchFalso = vi.fn().mockResolvedValue({ ok: true, status: 201 })
    vi.stubGlobal("fetch", fetchFalso)

    await enviarConReintentos(destino, cuerpo)

    expect(fetchFalso).toHaveBeenCalledTimes(1)
    const [url, opciones] = fetchFalso.mock.calls[0]
    expect(url).toBe("http://cocina:3000/comandas")
    expect(JSON.parse(opciones.body)).toMatchObject({ orderId: "order_1" })
  })

  it("reintenta 3 veces ante fallos de red y no lanza", async () => {
    const fetchFalso = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"))
    vi.stubGlobal("fetch", fetchFalso)

    const promesa = enviarConReintentos(destino, cuerpo)
    await vi.runAllTimersAsync()
    await expect(promesa).resolves.toBeUndefined()

    expect(fetchFalso).toHaveBeenCalledTimes(3)
  })

  it("reintenta ante 5xx pero no ante 4xx", async () => {
    const con500 = vi.fn().mockResolvedValue({ ok: false, status: 503 })
    vi.stubGlobal("fetch", con500)
    const p1 = enviarConReintentos(destino, cuerpo)
    await vi.runAllTimersAsync()
    await p1
    expect(con500).toHaveBeenCalledTimes(3)

    // Un 400 es culpa del payload: reintentar no lo arregla y solo retrasa
    // el resto de la cola.
    const con400 = vi.fn().mockResolvedValue({ ok: false, status: 400 })
    vi.stubGlobal("fetch", con400)
    const p2 = enviarConReintentos(destino, cuerpo)
    await vi.runAllTimersAsync()
    await p2
    expect(con400).toHaveBeenCalledTimes(1)
  })

  it("usa un timeout de 2 segundos por intento", async () => {
    const fetchFalso = vi.fn().mockResolvedValue({ ok: true, status: 201 })
    vi.stubGlobal("fetch", fetchFalso)
    const espia = vi.spyOn(AbortSignal, "timeout")

    await enviarConReintentos(destino, cuerpo)

    expect(espia).toHaveBeenCalledWith(2000)
  })

  it("no envía nada si falta la URL del servicio en el ConfigMap", async () => {
    const fetchFalso = vi.fn()
    vi.stubGlobal("fetch", fetchFalso)

    await enviarConReintentos({ nombre: "svc-lealtad", url: undefined, ruta: "/puntos" }, cuerpo)

    expect(fetchFalso).not.toHaveBeenCalled()
  })
})
