import { listCategories } from "@lib/data/categories"
import { listCollections } from "@lib/data/collections"
import { clx } from "@medusajs/ui"

import LocalizedClientLink from "@modules/common/components/localized-client-link"
import MedusaCTA from "@modules/layout/components/medusa-cta"

export default async function Footer() {
  const { collections } = await listCollections({
    fields: "*products",
  })
  const productCategories = await listCategories()

  return (
    <footer className="sobre-carbon mt-16 w-full bg-pollos-carbon text-white/65 small:mt-24">
      {/* Segunda y última aparición de la cinta: cierra la página igual que
          la abre. */}
      <div aria-hidden="true" className="cinta" />

      <div className="content-container flex w-full flex-col">
        <div className="flex flex-col justify-between gap-y-12 py-14 small:flex-row small:py-16">
          <div className="max-w-[30ch]">
            <LocalizedClientLink
              href="/"
              className="rotulo text-[19px] text-pollos-amarillo"
            >
              Los Pollos Hermanos
            </LocalizedClientLink>
            <p className="mt-4 text-small-regular leading-relaxed text-white/55">
              Pollo frito, entradas, bebidas y postres. Pides en línea, pagas
              al recibir y sigues tu pedido desde la cocina.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-10 text-small-regular small:grid-cols-3 md:gap-x-16">
            {productCategories && productCategories?.length > 0 && (
              <div className="flex flex-col gap-y-3">
                <span className="eyebrow text-pollos-amarillo">El menú</span>
                <ul className="grid grid-cols-1 gap-2" data-testid="footer-categories">
                  {productCategories?.slice(0, 6).map((c) => {
                    if (c.parent_category) {
                      return
                    }

                    const children =
                      c.category_children?.map((child) => ({
                        name: child.name,
                        handle: child.handle,
                        id: child.id,
                      })) || null

                    return (
                      <li className="flex flex-col gap-2" key={c.id}>
                        <LocalizedClientLink
                          className={clx(
                            "transition-colors hover:text-pollos-amarillo",
                            children && "font-medium text-white/80"
                          )}
                          href={`/categories/${c.handle}`}
                          data-testid="category-link"
                        >
                          {c.name}
                        </LocalizedClientLink>
                        {children && (
                          <ul className="ml-3 grid grid-cols-1 gap-2">
                            {children.map((child) => (
                              <li key={child.id}>
                                <LocalizedClientLink
                                  className="transition-colors hover:text-pollos-amarillo"
                                  href={`/categories/${child.handle}`}
                                  data-testid="category-link"
                                >
                                  {child.name}
                                </LocalizedClientLink>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {collections && collections.length > 0 && (
              <div className="flex flex-col gap-y-3">
                <span className="eyebrow text-pollos-amarillo">Secciones</span>
                <ul className="grid grid-cols-1 gap-2">
                  {collections?.slice(0, 6).map((c) => (
                    <li key={c.id}>
                      <LocalizedClientLink
                        className="transition-colors hover:text-pollos-amarillo"
                        href={`/collections/${c.handle}`}
                      >
                        {c.title}
                      </LocalizedClientLink>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col gap-y-3">
              <span className="eyebrow text-pollos-amarillo">Tu pedido</span>
              <ul className="grid grid-cols-1 gap-y-2">
                <li>
                  <LocalizedClientLink
                    href="/store"
                    className="transition-colors hover:text-pollos-amarillo"
                  >
                    Todo el menú
                  </LocalizedClientLink>
                </li>
                <li>
                  <LocalizedClientLink
                    href="/cart"
                    className="transition-colors hover:text-pollos-amarillo"
                  >
                    Mi canasta
                  </LocalizedClientLink>
                </li>
                <li>
                  <LocalizedClientLink
                    href="/account/orders"
                    className="transition-colors hover:text-pollos-amarillo"
                  >
                    Seguir mi pedido
                  </LocalizedClientLink>
                </li>
                <li>
                  <LocalizedClientLink
                    href="/account"
                    className="transition-colors hover:text-pollos-amarillo"
                  >
                    Mi cuenta
                  </LocalizedClientLink>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-y-4 border-t border-white/10 py-7 text-white/45 xsmall:flex-row xsmall:items-center xsmall:justify-between">
          <p className="font-mono text-[11px] leading-relaxed">
            © {new Date().getFullYear()} Los Pollos Hermanos · Proyecto
            académico, Facultad de Ingeniería, UNAM.
          </p>
          <MedusaCTA />
        </div>
      </div>
    </footer>
  )
}
