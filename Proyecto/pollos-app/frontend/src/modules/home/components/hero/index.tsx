import LocalizedClientLink from "@modules/common/components/localized-client-link"

/*
 * El rótulo del mostrador.
 *
 * La plantilla tenía un bloque amarillo plano con el texto centrado. Aquí el
 * fondo es el pizarrón (carbón) y el amarillo pasa a ser la tinta: es el
 * cartel retroiluminado visto de noche, que es como se ve un local de pollo
 * desde la calle. La entrada ocurre una sola vez y escalonada —el texto sube
 * y el sello cae al final—, no un efecto distinto por elemento.
 */
const Hero = () => {
  return (
    <section className="sobre-carbon relative overflow-hidden bg-pollos-carbon">
      {/* Retroiluminación del rótulo: un solo gradiente, no una textura. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_18%_45%,rgba(255,199,0,0.13),transparent_70%)]"
      />

      <div className="content-container relative grid items-center gap-12 py-16 small:grid-cols-12 small:py-24">
        <div className="small:col-span-7">
          <p className="eyebrow animate-sube text-pollos-amarillo">
            A taste of family
          </p>

          <h1 className="mt-4 font-display text-[clamp(2.5rem,9vw,4.75rem)] uppercase leading-[0.92] tracking-[-0.015em] text-pollos-amarillo">
            <span className="block animate-sube [animation-delay:70ms]">
              Pollo frito
            </span>
            <span className="block animate-sube [animation-delay:140ms]">
              como debe ser
            </span>
          </h1>

          <p className="mt-6 max-w-[46ch] animate-sube text-[15px] leading-relaxed text-white/75 [animation-delay:210ms] small:text-base">
            Elige del menú, paga al recibir y sigue tu pedido desde la cocina
            hasta tu puerta.
          </p>

          <div className="mt-9 flex animate-sube flex-col gap-3 [animation-delay:280ms] xsmall:flex-row">
            <LocalizedClientLink
              href="/store"
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-pollos-rojo px-7 font-display text-[13px] uppercase tracking-[0.07em] text-white shadow-rotulo transition-[transform,background-color] duration-150 hover:-translate-y-0.5 hover:bg-[#9a1620] active:translate-y-0 active:shadow-none"
            >
              Ver el menú
            </LocalizedClientLink>
            <LocalizedClientLink
              href="/account/orders"
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg border-2 border-pollos-amarillo/55 px-7 font-display text-[13px] uppercase tracking-[0.07em] text-pollos-amarillo transition-colors duration-150 hover:border-pollos-amarillo hover:bg-pollos-amarillo hover:text-pollos-carbon"
            >
              Seguir mi pedido
            </LocalizedClientLink>
          </div>
        </div>

        {/* El sello del empaque. Decorativo: no repite información que el
            titular ya dio, y en móvil no entra sin apretar todo. */}
        <div
          aria-hidden="true"
          className="hidden small:col-span-5 small:flex small:justify-center"
        >
          <div className="animate-sello rotate-[-7deg] rounded-2xl border-[3px] border-pollos-amarillo/70 p-1">
            <div className="rounded-xl border border-pollos-amarillo/40 px-8 py-7 text-center">
              <p className="font-display text-[26px] uppercase leading-[1.05] tracking-[0.02em] text-pollos-amarillo">
                Receta
                <br />
                original
              </p>
              <p className="eyebrow mt-3 text-pollos-amarillo/70">
                de los hermanos
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default Hero
