/*
 * Clasifica un platillo en una de las cuatro familias del menú a partir de su
 * handle, para elegir el pictograma del hueco sin foto.
 *
 * Se decide por handle y no por `product.collection` porque las consultas de
 * la vitrina no siempre traen la colección expandida; el handle sí viene
 * siempre. Las reglas se evalúan en orden: "te-helado" es bebida y debe
 * ganarle a la regla de postres, que también casa con "helado".
 */
export type GlifoPlatillo = "entrada" | "fuerte" | "bebida" | "postre"

const REGLAS: [RegExp, GlifoPlatillo][] = [
  [/limonada|horchata|jamaica|refresco|te-helado|cafe|agua|bebida/, "bebida"],
  [/pay|brownie|churros|flan|galleta|helado|postre/, "postre"],
  [/alitas|papas|aros|ensalada|elote|pure|entrada/, "entrada"],
  [/pollo|cubeta|sandwich|tiras|combo/, "fuerte"],
]

export const glifoDePlatillo = (handle?: string | null): GlifoPlatillo => {
  const h = (handle ?? "").toLowerCase()

  for (const [patron, glifo] of REGLAS) {
    if (patron.test(h)) {
      return glifo
    }
  }

  return "fuerte"
}
