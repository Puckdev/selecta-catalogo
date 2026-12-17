(() => {
  "use strict";

  const config = window.SELECTA_CONFIG || {};
  const products = Array.isArray(window.SELECTA_PRODUCTS) ? window.SELECTA_PRODUCTS : [];
  const categoryList = Array.isArray(config.categories) ? config.categories : [];
  const categoryLabels = Object.fromEntries(categoryList.map(item => [item.id, item.label]));
  const categoryLabel = product => categoryLabels[product.category] || "SELECTA";
  const MAX_QTY = 20;
  const FAVORITES_KEY = "selecta-favorites";
  const LIST_KEY = "selecta-list";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  // ---------- Utilidades ----------
  function normalize(value) {
    return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function safeUrl(value) {
    const url = String(value || "").trim();
    return /^https?:\/\//i.test(url) ? url : "";
  }

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function findProductBySlug(slug) { return products.find(product => product.slug === slug); }
  function findProductById(id) { return products.find(product => product.id === id); }

  function loadFavorites() {
    const parsed = readStorage(FAVORITES_KEY, []);
    const valid = Array.isArray(parsed) ? parsed.filter(id => findProductById(id)) : [];
    return new Set(valid);
  }

  function loadList() {
    const parsed = readStorage(LIST_KEY, {});
    const clean = {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      Object.entries(parsed).forEach(([id, qty]) => {
        const product = findProductById(id);
        const amount = Math.floor(Number(qty));
        if (product && product.stockStatus !== "out" && amount >= 1) clean[id] = Math.min(amount, MAX_QTY);
      });
    }
    return clean;
  }

  const state = {
    category: "all",
    stock: "all",
    query: "",
    sort: "featured",
    favoritesOnly: false,
    favorites: loadFavorites(),
    list: loadList(),
    activeProduct: null
  };

  const grid = $("#product-grid");
  const emptyState = $("#empty-state");
  const resultsCount = $("#results-count");
  const toast = $("#toast");
  const modal = $("#product-modal");
  const drawer = $("#list-drawer");
  let toastTimer;
  let lastFocusedElement = null;
  let drawerOpener = null;
  let pushedForModal = false;

  const searchIndex = new Map(products.map(product => {
    const detailText = Object.values(product.details || {}).filter(value => typeof value === "string").join(" ");
    const text = [product.name, categoryLabel(product), product.shortDescription, product.description, detailText, ...(product.tags || [])].join(" ");
    return [product.id, normalize(text)];
  }));

  // ---------- Formato ----------
  function formatNumber(number) {
    try {
      return new Intl.NumberFormat(config.locale || "es-CU", { maximumFractionDigits: 0 }).format(number);
    } catch {
      return number.toLocaleString("es");
    }
  }

  function formatMoney(number) {
    return `${formatNumber(number)} ${config.currency || "CUP"}`;
  }

  function formatPrice(value) {
    const number = Number(value);
    if (value === null || value === "" || !Number.isFinite(number)) return "Precio por consultar";
    return formatMoney(number);
  }

  function stockLabel(status) {
    if (status === "available") return "En existencia";
    if (status === "on-order") return "Bajo pedido";
    return "Agotado";
  }

  function stockClass(status) {
    return status === "on-order" ? "on-order" : status === "out" ? "out" : "";
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 3400);
  }

  // ---------- Favoritos ----------
  function saveFavorites() {
    if (!writeStorage(FAVORITES_KEY, [...state.favorites])) {
      showToast("No se pudieron guardar los favoritos en este navegador.");
    }
    updateFavoriteCount();
  }

  function updateFavoriteCount() {
    $("#favorite-count").textContent = String(state.favorites.size);
    $("#favorites-filter").setAttribute("aria-pressed", String(state.favoritesOnly));
    $("#favorites-filter").textContent = state.favoritesOnly ? "♥ Viendo favoritos" : "♡ Ver favoritos";
  }

  // ---------- Catálogo ----------
  function isFiltered() {
    return state.category !== "all" || state.stock !== "all" || state.query.trim() !== "" ||
      state.sort !== "featured" || state.favoritesOnly;
  }

  function getFilteredProducts() {
    const query = normalize(state.query).trim();
    const items = products.filter(product => {
      const matchesCategory = state.category === "all" || product.category === state.category;
      const matchesStock = state.stock === "all" || product.stockStatus === state.stock;
      const matchesQuery = !query || (searchIndex.get(product.id) || "").includes(query);
      const matchesFavorites = !state.favoritesOnly || state.favorites.has(product.id);
      return matchesCategory && matchesStock && matchesQuery && matchesFavorites;
    });

    const byName = (a, b) => a.name.localeCompare(b.name, "es");
    const byPrice = direction => (a, b) => {
      const pa = Number(a.price), pb = Number(b.price);
      const aOk = Number.isFinite(pa), bOk = Number.isFinite(pb);
      if (aOk !== bOk) return aOk ? -1 : 1; // los "por consultar" van al final
      return direction * (pa - pb) || byName(a, b);
    };
    if (state.sort === "name-asc") items.sort(byName);
    else if (state.sort === "price-asc") items.sort(byPrice(1));
    else if (state.sort === "price-desc") items.sort(byPrice(-1));
    else items.sort((a, b) =>
      Number(a.stockStatus === "out") - Number(b.stockStatus === "out") ||
      Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
      products.indexOf(a) - products.indexOf(b));
    return items;
  }

  function productCard(product) {
    const favorite = state.favorites.has(product.id);
    const out = product.stockStatus === "out";
    const qtyInList = state.list[product.id] || 0;
    const actionLabel = out ? "Consultar reposición" : product.stockStatus === "on-order" ? "Consultar disponibilidad" : "Consultar por WhatsApp";
    const icon = out ? "↗" : "☏";
    const name = escapeHTML(product.name);
    const addButton = out ? "" : qtyInList
      ? `<button class="card-button secondary in-list" type="button" data-open-list="${escapeHTML(product.id)}">✓ En mi lista (${qtyInList})</button>`
      : `<button class="card-button secondary" type="button" data-add="${escapeHTML(product.id)}">+ Añadir a mi lista</button>`;
    return `
      <article class="product-card">
        <div class="product-image-wrap">
          <button class="product-image-button" type="button" data-open-product="${escapeHTML(product.slug)}" tabindex="-1" aria-hidden="true">
            <img src="${escapeHTML(product.image)}" alt="" width="760" height="760" loading="lazy" decoding="async">
          </button>
          <span class="product-badge ${stockClass(product.stockStatus)}">${escapeHTML(stockLabel(product.stockStatus))}</span>
          <button class="favorite-button ${favorite ? "is-favorite" : ""}" type="button" data-favorite="${escapeHTML(product.id)}" aria-label="${favorite ? "Quitar de favoritos:" : "Añadir a favoritos:"} ${name}" aria-pressed="${favorite}">${favorite ? "♥" : "♡"}</button>
        </div>
        <div class="product-card-body">
          <p class="product-category">${escapeHTML(categoryLabel(product))}</p>
          <button class="product-name product-open-link" type="button" data-open-product="${escapeHTML(product.slug)}" aria-label="Ver detalles de ${name}">${name}</button>
          <p class="product-description">${escapeHTML(product.shortDescription || "Consulta la información de este producto.")}</p>
          <p class="product-price">${formatPrice(product.price)}${config.demoMode ? " <small>precio de muestra</small>" : ""}</p>
          <div class="product-actions">
            <button class="card-button" type="button" data-inquire="${escapeHTML(product.id)}">${icon} ${actionLabel}</button>
            ${addButton}
          </div>
        </div>
      </article>`;
  }

  function renderProducts() {
    const active = document.activeElement;
    let refocus = [];
    if (active && grid.contains(active)) {
      const key = ["data-favorite", "data-add", "data-open-list", "data-inquire", "data-open-product"].find(attr => active.hasAttribute(attr));
      if (key) {
        const value = CSS.escape(active.getAttribute(key));
        refocus = [`[${key}="${value}"]`];
        if (key === "data-add" || key === "data-open-list") refocus.push(`[data-add="${value}"]`, `[data-open-list="${value}"]`);
      }
    }

    const items = getFilteredProducts();
    grid.innerHTML = items.map(productCard).join("");
    emptyState.hidden = items.length > 0;
    if (!items.length) {
      const noFavorites = state.favoritesOnly && state.favorites.size === 0;
      $("h3", emptyState).textContent = noFavorites ? "Aún no tienes favoritos" : "No encontramos productos";
      $("p", emptyState).textContent = noFavorites
        ? "Pulsa el corazón en un producto para guardarlo aquí."
        : "Prueba con otra búsqueda o elimina alguno de los filtros.";
    }
    resultsCount.textContent = `Mostrando ${items.length} de ${products.length} productos`;
    $("#clear-filters").hidden = !isFiltered();
    updateFavoriteCount();

    for (const selector of refocus) {
      const target = $(selector, grid);
      if (target) { target.focus({ preventScroll: true }); break; }
    }
  }

  function renderCategoryTiles() {
    const tiles = [{ id: "all", short: "Todos", symbol: "✳" }, ...categoryList];
    $("#category-list").innerHTML = tiles.map(item => `
      <button class="category-tile" data-category="${escapeHTML(item.id)}" type="button">
        <span class="category-symbol" aria-hidden="true">${escapeHTML(item.symbol || "✳")}</span>
        <span>${escapeHTML(item.short || item.label)}</span>
      </button>`).join("");
  }

  function syncCategoryButtons() {
    $$(".category-tile").forEach(button => {
      const activeButton = button.dataset.category === state.category;
      button.classList.toggle("active", activeButton);
      button.setAttribute("aria-pressed", String(activeButton));
    });
  }

  function syncStockButtons() {
    $$(".filter-chip").forEach(button => {
      const activeButton = button.dataset.stock === state.stock;
      button.classList.toggle("active", activeButton);
      button.setAttribute("aria-pressed", String(activeButton));
    });
  }

  function syncSearchInputs(value) {
    $("#catalog-search").value = value;
    $("#header-search-input").value = value;
  }

  function clearFilters() {
    state.category = "all";
    state.stock = "all";
    state.query = "";
    state.sort = "featured";
    state.favoritesOnly = false;
    syncSearchInputs("");
    $("#sort-select").value = "featured";
    syncCategoryButtons();
    syncStockButtons();
    renderProducts();
  }

  // ---------- Capas (ficha y lista): fondo inerte y foco atrapado ----------
  function setBackgroundInert(on) {
    $$(".skip-link, .announcement-bar, .site-header, main, .site-footer, .floating-whatsapp").forEach(element => {
      if (on) element.setAttribute("inert", ""); else element.removeAttribute("inert");
    });
    document.body.classList.toggle("modal-open", on);
  }

  function trapFocus(event, container) {
    const focusable = $$('button:not([disabled]), a[href], input, select, summary, [tabindex="0"]', container)
      .filter(element => element.offsetParent !== null && element.getAttribute("tabindex") !== "-1");
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  // ---------- Ficha de producto ----------
  function fillProduct(product) {
    state.activeProduct = product;
    $("#modal-image").src = product.image;
    $("#modal-image").alt = product.imageAlt || product.name;
    $("#modal-category").textContent = categoryLabel(product);
    const badge = $("#modal-stock");
    badge.textContent = stockLabel(product.stockStatus);
    badge.className = `stock-badge ${stockClass(product.stockStatus)}`;
    $("#modal-title").textContent = product.name;
    $("#modal-price").textContent = `${formatPrice(product.price)}${config.demoMode ? " · precio de muestra" : ""}`;
    $("#modal-description").textContent = product.description || product.shortDescription || "Consulta los detalles del producto.";
    updateModalAddButton();

    const details = product.details || {};
    const baseSpecs = [
      ["Referencia", product.id],
      ["Marca", details.brand],
      ["Tipo de producto", details.productType],
      ["Presentación", details.presentation || product.size],
      ["Contenido neto", details.netContent],
      ["Procedencia", product.origin || details.origin],
      ["Fabricante", details.manufacturer],
      ["Disponibilidad", stockLabel(product.stockStatus)]
    ];
    $("#modal-specs").innerHTML = baseSpecs
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "")
      .map(([label, value]) => `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>`)
      .join("");

    const detailGroups = [
      { title: "Características", fields: [["Aroma", details.scent], ["Textura", details.texture], ["Indicado para", details.suitableFor]] },
      { title: "Composición", fields: [["Ingredientes", details.ingredients]] },
      { title: "Modo de empleo", fields: [["Instrucciones", details.howToUse]] },
      { title: "Precauciones y conservación", fields: [["Precauciones", details.precautions], ["Conservación", details.storage]] },
      { title: "Trazabilidad", fields: [["Lote", details.batch], ["Vencimiento", details.expiry]] }
    ];
    $("#modal-detail-sections").innerHTML = detailGroups.map(group => {
      const rows = group.fields.filter(([, value]) => value && String(value).trim() !== "");
      if (!rows.length) return "";
      return `<section class="product-detail-group"><h3>${escapeHTML(group.title)}</h3>${rows.map(([label, value]) => `<div class="detail-row"><h4>${escapeHTML(label)}</h4><p>${escapeHTML(value)}</p></div>`).join("")}</section>`;
    }).join("");

    $("#modal-disclaimer").textContent = config.demoMode
      ? "Producto de ejemplo. Los datos y el precio son de muestra."
      : "Confirma disponibilidad, precio y condiciones de entrega por WhatsApp antes de hacer el pedido.";
    modal.scrollTop = 0;
    $(".product-modal", modal).scrollTop = 0;
  }

  function showProduct(product) {
    const alreadyOpen = !modal.hidden;
    if (!alreadyOpen && !drawer.hidden) hideDrawer(false);
    fillProduct(product);
    if (!alreadyOpen) {
      modal.hidden = false;
      setBackgroundInert(true);
      $("#modal-close").focus();
    }
  }

  function hideModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    pushedForModal = false;
    state.activeProduct = null;
    setBackgroundInert(false);
    if (lastFocusedElement && document.contains(lastFocusedElement) && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus({ preventScroll: true });
    }
    lastFocusedElement = null;
  }

  function openProduct(product) {
    if (!product) return;
    if (modal.hidden) lastFocusedElement = document.activeElement;
    const target = `#producto=${encodeURIComponent(product.slug)}`;
    if (window.location.hash === target) { showProduct(product); return; }
    pushedForModal = true;
    window.location.hash = target; // dispara hashchange → syncFromHash
  }

  function closeProduct() {
    if (modal.hidden) return;
    if (window.location.hash.startsWith("#producto=")) {
      if (pushedForModal) {
        pushedForModal = false;
        window.history.back(); // hashchange cierra la ficha y el botón "atrás" queda coherente
      } else {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        hideModal();
      }
    } else {
      hideModal();
    }
  }

  function syncFromHash() {
    const match = window.location.hash.match(/^#producto=(.+)$/);
    if (match) {
      let slug = match[1];
      try { slug = decodeURIComponent(slug); } catch { /* se usa el texto tal cual */ }
      const product = findProductBySlug(slug);
      if (product) { showProduct(product); return; }
    }
    hideModal();
  }

  // ---------- Mi lista de consulta ----------
  function listEntries() {
    return Object.entries(state.list)
      .map(([id, qty]) => ({ product: findProductById(id), qty }))
      .filter(entry => entry.product);
  }

  function listCount() {
    return listEntries().reduce((sum, entry) => sum + entry.qty, 0);
  }

  function listTotal() {
    return listEntries().reduce((sum, { product, qty }) => {
      const price = Number(product.price);
      return Number.isFinite(price) ? sum + price * qty : sum;
    }, 0);
  }

  function saveList() {
    if (!writeStorage(LIST_KEY, state.list)) {
      showToast("No se pudo guardar la lista en este navegador.");
    }
  }

  function updateModalAddButton() {
    const product = state.activeProduct;
    const button = $("#modal-add");
    if (!product) return;
    const out = product.stockStatus === "out";
    button.hidden = out;
    const qty = state.list[product.id] || 0;
    button.textContent = qty ? `✓ En mi lista (${qty}) · añadir otro` : "Añadir a mi lista";
  }

  function renderList() {
    const entries = listEntries();
    const count = listCount();
    const toggle = $("#list-toggle");
    $("#list-count").textContent = String(count);
    toggle.classList.toggle("has-items", count > 0);
    toggle.setAttribute("aria-label", count
      ? `Abrir mi lista de consulta, ${count} ${count === 1 ? "producto" : "productos"}`
      : "Abrir mi lista de consulta, vacía");

    $("#list-empty").hidden = entries.length > 0;
    $("#list-footer").hidden = entries.length === 0;
    $("#list-items").innerHTML = entries.map(({ product, qty }) => {
      const name = escapeHTML(product.name);
      const price = Number(product.price);
      const subtotal = Number.isFinite(price) ? formatMoney(price * qty) : "Por consultar";
      return `
        <li class="list-item">
          <img src="${escapeHTML(product.image)}" alt="" width="64" height="64" loading="lazy">
          <div class="list-item-info">
            <p class="list-item-name">${name}</p>
            <p class="list-item-price">${escapeHTML(formatPrice(product.price))}${qty > 1 ? ` · ${escapeHTML(subtotal)}` : ""}</p>
            <div class="qty-control" role="group" aria-label="Cantidad de ${name}">
              <button type="button" data-qty="-1" data-id="${escapeHTML(product.id)}" aria-label="Quitar una unidad de ${name}">−</button>
              <span aria-live="polite">${qty}</span>
              <button type="button" data-qty="1" data-id="${escapeHTML(product.id)}" aria-label="Añadir una unidad de ${name}"${qty >= MAX_QTY ? " disabled" : ""}>+</button>
            </div>
          </div>
          <button class="list-remove" type="button" data-remove="${escapeHTML(product.id)}" aria-label="Quitar ${name} de la lista">×</button>
        </li>`;
    }).join("");

    $("#list-total").textContent = formatMoney(listTotal());
    $("#list-note").textContent = config.demoMode
      ? "Precios de ejemplo. El precio y la disponibilidad reales se confirman por WhatsApp."
      : "El precio y la disponibilidad se confirman por WhatsApp antes de cerrar el pedido.";
    updateModalAddButton();
  }

  function changeList(mutator, { rerender = true } = {}) {
    mutator();
    saveList();
    renderList();
    if (rerender) renderProducts();
  }

  function addToList(product, quantity = 1) {
    if (!product) return;
    if (product.stockStatus === "out") {
      showToast("Este artículo está agotado. Puedes consultar una posible reposición.");
      return;
    }
    const current = state.list[product.id] || 0;
    if (current >= MAX_QTY) { showToast(`Máximo ${MAX_QTY} unidades por producto.`); return; }
    changeList(() => { state.list[product.id] = Math.min(current + quantity, MAX_QTY); });
    showToast(`«${product.name}» se añadió a tu lista.`);
  }

  function setQuantity(id, delta) {
    const next = (state.list[id] || 0) + delta;
    changeList(() => {
      if (next <= 0) delete state.list[id];
      else state.list[id] = Math.min(next, MAX_QTY);
    });
  }

  function listMessage() {
    const entries = listEntries();
    const lines = entries.map(({ product, qty }, index) => {
      const price = Number(product.price);
      const hasPrice = Number.isFinite(price);
      const detail = hasPrice
        ? `${qty} × ${formatMoney(price)} = ${formatMoney(price * qty)}`
        : `${qty} × Precio por consultar`;
      const note = product.stockStatus === "on-order" ? " (bajo pedido)" : "";
      return `${index + 1}. ${product.name} (${product.id})${note}\n   ${detail}`;
    });
    const units = listCount();
    const total = listTotal();
    const hasUnpriced = entries.some(({ product }) => !Number.isFinite(Number(product.price)));
    const parts = [
      "Hola, SELECTA. Quisiera hacer este pedido:",
      "",
      "*MI LISTA*",
      ...lines,
      "",
      `Artículos: ${units}`
    ];
    if (total > 0) {
      parts.push(`*Total estimado: ${formatMoney(total)}*${config.demoMode ? " (precios de muestra)" : ""}`);
      if (hasUnpriced) parts.push("(No incluye los artículos con precio por consultar)");
    }
    parts.push(
      "",
      "Quisiera confirmar disponibilidad, precio y opciones de entrega en Cienfuegos.",
      "",
      "Nombre:",
      "Zona de entrega:",
      "",
      "Gracias."
    );
    return parts.join("\n");
  }

  function showDrawer() {
    if (!drawer.hidden) return;
    if (!modal.hidden) return;
    drawerOpener = document.activeElement;
    renderList();
    drawer.hidden = false;
    setBackgroundInert(true);
    $("#list-close").focus();
  }

  function hideDrawer(restoreFocus = true) {
    if (drawer.hidden) return;
    drawer.hidden = true;
    setBackgroundInert(false);
    if (restoreFocus && drawerOpener && document.contains(drawerOpener) && typeof drawerOpener.focus === "function") {
      drawerOpener.focus({ preventScroll: true });
    }
    drawerOpener = null;
  }

  // ---------- WhatsApp y compartir ----------
  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      const helper = document.createElement("textarea");
      helper.value = value;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      let copied = false;
      try { copied = document.execCommand("copy"); } catch { copied = false; }
      helper.remove();
      return copied;
    }
  }

  function productMessage(product) {
    if (!product) return "Hola, SELECTA. Quisiera información sobre sus productos.\nGracias.";
    const base = safeUrl(config.siteUrl) || window.location.href.split("#")[0];
    const price = Number(product.price);
    const lines = [
      "Hola, SELECTA. Me interesa este producto:",
      "",
      `*${product.name}*`,
      `Código: ${product.id}`,
      `Precio: ${formatPrice(product.price)}${Number.isFinite(price) && config.demoMode ? " (precio de muestra)" : ""}`,
      `Disponibilidad: ${stockLabel(product.stockStatus)}`,
      `Ver producto: ${base}#producto=${encodeURIComponent(product.slug)}`,
      "",
      "Quisiera confirmar disponibilidad, precio y opciones de entrega en Cienfuegos.",
      "Gracias."
    ];
    return lines.join("\n");
  }

  async function sendWhatsApp(message) {
    const number = String(config.whatsappNumber || "").replace(/\D/g, "");
    if (number.length >= 8) {
      const url = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) window.location.href = url; // ventanas emergentes bloqueadas
      return;
    }
    const copied = await copyText(message);
    showToast(copied
      ? "Mensaje copiado. El número de WhatsApp aún no está configurado."
      : "El número de WhatsApp aún no está configurado.");
  }

  async function shareProduct(product) {
    const shareUrl = `${window.location.href.split("#")[0]}#producto=${encodeURIComponent(product.slug)}`;
    const priceLine = `${formatPrice(product.price)}${config.demoMode ? " (precio de muestra)" : ""}`;
    const text = `${product.name} · SELECTA\n${priceLine}\n${shareUrl}`;
    if (navigator.share) {
      try { await navigator.share({ title: `${product.name} | SELECTA`, text, url: shareUrl }); return; }
      catch (error) { if (error && error.name === "AbortError") return; }
    }
    const copied = await copyText(text);
    showToast(copied ? "Enlace y datos del producto copiados." : "No se pudo compartir este producto desde el navegador.");
  }

  // ---------- Búsqueda ----------
  function onSearch(value) {
    state.query = value;
    if (value.trim()) state.favoritesOnly = false;
    syncSearchInputs(value);
    renderProducts();
  }

  // ---------- Eventos ----------
  $("#category-list").addEventListener("click", event => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    state.category = button.dataset.category;
    state.favoritesOnly = false;
    syncCategoryButtons();
    renderProducts();
    $("#catalogo").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("#availability-filters").addEventListener("click", event => {
    const button = event.target.closest("[data-stock]");
    if (!button) return;
    state.stock = button.dataset.stock;
    syncStockButtons();
    renderProducts();
  });

  $("#catalog-search").addEventListener("input", event => onSearch(event.target.value));
  $("#header-search-input").addEventListener("input", event => onSearch(event.target.value));
  $("#header-search").addEventListener("submit", event => {
    event.preventDefault();
    if (window.matchMedia("(max-width: 600px)").matches) {
      $("#catalogo").scrollIntoView({ behavior: "smooth" });
      window.setTimeout(() => $("#catalog-search").focus(), 350);
      return;
    }
    onSearch($("#header-search-input").value);
    $("#catalogo").scrollIntoView({ behavior: "smooth" });
  });
  $("#sort-select").addEventListener("change", event => {
    state.sort = event.target.value;
    renderProducts();
  });

  grid.addEventListener("click", event => {
    const favoriteButton = event.target.closest("[data-favorite]");
    if (favoriteButton) {
      const id = favoriteButton.dataset.favorite;
      if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
      saveFavorites();
      renderProducts();
      return;
    }
    const addButton = event.target.closest("[data-add]");
    if (addButton) { addToList(findProductById(addButton.dataset.add)); return; }
    const listButton = event.target.closest("[data-open-list]");
    if (listButton) { showDrawer(); return; }
    const inquireButton = event.target.closest("[data-inquire]");
    if (inquireButton) {
      const product = findProductById(inquireButton.dataset.inquire);
      if (product && product.stockStatus === "out") {
        showToast("Este artículo está agotado. Puedes consultar si habrá reposición.");
      }
      sendWhatsApp(productMessage(product));
      return;
    }
    const openButton = event.target.closest("[data-open-product]");
    if (openButton) openProduct(findProductBySlug(openButton.dataset.openProduct));
  });

  $("#favorites-filter").addEventListener("click", () => {
    state.favoritesOnly = !state.favoritesOnly;
    renderProducts();
  });
  $("#favorites-shortcut").addEventListener("click", event => {
    event.preventDefault();
    state.favoritesOnly = true;
    state.category = "all";
    state.stock = "all";
    state.query = "";
    syncSearchInputs("");
    syncCategoryButtons();
    syncStockButtons();
    renderProducts();
    $("#catalogo").scrollIntoView({ behavior: "smooth" });
  });

  $("#clear-filters").addEventListener("click", clearFilters);
  $("#empty-clear").addEventListener("click", clearFilters);

  // Ficha
  $("#modal-close").addEventListener("click", closeProduct);
  modal.addEventListener("click", event => { if (event.target === modal) closeProduct(); });
  $("#modal-whatsapp").addEventListener("click", () => sendWhatsApp(productMessage(state.activeProduct)));
  $("#modal-add").addEventListener("click", () => addToList(state.activeProduct));
  $("#modal-share").addEventListener("click", () => state.activeProduct && shareProduct(state.activeProduct));

  // Lista
  $("#list-toggle").addEventListener("click", showDrawer);
  $("#list-close").addEventListener("click", () => hideDrawer());
  drawer.addEventListener("click", event => { if (event.target === drawer) hideDrawer(); });
  $("#list-browse").addEventListener("click", () => {
    hideDrawer(false);
    $("#catalogo").scrollIntoView({ behavior: "smooth" });
  });
  $("#list-items").addEventListener("click", event => {
    const qtyButton = event.target.closest("[data-qty]");
    if (qtyButton) {
      const id = qtyButton.dataset.id;
      setQuantity(id, Number(qtyButton.dataset.qty));
      const again = $(`[data-qty="${qtyButton.dataset.qty}"][data-id="${CSS.escape(id)}"]`, drawer);
      if (again && !again.disabled) again.focus(); else $("#list-close").focus();
      return;
    }
    const removeButton = event.target.closest("[data-remove]");
    if (removeButton) {
      const id = removeButton.dataset.remove;
      changeList(() => { delete state.list[id]; });
      $("#list-close").focus();
    }
  });
  $("#list-send").addEventListener("click", () => {
    if (!listEntries().length) return;
    sendWhatsApp(listMessage());
  });
  $("#list-clear").addEventListener("click", () => {
    changeList(() => { state.list = {}; });
    showToast("Tu lista quedó vacía.");
    $("#list-close").focus();
  });

  // WhatsApp general
  $("#general-whatsapp").addEventListener("click", () => sendWhatsApp(productMessage(null)));
  $("#floating-whatsapp").addEventListener("click", () => sendWhatsApp(productMessage(null)));

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (!modal.hidden) closeProduct();
      else if (!drawer.hidden) hideDrawer();
      return;
    }
    if (event.key === "Tab") {
      if (!modal.hidden) trapFocus(event, modal);
      else if (!drawer.hidden) trapFocus(event, drawer);
    }
  });

  window.addEventListener("hashchange", syncFromHash);

  // Menú móvil
  const menuToggle = $("#menu-toggle");
  const nav = $("#main-nav");
  function setMenu(open) {
    nav.classList.toggle("is-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  }
  menuToggle.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
  nav.addEventListener("click", event => { if (event.target.closest("a")) setMenu(false); });
  document.addEventListener("click", event => {
    if (nav.classList.contains("is-open") && !event.target.closest("#main-nav, #menu-toggle")) setMenu(false);
  });

  // Enlace activo en el menú según la sección visible.
  const navLinks = $$(".nav-link");
  const sectionMap = navLinks
    .map(link => ({ link, section: $(link.getAttribute("href")) }))
    .filter(item => item.section);
  if ("IntersectionObserver" in window && sectionMap.length) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        navLinks.forEach(link => {
          const isCurrent = link.getAttribute("href") === `#${entry.target.id}`;
          link.classList.toggle("active", isCurrent);
          if (isCurrent) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-35% 0px -55% 0px" });
    sectionMap.forEach(({ section }) => observer.observe(section));
  }

  // ---------- Contenido dependiente de la configuración ----------
  function renderContactExtras() {
    if (config.hours) {
      const hours = $("#contact-hours");
      hours.textContent = `Horario: ${config.hours}`;
      hours.hidden = false;
    }
    const links = [["Instagram", safeUrl(config.instagram)], ["Facebook", safeUrl(config.facebook)]].filter(([, url]) => url);
    if (links.length) {
      const box = $("#footer-social");
      box.innerHTML = `<span>Síguenos:</span>${links.map(([label, url]) => `<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`).join("")}`;
      box.hidden = false;
    }
  }

  function injectStructuredData() {
    if (config.demoMode || !products.length) return; // los datos de ejemplo no se indexan
    const base = safeUrl(config.siteUrl) || window.location.href.split("#")[0];
    const absolute = path => new URL(path, base).href;
    const availability = {
      "available": "https://schema.org/InStock",
      "on-order": "https://schema.org/PreOrder",
      "out": "https://schema.org/OutOfStock"
    };
    const sameAs = [safeUrl(config.instagram), safeUrl(config.facebook)].filter(Boolean);
    const business = {
      "@type": "Store",
      "name": config.storeName || "SELECTA",
      "url": base,
      "image": absolute("assets/images/og-selecta.jpg"),
      "address": { "@type": "PostalAddress", "addressLocality": config.city || "Cienfuegos", "addressCountry": "CU" }
    };
    if (sameAs.length) business.sameAs = sameAs;
    if (config.hours) business.openingHours = config.hours;
    const itemList = {
      "@type": "ItemList",
      "itemListElement": products.map((product, index) => {
        const item = {
          "@type": "Product",
          "name": product.name,
          "description": product.shortDescription || product.description,
          "sku": product.id,
          "image": absolute(product.image),
          "url": `${base}#producto=${encodeURIComponent(product.slug)}`
        };
        if (product.details && product.details.brand) item.brand = { "@type": "Brand", "name": product.details.brand };
        const price = Number(product.price);
        if (Number.isFinite(price)) {
          item.offers = {
            "@type": "Offer",
            "price": price,
            "priceCurrency": config.currency || "CUP",
            "availability": availability[product.stockStatus] || availability.out
          };
        }
        return { "@type": "ListItem", "position": index + 1, "item": item };
      })
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({ "@context": "https://schema.org", "@graph": [business, itemList] });
    document.head.appendChild(script);
  }

  $("#current-year").textContent = String(new Date().getFullYear());
  $("#catalog-footnote-text").textContent = config.demoMode
    ? "Catálogo de ejemplo: los productos y precios son de muestra."
    : "La disponibilidad y el precio se confirman al hacer la consulta.";
  renderContactExtras();
  injectStructuredData();

  renderCategoryTiles();
  syncCategoryButtons();
  syncStockButtons();
  renderProducts();
  renderList();
  syncFromHash();

  if ("serviceWorker" in navigator && window.location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  } // enlaces directos como #producto=aceite-de-romero
})();
