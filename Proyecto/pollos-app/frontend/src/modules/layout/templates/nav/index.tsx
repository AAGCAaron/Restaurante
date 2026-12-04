import { Suspense } from "react"

import { getLocale } from "@lib/data/locale-actions"
import { listLocales } from "@lib/data/locales"
import { listRegions } from "@lib/data/regions"
import { StoreRegion } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import CartButton from "@modules/layout/components/cart-button"
import SideMenu from "@modules/layout/components/side-menu"

export default async function Nav() {
  const [regions, locales, currentLocale] = await Promise.all([
    listRegions().then((regions: StoreRegion[]) => regions),
    listLocales(),
    getLocale(),
  ])

  return (
    <div className="sobre-carbon sticky inset-x-0 top-0 z-50 group">
      <header className="relative mx-auto h-16 bg-pollos-carbon">
        <nav className="content-container flex h-full w-full items-center justify-between text-small-regular text-white/70">
          <div className="flex h-full flex-1 basis-0 items-center">
            <SideMenu
              regions={regions}
              locales={locales}
              currentLocale={currentLocale}
            />
          </div>

          <div className="flex h-full items-center">
            <LocalizedClientLink
              href="/"
              className="rotulo text-[15px] text-pollos-amarillo transition-colors hover:text-pollos-amarillo-claro xsmall:text-[19px]"
              data-testid="nav-store-link"
            >
              Los Pollos Hermanos
            </LocalizedClientLink>
          </div>

          <div className="flex h-full flex-1 basis-0 items-center justify-end gap-x-5">
            <LocalizedClientLink
              className="hidden items-center transition-colors hover:text-pollos-amarillo small:flex"
              href="/account"
              data-testid="nav-account-link"
            >
              Mi cuenta
            </LocalizedClientLink>
            <Suspense
              fallback={
                <LocalizedClientLink
                  className="flex min-h-[40px] items-center rounded-lg bg-pollos-rojo px-4 font-mono text-[12px] font-medium text-white"
                  href="/cart"
                  data-testid="nav-cart-link"
                >
                  Canasta (0)
                </LocalizedClientLink>
              }
            >
              <CartButton />
            </Suspense>
          </div>
        </nav>
      </header>
      {/* La cinta: el remate de marca bajo la barra. Aparece aquí y sobre el
          pie, y en ningún otro lugar. */}
      <div aria-hidden="true" className="cinta" />
    </div>
  )
}
