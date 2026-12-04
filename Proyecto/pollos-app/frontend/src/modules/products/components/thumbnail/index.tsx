import { clx } from "@medusajs/ui"
import Image from "next/image"
import React from "react"

import { glifoDePlatillo } from "@lib/util/glifo-platillo"
import GlifoPlatilloIcon from "@modules/common/icons/glifo-platillo"

type ThumbnailProps = {
  thumbnail?: string | null
  // TODO: Fix image typings
  images?: any[] | null
  size?: "small" | "medium" | "large" | "full" | "square"
  isFeatured?: boolean
  className?: string
  /** Título del platillo: va al alt de la foto. */
  title?: string | null
  /** Handle del platillo: elige el pictograma cuando no hay foto. */
  handle?: string | null
  /** Esquinas redondeadas. Se apaga cuando la tarjeta ya recorta la imagen. */
  rounded?: boolean
  "data-testid"?: string
}

const Thumbnail: React.FC<ThumbnailProps> = ({
  thumbnail,
  images,
  size = "small",
  isFeatured,
  className,
  title,
  handle,
  rounded = true,
  "data-testid": dataTestid,
}) => {
  const initialImage = thumbnail || images?.[0]?.url

  return (
    <div
      className={clx(
        // 4:3 en vez del 9:16 de la plantilla: la comida se lee a lo ancho.
        // Un platillo en formato retrato se ve recortado y da hambre a nadie.
        "relative w-full overflow-hidden bg-pollos-masa",
        className,
        {
          "rounded-[10px]": rounded,
          "aspect-[4/3]": size !== "square",
          "aspect-square": size === "square",
          "w-[180px]": size === "small",
          "w-[290px]": size === "medium",
          "w-[440px]": size === "large",
          "w-full": size === "full",
        }
      )}
      data-testid={dataTestid}
    >
      <ImageOrPlaceholder image={initialImage} title={title} handle={handle} />
    </div>
  )
}

const ImageOrPlaceholder = ({
  image,
  title,
  handle,
}: Pick<ThumbnailProps, "title" | "handle"> & { image?: string }) =>
  image ? (
    <Image
      src={image}
      alt={title ?? ""}
      className="absolute inset-0 object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
      draggable={false}
      quality={80}
      sizes="(max-width: 512px) 50vw, (max-width: 1024px) 33vw, 300px"
      fill
    />
  ) : (
    // Hueco sin foto: papel encerado con el pictograma de la familia. Se lee
    // como el papel en que viene envuelto el pollo, no como una imagen rota.
    <div className="papel-encerado absolute inset-0 flex items-center justify-center">
      <GlifoPlatilloIcon
        glifo={glifoDePlatillo(handle)}
        className="h-[38%] w-auto text-pollos-carbon/40"
      />
    </div>
  )

export default Thumbnail
