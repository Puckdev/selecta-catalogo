# SELECTA — Catálogo digital

Catálogo estático para presentar y consultar productos de cuidado personal en Cienfuegos. Está construido con HTML, CSS y JavaScript puro: no necesita Django, base de datos, Node.js ni instalación de dependencias.

## Abrir localmente

1. Descarga y extrae la carpeta `SELECTA-catalogo`.
2. Abre `index.html` con doble clic para revisar el sitio.
3. Para editar, abre la carpeta en Visual Studio Code.

## Configurar antes de compartir

1. Abre `js/config.js` y configura el número de WhatsApp real en formato internacional, solo dígitos.
2. Revisa `demoMode`. Déjalo en `true` mientras existan datos ficticios: los precios se identificarán como muestra y la ficha advertirá que la información es ilustrativa.
3. Sustituye los productos y fotografías de ejemplo por datos e imágenes reales.
4. Confirma la moneda en `currency` (el proyecto está configurado inicialmente en CUP como ejemplo).
5. Revisa textos, cobertura de entrega, precios, disponibilidad y documentación comercial/sanitaria antes de ofrecer productos.

No publiques datos privados, credenciales, contraseñas ni números bancarios en el repositorio. Recuerda que un sitio GitHub Pages es público en Internet.

## Cómo añadir productos

La lista está en `js/products.js`. Cada producto tiene un bloque con `id`, `slug`, `name`, `category`, `price`, `stockStatus`, `image`, descripciones, etiquetas y un objeto `details` ampliado.

La ficha de producto puede mostrar marca, tipo, presentación, contenido neto, fabricante, origen, aroma, textura, indicaciones, ingredientes, modo de empleo, precauciones, conservación, lote y vencimiento. Si un dato no aplica, puedes dejarlo vacío (`""`) y no se mostrará.

**Guía paso a paso:** abre `GUIA-AGREGAR-PRODUCTOS.md`. Incluye una plantilla completa lista para copiar y adaptar.

## Disponibilidad

- `available`: en existencia.
- `on-order`: bajo pedido.
- `out`: agotado.

`stockCount` es interno y no muestra la cantidad exacta al público.

## Publicar en GitHub Pages

GitHub Pages puede alojar este sitio estático. Con GitHub Free, el repositorio utilizado para Pages debe ser público. El sitio publicado es visible públicamente, incluso si un plan permite que el repositorio sea privado.

1. Crea o inicia sesión en una cuenta de GitHub.
2. Crea un repositorio nuevo llamado `selecta-catalogo` y selecciona **Public**.
3. En tu computadora, extrae el ZIP. Abre la carpeta `SELECTA-catalogo`.
4. Sube **el contenido de esa carpeta** al nivel principal del repositorio: `index.html`, `css`, `js`, `assets`, `README.md`, `.nojekyll` y la guía. No subas una carpeta contenedora adicional; `index.html` debe quedar en la raíz del repositorio.
5. En GitHub abre **Settings → Pages**.
6. En **Build and deployment**, elige **Deploy from a branch**.
7. Selecciona la rama `main` y la carpeta `/(root)`, y pulsa **Save**.
8. Espera a que termine el despliegue. En esa misma sección GitHub mostrará el enlace **Visit site**. La dirección suele tener esta forma: `https://TU-USUARIO.github.io/selecta-catalogo/`.

Los nombres exactos de algunas opciones pueden cambiar en la interfaz de GitHub. La guía oficial está enlazada más abajo.

### Actualizar el catálogo después

Cuando edites `js/products.js`, reemplaces una fotografía o cambies un archivo, vuelve al repositorio de GitHub y sube el archivo actualizado conservando su misma ruta. Cada cambio en la rama y carpeta configuradas dispara una nueva publicación.

### Importante sobre GitHub Pages

GitHub Pages sirve archivos estáticos. No tiene un panel para agregar productos desde la web, no guarda pedidos ni inventario y no procesa pagos. Los cambios se hacen en los archivos del proyecto y se vuelven a publicar. Para tener un panel de administración más adelante será necesario incorporar un CMS o un backend.

## Archivos del proyecto

```text
SELECTA-catalogo/
├── index.html
├── README.md
├── GUIA-AGREGAR-PRODUCTOS.md
├── .nojekyll
├── css/
│   └── styles.css
├── js/
│   ├── config.js
│   ├── products.js
│   └── app.js
└── assets/
    ├── selecta-mark.svg
    └── images/
```

## Estado de esta versión

Es un catálogo demostrativo y editable. No incluye panel administrativo, almacenamiento de pedidos, actualización automática de inventario, autenticación ni pagos. Los productos, precios, marcas, presentaciones, contenidos y existencias de muestra son ficticios; deben reemplazarse antes de vender.

## Documentación oficial

- [Crear un sitio con GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
- [Configurar la fuente de publicación](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
