# Cómo añadir productos a SELECTA

No necesitas Django ni una base de datos para modificar este catálogo. Los productos se guardan en `js/products.js`.

## Añadir un producto en 7 pasos

1. Abre la carpeta `SELECTA-catalogo` en Visual Studio Code.
2. Abre `js/products.js`.
3. Busca el último producto del arreglo `window.SELECTA_PRODUCTS`.
4. Copia desde la llave `{` que abre ese producto hasta su llave `}` de cierre.
5. Pega la copia justo después, separando los dos productos con una coma.
6. Cambia el `id`, `slug`, nombre, categoría, precio, disponibilidad, imagen y todos los detalles.
7. Guarda el archivo y recarga la página en el navegador.

**Importante:** el último producto del archivo no lleva coma después de su llave final; los productos anteriores sí. Cada `id` y cada `slug` deben ser únicos.

## Plantilla de producto

Copia este bloque dentro del arreglo `window.SELECTA_PRODUCTS` y reemplaza los textos de ejemplo:

```js
{
  id: "SEL-009",
  slug: "nombre-del-producto",
  name: "Nombre comercial del producto",
  category: "aceites",
  categoryLabel: "Aceites naturales",
  price: 1500,
  stockStatus: "available",
  stockCount: 3,
  image: "assets/images/nombre-foto.webp",
  imageAlt: "Descripción breve de la fotografía",
  shortDescription: "Resumen corto que se verá en la tarjeta.",
  description: "Descripción completa y objetiva del producto.",
  size: "100 ml",
  origin: "País de origen confirmado",
  featured: false,
  tags: ["palabra", "clave", "producto"],
  details: {
    brand: "Marca real",
    productType: "Tipo de producto",
    presentation: "Frasco, tarro, pastilla, caja...",
    netContent: "100 ml / 100 g",
    manufacturer: "Fabricante o responsable indicado en la etiqueta",
    scent: "Aroma, si está declarado",
    texture: "Textura, si procede",
    suitableFor: "Tipo de cabello/piel o uso declarado por el fabricante",
    ingredients: "Lista exacta de ingredientes de la etiqueta",
    howToUse: "Modo de empleo exacto del fabricante",
    precautions: "Advertencias y precauciones de la etiqueta",
    storage: "Condiciones de conservación",
    batch: "Cómo se identificará o comprobará el lote",
    expiry: "Fecha de vencimiento o duración indicada en el envase"
  }
}
```

## Valores permitidos

### Categoría (`category`)

- `aceites` — Aceites naturales.
- `jabones` — Jabones especiales.
- `cabello` — Cuidado capilar.
- `piel` — Cuidado de la piel.
- `combos` — Combos.

Si necesitas una categoría nueva, hay que añadirla también en `js/app.js` y en los botones de categorías de `index.html`.

### Disponibilidad (`stockStatus`)

- `available` — En existencia.
- `on-order` — Bajo pedido.
- `out` — Agotado.

`stockCount` es una cantidad interna de referencia; el catálogo no publica el número exacto de unidades.

## Añadir la fotografía

1. Prepara una foto propia o que tengas permiso para utilizar.
2. Recórtala preferiblemente en formato cuadrado, con buena luz y el producto centrado.
3. Guarda la imagen en `assets/images/`, por ejemplo `aceite-jojoba-100ml.webp`.
4. Cambia `image` para que coincida exactamente con la ruta y el nombre del archivo.
5. Escribe una descripción accesible en `imageAlt`.

Usa nombres de archivo en minúsculas, sin espacios ni acentos. WebP suele reducir el peso de las fotografías.

## Antes de publicar un producto real

- Verifica marca, fabricante, país de origen, presentación y contenido neto.
- Copia ingredientes, modo de empleo, precauciones y conservación desde la etiqueta o documentación fiable.
- Comprueba lote y fecha de vencimiento de la unidad que vas a entregar.
- Confirma precio, moneda y disponibilidad.
- No inventes beneficios terapéuticos, certificaciones ni resultados cosméticos.
- Revisa los requisitos sanitarios y comerciales aplicables al producto.

## ¿Puedo crear productos desde la propia página?

No en esta versión. Es un sitio estático: no tiene panel privado ni servidor que guarde cambios. Para añadir o modificar un producto, editas `js/products.js` y vuelves a subir el archivo a GitHub. La web publicada se actualizará al desplegar el cambio.

Más adelante se puede añadir un panel de administración conectado a una base de datos o un CMS. Eso permitiría crear y editar productos mediante formularios, sin tocar código.
