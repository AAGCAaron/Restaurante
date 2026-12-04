import { Heading, Text } from "@medusajs/ui"

import InteractiveLink from "@modules/common/components/interactive-link"

const EmptyCartMessage = () => {
  return (
    <div
      className="flex flex-col items-start justify-center px-2 py-24"
      data-testid="empty-cart-message"
    >
      <Heading
        level="h1"
        className="font-display text-[26px] uppercase leading-none tracking-[-0.01em] small:text-[32px]"
      >
        Tu canasta está vacía
      </Heading>
      <Text className="mb-6 mt-4 max-w-[36rem] leading-relaxed text-pollos-carbon/70">
        Empieza por el pollo y de ahí acomoda lo demás: entradas, bebida y
        postre.
      </Text>
      <div>
        <InteractiveLink href="/store">Ver el menú</InteractiveLink>
      </div>
    </div>
  )
}

export default EmptyCartMessage
