import React, { Suspense } from "react"

import { HttpTypes } from "@medusajs/types"
import ImageGallery from "@modules/products/components/image-gallery"
import ProductActions from "@modules/products/components/product-actions"
import ProductOnboardingCta from "@modules/products/components/product-onboarding-cta"
import ProductTabs from "@modules/products/components/product-tabs"
import RelatedProducts from "@modules/products/components/related-products"
import ProductInfo from "@modules/products/templates/product-info"
import SkeletonRelatedProducts from "@modules/skeletons/templates/skeleton-related-products"
import { notFound } from "next/navigation"

import ProductActionsWrapper from "./product-actions-wrapper"

type ProductTemplateProps = {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
  countryCode: string
  images: HttpTypes.StoreProductImage[]
}

const ProductTemplate: React.FC<ProductTemplateProps> = ({
  product,
  region,
  countryCode,
  images,
}) => {
  if (!product || !product.id) {
    return notFound()
  }

  return (
    <>
      {/*
        Dos columnas: el platillo a la izquierda, la comanda a la derecha.
        La plantilla repartía la página en tres (datos | foto | botón), que
        deja el precio y el "agregar" lejos de la foto y obliga a barrer la
        pantalla de lado a lado para decidir.
      */}
      <div
        className="content-container grid gap-8 py-8 small:grid-cols-12 small:gap-12 small:py-12"
        data-testid="product-container"
      >
        <div className="small:col-span-7">
          <ImageGallery
            images={images}
            title={product.title}
            handle={product.handle}
          />
        </div>

        <div className="flex flex-col gap-y-6 small:col-span-5 small:sticky small:top-28">
          <ProductInfo product={product} />
          <ProductOnboardingCta />
          <Suspense
            fallback={
              <ProductActions
                disabled={true}
                product={product}
                region={region}
              />
            }
          >
            <ProductActionsWrapper id={product.id} region={region} />
          </Suspense>
          <ProductTabs product={product} />
        </div>
      </div>

      <div
        className="content-container pb-16 small:pb-24"
        data-testid="related-products-container"
      >
        <Suspense fallback={<SkeletonRelatedProducts />}>
          <RelatedProducts product={product} countryCode={countryCode} />
        </Suspense>
      </div>
    </>
  )
}

export default ProductTemplate
