// Catálogo de Los Pollos Hermanos: 4 categorías × 6 platillos = 24 platillos
// exactos (AGENTS.md §6.1). Vive aparte del seed para poder probarlo sin
// levantar Medusa ni la base de datos.

export type Platillo = {
  titulo: string
  handle: string
  descripcion: string
  precio: number // MXN
  imagen: string // ruta relativa servida por el frontend
}

export type Categoria = {
  nombre: string
  handle: string
  platillos: Platillo[]
}

// Las imágenes son locales (frontend/public/images/menu/): en la demo no se
// depende de que haya internet.
const img = (archivo: string) => `/images/menu/${archivo}`

export const CATALOGO: Categoria[] = [
  {
    nombre: "Entradas",
    handle: "entradas",
    platillos: [
      { titulo: "Alitas Hermanos (6 pz)", handle: "alitas-hermanos", descripcion: "Seis alitas marinadas con la receta de la casa, crujientes por fuera y jugosas por dentro.", precio: 119, imagen: img("alitas-hermanos.jpg") },
      { titulo: "Papas a la francesa", handle: "papas-a-la-francesa", descripcion: "Papas doradas con sal de mar, servidas calientes.", precio: 59, imagen: img("papas-a-la-francesa.jpg") },
      { titulo: "Aros de cebolla", handle: "aros-de-cebolla", descripcion: "Aros de cebolla capeados, acompañados de aderezo ranch.", precio: 69, imagen: img("aros-de-cebolla.jpg") },
      { titulo: "Ensalada de col", handle: "ensalada-de-col", descripcion: "Col y zanahoria rallada con aderezo cremoso, fría y crujiente.", precio: 45, imagen: img("ensalada-de-col.jpg") },
      { titulo: "Elote asado", handle: "elote-asado", descripcion: "Elote a la parrilla con mantequilla, queso y chile piquín.", precio: 49, imagen: img("elote-asado.jpg") },
      { titulo: "Puré con gravy", handle: "pure-con-gravy", descripcion: "Puré de papa cremoso bañado en gravy de la casa.", precio: 55, imagen: img("pure-con-gravy.jpg") },
    ],
  },
  {
    nombre: "Platos fuertes",
    handle: "platos-fuertes",
    platillos: [
      { titulo: "Pollo frito clásico (2 pz)", handle: "pollo-frito-clasico", descripcion: "Dos piezas de pollo con el empanizado original de los hermanos.", precio: 139, imagen: img("pollo-frito-clasico.jpg") },
      { titulo: "Pollo frito picante (2 pz)", handle: "pollo-frito-picante", descripcion: "Dos piezas marinadas en chile de árbol y especias.", precio: 149, imagen: img("pollo-frito-picante.jpg") },
      { titulo: "Cubeta familiar (8 pz)", handle: "cubeta-familiar", descripcion: "Ocho piezas de pollo para compartir. La favorita de los domingos.", precio: 429, imagen: img("cubeta-familiar.jpg") },
      { titulo: "Sándwich de pollo crujiente", handle: "sandwich-de-pollo", descripcion: "Filete empanizado, pepinillos y mayonesa de chipotle en pan brioche.", precio: 129, imagen: img("sandwich-de-pollo.jpg") },
      { titulo: "Tiras de pollo (5 pz)", handle: "tiras-de-pollo", descripcion: "Cinco tiras de pechuga empanizada con salsa a elegir.", precio: 135, imagen: img("tiras-de-pollo.jpg") },
      { titulo: "Combo Hermanos", handle: "combo-hermanos", descripcion: "Pollo frito, dos guarniciones y bebida. El combo completo.", precio: 199, imagen: img("combo-hermanos.jpg") },
    ],
  },
  {
    nombre: "Bebidas",
    handle: "bebidas",
    platillos: [
      { titulo: "Limonada de la casa", handle: "limonada-de-la-casa", descripcion: "Limonada natural preparada al momento.", precio: 39, imagen: img("limonada-de-la-casa.jpg") },
      { titulo: "Horchata", handle: "horchata", descripcion: "Agua de horchata con canela, bien fría.", precio: 39, imagen: img("horchata.jpg") },
      { titulo: "Agua de jamaica", handle: "agua-de-jamaica", descripcion: "Jamaica natural, poco dulce.", precio: 39, imagen: img("agua-de-jamaica.jpg") },
      { titulo: "Refresco 600 ml", handle: "refresco-600-ml", descripcion: "Refresco embotellado de 600 ml.", precio: 35, imagen: img("refresco-600-ml.jpg") },
      { titulo: "Té helado", handle: "te-helado", descripcion: "Té negro helado con limón.", precio: 39, imagen: img("te-helado.jpg") },
      { titulo: "Café americano", handle: "cafe-americano", descripcion: "Café de olla filtrado, servido caliente.", precio: 35, imagen: img("cafe-americano.jpg") },
    ],
  },
  {
    nombre: "Postres",
    handle: "postres",
    platillos: [
      { titulo: "Pay de limón", handle: "pay-de-limon", descripcion: "Rebanada de pay de limón con base de galleta.", precio: 59, imagen: img("pay-de-limon.jpg") },
      { titulo: "Brownie con helado", handle: "brownie-con-helado", descripcion: "Brownie tibio de chocolate con una bola de helado de vainilla.", precio: 69, imagen: img("brownie-con-helado.jpg") },
      { titulo: "Churros con cajeta", handle: "churros-con-cajeta", descripcion: "Churros recién hechos con cajeta para remojar.", precio: 55, imagen: img("churros-con-cajeta.jpg") },
      { titulo: "Flan napolitano", handle: "flan-napolitano", descripcion: "Flan casero con caramelo.", precio: 55, imagen: img("flan-napolitano.jpg") },
      { titulo: "Helado de vainilla", handle: "helado-de-vainilla", descripcion: "Dos bolas de helado de vainilla.", precio: 45, imagen: img("helado-de-vainilla.jpg") },
      { titulo: "Galleta gigante", handle: "galleta-gigante", descripcion: "Galleta de chispas de chocolate recién horneada.", precio: 45, imagen: img("galleta-gigante.jpg") },
    ],
  },
]

export const TOTAL_PLATILLOS = CATALOGO.reduce((n, c) => n + c.platillos.length, 0)
