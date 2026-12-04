import { VariantPrice } from "types/global"

export default async function PreviewPrice({ price }: { price: VariantPrice }) {
  if (!price) {
    return null
  }

  return (
    // El precio va en monoespaciada: es un dato de ticket, y alineado así se
    // compara de un vistazo entre tarjetas.
    <span className="flex items-baseline gap-x-2 font-mono">
      {price.price_type === "sale" && (
        <span
          className="text-[11px] text-pollos-carbon/45 line-through"
          data-testid="original-price"
        >
          {price.original_price}
        </span>
      )}
      <span
        className="text-[15px] font-medium text-pollos-rojo"
        data-testid="price"
      >
        {price.calculated_price}
      </span>
    </span>
  )
}
