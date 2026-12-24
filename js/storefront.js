/* DRONEX storefront: public catalog, product details and local cart. */
(function () {
  "use strict";

  const config = window.DRONEX_CONFIG || {};
  const state = { products: [], filtered: [], filter: "all", search: "", sort: "featured", cart: loadCart() };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = value => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
  const imageFallback = product => {
    const text = (product.name + " " + (product.category?.name || "")).toLowerCase();
    if (/agri|farm|spray/.test(text)) return "./assets/agriculture.jpg";
    if (/mapping|survey|rtk/.test(text)) return "./assets/mapping.jpg";
    if (/vtol|fixed|wing/.test(text)) return "./assets/wing.jpg";
    if (/payload|sensor|thermal|camera/.test(text)) return "./assets/ai-vision.jpg";
    if (/accessor|part|battery/.test(text)) return "./assets/edge-ai.jpg";
    return "./assets/inspection.jpg";
  };

  function loadCart() {
    try { return JSON.parse(localStorage.getItem("dronex-cart") || "[]"); }
    catch { return []; }
  }
  function saveCart() {
    localStorage.setItem("dronex-cart", JSON.stringify(state.cart));
    renderCart();
  }
  function availableSku(product) {
    return (product.product_skus || [])
      .filter(sku => sku.is_active && Number(sku.stock_on_hand) - Number(sku.stock_reserved) > 0)
      .sort((a, b) => Number(a.price_usd) - Number(b.price_usd))[0] || null;
  }
  function productPrice(product) {
    const sku = availableSku(product) || (product.product_skus || []).filter(s => s.is_active).sort((a,b) => Number(a.price_usd)-Number(b.price_usd))[0];
    return sku ? Number(sku.price_usd) : null;
  }
  function productCard(product) {
    const sku = availableSku(product);
    const price = productPrice(product);
    const image = product.cover_image_url || imageFallback(product);
    const label = product.category?.name || product.brands?.name || "DRONEX SELECT";
    const stock = sku ? "IN STOCK" : "ENQUIRE";
    return `<article class="store-product-card">
      <button class="product-image-button" data-product="${escapeHtml(product.id)}" aria-label="View ${escapeHtml(product.name)}">
        <div class="product-card-image"><img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" loading="lazy" onerror="this.src='./assets/inspection.jpg'"><span class="product-tag">${escapeHtml(label)}</span><span class="product-quick">Quick view ↗</span></div>
      </button>
      <div class="store-product-info">
        <div class="product-meta"><span>${escapeHtml(product.brands?.name || "DRONEX")}</span><span class="stock-label ${sku ? "available" : ""}">${stock}</span></div>
        <button class="product-name" data-product="${escapeHtml(product.id)}">${escapeHtml(product.name)}</button>
        <p>${escapeHtml(product.short_description || product.model || "Professional UAV equipment sourced through DRONEX.")}</p>
        <div class="product-card-bottom"><strong>${price === null ? "Request price" : money(price)}</strong><button class="add-cart-button" data-add="${escapeHtml(product.id)}" ${sku ? "" : "disabled"} aria-label="Add ${escapeHtml(product.name)} to cart">${sku ? "+" : "↗"}</button></div>
      </div>
    </article>`;
  }

  function renderProducts() {
    const grid = $("#product-grid");
    const products = [...state.filtered];
    if (!products.length) {
      grid.innerHTML = `<div class="catalog-empty"><span>⌕</span><h3>No products found</h3><p>Try another search or contact us to source a specific model.</p><a class="button button-outline" href="#contact">Ask DRONEX to source it ↗</a></div>`;
      $("#catalog-count").textContent = "0 products";
      return;
    }
    grid.innerHTML = products.map(productCard).join("");
    $("#catalog-count").textContent = products.length + (products.length === 1 ? " product" : " products");
  }

  function applyFilters() {
    let list = [...state.products];
    if (state.filter !== "all") {
      list = list.filter(product => {
        const text = [product.name, product.model, product.short_description, product.category?.name].join(" ").toLowerCase();
        if (state.filter === "drone") return /drone|uav|aircraft|vtol|multirotor|quadcopter/.test(text);
        if (state.filter === "payload") return /payload|sensor|camera|thermal|gimbal/.test(text);
        return /accessor|part|battery|propeller|charger|component/.test(text);
      });
    }
    if (state.search) {
      const q = state.search.toLowerCase();
      list = list.filter(product => [product.name, product.model, product.short_description, product.description, product.brands?.name, product.category?.name].join(" ").toLowerCase().includes(q));
    }
    if (state.sort === "price-low") list.sort((a,b) => (productPrice(a) ?? Infinity) - (productPrice(b) ?? Infinity));
    if (state.sort === "price-high") list.sort((a,b) => (productPrice(b) ?? -1) - (productPrice(a) ?? -1));
    if (state.sort === "name") list.sort((a,b) => a.name.localeCompare(b.name));
    state.filtered = list;
    renderProducts();
  }

  async function loadCatalog() {
    const grid = $("#product-grid");
    const url = new URL(config.SUPABASE_URL + "/rest/v1/products");
    url.searchParams.set("select", "id,name,slug,model,short_description,description,cover_image_url,sort_order,brands(name),categories(name),product_skus(id,sku_code,variant_name,price_usd,stock_on_hand,stock_reserved,is_active)");
    url.searchParams.set("is_published", "eq.true");
    url.searchParams.set("product_type", "eq.standard");
    url.searchParams.set("order", "sort_order.asc,name.asc");
    try {
      const response = await fetch(url, { headers: { apikey: config.SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + config.SUPABASE_PUBLISHABLE_KEY } });
      if (!response.ok) throw new Error("Catalog request failed (" + response.status + ")");
      state.products = await response.json();
      applyFilters();
      if (!state.products.length) {
        grid.innerHTML = `<div class="catalog-empty"><span>✳</span><h3>The collection is taking shape</h3><p>We're preparing our product selection. Contact our team for a specific model or sourcing request.</p><a class="button button-outline" href="#contact">Talk to DRONEX ↗</a></div>`;
      }
    } catch (error) {
      console.error(error);
      grid.innerHTML = `<div class="catalog-empty"><span>⌁</span><h3>Catalog temporarily unavailable</h3><p>Please try again in a moment, or contact our team for product availability.</p><button class="button button-outline" id="retry-catalog">Try again</button></div>`;
      $("#catalog-count").textContent = "Catalog unavailable";
      $("#retry-catalog")?.addEventListener("click", loadCatalog);
    }
  }

  function addToCart(product) {
    const sku = availableSku(product);
    if (!sku) return;
    const existing = state.cart.find(item => item.sku_id === sku.id);
    if (existing) existing.quantity = Math.min(existing.quantity + 1, Number(sku.stock_on_hand) - Number(sku.stock_reserved));
    else state.cart.push({ sku_id: sku.id, product_id: product.id, name: product.name, variant: sku.variant_name || "", price: Number(sku.price_usd), quantity: 1, image: product.cover_image_url || imageFallback(product), stock: Number(sku.stock_on_hand) - Number(sku.stock_reserved) });
    saveCart();
    openCart();
  }
  function renderCart() {
    const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    $("#cart-count").textContent = count;
    $("#cart-subtotal").textContent = money(subtotal);
    const items = $("#cart-items");
    if (!state.cart.length) {
      items.innerHTML = `<div class="cart-empty"><span>▱</span><b>Your cart is empty</b><p>Explore the collection and add products to your selection.</p><button class="button button-outline" id="cart-browse">Explore products</button></div>`;
      $("#cart-browse")?.addEventListener("click", closeCart);
      return;
    }
    items.innerHTML = state.cart.map(item => `<div class="cart-line"><img src="${escapeHtml(item.image)}" alt=""><div class="cart-line-info"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.variant || "Standard")}</small><strong>${money(item.price)}</strong><div class="quantity-control"><button data-qty="${escapeHtml(item.sku_id)}" data-change="-1">−</button><span>${item.quantity}</span><button data-qty="${escapeHtml(item.sku_id)}" data-change="1">+</button><button class="remove-item" data-remove="${escapeHtml(item.sku_id)}">Remove</button></div></div></div>`).join("");
  }
  function openCart() {
    $("#cart-drawer").classList.add("open");
    $("#drawer-backdrop").classList.add("visible");
    $("#cart-drawer").setAttribute("aria-hidden", "false");
    document.body.classList.add("no-scroll");
  }
  function closeCart() {
    $("#cart-drawer").classList.remove("open");
    $("#drawer-backdrop").classList.remove("visible");
    $("#cart-drawer").setAttribute("aria-hidden", "true");
    document.body.classList.remove("no-scroll");
  }
  function openProduct(product) {
    const sku = availableSku(product);
    const price = productPrice(product);
    $("#product-modal-content").innerHTML = `<div class="modal-product-layout"><div class="modal-product-image"><img src="${escapeHtml(product.cover_image_url || imageFallback(product))}" alt="${escapeHtml(product.name)}"></div><div class="modal-product-copy"><div class="eyebrow">${escapeHtml(product.brands?.name || "DRONEX COLLECTION")}</div><h2 id="modal-product-name">${escapeHtml(product.name)}</h2><p class="modal-model">${escapeHtml(product.model || product.category?.name || "Professional UAV equipment")}</p><div class="modal-price">${price === null ? "Request price" : money(price)}</div><p>${escapeHtml(product.description || product.short_description || "Contact DRONEX for product specifications and availability.")}</p><div class="modal-actions">${sku ? '<button class="button button-primary" id="modal-add-cart">Add to cart <span>＋</span></button>' : '<a class="button button-primary" href="#contact" id="modal-contact">Request availability ↗</a>'}<a class="button button-outline" href="#contact" id="modal-enquire">Ask a question</a></div><small>International shipping is quoted separately. Final availability is confirmed during order processing.</small></div></div>`;
    $("#product-modal-backdrop").classList.add("visible");
    document.body.classList.add("no-scroll");
    $("#modal-add-cart")?.addEventListener("click", () => { addToCart(product); closeProduct(); });
    $("#modal-contact")?.addEventListener("click", closeProduct);
    $("#modal-enquire")?.addEventListener("click", closeProduct);
  }
  function closeProduct() {
    $("#product-modal-backdrop").classList.remove("visible");
    document.body.classList.remove("no-scroll");
  }

  function inquiryFromCart() {
    if (!state.cart.length) return;
    const lines = state.cart.map(item => `${item.name} x ${item.quantity} — ${money(item.price * item.quantity)}`).join("\n");
    $("#inquiry-interest").value = "Product inquiry";
    $("#inquiry-message").value = "Please provide a shipping quotation for the following selection:\n" + lines + "\n\nDestination country: ";
    closeCart();
    document.querySelector("#contact").scrollIntoView({ behavior: "smooth" });
    $("#inquiry-message").focus({ preventScroll: true });
  }

  function init() {
    $("#header-search-input").addEventListener("input", event => { state.search = event.target.value.trim(); applyFilters(); if (location.hash !== "#catalog") history.replaceState(null, "", "#catalog"); });
    $("#sort-products").addEventListener("change", event => { state.sort = event.target.value; applyFilters(); });
    $$(".filter-tab").forEach(button => button.addEventListener("click", () => {
      $$(".filter-tab").forEach(tab => tab.classList.toggle("active", tab === button));
      state.filter = button.dataset.filter; applyFilters();
    }));
    $$("[data-category-search]").forEach(card => card.addEventListener("click", () => {
      const value = card.dataset.categorySearch;
      $("#header-search-input").value = value.split(" ")[0];
      state.search = value.split(" ")[0];
      applyFilters();
    }));
    $("#product-grid").addEventListener("click", event => {
      const add = event.target.closest("[data-add]");
      const view = event.target.closest("[data-product]");
      if (add) { const product = state.products.find(item => item.id === add.dataset.add); if (product) addToCart(product); }
      else if (view) { const product = state.products.find(item => item.id === view.dataset.product); if (product) openProduct(product); }
    });
    $("#cart-open").addEventListener("click", openCart);
    $("#cart-close").addEventListener("click", closeCart);
    $("#drawer-backdrop").addEventListener("click", closeCart);
    $("#cart-inquiry").addEventListener("click", inquiryFromCart);
    $("#cart-items").addEventListener("click", event => {
      const remove = event.target.closest("[data-remove]");
      const change = event.target.closest("[data-qty]");
      if (remove) state.cart = state.cart.filter(item => item.sku_id !== remove.dataset.remove);
      if (change) {
        const item = state.cart.find(entry => entry.sku_id === change.dataset.qty);
        if (item) item.quantity = Math.min(item.stock, item.quantity + Number(change.dataset.change));
        if (item && item.quantity <= 0) state.cart = state.cart.filter(entry => entry !== item);
      }
      saveCart();
    });
    $("#product-modal-backdrop").addEventListener("click", event => { if (event.target.id === "product-modal-backdrop") closeProduct(); });
    $("#modal-close").addEventListener("click", closeProduct);
    $("#mobile-menu-button").addEventListener("click", () => {
      const nav = $("#main-nav"); const open = nav.classList.toggle("open");
      $("#mobile-menu-button").setAttribute("aria-expanded", String(open));
    });
    $$("#main-nav a").forEach(link => link.addEventListener("click", () => $("#main-nav").classList.remove("open")));
    $("#inquiry-form").addEventListener("submit", event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const subject = encodeURIComponent("DRONEX inquiry — " + data.get("interest"));
      const body = encodeURIComponent("Name: " + data.get("name") + "\nEmail: " + data.get("email") + "\nInterest: " + data.get("interest") + "\n\n" + data.get("message"));
      location.href = "mailto:" + (config.SALES_EMAIL || "sales@dronexchina.com") + "?subject=" + subject + "&body=" + body;
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") { closeCart(); closeProduct(); }
      if (event.key === "/" && !["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)) { event.preventDefault(); $("#header-search-input").focus(); }
    });
    renderCart();
    loadCatalog();
  }
  document.addEventListener("DOMContentLoaded", init);
})();