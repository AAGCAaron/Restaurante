import { listProducts } from "@lib/data/products"
import { HttpTypes } from "@medusajs/types"

import { ArrowUpRightMini } from "@medusajs/icons"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ProductPreview from "@modules/products/components/product-preview"

export default async function ProductRail({
  collection,
  region,
}: {
  collection: HttpTypes.StoreCollection
  region: HttpTypes.StoreRegion
}) {
  const {
    response: { products: pricedProducts },
  } = await listProducts({
    regionId: region.id,
    // Sin `fields` propio: así hereda el conjunto completo de listProducts
    // (precio calculado, inventario, metadata) en vez de recortarlo.
    queryParams: {
      collection_id: [collection.id],
    },
  })

  if (!pricedProducts?.length) {
    return null
  }

  return (
    <section className="content-container py-10 small:py-14">
      {/*
        Encabezado de sección de pizarrón: la regla amarilla separa una
        sección del menú de la siguiente. La plantilla ponía solo un texto
        suelto y 9 rem de aire entre filas, y el menú se leía como cuatro
        páginas distintas en vez de una carta.
      */}
      <header className="regla-menu mb-6 flex items-end justify-between gap-6 pb-3">
        <div>
          <p className="eyebrow text-pollos-rojo">
            {pricedProducts.length}{" "}
            {pricedProducts.length === 1 ? "platillo" : "platillos"}
          </p>
          <h2 className="mt-1.5 font-display text-[22px] uppercase leading-none tracking-[-0.01em] small:text-[30px]">
            {collection.title}
          </h2>
        </div>
        <LocalizedClientLink
          href={`/collections/${collection.handle}`}
          className="group flex shrink-0 items-center gap-x-1 pb-1 font-mono text-[11px] uppercase tracking-[0.1em] text-pollos-rojo transition-colors hover:text-pollos-ladrillo"
        >
          Ver todo
          <ArrowUpRightMini className="transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </LocalizedClientLink>
      </header>

      <ul className="grid grid-cols-2 gap-4 small:grid-cols-3 small:gap-5 medium:grid-cols-4">
        {pricedProducts.map((product) => (
          <li key={product.id}>
            <ProductPreview product={product} region={region} isFeatured />
          </li>
        ))}
      </ul>
    </section>
  )
}
