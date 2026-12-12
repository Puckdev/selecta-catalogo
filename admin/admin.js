(() => {
  "use strict";

  const DEFAULT_REPO = { owner: "puckdev", repo: "selecta-catalogo", branch: "main" };
  const PRODUCTS_PATH = "js/products.js";
  const CONFIG_PATH = "js/config.js";
  const IMAGE_DIR = "assets/images/";
  const UPLOAD_PREFIX = "p-";
  const PLACEHOLDER = "assets/images/sin-foto.webp";
  const SYMBOLS = ["✳", "◉", "▰", "〰", "✧", "◇", "○", "◈", "✦", "❖", "☘", "♡"];
  const STOCK = { available: "En existencia", "on-order": "Bajo pedido", out: "Agotado" };

  const $ = (sel, root = document) => root.querySelector(sel);
  const root = $("#root");
  const dialog = $("#dialog");

  const S = {
    conn: null,
    remote: { products: null, config: null },
    products: [],
    config: {},
    images: new Map(),   // ruta -> { b64, type } (fotos nuevas sin publicar)
    tab: "productos",
    filter: { q: "", cat: "" }
  };

  // ---------- DOM ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    let value;
    for (const [key, val] of Object.entries(attrs || {})) {
      if (val === null || val === undefined || val === false) continue;
      if (key === "class") el.className = val;
      else if (key.startsWith("on")) el.addEventListener(key.slice(2), val);
      else if (key === "value") value = val;
      else if (key in el && key !== "list") el[key] = val;
      else el.setAttribute(key, val === true ? "" : val);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    if (value !== undefined) el.value = value;
    return el;
  }

  let toastTimer;
  function toast(message) {
    const box = $("#toast");
    box.textContent = message;
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove("show"), 3600);
  }

  // ---------- Utilidades ----------
  const slugify = text => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

  const clone = value => JSON.parse(JSON.stringify(value));
  const isSafeImage = path => /^assets\/images\/[a-z0-9._-]+$/i.test(path || "");
  const categories = () => Array.isArray(S.config.categories) ? S.config.categories : [];
  const categoryName = id => (categories().find(c => c.id === id) || {}).label || "Sin categoría";

  function imageSrc(path) {
    const pending = S.images.get(path);
    if (pending) return `data:${pending.type};base64,${pending.b64}`;
    return isSafeImage(path) ? `../${path}` : `../${PLACEHOLDER}`;
  }

  function formatPrice(value) {
    if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "Precio por consultar";
    return `${Number(value).toLocaleString("es")} ${S.config.currency || "CUP"}`;
  }

  function utf8ToB64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  function b64ToUtf8(b64) {
    const binary = atob(b64.replace(/\s/g, ""));
    return new TextDecoder().decode(Uint8Array.from(binary, ch => ch.charCodeAt(0)));
  }

  const serializeProducts = list => `window.SELECTA_PRODUCTS = ${JSON.stringify(list, null, 2)};\n`;
  const serializeConfig = cfg => `window.SELECTA_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;

  function parseWrapped(text, open, close) {
    const start = text.indexOf(open);
    const end = text.lastIndexOf(close);
    if (start < 0 || end <= start) throw new Error("No se pudo leer el archivo del repositorio.");
    return JSON.parse(text.slice(start, end + 1));
  }

  function usedImages() {
    return new Set(S.products.map(p => p.image).filter(Boolean));
  }

  // ---------- GitHub ----------
  async function gh(path, options = {}) {
    const { owner, repo, token } = S.conn;
    let response;
    try {
      response = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
        ...options,
        cache: "no-store",
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          Authorization: `Bearer ${token}`,
          ...(options.body ? { "Content-Type": "application/json" } : {})
        }
      });
    } catch {
      const error = new Error("Sin conexión con GitHub. Revisa tu internet e inténtalo de nuevo.");
      error.status = 0;
      throw error;
    }
    if (!response.ok) {
      let detail = "";
      try { detail = (await response.json()).message || ""; } catch { /* sin detalle */ }
      const messages = {
        401: "El token no es válido o ya venció. Crea uno nuevo.",
        403: "El token no tiene permiso para modificar este repositorio, o se alcanzó el límite de GitHub. Revisa que tenga «Contents: Read and write».",
        404: "No se encontró el repositorio, el archivo o el token no tiene acceso.",
        409: "El archivo cambió en GitHub mientras trabajabas.",
        422: "GitHub rechazó el cambio (el archivo puede haber cambiado)."
      };
      const error = new Error(messages[response.status] || `Error de GitHub (${response.status}). ${detail}`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  const refQuery = () => `?ref=${encodeURIComponent(S.conn.branch)}`;

  async function getFile(path) {
    const data = await gh(`/contents/${path}${refQuery()}`);
    return { sha: data.sha, text: b64ToUtf8(data.content || "") };
  }

  function putFile(path, contentB64, message, sha) {
    return gh(`/contents/${path}`, {
      method: "PUT",
      body: JSON.stringify({ message, content: contentB64, branch: S.conn.branch, ...(sha ? { sha } : {}) })
    });
  }

  // ---------- Borrador local ----------
  const draftKey = () => `selecta-draft:${S.conn.owner}/${S.conn.repo}`;

  function persistDraft() {
    if (!S.conn) return;
    try {
      if (!isDirty()) { localStorage.removeItem(draftKey()); return; }
      localStorage.setItem(draftKey(), JSON.stringify({
        products: S.products, config: S.config,
        images: [...S.images.entries()],
        base: [S.remote.products.sha, S.remote.config.sha]
      }));
    } catch {
      toast("No se pudo guardar el borrador en este navegador.");
    }
  }

  function restoreDraft() {
    try {
      const raw = localStorage.getItem(draftKey());
      if (!raw) return false;
      const draft = JSON.parse(raw);
      if (!draft.base || draft.base[0] !== S.remote.products.sha || draft.base[1] !== S.remote.config.sha) {
        localStorage.removeItem(draftKey());
        return false;
      }
      S.products = draft.products;
      S.config = draft.config;
      S.images = new Map(draft.images || []);
      return true;
    } catch {
      return false;
    }
  }

  const isDirty = () =>
    !!S.remote.products && (
      JSON.stringify(S.products) !== S.remote.products.json ||
      JSON.stringify(S.config) !== S.remote.config.json
    );

  function touch() {
    persistDraft();
    updateBar();
  }

  // ---------- Diálogos ----------
  function openDialog(content, small = false) {
    dialog.className = small ? "dialog-small" : "";
    dialog.replaceChildren(content);
    if (!dialog.open) dialog.showModal();
  }

  function closeDialog() {
    if (dialog.open) dialog.close();
  }

  function ask({ title, text, ok = "Aceptar", cancel = "Cancelar", danger = false, lines = [] }) {
    return new Promise(resolve => {
      const finish = value => { dialog.removeEventListener("close", onClose); closeDialog(); resolve(value); };
      const onClose = () => resolve(false);
      dialog.addEventListener("close", onClose, { once: true });
      openDialog(h("div", {},
        h("div", { class: "dhead" }, h("h2", {}, title)),
        h("div", { class: "dbody" }, text ? h("p", {}, text) : null, lines.map(line => h("p", { class: "note" }, line))),
        h("div", { class: "dfoot" },
          cancel ? h("button", { class: "btn ghost", type: "button", onclick: () => finish(false) }, cancel) : null,
          h("button", { class: `btn${danger ? " danger" : ""}`, type: "button", onclick: () => finish(true) }, ok))
      ), true);
    });
  }

  // ---------- Acceso ----------
  function loginView(error = "") {
    const saved = readSavedConn() || {};
    const owner = h("input", { id: "f-owner", value: saved.owner || DEFAULT_REPO.owner, autocomplete: "off", spellcheck: false });
    const repo = h("input", { id: "f-repo", value: saved.repo || DEFAULT_REPO.repo, autocomplete: "off", spellcheck: false });
    const branch = h("input", { id: "f-branch", value: saved.branch || DEFAULT_REPO.branch, autocomplete: "off", spellcheck: false });
    const token = h("input", { id: "f-token", type: "password", autocomplete: "off", spellcheck: false, placeholder: "github_pat_…" });
    const remember = h("input", { id: "f-remember", type: "checkbox", checked: true });
    const tokenLink = h("a", { class: "btn ghost", target: "_blank", rel: "noopener noreferrer" }, "Crear el token en GitHub ↗");
    const updateTokenLink = () => {
      const target = encodeURIComponent(owner.value.trim() || DEFAULT_REPO.owner);
      tokenLink.href = `https://github.com/settings/personal-access-tokens/new?name=Panel+SELECTA&description=Panel+de+productos+de+SELECTA&target_name=${target}&expires_in=180&contents=write`;
    };
    owner.addEventListener("input", updateTokenLink);
    updateTokenLink();
    const errorBox = h("p", { class: "error", role: "alert", hidden: !error }, error);
    const submit = h("button", { class: "btn", type: "submit" }, "Conectar");

    const form = h("form", { novalidate: true, onsubmit: async event => {
      event.preventDefault();
      errorBox.hidden = true;
      submit.disabled = true;
      submit.textContent = "Conectando…";
      try {
        await connect({ owner: owner.value.trim(), repo: repo.value.trim(), branch: branch.value.trim() || "main", token: token.value.trim() }, remember.checked);
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
        submit.disabled = false;
        submit.textContent = "Conectar";
      }
    } },
      errorBox,
      h("div", { class: "grid2" },
        h("div", { class: "field" }, h("label", { for: "f-owner" }, "Usuario de GitHub"), owner),
        h("div", { class: "field" }, h("label", { for: "f-repo" }, "Repositorio"), repo)),
      h("div", { class: "field" }, h("label", { for: "f-branch" }, "Rama"), branch),
      h("div", { class: "field" }, h("label", { for: "f-token" }, "Token de acceso"), token,
        h("small", {}, "Se guarda solo mientras la pestaña esté abierta, salvo que marques la casilla.")),
      h("label", { class: "check" }, remember, "Recordar en este dispositivo (desmárcalo si el equipo es compartido)"),
      submit);

    root.replaceChildren(h("div", { class: "login" }, h("div", { class: "login-card" },
      h("p", { class: "brandline" }, "SELECTA"),
      h("p", { class: "brandsub" }, "PANEL DE PRODUCTOS"),
      h("h1", {}, "Acceso"),
      h("p", {}, "Los cambios se guardan directamente en tu repositorio de GitHub. Hace falta un token con permiso solo sobre este repositorio. Se crea una vez:"),
      h("ol", { class: "steps" },
        h("li", {}, "Pulsa el botón de abajo. El formulario de GitHub ya viene relleno."),
        h("li", {}, "En «Repository access» elige «Only select repositories» y marca selecta-catalogo."),
        h("li", {}, "Pulsa «Generate token», copia el token y pégalo aquí.")),
      h("p", {}, tokenLink),
      form)));
    token.focus();
  }

  function readSavedConn() {
    try {
      const raw = sessionStorage.getItem("selecta-conn") || localStorage.getItem("selecta-conn");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveConn(conn, remember) {
    try {
      sessionStorage.setItem("selecta-conn", JSON.stringify(conn));
      if (remember) localStorage.setItem("selecta-conn", JSON.stringify(conn));
      else localStorage.removeItem("selecta-conn");
    } catch { /* almacenamiento no disponible */ }
  }

  function clearConn() {
    try { sessionStorage.removeItem("selecta-conn"); localStorage.removeItem("selecta-conn"); } catch { /* nada */ }
  }

  async function connect(conn, remember) {
    if (!conn.owner || !conn.repo || !conn.token) throw new Error("Completa usuario, repositorio y token.");
    if (!/^[\w.-]+$/.test(conn.owner) || !/^[\w.-]+$/.test(conn.repo) || !/^[\w./-]+$/.test(conn.branch)) {
      throw new Error("Revisa usuario, repositorio y rama: hay caracteres no permitidos.");
    }
    S.conn = conn;
    try {
      const info = await gh("");
      if (info.permissions && info.permissions.push === false) {
        throw new Error("Este token solo puede leer el repositorio. Necesita «Contents: Read and write».");
      }
      await loadRemote();
    } catch (err) {
      S.conn = null;
      throw err;
    }
    saveConn(conn, remember);
    const restored = restoreDraft();
    render();
    if (restored) toast("Se recuperó tu borrador sin publicar.");
  }

  async function loadRemote() {
    const [products, config] = await Promise.all([getFile(PRODUCTS_PATH), getFile(CONFIG_PATH)]);
    const productList = parseWrapped(products.text, "[", "]");
    const configObj = parseWrapped(config.text, "{", "}");
    S.products = productList;
    S.config = configObj;
    S.images = new Map();
    S.remote.products = { sha: products.sha, json: JSON.stringify(productList) };
    S.remote.config = { sha: config.sha, json: JSON.stringify(configObj) };
  }

  function logout() {
    clearConn();
    S.conn = null;
    S.remote = { products: null, config: null };
    S.products = [];
    S.config = {};
    S.images = new Map();
    loginView();
  }

  // ---------- Vista principal ----------
  let publishBtn, statusEl;

  function updateBar() {
    if (!publishBtn) return;
    const dirty = isDirty();
    publishBtn.disabled = !dirty;
    statusEl.textContent = dirty ? "Hay cambios sin publicar" : "Todo publicado";
  }

  function render() {
    publishBtn = h("button", { class: "btn primary", type: "button", onclick: publish }, "Publicar cambios");
    statusEl = h("span", { class: "status" });
    const bar = h("header", { class: "topbar" },
      h("span", { class: "name" }, "SELECTA"),
      h("span", { class: "repo" }, `${S.conn.owner}/${S.conn.repo} · ${S.conn.branch}`),
      h("span", { class: "spacer" }),
      statusEl,
      h("button", { class: "btn ghost small", type: "button", onclick: downloadBackup }, "Descargar copia"),
      h("button", { class: "btn ghost small", type: "button", onclick: reloadRemote }, "Recargar"),
      h("button", { class: "btn ghost small", type: "button", onclick: logout }, "Cerrar sesión"),
      publishBtn);

    const tabs = h("div", { class: "tabs", role: "tablist" }, [["productos", "Productos"], ["categorias", "Categorías"], ["ajustes", "Ajustes"], ["lanzamiento", launchLabel()]]
      .map(([id, label]) => h("button", { class: "tab", role: "tab", type: "button", "aria-selected": String(S.tab === id), onclick: () => { S.tab = id; render(); } }, label)));
    const body = h("div", {});
    root.replaceChildren(bar, h("main", { class: "wrap" }, tabs, body));
    if (S.tab === "productos") productsView(body);
    else if (S.tab === "categorias") categoriesView(body);
    else if (S.tab === "lanzamiento") launchView(body);
    else settingsView(body);
    updateBar();
  }

  async function reloadRemote() {
    if (isDirty() && !(await ask({ title: "Recargar desde GitHub", text: "Se descartarán los cambios que no hayas publicado.", ok: "Recargar", danger: true }))) return;
    try {
      await loadRemote();
      localStorage.removeItem(draftKey());
      render();
      toast("Datos recargados desde GitHub.");
    } catch (err) {
      toast(err.message);
    }
  }

  function downloadBackup() {
    const data = JSON.stringify({ fecha: new Date().toISOString(), config: S.config, productos: S.products }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const link = h("a", { href: url, download: `selecta-copia-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ---------- Productos ----------
  let listBox, countBox;

  function productsView(body) {
    const search = h("input", { type: "search", placeholder: "Buscar producto…", "aria-label": "Buscar producto", value: S.filter.q,
      oninput: event => { S.filter.q = event.target.value; renderList(); } });
    const cat = h("select", { "aria-label": "Filtrar por categoría", onchange: event => { S.filter.cat = event.target.value; renderList(); } },
      h("option", { value: "" }, "Todas las categorías"),
      categories().map(c => h("option", { value: c.id }, c.label)));
    cat.value = S.filter.cat;
    const hasSamples = S.products.some(p => p.sample);
    listBox = h("div", { class: "plist" });
    countBox = h("p", { class: "count", "aria-live": "polite" });
    body.append(
      h("div", { class: "toolbar" }, search, cat,
        hasSamples ? h("button", { class: "btn ghost", type: "button", onclick: removeSamples }, "Quitar productos de ejemplo") : null,
        h("button", { class: "btn", type: "button", onclick: () => openEditor(null) }, "+ Nuevo producto")),
      countBox, listBox);
    renderList();
  }

  function renderList() {
    const q = slugify(S.filter.q).replace(/-/g, " ");
    const items = S.products.filter(p =>
      (!S.filter.cat || p.category === S.filter.cat) &&
      (!q || slugify([p.name, p.id, ...(p.tags || [])].join(" ")).replace(/-/g, " ").includes(q)));
    countBox.textContent = `${items.length} de ${S.products.length} productos`;
    if (!items.length) {
      listBox.replaceChildren(h("div", { class: "empty" },
        h("h3", {}, S.products.length ? "No hay resultados" : "Aún no hay productos"),
        h("p", {}, S.products.length ? "Prueba con otra búsqueda." : "Pulsa «Nuevo producto» para añadir el primero.")));
      return;
    }
    listBox.replaceChildren(...items.map(productRow));
  }

  function productRow(product) {
    const stock = h("select", { "aria-label": `Disponibilidad de ${product.name}`, onchange: event => {
      product.stockStatus = event.target.value; touch();
    } }, Object.entries(STOCK).map(([value, label]) => h("option", { value }, label)));
    stock.value = product.stockStatus;
    const star = h("button", { class: "star", type: "button", "aria-pressed": String(!!product.featured), "aria-label": `Destacar ${product.name}`, title: "Destacado",
      onclick: event => { product.featured = !product.featured; event.currentTarget.setAttribute("aria-pressed", String(product.featured)); touch(); } }, "★");
    return h("article", { class: "prow" },
      h("img", { src: imageSrc(product.image), alt: "", width: 72, height: 72, loading: "lazy" }),
      h("div", { class: "pinfo" },
        h("p", { class: "pname" }, product.name, product.sample ? h("span", { class: "tag" }, "Ejemplo") : null),
        h("p", { class: "pmeta" }, `${product.id} · ${categoryName(product.category)} · ${formatPrice(product.price)}`)),
      h("div", { class: "pcontrols" }, star, stock,
        h("button", { class: "btn ghost small", type: "button", onclick: () => openEditor(product) }, "Editar"),
        h("button", { class: "btn ghost small", type: "button", onclick: () => duplicate(product) }, "Duplicar"),
        h("button", { class: "btn ghost small", type: "button", onclick: () => remove(product) }, "Eliminar")));
  }

  function nextId() {
    const max = S.products.reduce((top, p) => Math.max(top, Number((/^SEL-(\d+)$/.exec(p.id) || [])[1]) || 0), 0);
    return `SEL-${String(max + 1).padStart(3, "0")}`;
  }

  function uniqueSlug(base, ignoreId) {
    const root = slugify(base) || "producto";
    let slug = root, n = 2;
    while (S.products.some(p => p.slug === slug && p.id !== ignoreId)) slug = `${root}-${n++}`;
    return slug;
  }

  function duplicate(product) {
    const copy = clone(product);
    copy.id = nextId();
    copy.name = `${product.name} (copia)`;
    copy.slug = uniqueSlug(copy.name);
    delete copy.sample;
    S.products.unshift(copy);
    touch();
    renderList();
    toast("Producto duplicado. Edítalo para ajustar los datos.");
  }

  async function remove(product) {
    if (!(await ask({ title: "Eliminar producto", text: `¿Eliminar «${product.name}»? Desaparecerá del catálogo cuando publiques los cambios.`, ok: "Eliminar", danger: true }))) return;
    S.products = S.products.filter(p => p !== product);
    touch();
    renderList();
  }

  async function removeSamples() {
    const count = S.products.filter(p => p.sample).length;
    if (!(await ask({ title: "Quitar ejemplos", text: `Se quitarán ${count} productos de ejemplo. Los productos que hayas creado o editado no se tocan.`, ok: "Quitar", danger: true }))) return;
    S.products = S.products.filter(p => !p.sample);
    touch();
    render();
  }

  // ---------- Editor de producto ----------
  const DETAIL_FIELDS = [
    ["brand", "Marca"], ["productType", "Tipo de producto"], ["presentation", "Envase o presentación"],
    ["netContent", "Contenido neto"], ["manufacturer", "Fabricante"], ["scent", "Aroma"], ["texture", "Textura"],
    ["suitableFor", "Indicado para"], ["ingredients", "Ingredientes", true], ["howToUse", "Modo de empleo", true],
    ["precautions", "Precauciones", true], ["storage", "Conservación"], ["batch", "Lote"], ["expiry", "Vencimiento"]
  ];

  async function processImage(file) {
    if (!file.type.startsWith("image/")) throw new Error("El archivo no es una imagen.");
    if (file.size > 20 * 1024 * 1024) throw new Error("La imagen pesa demasiado (máximo 20 MB).");
    let source;
    try {
      source = await createImageBitmap(file);
    } catch {
      source = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen.")); };
        img.src = url;
      });
    }
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    const side = Math.min(width, height);
    const size = Math.min(760, side);
    const canvas = h("canvas", { width: size, height: size });
    canvas.getContext("2d").drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
    let blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!blob || blob.type !== "image/webp") blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) throw new Error("No se pudo procesar la imagen.");
    const b64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.readAsDataURL(blob);
    });
    return { b64, type: blob.type, ext: blob.type === "image/webp" ? "webp" : "jpg" };
  }

  function openEditor(existing) {
    const isNew = !existing;
    const work = existing ? clone(existing) : {
      id: nextId(), slug: "", name: "", category: (categories()[0] || {}).id || "", price: null,
      stockStatus: "available", image: "", imageAlt: "", shortDescription: "", description: "",
      size: "", origin: "", featured: false, tags: [], details: {}
    };
    if (!categories().length) {
      toast("Primero crea al menos una categoría en la pestaña «Categorías».");
      return;
    }
    const details = work.details || {};
    let newImage = null; // { path, b64, type }
    let currentImage = work.image;

    const errorBox = h("p", { class: "error", role: "alert", hidden: true });
    const inputs = {};
    const field = (key, label, attrs = {}, hint) => {
      const control = attrs.tag === "textarea"
        ? h("textarea", { id: `e-${key}`, ...attrs.props })
        : h("input", { id: `e-${key}`, type: "text", ...attrs.props });
      inputs[key] = control;
      return h("div", { class: "field" }, h("label", { for: `e-${key}` }, label), control, hint ? h("small", {}, hint) : null);
    };

    const name = field("name", "Nombre *", { props: { maxLength: 80, value: work.name, autocomplete: "off" } });
    const category = h("select", { id: "e-category" }, categories().map(c => h("option", { value: c.id }, c.label)));
    category.value = work.category;
    const price = field("price", "Precio", { props: { type: "number", min: 0, step: "any", inputMode: "decimal", value: work.price ?? "" } },
      `Déjalo vacío para mostrar «Precio por consultar». Moneda: ${S.config.currency || "CUP"}.`);
    const stock = h("select", { id: "e-stock" }, Object.entries(STOCK).map(([v, l]) => h("option", { value: v }, l)));
    stock.value = work.stockStatus;
    const shortDesc = field("shortDescription", "Descripción corta", { props: { maxLength: 140, value: work.shortDescription, autocomplete: "off" } });
    const counter = h("small", { class: "counter" }, `${(work.shortDescription || "").length}/140`);
    inputs.shortDescription.addEventListener("input", () => { counter.textContent = `${inputs.shortDescription.value.length}/140`; });
    const description = field("description", "Descripción completa", { tag: "textarea", props: { value: work.description || "" } });
    const size = field("size", "Tamaño o presentación", { props: { value: work.size || "", placeholder: "100 ml" } });
    const origin = field("origin", "Procedencia", { props: { value: work.origin || "" } });
    const tags = field("tags", "Palabras clave", { props: { value: (work.tags || []).join(", ") } }, "Separadas por coma. Ayudan a que el buscador encuentre el producto.");
    const featured = h("input", { id: "e-featured", type: "checkbox", checked: !!work.featured });
    const alt = field("imageAlt", "Descripción de la foto", { props: { value: work.imageAlt || "" } }, "Para personas con lectores de pantalla. Si la dejas vacía se usa el nombre.");

    // Foto
    const preview = h("img", { alt: "", src: imageSrc(currentImage || PLACEHOLDER) });
    const fileInput = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async event => {
      const file = event.target.files[0];
      if (!file) return;
      photoNote.textContent = "Procesando foto…";
      try {
        const out = await processImage(file);
        const path = `${IMAGE_DIR}${UPLOAD_PREFIX}${slugify(inputs.name.value) || "producto"}-${Date.now().toString(36)}.${out.ext}`;
        newImage = { path, b64: out.b64, type: out.type };
        preview.src = `data:${out.type};base64,${out.b64}`;
        photoNote.textContent = "Foto lista. Se recorta en cuadrado y se optimiza al publicar.";
      } catch (err) {
        photoNote.textContent = err.message;
      }
      fileInput.value = "";
    } });
    const photoNote = h("small", {}, "Mejor en formato cuadrado y con buena luz. Se recorta y optimiza sola.");
    const photo = h("div", { class: "photo" }, preview,
      h("div", {},
        h("div", { class: "photo-actions" },
          h("button", { class: "btn ghost small", type: "button", onclick: () => fileInput.click() }, "Elegir foto"),
          h("button", { class: "btn ghost small", type: "button", onclick: () => { newImage = null; currentImage = ""; preview.src = imageSrc(PLACEHOLDER); photoNote.textContent = "Sin foto: se mostrará una imagen genérica."; } }, "Quitar foto")),
        photoNote), fileInput);

    // Detalles adicionales
    const more = h("details", { class: "more", open: Object.values(details).some(Boolean) && !isNew },
      h("summary", {}, "Más detalles (marca, ingredientes, modo de empleo…)"),
      h("div", { class: "inner" }, DETAIL_FIELDS.map(([key, label, long]) =>
        field(`d_${key}`, label, long ? { tag: "textarea", props: { value: details[key] || "" } } : { props: { value: details[key] || "" } }))));

    const form = h("form", { novalidate: true, onsubmit: event => {
      event.preventDefault();
      const nameValue = inputs.name.value.trim();
      const priceRaw = String(inputs.price.value).trim();
      const priceNum = priceRaw === "" ? null : Number(priceRaw);
      const problems = [];
      if (!nameValue) problems.push("El nombre es obligatorio.");
      if (priceNum !== null && (!Number.isFinite(priceNum) || priceNum < 0)) problems.push("El precio debe ser un número igual o mayor que 0.");
      if (problems.length) { errorBox.textContent = problems.join(" "); errorBox.hidden = false; (nameValue ? inputs.price : inputs.name).focus(); return; }

      const product = { ...work };
      product.name = nameValue;
      product.category = category.value;
      product.price = priceNum;
      product.stockStatus = stock.value;
      product.shortDescription = inputs.shortDescription.value.trim();
      product.description = inputs.description.value.trim();
      product.size = inputs.size.value.trim();
      product.origin = inputs.origin.value.trim();
      product.featured = featured.checked;
      product.tags = [...new Set(inputs.tags.value.split(",").map(t => t.trim()).filter(Boolean))];
      product.imageAlt = inputs.imageAlt.value.trim() || nameValue;
      const cleanDetails = { ...details };
      DETAIL_FIELDS.forEach(([key]) => {
        const value = inputs[`d_${key}`].value.trim();
        if (value) cleanDetails[key] = value; else delete cleanDetails[key];
      });
      product.details = cleanDetails;
      if (!product.slug) product.slug = uniqueSlug(nameValue, product.id);
      if (newImage) { S.images.set(newImage.path, { b64: newImage.b64, type: newImage.type }); product.image = newImage.path; }
      else product.image = currentImage || PLACEHOLDER;
      delete product.sample;
      delete product.stockCount;
      delete product.categoryLabel;

      if (isNew) S.products.unshift(product);
      else S.products[S.products.indexOf(existing)] = product;
      pruneImages();
      touch();
      closeDialog();
      afterChange();
      toast(isNew ? "Producto añadido. Publica los cambios para verlo en la web." : "Cambios guardados. Publica para verlos en la web.");
    } },
      errorBox, name,
      h("div", { class: "grid2" },
        h("div", { class: "field" }, h("label", { for: "e-category" }, "Categoría *"), category),
        h("div", { class: "field" }, h("label", { for: "e-stock" }, "Disponibilidad"), stock)),
      h("div", { class: "grid2" }, price, size),
      photo, alt, shortDesc, counter, description,
      h("div", { class: "grid2" }, origin, tags),
      h("label", { class: "check" }, featured, "Destacado (aparece primero en el catálogo)"),
      more);

    openDialog(h("div", {},
      h("div", { class: "dhead" }, h("h2", {}, isNew ? "Nuevo producto" : "Editar producto"),
        h("button", { class: "btn ghost small", type: "button", onclick: closeDialog }, "Cerrar")),
      h("div", { class: "dbody" }, form),
      h("div", { class: "dfoot" },
        h("button", { class: "btn ghost", type: "button", onclick: closeDialog }, "Cancelar"),
        h("button", { class: "btn", type: "button", onclick: () => form.requestSubmit() }, "Guardar"))));
    inputs.name.focus();
  }

  function afterChange() {
    if (S.tab === "productos" && listBox && listBox.isConnected) renderList();
    else render();
  }

  // Quita de memoria las fotos nuevas que ya no usa ningún producto.
  function pruneImages() {
    const used = usedImages();
    for (const path of [...S.images.keys()]) if (!used.has(path)) S.images.delete(path);
  }

  // ---------- Categorías ----------
  function categoriesView(body) {
    const rows = h("div", {});
    const draw = () => {
      rows.replaceChildren(...categories().map((cat, index) => {
        const count = S.products.filter(p => p.category === cat.id).length;
        const symbol = h("select", { "aria-label": "Símbolo", onchange: e => { cat.symbol = e.target.value; touch(); } },
          SYMBOLS.map(s => h("option", { value: s }, s)));
        symbol.value = SYMBOLS.includes(cat.symbol) ? cat.symbol : SYMBOLS[0];
        const label = h("input", { value: cat.label, maxLength: 40, "aria-label": "Nombre completo", oninput: e => { cat.label = e.target.value.trim() || cat.label; touch(); } });
        const short = h("input", { value: cat.short || cat.label, maxLength: 24, "aria-label": "Nombre corto", oninput: e => { cat.short = e.target.value.trim() || cat.label; touch(); } });
        const move = dir => () => {
          const list = categories();
          const target = index + dir;
          [list[index], list[target]] = [list[target], list[index]];
          touch(); draw();
        };
        return h("div", { class: "crow" },
          h("div", { class: "field" }, h("span", {}, "Símbolo"), symbol),
          h("div", { class: "field" }, h("span", {}, "Nombre"), label),
          h("div", { class: "field" }, h("span", {}, "Nombre corto (botón)"), short),
          h("div", { class: "cactions" },
            h("button", { class: "iconbtn", type: "button", "aria-label": "Subir", disabled: index === 0, onclick: move(-1) }, "↑"),
            h("button", { class: "iconbtn", type: "button", "aria-label": "Bajar", disabled: index === categories().length - 1, onclick: move(1) }, "↓"),
            h("button", { class: "btn ghost small", type: "button", disabled: count > 0, title: count ? "Tiene productos asignados" : "", onclick: async () => {
              if (!(await ask({ title: "Eliminar categoría", text: `¿Eliminar «${cat.label}»?`, ok: "Eliminar", danger: true }))) return;
              S.config.categories = categories().filter(c => c !== cat); touch(); draw();
            } }, "Eliminar")),
          h("p", { class: "cid" }, `${count} ${count === 1 ? "producto" : "productos"}`));
      }));
    };
    const newName = h("input", { placeholder: "Nombre de la nueva categoría", maxLength: 40, "aria-label": "Nueva categoría" });
    const addBtn = h("button", { class: "btn", type: "button", onclick: () => {
      const label = newName.value.trim();
      if (!label) { newName.focus(); return; }
      let id = slugify(label) || "categoria", n = 2;
      while (categories().some(c => c.id === id)) id = `${slugify(label)}-${n++}`;
      if (!Array.isArray(S.config.categories)) S.config.categories = [];
      S.config.categories.push({ id, label, short: label, symbol: "✳" });
      newName.value = "";
      touch(); draw();
    } }, "Añadir");
    draw();
    body.append(h("section", { class: "panel" },
      h("h2", {}, "Categorías"),
      h("p", {}, "Aparecen como botones en la página. Una categoría con productos no se puede eliminar hasta moverlos a otra."),
      rows,
      h("div", { class: "toolbar tight" }, newName, addBtn)));
  }

  // ---------- Ajustes ----------
  function settingsView(body) {
    const cfg = S.config;
    const bind = (key, label, attrs = {}, hint) => {
      const input = h("input", { id: `s-${key}`, type: "text", autocomplete: "off", ...attrs, value: cfg[key] || "", oninput: event => { cfg[key] = event.target.value.trim(); touch(); } });
      return h("div", { class: "field" }, h("label", { for: `s-${key}` }, label), input, hint ? h("small", {}, hint) : null);
    };
    const whatsapp = bind("whatsappNumber", "Número de WhatsApp", { inputMode: "numeric", placeholder: "Código de país + número, sin + ni espacios" },
      "Mientras esté vacío, los botones de WhatsApp solo copian el mensaje. Se rellena al terminar la web.");
    whatsapp.querySelector("input").addEventListener("blur", event => { event.target.value = cfg.whatsappNumber = event.target.value.replace(/\D/g, ""); touch(); });
    const demo = h("input", { id: "s-demo", type: "checkbox", checked: !!cfg.demoMode, onchange: event => { cfg.demoMode = event.target.checked; touch(); } });
    body.append(
      h("section", { class: "panel" },
        h("h2", {}, "Contacto"),
        h("p", {}, "Los datos opcionales que dejes vacíos no se muestran en la web."),
        whatsapp,
        bind("hours", "Horario de atención", { placeholder: "Lunes a sábado · 9:00 a 18:00" }),
        h("div", { class: "grid2" },
          bind("instagram", "Instagram (enlace completo)", { placeholder: "https://instagram.com/…" }),
          bind("facebook", "Facebook (enlace completo)", { placeholder: "https://facebook.com/…" }))),
      h("section", { class: "panel" },
        h("h2", {}, "Tienda"),
        h("div", { class: "grid2" },
          bind("currency", "Moneda", { maxLength: 6, placeholder: "CUP" }),
          bind("siteUrl", "Dirección de la web", { placeholder: "https://…/" }, "Cámbiala solo si cambias el enlace de la página.")),
        h("label", { class: "check" }, demo, "Modo de ejemplo (muestra «precio de muestra» y avisos de catálogo de ejemplo)"),
        h("p", { class: "note" }, "Desactívalo cuando todos los productos y precios sean reales.")));
  }

  // ---------- Lanzamiento ----------
  function launchChecks() {
    const cfg = S.config;
    const noPhoto = S.products.filter(p => !p.image || p.image === PLACEHOLDER);
    const noPrice = S.products.filter(p => p.price === null || p.price === undefined || p.price === "");
    const noShort = S.products.filter(p => !String(p.shortDescription || "").trim());
    const samples = S.products.filter(p => p.sample);
    return [
      { required: true, ok: /^\d{8,15}$/.test(String(cfg.whatsappNumber || "")), label: "Número de WhatsApp",
        detail: "Sin él, los clientes no pueden escribirte.", go: "ajustes", goLabel: "Ir a Ajustes" },
      { required: true, ok: !cfg.demoMode, label: "Modo de ejemplo desactivado",
        detail: "Mientras esté activo, la web muestra «precio de muestra».", go: "ajustes", goLabel: "Ir a Ajustes" },
      { required: true, ok: samples.length === 0, label: "Sin productos de ejemplo",
        detail: samples.length ? `${samples.length} productos de ejemplo siguen en el catálogo.` : "", action: samples.length ? removeSamples : null, goLabel: "Quitar ejemplos" },
      { required: true, ok: S.products.length > 0, label: "Hay productos en el catálogo", detail: "El catálogo está vacío.", go: "productos", goLabel: "Ir a Productos" },
      { required: true, ok: noPhoto.length === 0, label: "Todos los productos tienen foto", items: noPhoto },
      { required: true, ok: !isDirty(), label: "Todo publicado", detail: "Hay cambios que aún no están en la web: pulsa «Publicar cambios».", ok_detail: "" },
      { required: false, ok: noPrice.length === 0, label: "Todos tienen precio", detail: "Sin precio se muestra «Precio por consultar».", items: noPrice },
      { required: false, ok: noShort.length === 0, label: "Todos tienen descripción corta", detail: "Es el texto que se ve en la tarjeta.", items: noShort },
      { required: false, ok: !!cfg.hours, label: "Horario de atención", detail: "Opcional, pero da confianza.", go: "ajustes", goLabel: "Ir a Ajustes" },
      { required: false, ok: !!(cfg.instagram || cfg.facebook), label: "Alguna red social", detail: "Opcional.", go: "ajustes", goLabel: "Ir a Ajustes" }
    ];
  }

  function launchLabel() {
    const pending = launchChecks().filter(c => c.required && !c.ok).length;
    return pending ? `Lanzamiento (${pending})` : "Lanzamiento ✓";
  }

  function launchView(body) {
    const checks = launchChecks();
    const missing = checks.filter(c => c.required && !c.ok);
    const ready = missing.length === 0;
    const rows = checks.map(check => {
      const mark = check.ok ? "✓" : check.required ? "✕" : "!";
      const actions = [];
      if (!check.ok && check.go) actions.push(h("button", { class: "btn ghost small", type: "button", onclick: () => { S.tab = check.go; render(); } }, check.goLabel));
      if (!check.ok && check.action) actions.push(h("button", { class: "btn ghost small", type: "button", onclick: check.action }, check.goLabel));
      const itemButtons = !check.ok && check.items ? check.items.slice(0, 12).map(product =>
        h("button", { class: "btn ghost small", type: "button", onclick: () => openEditor(product) }, `Editar «${product.name}»`)) : [];
      return h("li", { class: `lcheck ${check.ok ? "ok" : check.required ? "bad" : "warn"}` },
        h("span", { class: "lmark", "aria-hidden": "true" }, mark),
        h("div", { class: "lbody" },
          h("p", { class: "ltitle" }, check.label, check.required ? null : h("span", { class: "tag" }, "Recomendado")),
          !check.ok && check.detail ? h("p", { class: "ldetail" }, check.detail) : null,
          itemButtons.length || actions.length ? h("div", { class: "lactions" }, actions, itemButtons) : null));
    });
    body.append(h("section", { class: `panel launch ${ready ? "ready" : ""}` },
      h("h2", {}, ready ? "Todo listo para lanzar" : `Faltan ${missing.length} ${missing.length === 1 ? "cosa" : "cosas"} para lanzar`),
      h("p", {}, ready
        ? "Los puntos obligatorios están completos y publicados. Ya puedes compartir el enlace de la web."
        : "Revisa los puntos marcados con ✕. Los marcados con ! son recomendados pero no impiden lanzar."),
      h("ul", { class: "lchecks" }, rows)));
  }

  // ---------- Publicar ----------
  function warnings() {
    const list = [];
    const cfg = S.config;
    const phone = String(cfg.whatsappNumber || "");
    if (phone && !/^\d{8,15}$/.test(phone)) list.push("El número de WhatsApp no parece válido (usa solo dígitos, con código de país).");
    ["instagram", "facebook"].forEach(key => { if (cfg[key] && !/^https:\/\//i.test(cfg[key])) list.push(`El enlace de ${key === "instagram" ? "Instagram" : "Facebook"} debe empezar por https://`); });
    if (!cfg.demoMode && !phone) list.push("El modo de ejemplo está desactivado pero falta el número de WhatsApp: los clientes no podrán escribirte.");
    if (!cfg.demoMode && S.products.some(p => p.sample)) list.push("Siguen publicados productos de ejemplo.");
    return list;
  }

  async function publish() {
    const warn = warnings();
    const blocking = warn.filter(w => w.includes("no parece válido") || w.includes("debe empezar"));
    if (blocking.length) { await ask({ title: "Revisa los ajustes", lines: blocking, ok: "Entendido", cancel: "" }); return; }
    if (warn.length && !(await ask({ title: "Antes de publicar", text: "Ten en cuenta:", lines: warn, ok: "Publicar de todos modos" }))) return;

    pruneImages();
    const used = usedImages();
    const uploads = [...S.images.entries()].filter(([path]) => used.has(path));
    const remoteUploaded = new Set();
    JSON.parse(S.remote.products.json).forEach(p => { if (p.image && p.image.startsWith(IMAGE_DIR + UPLOAD_PREFIX)) remoteUploaded.add(p.image); });
    const orphans = [...remoteUploaded].filter(path => !used.has(path));
    const productsChanged = JSON.stringify(S.products) !== S.remote.products.json;
    const configChanged = JSON.stringify(S.config) !== S.remote.config.json;

    const steps = [
      ...uploads.map(([path]) => ({ label: `Subir foto ${path.split("/").pop()}`, run: async () => {
        try { await putFile(path, S.images.get(path).b64, `Añadir foto ${path.split("/").pop()}`); }
        catch (err) { if (err.status !== 422) throw err; } // ya existe
      } })),
      productsChanged ? { label: "Guardar productos", run: async () => {
        const res = await putFile(PRODUCTS_PATH, utf8ToB64(serializeProducts(S.products)), "Actualizar productos", S.remote.products.sha);
        S.remote.products = { sha: res.content.sha, json: JSON.stringify(S.products) };
      } } : null,
      configChanged ? { label: "Guardar ajustes", run: async () => {
        const res = await putFile(CONFIG_PATH, utf8ToB64(serializeConfig(S.config)), "Actualizar ajustes", S.remote.config.sha);
        S.remote.config = { sha: res.content.sha, json: JSON.stringify(S.config) };
      } } : null,
      ...orphans.map(path => ({ label: `Quitar foto sin uso ${path.split("/").pop()}`, run: async () => {
        try {
          const file = await gh(`/contents/${path}${refQuery()}`);
          await gh(`/contents/${path}`, { method: "DELETE", body: JSON.stringify({ message: `Quitar foto sin uso ${path.split("/").pop()}`, sha: file.sha, branch: S.conn.branch }) });
        } catch { /* si ya no existe, no importa */ }
      } }))
    ].filter(Boolean);

    const list = h("ul", { class: "progress" }, steps.map(step => h("li", {}, step.label)));
    const footer = h("div", { class: "dfoot" });
    const blockEsc = event => event.preventDefault();
    dialog.addEventListener("cancel", blockEsc);
    openDialog(h("div", {}, h("div", { class: "dhead" }, h("h2", {}, "Publicando")), h("div", { class: "dbody" }, list), footer), true);

    let current = 0;
    const release = () => dialog.removeEventListener("cancel", blockEsc);
    try {
      for (; current < steps.length; current++) {
        const item = list.children[current];
        item.className = "active";
        await steps[current].run();
        item.className = "done";
        item.textContent = `✓ ${steps[current].label}`;
      }
    } catch (err) {
      list.children[current].className = "fail";
      const conflict = err.status === 409 || err.status === 422;
      list.after(h("p", { class: "error", role: "alert" }, err.message + (conflict ? " Recarga los datos de GitHub; antes descarga una copia si quieres conservar tus cambios." : "")));
      release();
      footer.replaceChildren(
        conflict ? h("button", { class: "btn ghost", type: "button", onclick: downloadBackup }, "Descargar copia") : null,
        h("button", { class: "btn", type: "button", onclick: () => { closeDialog(); render(); } }, "Cerrar"));
      return;
    }
    release();
    S.images = new Map();
    try { localStorage.removeItem(draftKey()); } catch { /* nada */ }
    footer.replaceChildren(h("button", { class: "btn", type: "button", onclick: () => { closeDialog(); render(); } }, "Listo"));
    list.after(h("p", { class: "note" }, "Cambios guardados. GitHub tarda uno o dos minutos en actualizar la web; si ya la tenías abierta, recárgala."));
    updateBar();
  }

  window.addEventListener("beforeunload", event => {
    if (S.conn && isDirty()) { event.preventDefault(); event.returnValue = ""; }
  });

  // ---------- Inicio ----------
  (async function start() {
    const saved = readSavedConn();
    if (saved && saved.token) {
      root.replaceChildren(h("div", { class: "login" }, h("p", {}, "Conectando…")));
      try { await connect(saved, !!localStorage.getItem("selecta-conn")); return; }
      catch (err) { loginView(err.message); return; }
    }
    loginView();
  })();
})();
