import { Suspense } from "react"

import SkeletonProductGrid from "@modules/skeletons/templates/skeleton-product-grid"
import RefinementList from "@modules/store/components/refinement-list"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"

import PaginatedProducts from "./paginated-products"

const StoreTemplate = ({
  sortBy,
  page,
  countryCode,
}: {
  sortBy?: SortOptions
  page?: string
  countryCode: string
}) => {
  const pageNumber = page ? parseInt(page) : 1
  const sort = sortBy || "created_at"

  return (
    <div
      className="content-container py-10 small:py-14"
      data-testid="category-container"
    >
      <header className="regla-menu mb-8 pb-3">
        <p className="eyebrow text-pollos-rojo">La carta completa</p>
        <h1
          className="mt-1.5 font-display text-[26px] uppercase leading-none tracking-[-0.01em] small:text-[34px]"
          data-testid="store-page-title"
        >
          Todo el menú
        </h1>
      </header>

      <div className="flex flex-col gap-8 small:flex-row small:items-start small:gap-10">
        <aside className="small:w-[210px] small:shrink-0">
          <RefinementList sortBy={sort} />
        </aside>
        <div className="w-full">
          <Suspense fallback={<SkeletonProductGrid />}>
            <PaginatedProducts
              sortBy={sort}
              page={pageNumber}
              countryCode={countryCode}
            />
          </Suspense>
        </div>
      </div>
    </div>
  )
}

export default StoreTemplate
