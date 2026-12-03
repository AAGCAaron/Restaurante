# Imágenes del menú

Una imagen por platillo, con el mismo nombre que el `handle` del catálogo
(`svc-tienda/src/lib/catalogo.ts`).

Los 24 archivos, en el orden del menú:

**Entradas**

- `alitas-hermanos.jpg`
- `papas-a-la-francesa.jpg`
- `aros-de-cebolla.jpg`
- `ensalada-de-col.jpg`
- `elote-asado.jpg`
- `pure-con-gravy.jpg`

**Platos fuertes**

- `pollo-frito-clasico.jpg`
- `pollo-frito-picante.jpg`
- `cubeta-familiar.jpg`
- `sandwich-de-pollo.jpg`
- `tiras-de-pollo.jpg`
- `combo-hermanos.jpg`

**Bebidas**

- `limonada-de-la-casa.jpg`
- `horchata.jpg`
- `agua-de-jamaica.jpg`
- `refresco-600-ml.jpg`
- `te-helado.jpg`
- `cafe-americano.jpg`

**Postres**

- `pay-de-limon.jpg`
- `brownie-con-helado.jpg`
- `churros-con-cajeta.jpg`
- `flan-napolitano.jpg`
- `helado-de-vainilla.jpg`
- `galleta-gigante.jpg`

Son locales a propósito: en la demo no debe depender de que haya internet
(AGENTS.md §6.4). Conviene dejarlas en 800×600 y por debajo de 150 KB cada
una, porque van dentro de la imagen del contenedor.

Mientras no existan, el catálogo apunta a rutas que devuelven 404 y la tienda
se ve sin fotos, pero funciona.
