import { Heading, Text } from "@medusajs/ui"
import TransferActions from "@modules/order/components/transfer-actions"
import TransferImage from "@modules/order/components/transfer-image"

export default async function TransferPage({
  params,
}: {
  params: { id: string; token: string }
}) {
  const { id, token } = params

  return (
    <div className="flex flex-col gap-y-4 items-start w-2/5 mx-auto mt-10 mb-20">
      <TransferImage />
      <div className="flex flex-col gap-y-6">
        <Heading level="h1" className="text-xl text-zinc-900">
          Transferencia del pedido {id}
        </Heading>
        <Text className="text-zinc-600">
          Alguien pidió transferir tu pedido ({id}) a su cuenta. Si estás de
          acuerdo, acéptala con el botón de abajo.
        </Text>
        <div className="w-full h-px bg-zinc-200" />
        <Text className="text-zinc-600">
          Al aceptar, esa cuenta queda a cargo del pedido y tú dejas de verlo
          en Mis pedidos.
        </Text>
        <Text className="text-zinc-600">
          Si no reconoces la solicitud o prefieres conservar el pedido, no
          tienes que hacer nada.
        </Text>
        <div className="w-full h-px bg-zinc-200" />
        <TransferActions id={id} token={token} />
      </div>
    </div>
  )
}
