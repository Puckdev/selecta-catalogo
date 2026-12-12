# SELECTA

Catálogo web de productos de cuidado personal, belleza y bienestar. Los pedidos se hacen por WhatsApp. Es un sitio estático (HTML, CSS y JavaScript, sin servidor ni base de datos) que se publica en GitHub Pages.

Web: https://puckdev.github.io/selecta-catalogo/

## Qué tiene

- Catálogo con búsqueda, categorías, filtro de disponibilidad, orden y favoritos.
- «Mi lista»: el cliente reúne varios productos y los envía en un solo mensaje de WhatsApp.
- Ficha de cada producto con enlace propio.
- Panel de administración en `/admin/` para crear, editar y borrar productos sin tocar código.
- Funciona con conexión lenta y mantiene lo último que cargó si se pierde la señal.

## Estructura

```
index.html          página principal
404.html            página de error
sw.js               caché para conexiones lentas
site.webmanifest    datos para instalar la web en el móvil
robots.txt
sitemap.xml
css/styles.css
js/app.js           lógica del catálogo
js/config.js        contacto, moneda, categorías (lo escribe el panel)
js/products.js      lista de productos (lo escribe el panel)
admin/              panel de administración
assets/             logo, iconos e imágenes
```

`js/config.js` y `js/products.js` son los datos del sitio. Se pueden editar a mano, pero lo normal es usar el panel.

## Panel de administración

Está en `https://puckdev.github.io/selecta-catalogo/admin/`. No hay ningún enlace hacia él desde la web y no aparece en buscadores.

Desde ahí puedes:

- Crear, editar, duplicar y eliminar productos (con foto, precio, categoría, detalles).
- Cambiar la disponibilidad y marcar destacados desde la propia lista.
- Crear, renombrar y ordenar categorías.
- Poner el número de WhatsApp, el horario y las redes.
- Quitar de una vez los productos de ejemplo.
- Ver en la pestaña **Lanzamiento** qué falta antes de abrir la web al público.
- Descargar una copia de seguridad en JSON.

Los productos nuevos aparecen primero en el catálogo; los destacados van por delante de todos y los agotados al final.

Los cambios se acumulan como borrador en el navegador y se envían al repositorio con **Publicar cambios**. La web se actualiza uno o dos minutos después.

### Conectar el panel

El panel guarda en GitHub usando un token personal. Se crea una sola vez:

1. En la pantalla de acceso del panel, pulsa «Crear el token en GitHub». El formulario ya viene con el nombre, el permiso `Contents: Read and write` y 180 días de vigencia.
2. En «Repository access» elige «Only select repositories» y marca `selecta-catalogo`.
3. Pulsa «Generate token», copia el valor y pégalo en el panel.

Con «Recordar en este dispositivo» marcado no hay que pegarlo cada vez (no lo marques en un equipo compartido). Cuando el token venza, se repite el proceso. No lo compartas ni lo subas al repositorio. Si crees que alguien lo vio, bórralo en GitHub y crea otro.

## Antes de dar el enlace a clientes

La pestaña **Lanzamiento** del panel revisa automáticamente lo esencial (WhatsApp, modo de ejemplo, productos de ejemplo, fotos, cambios sin publicar). Además, a mano:

- [ ] Probar el WhatsApp desde un teléfono, con un producto y con «Mi lista».
- [ ] Revisar los textos de «Nosotros», entregas y preguntas frecuentes en `index.html`.
- [ ] Compartir el enlace en WhatsApp y comprobar que sale la imagen y el título.
- [ ] Abrir la web desde un móvil con datos y comprobar que carga bien.

## Fotos

Las fotos se recortan en cuadrado y se pasan a WebP (760 px) al subirlas desde el panel. Si prefieres subirlas a mano, deja los archivos en `assets/images/` y usa ese mismo formato.

## Seguridad

- El repositorio puede ser público: cualquiera puede verlo y copiarlo, pero solo quien tenga permiso de escritura puede cambiarlo. Los cambios de otras personas solo llegan por pull request, que tú decides si aceptas.
- Activa la verificación en dos pasos en la cuenta de GitHub. Es lo que más protege el sitio.
- La web aplica una política de contenido (CSP) que bloquea scripts de otros orígenes, y el panel solo puede conectarse a `api.github.com`.
- En el repositorio no hay contraseñas ni claves. Los datos de contacto que se publican son los del propio sitio.
- GitHub Pages no permite configurar cabeceras HTTP propias. Si algún día se pone un dominio detrás de Cloudflare, se pueden añadir.

## Dominio propio

No es obligatorio. El enlace de `github.io` funciona con HTTPS sin coste. Si más adelante se compra un dominio, se configura en Settings → Pages → Custom domain y se actualiza `siteUrl` en Ajustes del panel y las direcciones de `index.html`, `robots.txt`, `sitemap.xml` y los enlaces de `404.html`.

## Probar en local

```
python3 -m http.server 8000
```

y abrir http://localhost:8000. El panel necesita conexión a internet para hablar con GitHub.
