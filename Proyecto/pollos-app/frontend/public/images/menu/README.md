# Imágenes del menú

Una imagen por platillo, con el mismo nombre que el `handle` del catálogo
(`svc-tienda/src/lib/catalogo.ts`). Por ejemplo:

```
alitas-hermanos.jpg   papas-a-la-francesa.jpg   cubeta-familiar.jpg   ...
```

Son locales a propósito: en la demo no debe depender de que haya internet
(AGENTS.md §6.4). Conviene dejarlas en 800×600 y por debajo de 150 KB cada
una, porque van dentro de la imagen del contenedor.

Mientras no existan, el catálogo apunta a rutas que devuelven 404 y la tienda
se ve sin fotos, pero funciona.
