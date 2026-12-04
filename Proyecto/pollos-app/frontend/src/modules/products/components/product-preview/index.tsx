import { getProductPrice } from "@lib/util/get-product-price"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Thumbnail from "../thumbnail"
import PreviewPrice from "./price"

export default async function ProductPreview({
  product,
  isFeatured,
  region,
}: {
  product: HttpTypes.StoreProduct
  isFeatured?: boolean
  region: HttpTypes.StoreRegion
}) {
  const { cheapestPrice } = getProductPrice({
    product,
  })

  return (
    <LocalizedClientLink
      href={`/products/${product.handle}`}
      className="group block h-full"
    >
      {/*
        Tarjeta de carta impresa: borde definido, sombra dura y al pasar el
        cursor se levanta sobre un canto rojo. La plantilla original era una
        foto suelta con el título flotando debajo, sin contenedor.
      */}
      <article
        className="flex h-full flex-col overflow-hidden rounded-xl border-2 border-pollos-carbon/10 bg-white shadow-carta transition-[transform,box-shadow,border-color] duration-200 ease-out group-hover:-translate-y-1 group-hover:border-pollos-carbon group-hover:shadow-carta-hover"
        data-testid="product-wrapper"
      >
        <Thumbnail
          thumbnail={product.thumbnail}
          images={product.images}
          size="full"
          isFeatured={isFeatured}
          title={product.title}
          handle={product.handle}
          rounded={false}
        />

        <div className="flex flex-1 flex-col gap-1.5 p-3 xsmall:p-4">
          <h3
            className="font-display text-[12px] uppercase leading-[1.25] tracking-[0.02em] xsmall:text-[13.5px]"
            data-testid="product-title"
          >
            {product.title}
          </h3>

          {product.description && (
            <p className="line-clamp-2 text-[12px] leading-[1.45] text-pollos-carbon/60">
              {product.description}
            </p>
          )}

          <div className="mt-auto flex items-baseline justify-between gap-2 pt-2.5">
            {cheapestPrice && <PreviewPrice price={cheapestPrice} />}
            <span
              aria-hidden="true"
              className="eyebrow shrink-0 text-pollos-carbon/60 transition-colors group-hover:text-pollos-rojo"
            >
              Ver
            </span>
          </div>
        </div>
      </article>
    </LocalizedClientLink>
  )
}
