import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

type ProductInfoProps = {
  product: HttpTypes.StoreProduct
}

const ProductInfo = ({ product }: ProductInfoProps) => {
  return (
    <div id="product-info" className="flex flex-col gap-y-3">
      {product.collection && (
        <LocalizedClientLink
          href={`/collections/${product.collection.handle}`}
          className="eyebrow w-fit text-pollos-rojo transition-colors hover:text-pollos-ladrillo"
        >
          {product.collection.title}
        </LocalizedClientLink>
      )}

      <h1
        className="font-display text-[26px] uppercase leading-[1.05] tracking-[-0.01em] small:text-[32px]"
        data-testid="product-title"
      >
        {product.title}
      </h1>

      <p
        className="whitespace-pre-line leading-relaxed text-pollos-carbon/70"
        data-testid="product-description"
      >
        {product.description}
      </p>
    </div>
  )
}

export default ProductInfo
