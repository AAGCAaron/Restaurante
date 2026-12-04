"use client"

import { transferCart } from "@lib/data/customer"
import { ExclamationCircleSolid } from "@medusajs/icons"
import { StoreCart, StoreCustomer } from "@medusajs/types"
import { Button } from "@medusajs/ui"
import { useState } from "react"

function CartMismatchBanner(props: {
  customer: StoreCustomer
  cart: StoreCart
}) {
  const { customer, cart } = props
  const [isPending, setIsPending] = useState(false)
  const [actionText, setActionText] = useState("Intentar de nuevo")

  if (!customer || !!cart.customer_id) {
    return
  }

  const handleSubmit = async () => {
    try {
      setIsPending(true)
      setActionText("Pasando la canasta…")

      await transferCart()
    } catch {
      setActionText("Intentar de nuevo")
      setIsPending(false)
    }
  }

  return (
    <div className="mt-0 flex items-center justify-center gap-1 border-b-2 border-pollos-carbon/10 bg-pollos-amarillo p-2 text-center text-sm text-pollos-carbon small:gap-2 small:p-3">
      <div className="flex flex-col small:flex-row small:gap-2 gap-1 items-center">
        <span className="flex items-center gap-1">
          <ExclamationCircleSolid className="inline" />
          No pudimos pasar tu canasta a esta cuenta
        </span>

        <span>·</span>

        <Button
          variant="transparent"
          className="bg-transparent p-0 font-semibold text-pollos-ladrillo underline hover:bg-transparent focus:bg-transparent active:bg-transparent disabled:text-pollos-carbon/40"
          size="base"
          disabled={isPending}
          onClick={handleSubmit}
        >
          {actionText}
        </Button>
      </div>
    </div>
  )
}

export default CartMismatchBanner
