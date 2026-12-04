import Medusa from "../../../common/icons/medusa"
import NextJs from "../../../common/icons/nextjs"

/*
 * Atribución del stack. En este proyecto además es información útil: la
 * materia evalúa justamente qué se usó para construirlo.
 */
const MedusaCTA = () => {
  return (
    <p className="flex items-center gap-x-2 font-mono text-[11px] text-white/45">
      Hecho con
      <a
        href="https://www.medusajs.com"
        target="_blank"
        rel="noreferrer"
        className="transition-opacity hover:opacity-100 opacity-70"
        aria-label="Medusa"
      >
        <Medusa fill="currentColor" className="fill-current" />
      </a>
      y
      <a
        href="https://nextjs.org"
        target="_blank"
        rel="noreferrer"
        className="transition-opacity hover:opacity-100 opacity-70"
        aria-label="Next.js"
      >
        <NextJs fill="currentColor" />
      </a>
    </p>
  )
}

export default MedusaCTA
