import FastDelivery from "@modules/common/icons/fast-delivery"
import Package from "@modules/common/icons/package"
import Refresh from "@modules/common/icons/refresh"

import { HttpTypes } from "@medusajs/types"

type ProductTabsProps = {
  product: HttpTypes.StoreProduct
}

/*
 * La plantilla de Medusa traía aquí dos acordeones de producto físico:
 * material, país de origen, peso, dimensiones y "tu paquete llega en 3-5 días
 * hábiles". En una carta de pollo frito eso no es solo inútil, es lo que hace
 * que la página no parezca de un restaurante. Lo que sí necesita saber quien
 * va a pedir es cómo llega, cómo paga y qué pasa si se arrepiente.
 */
const DATOS = [
  {
    Icono: FastDelivery,
    titulo: "Recién hecho",
    texto:
      "Tu pedido entra a la cocina cuando lo confirmas. Lo preparamos al momento, no antes.",
  },
  {
    Icono: Package,
    titulo: "Lo sigues en línea",
    texto:
      "Desde Mis pedidos ves en qué paso va: recibido, en la cocina, listo y entregado.",
  },
  {
    Icono: Refresh,
    titulo: "Pagas al recibir",
    texto:
      "Puedes cancelar sin costo mientras el pedido no haya entrado a la cocina.",
  },
]

const ProductTabs = ({ product }: ProductTabsProps) => {
  return (
    <ul className="flex flex-col gap-4 rounded-xl border-2 border-pollos-carbon/10 bg-white p-4 text-small-regular">
      {DATOS.map(({ Icono, titulo, texto }) => (
        <li key={titulo} className="flex items-start gap-x-3">
          <Icono className="mt-0.5 shrink-0 text-pollos-rojo" />
          <div>
            <p className="font-display text-[11px] uppercase tracking-[0.05em]">
              {titulo}
            </p>
            <p className="mt-1 leading-relaxed text-pollos-carbon/65">
              {texto}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default ProductTabs
