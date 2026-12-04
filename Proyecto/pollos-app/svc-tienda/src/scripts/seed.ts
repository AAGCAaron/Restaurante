// Seed de Los Pollos Hermanos (AGENTS.md §6.1).
//
// Lo ejecuta el Job "medusa-seed" en la sync-wave 2 de Argo CD:
//   npx medusa exec ./src/scripts/seed.ts
//
// Es idempotente: si ya hay productos, termina sin duplicar nada. Un Job de
// Argo CD puede volver a correr en cualquier sincronización.
//
// Al terminar imprime la Publishable API Key en stdout: se copia una sola vez
// al ConfigMap del frontend (MEDUSA_PUBLISHABLE_KEY).
import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { CATALOGO, TOTAL_PLATILLOS } from "../lib/catalogo"

const PAIS = "mx"
const MONEDA = "mxn"

export default async function seedPollosHermanos({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const salesChannelService = container.resolve(Modules.SALES_CHANNEL)
  const storeService = container.resolve(Modules.STORE)

  // ── Idempotencia ──────────────────────────────────────────────────────────
  // Se comprueba antes de tocar nada: si el catálogo ya está, lo único que
  // falta es volver a imprimir la llave.
  const { data: productosExistentes } = await query.graph({
    entity: "product",
    fields: ["id"],
    pagination: { skip: 0, take: 1 },
  })

  if (productosExistentes?.length) {
    logger.info(`El catálogo ya existe (${TOTAL_PLATILLOS} platillos esperados). Nada que sembrar.`)
    await asegurarLlave(container, query, logger, salesChannelService)
    return
  }

  logger.info("Sembrando tienda...")
  const [store] = await storeService.listStores()

  let [canal] = await salesChannelService.listSalesChannels({ name: "Pollos Hermanos" })
  if (!canal) {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: "Pollos Hermanos" }] },
    })
    canal = result[0]
  }

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        supported_currencies: [{ currency_code: MONEDA, is_default: true }],
        default_sales_channel_id: canal.id,
      },
    },
  })

  logger.info("Sembrando región México...")
  const { result: regiones } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "México",
          currency_code: MONEDA,
          countries: [PAIS],
          // Pago manual: la demo no integra pasarela real.
          payment_providers: ["pp_system_default"],
        },
      ],
    },
  })
  const region = regiones[0]

  await createTaxRegionsWorkflow(container).run({
    input: [{ country_code: PAIS, provider_id: "tp_system" }],
  })

  logger.info("Sembrando sucursal...")
  const { result: ubicaciones } = await createStockLocationsWorkflow(container).run({
    input: {
      locations: [
        {
          name: "Sucursal Centro",
          address: { city: "Ciudad de México", country_code: "MX", address_1: "Av. Juárez 1" },
        },
      ],
    },
  })
  const ubicacion = ubicaciones[0]

  await updateStoresWorkflow(container).run({
    input: { selector: { id: store.id }, update: { default_location_id: ubicacion.id } },
  })

  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: ubicacion.id },
    [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
  })

  let [perfilEnvio] = await fulfillment.listShippingProfiles({ type: "default" })
  if (!perfilEnvio) {
    const { result } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Perfil por defecto", type: "default" }] },
    })
    perfilEnvio = result[0]
  }

  const conjunto = await fulfillment.createFulfillmentSets({
    name: "Entregas Sucursal Centro",
    type: "shipping",
    service_zones: [{ name: "México", geo_zones: [{ country_code: PAIS, type: "country" }] }],
  })

  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: ubicacion.id },
    [Modules.FULFILLMENT]: { fulfillment_set_id: conjunto.id },
  })

  // Dos opciones, ambas de cumplimiento manual: "Para llevar" sin costo y
  // "A domicilio" con $35 (AGENTS.md §6.1).
  const reglas = [
    { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
    { attribute: "is_return", value: "false", operator: "eq" as const },
  ]

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: "Para llevar",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: conjunto.service_zones[0].id,
        shipping_profile_id: perfilEnvio.id,
        type: { label: "Para llevar", description: "Pasa por tu pedido a la sucursal.", code: "pickup" },
        prices: [{ currency_code: MONEDA, amount: 0 }, { region_id: region.id, amount: 0 }],
        rules: reglas,
      },
      {
        name: "A domicilio",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: conjunto.service_zones[0].id,
        shipping_profile_id: perfilEnvio.id,
        type: { label: "A domicilio", description: "Entrega en 30-45 minutos.", code: "delivery" },
        prices: [{ currency_code: MONEDA, amount: 35 }, { region_id: region.id, amount: 35 }],
        rules: reglas,
      },
    ],
  })

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: ubicacion.id, add: [canal.id] },
  })

  logger.info("Sembrando categorías y platillos...")
  const { result: categorias } = await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: CATALOGO.map((c) => ({ name: c.nombre, handle: c.handle, is_active: true })),
    },
  })

  const productos = CATALOGO.flatMap((categoria) => {
    const idCategoria = categorias.find((c) => c.name === categoria.nombre)!.id
    return categoria.platillos.map((p) => ({
      title: p.titulo,
      handle: p.handle,
      description: p.descripcion,
      category_ids: [idCategoria],
      status: ProductStatus.PUBLISHED,
      shipping_profile_id: perfilEnvio.id,
      images: [{ url: p.imagen }],
      sales_channels: [{ id: canal.id }],
      options: [{ title: "Presentación", values: ["Única"] }],
      variants: [
        {
          title: "Única",
          sku: p.handle.toUpperCase().replace(/-/g, "_"),
          options: { "Presentación": "Única" },
          // Un restaurante no lleva inventario por pieza: sin esto, cada
          // platillo necesitaría niveles de stock y el checkout fallaría con
          // "variant does not have inventory".
          manage_inventory: false,
          prices: [{ amount: p.precio, currency_code: MONEDA }],
        },
      ],
    }))
  })

  await createProductsWorkflow(container).run({ input: { products: productos } })
  logger.info(`Sembrados ${productos.length} platillos en ${categorias.length} categorías.`)

  await asegurarLlave(container, query, logger, salesChannelService)
}

// La Publishable API Key es lo único que el frontend no puede adivinar: se
// imprime en stdout para copiarla al ConfigMap (REEMPLAZAR_PUBLISHABLE_KEY).
//
// Sin un sales channel ligado, la tienda responde "Publishable key needs to
// have a sales channel configured" a TODAS las peticiones de catálogo. El
// enlace se comprueba en cada corrida porque Medusa crea una llave por su
// cuenta en algunas instalaciones, y esa llega sin canal.
async function asegurarLlave(container: any, query: any, logger: any, salesChannelService: any) {
  const [canal] = await salesChannelService.listSalesChannels({ name: "Pollos Hermanos" })
  if (!canal) {
    logger.warn("No existe el sales channel 'Pollos Hermanos'")
    return
  }

  const { data } = await query.graph({
    entity: "api_key",
    fields: ["id", "token", "type", "sales_channels.id"],
    filters: { type: "publishable" },
  })

  let llave = data?.[0]

  if (!llave) {
    const { result } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [{ title: "Tienda Pollos Hermanos", type: "publishable", created_by: "seed" }],
      },
    })
    llave = result[0]
  }

  // La llave debe quedar ligada SOLO a "Pollos Hermanos". Medusa crea al
  // arrancar una "Default Publishable API Key" ya ligada a su "Default Sales
  // Channel", y esa es la que se reutiliza aquí. Con dos canales, POST
  // /store/carts responde 400 ("has multiple associated sales channels") y no
  // se puede crear ningún carrito, ni desde el frontend ni desde k6.
  const ligados: string[] = (llave.sales_channels ?? []).map((c: any) => c.id)
  const add = ligados.includes(canal.id) ? [] : [canal.id]
  const remove = ligados.filter((id) => id !== canal.id)
  if (add.length || remove.length) {
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: llave.id, add, remove },
    })
    logger.info("Publishable API Key ligada solo al sales channel 'Pollos Hermanos'")
  }

  if (llave?.token) {
    logger.info("=".repeat(72))
    logger.info(`MEDUSA_PUBLISHABLE_KEY=${llave.token}`)
    logger.info("Cópiala al ConfigMap del frontend (tienda/frontend/kustomization.yaml)")
    logger.info("=".repeat(72))
  } else {
    logger.warn("No se encontró Publishable API Key")
  }
}
