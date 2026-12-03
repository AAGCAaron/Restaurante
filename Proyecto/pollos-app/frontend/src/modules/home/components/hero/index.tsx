import { Heading, Text } from "@medusajs/ui"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

const Hero = () => {
  return (
    <div className="h-[60vh] w-full border-b border-ui-border-base relative bg-[#FFC700]">
      <div className="absolute inset-0 z-10 flex flex-col justify-center items-center text-center small:p-32 gap-6">
        <span>
          <Heading
            level="h1"
            className="text-4xl leading-tight text-[#1B1B1B] font-bold tracking-tight"
          >
            Los Pollos Hermanos
          </Heading>
          <Heading
            level="h2"
            className="text-2xl leading-10 text-[#B01E28] font-normal"
          >
            Pollo frito como debe ser
          </Heading>
        </span>
        <Text className="max-w-xl text-[#1B1B1B]">
          Pide en línea, paga al recibir y sigue tu pedido desde la cocina hasta
          tu mesa.
        </Text>
        <LocalizedClientLink
          href="/store"
          className="rounded-md bg-[#B01E28] px-6 py-3 text-white font-semibold hover:bg-[#8d1820] transition-colors"
        >
          Ver el menú
        </LocalizedClientLink>
      </div>
    </div>
  )
}

export default Hero
