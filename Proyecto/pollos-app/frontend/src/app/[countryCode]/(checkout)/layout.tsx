import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ChevronDown from "@modules/common/icons/chevron-down"

export default function CheckoutLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="relative w-full bg-white small:min-h-screen">
      {/*
        El checkout conserva la misma barra que el resto: pagar es el momento
        en que menos conviene que el cliente sienta que cambió de sitio. Solo
        se le quitan el menú y la canasta, que aquí distraen.
      */}
      <div className="sobre-carbon">
        <div className="h-16 bg-pollos-carbon">
          <nav className="content-container flex h-full items-center justify-between">
            <LocalizedClientLink
              href="/cart"
              className="flex min-h-[44px] flex-1 basis-0 items-center gap-x-1 text-small-semi uppercase text-white/70 transition-colors hover:text-pollos-amarillo"
              data-testid="back-to-cart-link"
            >
              <ChevronDown className="rotate-90" size={16} />
              <span className="hidden small:block">Volver a la canasta</span>
              <span className="block small:hidden">Canasta</span>
            </LocalizedClientLink>

            <LocalizedClientLink
              href="/"
              className="rotulo text-[15px] text-pollos-amarillo transition-colors hover:text-pollos-amarillo-claro xsmall:text-[19px]"
              data-testid="store-link"
            >
              Los Pollos Hermanos
            </LocalizedClientLink>

            <div className="flex-1 basis-0" />
          </nav>
        </div>
        <div aria-hidden="true" className="cinta" />
      </div>

      <div className="relative" data-testid="checkout-container">
        {children}
      </div>
    </div>
  )
}
