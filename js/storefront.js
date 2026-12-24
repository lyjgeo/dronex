/* DRONEX storefront: public catalog, product details and local cart. */
(function () {
  "use strict";

  const config = window.DRONEX_CONFIG || {};
  const state = { products: [], categories: [], filtered: [], filter: "all", categoryId: null, search: "", sort: "featured", cart: loadCart() };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = value => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
  const categorySlug = category => String(category?.slug || category?.name || "").toLowerCase();
  const categoryImage = category => {
    const slug = categorySlug(category);
    if (/agri|farm/.test(slug)) return "./assets/agriculture.jpg";
    if (/vtol|fixed|wing/.test(slug)) return "./assets/wing.jpg";
    if (/payload|sensor|camera|gimbal/.test(slug)) return "./assets/ai-vision.jpg";
    if (/accessor|part|component/.test(slug)) return "./assets/edge-ai.jpg";
    if (/industrial|enterprise/.test(slug)) return "./assets/inspection.jpg";
    return "./assets/dji.jpg";
  };
  const imageFallback = product => categoryImage(product.categories);
  const productImage = product => {
    const stored = (product.product_images || []).slice().sort((a,b) => Number(a.sort_order)-Number(b.sort_order))[0]?.storage_path;
    return product.cover_image_url || (stored && /^https?:\/\//i.test(stored) ? stored : null) || imageFallback(product);
  };
  const isAccessory = product => /accessor|part|battery|propeller|charger|component|controller/.test(
    [product.categories?.name, product.categories?.slug, product.name, product.model].join(" ").toLowerCase()
  );
  const isPayload = product => /payload|sensor|camera|thermal|gimbal/.test(
    [product.categories?.name, product.categories?.slug, product.name, product.model].join(" ").toLowerCase()
  );
  const isDrone = product => !isAccessory(product) && !isPayload(product);
  const categoryId = product => product.category_id || product.categories?.id || "";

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
    const image = productImage(product);
    const label = product.categories?.name || product.brands?.name || "DRONEX";
    const stock = sku ? "In stock" : "Enquire";
    return `<article class="store-product-card">
      <button class="product-image-button" data-product="${escapeHtml(product.id)}" aria-label="View ${escapeHtml(product.name)}">
        <div class="product-card-image"><img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" loading="lazy" onerror="this.src='./assets/inspection.jpg'"><span class="product-tag">${escapeHtml(label)}</span></div>
      </button>
      <div class="store-product-info">
        <div class="product-meta"><span>${escapeHtml(product.brands?.name || "DRONEX")}</span><span class="stock-label ${sku ? "available" : ""}">${stock}</span></div>
        <button class="product-name" data-product="${escapeHtml(product.id)}">${escapeHtml(product.name)}</button>
        <p>${escapeHtml(product.model || product.short_description || "Professional UAV equipment")}</p>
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

  function renderAccessories() {
    const grid = $("#accessory-grid");
    if (!grid) return;
    const products = state.products.filter(isAccessory).slice(0,4);
    grid.innerHTML = products.length
      ? products.map(productCard).join("")
      : '<div class="catalog-empty">No accessories are currently published.</div>';
  }

  function renderCategories() {
    const grid = $("#category-grid");
    if (!grid) return;
    const items = state.categories.filter(category =>
      state.products.some(product => categoryId(product) === category.id)
    );
    if (!items.length) {
      grid.innerHTML = '<div class="catalog-empty">Product categories will appear here when products are published.</div>';
      return;
    }
    grid.innerHTML = items.map(category => {
      const count = state.products.filter(product => categoryId(product) === category.id).length;
      return `<article class="coze-category-card">
        <a href="#catalog" data-category-id="${escapeHtml(category.id)}">
          <div class="coze-category-image"><img src="${escapeHtml(categoryImage(category))}" alt="${escapeHtml(category.name)}" loading="lazy"></div>
          <div class="coze-category-info"><b>${escapeHtml(category.name)}</b><small>${count} ${count === 1 ? "product" : "products"}</small></div>
        </a>
      </article>`;
    }).join("");
  }

  function renderBrands() {
    const node = $("#brand-list");
    if (!node) return;
    const names = [...new Set(state.products.map(product => product.brands?.name).filter(Boolean))].slice(0,6);
    node.innerHTML = names.map(name => `<b>${escapeHtml(name)}</b>`).join("") || "<b>DRONEX</b>";
  }


  function applyFilters() {
    let list = [...state.products];
    if (state.filter === "drone") list = list.filter(isDrone);
    if (state.filter === "payload") list = list.filter(isPayload);
    if (state.filter === "accessory") list = list.filter(isAccessory);
    if (state.categoryId) list = list.filter(product => categoryId(product) === state.categoryId);
    if (state.search) {
      const q = state.search.toLowerCase();
      list = list.filter(product => [product.name, product.model, product.short_description, product.description, product.brands?.name, product.categories?.name, product.categories?.slug].join(" ").toLowerCase().includes(q));
    }
    if (state.sort === "price-low") list.sort((a,b) => (productPrice(a) ?? Infinity) - (productPrice(b) ?? Infinity));
    if (state.sort === "price-high") list.sort((a,b) => (productPrice(b) ?? -1) - (productPrice(a) ?? -1));
    if (state.sort === "name") list.sort((a,b) => a.name.localeCompare(b.name));
    state.filtered = list;
    renderProducts();
  }

  async function fetchCatalogJson(url, headers, label) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { headers, signal: controller.signal });
      if (!response.ok) throw new Error(label + " request failed (" + response.status + ")");
      return await response.json();
    } catch (error) {
      if (error.name === "AbortError") throw new Error(label + " request timed out after 15 seconds");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function loadCatalog() {
    const grid = $("#product-grid");
    const base = config.SUPABASE_URL + "/rest/v1/";
    const headers = { apikey: config.SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + config.SUPABASE_PUBLISHABLE_KEY };
    const productsUrl = new URL(base + "products");
    productsUrl.searchParams.set("select", "id,brand_id,category_id,name,slug,model,short_description,description,specifications,cover_image_url,sort_order,brands(name,slug,logo_url),categories(id,name,slug),product_images(storage_path,alt_text,sort_order),product_skus(id,sku_code,variant_name,price_usd,stock_on_hand,stock_reserved,is_active)");
    productsUrl.searchParams.set("is_published", "eq.true");
    productsUrl.searchParams.set("product_type", "eq.standard");
    productsUrl.searchParams.set("order", "sort_order.asc,name.asc");

    const categoriesUrl = new URL(base + "categories");
    categoriesUrl.searchParams.set("select", "id,name,slug,sort_order");
    categoriesUrl.searchParams.set("is_active", "eq.true");
    categoriesUrl.searchParams.set("order", "sort_order.asc,name.asc");

    grid.innerHTML = '<div class="catalog-loading">Loading products...</div>';
    $("#catalog-count").textContent = "Loading products";

    try {
      const products = await fetchCatalogJson(productsUrl, headers, "Product catalog");
      if (!Array.isArray(products)) throw new Error("Product catalog returned an unexpected response");
      state.products = products.filter(product => {
        const marker = [product.name, product.slug, product.model].join(" ").toLowerCase();
        return !/(^|[\\s_-])(test|testing|do not ship|sample)([\\s_-]|$)/.test(marker);
      });

      applyFilters();
      renderBrands();
      renderAccessories();

      try {
        const categories = await fetchCatalogJson(categoriesUrl, headers, "Category catalog");
        state.categories = Array.isArray(categories) ? categories : [];
        renderCategories();
      } catch (categoryError) {
        console.error("DRONEX category catalog:", categoryError);
        state.categories = [];
        $("#category-grid").innerHTML = '<div class="catalog-empty">Categories are temporarily unavailable. Products are still available below.</div>';
      }

      if (!state.products.length) {
        grid.innerHTML = '<div class="catalog-empty">No products are published yet. Please check back soon.</div>';
        $("#catalog-count").textContent = "0 products";
      }
    } catch (error) {
      console.error("DRONEX product catalog:", error);
      const message = escapeHtml(error.message || "Unknown catalog error");
      grid.innerHTML = '<div class="catalog-empty"><h3>Catalog temporarily unavailable</h3><p>' + message + '</p><button class="button button-primary" id="retry-catalog">Try again</button></div>';
      $("#catalog-count").textContent = "Catalog unavailable";
      $("#retry-catalog")?.addEventListener("click", loadCatalog);
      $("#category-grid").innerHTML = '<div class="catalog-empty">Categories are unavailable until the product service responds.</div>';
      $("#accessory-grid").innerHTML = '<div class="catalog-empty">Accessories are unavailable until the product service responds.</div>';
    }
  }

  function addToCart(product) {
    const sku = availableSku(product);
    if (!sku) return;
    const existing = state.cart.find(item => item.sku_id === sku.id);
    if (existing) existing.quantity = Math.min(existing.quantity + 1, Number(sku.stock_on_hand) - Number(sku.stock_reserved));
    else state.cart.push({ sku_id: sku.id, product_id: product.id, name: product.name, variant: sku.variant_name || "", price: Number(sku.price_usd), quantity: 1, image: productImage(product), stock: Number(sku.stock_on_hand) - Number(sku.stock_reserved) });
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
    const images = (Array.isArray(product.product_images) ? product.product_images : [])
      .filter((item) => item?.storage_path)
      .sort((x, y) => Number(x.sort_order || 0) - Number(y.sort_order || 0))
      .map((item) => ({
        url: item.storage_path.startsWith("http")
          ? item.storage_path
          : config.SUPABASE_URL + "/storage/v1/object/public/product-images/" + item.storage_path.split("/").map(encodeURIComponent).join("/"),
        alt: item.alt_text || product.name
      }));
    const cover = productImage(product);
    if (!images.some((item) => item.url === cover)) images.unshift({ url: cover, alt: product.name });
    const category = product.categories?.name || "DRONEX COLLECTION";
    const brand = product.brands?.name || "DRONEX";
    const description = product.description || product.short_description || "Contact DRONEX for product information and availability.";
    const specs = product.specifications && typeof product.specifications === "object" ? product.specifications : {};
    const technicalEntries = Object.entries(specs).filter(([key, value]) =>
      !/(source|status|checked|rights|catalog|image|price|uploaded|storage)/i.test(key) &&
      ["string","number","boolean"].includes(typeof value) && String(value).trim() !== ""
    );
    const technicalHtml = technicalEntries.length
      ? '<div class="detail-spec-list">' + technicalEntries.map(([key,value]) =>
          '<div><span>' + escapeHtml(key.replace(/[_-]/g," ")) + '</span><strong>' + escapeHtml(value) + '</strong></div>'
        ).join("") + '</div>'
      : '<p class="detail-pending">Detailed technical specifications are being prepared.</p>';
    const galleryHtml = images.length > 1
      ? '<div class="detail-thumbnails">' + images.map((item,index) =>
          '<button type="button" class="detail-thumb' + (index === 0 ? ' active' : '') + '" data-image-index="' + index + '" aria-label="View product image ' + (index + 1) + '"><img src="' + escapeHtml(item.url) + '" alt="' + escapeHtml(item.alt) + '"></button>'
        ).join("") + '</div>'
      : '';

    $("#product-modal-content").innerHTML = `
      <div class="detail-topline"><span>${escapeHtml(brand)}</span><span>${escapeHtml(category)}</span></div>
      <div class="modal-product-layout detail-layout">
        <div class="detail-gallery">
          <div class="modal-product-image detail-image"><img id="detail-main-image" src="${escapeHtml(images[0].url)}" alt="${escapeHtml(images[0].alt)}"></div>
          ${galleryHtml}
        </div>
        <div class="modal-product-copy detail-copy">
          <span class="detail-kicker">DRONEX PRODUCT</span>
          <h2 id="modal-product-name">${escapeHtml(product.name)}</h2>
          <p class="modal-model">${escapeHtml(product.model || category)}</p>
          <div class="detail-price-line"><strong class="modal-price">${price === null ? "Request price" : money(price)}</strong><span class="detail-stock">${sku ? "In stock" : "Availability on request"}</span></div>
          <p class="detail-description">${escapeHtml(description)}</p>
          <div class="detail-actions">
            ${sku ? '<button class="button button-primary" id="modal-add-cart">Add to cart <span>＋</span></button>' : '<a class="button button-primary" href="#contact" id="modal-contact">Request availability ↗</a>'}
            <a class="button button-outline" href="#contact" id="modal-enquire">Ask a question</a>
          </div>
          <p class="detail-shipping">Prices are shown in USD. International shipping is quoted separately.</p>
        </div>
      </div>
      <section class="detail-spec-section">
        <div><span class="detail-kicker">PRODUCT INFORMATION</span><h3>Specifications & details</h3></div>
        ${technicalHtml}
      </section>
      <div class="detail-footer-note">Product information is based on the official DJI specifications page. Contact DRONEX for current availability.</div>`;
    $("#product-modal-backdrop").classList.add("visible");
    document.body.classList.add("no-scroll");
    $$(".detail-thumb").forEach((button) => button.addEventListener("click", () => {
      const index = Number(button.dataset.imageIndex);
      if (!images[index]) return;
      $("#detail-main-image").src = images[index].url;
      $("#detail-main-image").alt = images[index].alt;
      $$(".detail-thumb").forEach((node) => node.classList.toggle("active", node === button));
    }));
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
    $("#header-search-input").addEventListener("input", event => { state.search = event.target.value.trim(); state.categoryId = null; applyFilters(); if (location.hash !== "#catalog") history.replaceState(null, "", "#catalog"); });
    $("#sort-products").addEventListener("change", event => { state.sort = event.target.value; applyFilters(); });
    $$(".filter-tab").forEach(button => button.addEventListener("click", () => {
      $$(".filter-tab").forEach(tab => tab.classList.toggle("active", tab === button));
      state.filter = button.dataset.filter; state.categoryId = null; applyFilters();
    }));
    $$("[data-category-search]").forEach(card => card.addEventListener("click", () => {
      const value = card.dataset.categorySearch;
      $("#header-search-input").value = value.split(" ")[0];
      state.search = value.split(" ")[0];
      applyFilters();
    }));
    $("#category-grid").addEventListener("click", event => {
      const link = event.target.closest("[data-category-id]");
      if (!link) return;
      event.preventDefault();
      const id = link.dataset.categoryId;
      const category = state.categories.find(item => item.id === id);
      $("#header-search-input").value = "";
      state.search = "";
      state.categoryId = id;
      state.filter = "all";
      applyFilters();
      document.querySelector("#catalog").scrollIntoView({ behavior: "smooth" });
    });
    document.querySelector("[data-show-accessories]")?.addEventListener("click", event => {
      event.preventDefault();
      state.filter = "accessory";
      state.categoryId = null;
      state.search = "";
      $("#header-search-input").value = "";
      $$$(".filter-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.filter === "accessory"));
      applyFilters();
      document.querySelector("#catalog").scrollIntoView({ behavior: "smooth" });
    });
    $("#accessory-grid").addEventListener("click", event => {
      const add = event.target.closest("[data-add]");
      const view = event.target.closest("[data-product]");
      if (add) { const product = state.products.find(item => item.id === add.dataset.add); if (product) addToCart(product); }
      else if (view) { const product = state.products.find(item => item.id === view.dataset.product); if (product) openProduct(product); }
    });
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