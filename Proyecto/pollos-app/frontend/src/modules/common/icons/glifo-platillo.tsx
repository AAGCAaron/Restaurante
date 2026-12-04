import React from "react"

import { GlifoPlatillo } from "@lib/util/glifo-platillo"

type Props = {
  glifo: GlifoPlatillo
  className?: string
}

/*
 * Pictogramas de las cuatro familias del menú. Se usan en los huecos sin foto
 * (public/images/menu/ todavía está vacío): un grid de 24 platillos con el
 * mismo icono roto se ve descompuesto, y con un pictograma por familia se ve
 * intencional. En cuanto existan las fotos, dejan de aparecer solos.
 */
const TRAZOS: Record<GlifoPlatillo, React.ReactNode> = {
  entrada: (
    <>
      <path d="M6.6 11.5h10.8l-1.1 8.9a1.6 1.6 0 0 1-1.6 1.4H9.3a1.6 1.6 0 0 1-1.6-1.4z" />
      <path d="M6.9 14.6h10.2" />
      <path d="M9.4 11.5V5.6M12 11.5V3.8M14.6 11.5V6.4" />
    </>
  ),
  fuerte: (
    <>
      <circle cx="14.6" cy="9.4" r="5.3" />
      <path d="M10.9 13.1 7.9 16.1" />
      <circle cx="6.4" cy="17.6" r="2.2" />
    </>
  ),
  bebida: (
    <>
      <path d="M5.6 7.6h12.8" />
      <path d="M7 7.6h10l-1.2 12.5a1.7 1.7 0 0 1-1.7 1.5h-4.2a1.7 1.7 0 0 1-1.7-1.5z" />
      <path d="M13.8 7.6 15.6 3.2h2.4" />
    </>
  ),
  postre: (
    <>
      <path d="M8.6 11.4a3.8 3.8 0 0 1 1.1-5.3 3.6 3.6 0 0 1 5.2 1.1 3.7 3.7 0 0 1 .5 4.2" />
      <path d="M8.2 11.4h7.6l-3.2 9.9a.6.6 0 0 1-1.2 0z" />
    </>
  ),
}

const GlifoPlatilloIcon: React.FC<Props> = ({ glifo, className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className={className}
  >
    {TRAZOS[glifo]}
  </svg>
)

export default GlifoPlatilloIcon
