(() => {
  "use strict";

  const config = window.SELECTA_CONFIG || {};
  const products = Array.isArray(window.SELECTA_PRODUCTS) ? window.SELECTA_PRODUCTS : [];
  const categories = {
    all: "Todos",
    aceites: "Aceites naturales",
    jabones: "Jabones especiales",
    cabello: "Cuidado capilar",
    piel: "Cuidado de la piel",
    combos: "Combos"
  };
  const state = {
    category: "all",
    stock: "all",
    query: "",
    sort: "featured",
    favoritesOnly: false,
    favorites: loadFavorites(),
    activeProduct: null
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const grid = $("#product-grid");
  const emptyState = $("#empty-state");
  const resultsCount = $("#results-count");
  const toast = $("#toast");
  const modal = $("#product-modal");
  let toastTimer;
  let lastFocusedElement = null;

  function loadFavorites() {
    try {
      const parsed = JSON.parse(localStorage.getItem("selecta-favorites") || "[]");
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem("selecta-favorites", JSON.stringify([...state.favorites]));
    } catch {
      showToast("No se pudieron guardar los favoritos en este navegador.");
    }
    updateFavoriteCount();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function formatPrice(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "Precio por consultar";
    try {
      return new Intl.NumberFormat(config.locale || "es-CU", {
        maximumFractionDigits: 0
      }).format(number) + " " + (config.currency || "CUP");
    } catch {
      return number.toLocaleString("es") + " " + (config.currency || "CUP");
    }
  }

  function stockLabel(status) {
    if (status === "available") return "En existencia";
    if (status === "on-order") return "Bajo pedido";
    return "Agotado";
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 3400);
  }

  function updateFavoriteCount() {
    $("#favorite-count").textContent = String(state.favorites.size);
    $("#favorites-filter").setAttribute("aria-pressed", String(state.favoritesOnly));
    $("#favorites-filter").textContent = state.favoritesOnly ? "♥ Viendo favoritos" : "♡ Ver favoritos";
  }

  function getFilteredProducts() {
    const query = state.query.trim().toLocaleLowerCase("es");
    let items = products.filter(product => {
      const matchesCategory = state.category === "all" || product.category === state.category;
      const matchesStock = state.stock === "all" ||
        (state.stock === "available" && product.stockStatus === "available") ||
        (state.stock === "on-order" && product.stockStatus === "on-order");
      const detailSearch = Object.values(product.details || {}).filter(value => typeof value === "string").join(" ");
      const haystack = [product.name, product.categoryLabel, product.shortDescription, product.description, detailSearch, ...(product.tags || [])].join(" ").toLocaleLowerCase("es");
      const matchesQuery = !query || haystack.includes(query);
      const matchesFavorites = !state.favoritesOnly || state.favorites.has(product.id);
      return matchesCategory && matchesStock && matchesQuery && matchesFavorites;
    });

    if (state.sort === "name-asc") items.sort((a, b) => a.name.localeCompare(b.name, "es"));
    if (state.sort === "price-asc") items.sort((a, b) => Number(a.price) - Number(b.price));
    if (state.sort === "price-desc") items.sort((a, b) => Number(b.price) - Number(a.price));
    if (state.sort === "featured") items.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.name.localeCompare(b.name, "es"));
    return items;
  }

  function productCard(product) {
    const favorite = state.favorites.has(product.id);
    const statusClass = product.stockStatus === "on-order" ? "on-order" : product.stockStatus === "out" ? "out" : "";
    const actionLabel = product.stockStatus === "out" ? "Consultar reposición" : product.stockStatus === "on-order" ? "Consultar disponibilidad" : "Consultar por WhatsApp";
    const icon = product.stockStatus === "out" ? "↗" : "☏";
    return `
      <article class="product-card">
        <div class="product-image-wrap" data-open-product="${escapeHTML(product.slug)}" tabindex="0" role="button" aria-label="Ver detalles de ${escapeHTML(product.name)}">
          <img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.imageAlt || product.name)}" loading="lazy" decoding="async">
          <span class="product-badge ${statusClass}">${escapeHTML(stockLabel(product.stockStatus))}</span>
          <button class="favorite-button ${favorite ? "is-favorite" : ""}" type="button" data-favorite="${escapeHTML(product.id)}" aria-label="${favorite ? "Quitar de" : "Añadir a"} favoritos" aria-pressed="${favorite}"> ${favorite ? "♥" : "♡"}</button>
        </div>
        <div class="product-card-body">
          <p class="product-category">${escapeHTML(product.categoryLabel || categories[product.category] || "SELECTA")}</p>
          <button class="product-name product-open-link" type="button" data-open-product="${escapeHTML(product.slug)}">${escapeHTML(product.name)}</button>
          <p class="product-description">${escapeHTML(product.shortDescription || "Consulta la información de este producto.")}</p>
          <p class="product-price">${formatPrice(product.price)}${config.demoMode ? ' <small>precio de muestra</small>' : ''}</p>
          <div class="product-actions">
            <button class="card-button" type="button" data-inquire="${escapeHTML(product.id)}">${icon} ${actionLabel}</button>
          </div>
        </div>
      </article>`;
  }

  function renderProducts() {
    const items = getFilteredProducts();
    grid.innerHTML = items.map(productCard).join("");
    emptyState.hidden = items.length > 0;
    resultsCount.textContent = `Mostrando ${items.length} de ${products.length} productos`;
    updateFavoriteCount();
  }

  function syncCategoryButtons() {
    $$(".category-tile").forEach(button => {
      const active = button.dataset.category === state.category;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function syncStockButtons() {
    $$(".filter-chip").forEach(button => {
      const active = button.dataset.stock === state.stock;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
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

  function findProductBySlug(slug) {
    return products.find(product => product.slug === slug);
  }

  function findProductById(id) {
    return products.find(product => product.id === id);
  }

  function openProduct(product) {
    if (!product) return;
    state.activeProduct = product;
    lastFocusedElement = document.activeElement;
    $("#modal-image").src = product.image;
    $("#modal-image").alt = product.imageAlt || product.name;
    $("#modal-category").textContent = product.categoryLabel || categories[product.category] || "Producto";
    const badge = $("#modal-stock");
    badge.textContent = stockLabel(product.stockStatus);
    badge.className = `stock-badge ${product.stockStatus === "on-order" ? "on-order" : product.stockStatus === "out" ? "out" : ""}`;
    $("#modal-title").textContent = product.name;
    $("#modal-price").textContent = `${formatPrice(product.price)}${config.demoMode ? " · precio de muestra" : ""}`;
    $("#modal-description").textContent = product.description || product.shortDescription || "Consulta los detalles del producto.";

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
      ? "Ficha demostrativa: los datos, marcas, presentaciones y precios son ficticios. No uses esta información para vender; reemplázala por los datos verificados de la etiqueta y documentación del producto real."
      : "La información debe coincidir con la etiqueta y documentación del fabricante. Confirma disponibilidad, precio y condiciones de entrega antes de realizar el pedido.";
    modal.hidden = false;
    document.body.classList.add("modal-open");
    window.location.hash = `producto=${encodeURIComponent(product.slug)}`;
    $("#modal-close").focus();
  }

  function closeProduct() {
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
    if (window.location.hash.startsWith("#producto=")) {
      window.location.hash = "catalogo";
    }
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") lastFocusedElement.focus();
    state.activeProduct = null;
  }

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

  function whatsappMessage(product) {
    const heading = product ? `Hola, SELECTA. Me interesa este producto: ${product.name} (${product.id}).` : "Hola, SELECTA. Quisiera información sobre sus productos.";
    return `${heading}\nQuisiera confirmar precio, disponibilidad y opciones de entrega en Cienfuegos.\nGracias.`;
  }

  async function contactWhatsApp(product = null) {
    const message = whatsappMessage(product);
    const number = String(config.whatsappNumber || "").replace(/\D/g, "");
    if (number.length >= 8) {
      const url = `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    const copied = await copyText(message);
    showToast(copied
      ? "Mensaje copiado. Configura tu número real en js/config.js para activar WhatsApp."
      : "Configura tu número de WhatsApp en js/config.js para activar los pedidos.");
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

  function onSearch(value) {
    state.query = value;
    if (value.trim()) state.favoritesOnly = false;
    syncSearchInputs(value);
    renderProducts();
  }

  // Category selection.
  $("#category-list").addEventListener("click", event => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    state.category = button.dataset.category;
    state.favoritesOnly = false;
    syncCategoryButtons();
    renderProducts();
    document.querySelector("#catalogo").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // Stock filters.
  $("#availability-filters").addEventListener("click", event => {
    const button = event.target.closest("[data-stock]");
    if (!button) return;
    state.stock = button.dataset.stock;
    syncStockButtons();
    renderProducts();
  });

  // Search inputs.
  $("#catalog-search").addEventListener("input", event => onSearch(event.target.value));
  $("#header-search-input").addEventListener("input", event => onSearch(event.target.value));
  $("#header-search").addEventListener("submit", event => {
    event.preventDefault();
    if (window.matchMedia("(max-width: 600px)").matches) {
      document.querySelector("#catalogo").scrollIntoView({ behavior: "smooth" });
      window.setTimeout(() => $("#catalog-search").focus(), 350);
      return;
    }
    onSearch($("#header-search-input").value);
    document.querySelector("#catalogo").scrollIntoView({ behavior: "smooth" });
  });
  $("#sort-select").addEventListener("change", event => {
    state.sort = event.target.value;
    renderProducts();
  });

  // Product cards: open details, toggle favorites, or request by WhatsApp.
  grid.addEventListener("click", event => {
    const favoriteButton = event.target.closest("[data-favorite]");
    if (favoriteButton) {
      event.stopPropagation();
      const id = favoriteButton.dataset.favorite;
      if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
      saveFavorites();
      renderProducts();
      return;
    }
    const inquireButton = event.target.closest("[data-inquire]");
    if (inquireButton) {
      event.stopPropagation();
      const product = findProductById(inquireButton.dataset.inquire);
      if (product && product.stockStatus === "out") {
        showToast("Este artículo está agotado en la demostración. Puedes consultar una posible reposición.");
      }
      contactWhatsApp(product);
      return;
    }
    const openButton = event.target.closest("[data-open-product]");
    if (openButton) openProduct(findProductBySlug(openButton.dataset.openProduct));
  });

  grid.addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".product-image-wrap")) {
      event.preventDefault();
      openProduct(findProductBySlug(event.target.dataset.openProduct));
    }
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
    document.querySelector("#catalogo").scrollIntoView({ behavior: "smooth" });
  });

  $("#clear-filters").addEventListener("click", clearFilters);
  $("#empty-clear").addEventListener("click", clearFilters);
  $("#modal-close").addEventListener("click", closeProduct);
  modal.addEventListener("click", event => { if (event.target === modal) closeProduct(); });
  $("#modal-whatsapp").addEventListener("click", () => contactWhatsApp(state.activeProduct));
  $("#modal-share").addEventListener("click", () => state.activeProduct && shareProduct(state.activeProduct));
  $("#general-whatsapp").addEventListener("click", () => contactWhatsApp());
  $("#floating-whatsapp").addEventListener("click", () => contactWhatsApp());

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeProduct();
    if (event.key === "Tab" && !modal.hidden) {
      const focusable = $$('button:not([disabled]), a[href], input, select, summary, [tabindex="0"]', modal).filter(el => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  // Mobile navigation closes after choosing a section.
  const menuToggle = $("#menu-toggle");
  const nav = $("#main-nav");
  menuToggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("is-open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Cerrar menú" : "Abrir menú");
  });
  nav.addEventListener("click", event => {
    if (event.target.closest("a")) {
      nav.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Abrir menú");
    }
  });

  // Update year, demo notice, and support direct links such as #producto=aceite-de-romero.
  $("#current-year").textContent = String(new Date().getFullYear());
  $("#catalog-footnote-text").textContent = config.demoMode
    ? "La disponibilidad y el precio se confirman al realizar la consulta. Todos los artículos y precios actuales son ejemplos ficticios."
    : "La disponibilidad y el precio se confirman al realizar la consulta. Consulta siempre las condiciones de compra y entrega en Cienfuegos.";
  const initialHash = window.location.hash.match(/^#producto=(.+)$/);
  if (initialHash) {
    const slug = decodeURIComponent(initialHash[1]);
    const product = findProductBySlug(slug);
    if (product) openProduct(product);
  }

  syncCategoryButtons();
  syncStockButtons();
  renderProducts();
})();
