import { glifoDePlatillo } from "@lib/util/glifo-platillo"
import { HttpTypes } from "@medusajs/types"
import GlifoPlatilloIcon from "@modules/common/icons/glifo-platillo"
import Image from "next/image"

type ImageGalleryProps = {
  images: HttpTypes.StoreProductImage[]
  title?: string | null
  handle?: string | null
}

const ImageGallery = ({ images, title, handle }: ImageGalleryProps) => {
  // Mientras public/images/menu/ esté vacío, esta rama es la que se ve: sin
  // ella la columna izquierda del platillo queda en blanco.
  if (!images?.length) {
    return (
      <div className="papel-encerado flex aspect-[4/3] w-full items-center justify-center rounded-xl border-2 border-pollos-carbon/10">
        <GlifoPlatilloIcon
          glifo={glifoDePlatillo(handle)}
          className="h-[34%] w-auto text-pollos-carbon/35"
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-y-4">
      {images.map((image, index) => (
        <div
          key={image.id}
          id={image.id}
          className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border-2 border-pollos-carbon/10 bg-pollos-masa"
        >
          {!!image.url && (
            <Image
              src={image.url}
              priority={index === 0}
              className="absolute inset-0 object-cover object-center"
              alt={
                images.length > 1
                  ? `${title ?? ""} (${index + 1} de ${images.length})`
                  : title ?? ""
              }
              fill
              sizes="(max-width: 1024px) 100vw, 640px"
            />
          )}
        </div>
      ))}
    </div>
  )
}

export default ImageGallery
