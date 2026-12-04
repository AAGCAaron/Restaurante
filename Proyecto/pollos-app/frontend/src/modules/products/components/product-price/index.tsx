import { getProductPrice } from "@lib/util/get-product-price"
import { HttpTypes } from "@medusajs/types"

export default function ProductPrice({
  product,
  variant,
}: {
  product: HttpTypes.StoreProduct
  variant?: HttpTypes.StoreProductVariant
}) {
  const { cheapestPrice, variantPrice } = getProductPrice({
    product,
    variantId: variant?.id,
  })

  const selectedPrice = variant ? variantPrice : cheapestPrice

  if (!selectedPrice) {
    return <div className="block h-9 w-32 animate-pulse rounded bg-pollos-masa" />
  }

  return (
    <div className="flex flex-col text-pollos-carbon">
      <span className="font-mono text-[26px] font-medium leading-none text-pollos-rojo">
        {!variant && (
          <span className="mr-1 align-middle font-sans text-[13px] font-normal uppercase tracking-[0.08em] text-pollos-carbon/50">
            Desde
          </span>
        )}
        <span
          data-testid="product-price"
          data-value={selectedPrice.calculated_price_number}
        >
          {selectedPrice.calculated_price}
        </span>
      </span>
      {selectedPrice.price_type === "sale" && (
        <>
          <p className="mt-2 font-mono text-small-regular">
            <span className="text-pollos-carbon/55">Antes: </span>
            <span
              className="line-through"
              data-testid="original-product-price"
              data-value={selectedPrice.original_price_number}
            >
              {selectedPrice.original_price}
            </span>
          </p>
          <span className="mt-1 w-fit rounded bg-pollos-amarillo px-2 py-0.5 font-mono text-[11px] font-medium text-pollos-carbon">
            -{selectedPrice.percentage_diff}%
          </span>
        </>
      )}
    </div>
  )
}
