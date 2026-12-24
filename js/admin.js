(() => {
  "use strict";

  const SUPABASE_URL = "https://kmsfbqjvbtzwukahpjmi.supabase.co";
  const SUPABASE_KEY = "sb_publishable_aTXofjP_-pCxOnXsFUh4rQ_G7CMPTno";
  const SESSION_KEY = "dronex_admin_session_v1";
  const $ = (id) => document.getElementById(id);

  let session = readSession();
  let currentAdmin = null;

  function readSession() {
    try {
      const value = sessionStorage.getItem(SESSION_KEY);
      return value ? JSON.parse(value) : null;
    } catch {
      return null;
    }
  }

  function saveSession(value) {
    session = value;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  }

  function clearSession() {
    session = null;
    currentAdmin = null;
    sessionStorage.removeItem(SESSION_KEY);
    showSignedOut();
  }

  function setStatus(message, type = "info") {
    const node = $("status");
    node.textContent = message;
    node.className = "status " + type;
    node.hidden = false;
  }

  function hideStatus() {
    $("status").hidden = true;
  }

  function showSignedOut() {
    $("login-panel").hidden = false;
    $("admin-panel").hidden = true;
    $("logout-button").hidden = true;
    $("login-button").disabled = false;
    $("login-button").textContent = "Sign in";
  }

  function showSignedIn(admin) {
    currentAdmin = admin;
    $("login-panel").hidden = true;
    $("admin-panel").hidden = false;
    $("logout-button").hidden = false;
    $("admin-email").textContent = admin.user.email;
    $("admin-role").textContent = admin.role === "super_admin" ? "Super administrator" : "Administrator";
    $("import-button").hidden = false;
    $("import-button").disabled = true;
    loadDjiProducts().then(() => loadImportHistory(true));
  }

  async function authRequest(path, body) {
    const response = await fetch(SUPABASE_URL + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_KEY
      },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.msg || data.message || data.error_description || data.error || "Authentication request failed (" + response.status + ")");
    }
    return data;
  }

  async function refreshSessionIfNeeded() {
    if (!session?.access_token) throw new Error("Please sign in.");
    const expiresAt = Number(session.expires_at || 0);
    if (expiresAt && expiresAt * 1000 > Date.now() + 60000) return session;
    if (!session.refresh_token) throw new Error("Your session expired. Please sign in again.");

    const refreshed = await authRequest("/auth/v1/token?grant_type=refresh_token", {
      refresh_token: session.refresh_token
    });
    saveSession({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token,
      expires_at: refreshed.expires_at || Math.floor(Date.now() / 1000) + Number(refreshed.expires_in || 3600)
    });
    return session;
  }

  async function verifyAdmin() {
    await refreshSessionIfNeeded();
    const response = await fetch(SUPABASE_URL + "/functions/v1/admin-auth-check", {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: "{}"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      if (response.status === 401) clearSession();
      throw new Error(data.error || "This account is not authorized to access the admin panel.");
    }
    return data;
  }

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    hideStatus();
    const email = $("email").value.trim();
    const password = $("password").value;
    $("login-button").disabled = true;
    $("login-button").textContent = "Verifying...";
    try {
      const signedIn = await authRequest("/auth/v1/token?grant_type=password", { email, password });
      saveSession({
        access_token: signedIn.access_token,
        refresh_token: signedIn.refresh_token,
        expires_at: signedIn.expires_at || Math.floor(Date.now() / 1000) + Number(signedIn.expires_in || 3600)
      });
      const admin = await verifyAdmin();
      $("password").value = "";
      showSignedIn(admin);
    } catch (error) {
      clearSession();
      setStatus(error.message || "Sign-in failed.", "error");
      $("login-button").disabled = false;
      $("login-button").textContent = "Sign in";
    }
  });

  $("logout-button").addEventListener("click", async () => {
    const token = session?.access_token;
    clearSession();
    if (token) {
      fetch(SUPABASE_URL + "/auth/v1/logout", {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token }
      }).catch(() => {});
    }
    setStatus("You have signed out.", "info");
  });

  $("import-button").addEventListener("click", importSelectedDjiProducts);
  $("import-all-button").addEventListener("click", importAllDjiProductsInBatches);
  $("select-visible-button").addEventListener("click", selectFirstTwentyVisible);
  $("clear-selection-button").addEventListener("click", clearDjiSelection);
  $("dji-product-search").addEventListener("input", filterDjiProducts);
  $("history-button").addEventListener("click", () => loadImportHistory());
  $("retry-batch-select").addEventListener("change", updateHistoryActionButtons);
  $("retry-failed-button").addEventListener("click", retryFailedImages);
  $("reimport-failed-products-button").addEventListener("click", reimportFailedProductsFromBatch);

  async function callGalleryImporter(payload) {
    await refreshSessionIfNeeded();
    const response = await fetch(SUPABASE_URL + "/functions/v1/admin-import-dji-product-galleries", {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) clearSession();
      throw new Error((data.error || data.message || "Import request failed (" + response.status + ")") +
        (data.detail ? " — " + JSON.stringify(data.detail) : ""));
    }
    return data;
  }

  let importHistoryBatches = new Map();

  async function loadImportHistory(silent = false) {
    if (!silent) setStatus("Loading import history...", "info");
    $("history-button").disabled = true;
    try {
      const data = await callGalleryImporter({ action: "history" });
      const batches = data.batches || [];
      importHistoryBatches = new Map();
      const select = $("retry-batch-select");
      select.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Select a batch";
      select.appendChild(placeholder);

      const lines = [];
      for (const batch of batches) {
        const failedImages = (batch.items || []).reduce((count, item) => {
          const latest = new Map();
          for (const image of item.images || []) {
            const key = String(image.image_index);
            const previous = latest.get(key);
            if (!previous || Number(image.attempt_no) > Number(previous.attempt_no)) latest.set(key, image);
          }
          return count + [...latest.values()].filter(image => image.status === "failed").length;
        }, 0);

        const failedProductIds = [...new Set((batch.items || [])
          .filter(item => item.status === "failed" || item.status === "partial")
          .map(item => item.product_id).filter(Boolean))];
        importHistoryBatches.set(String(batch.id), { batch, failedImages, failedProductIds });
        if (failedImages > 0 || failedProductIds.length > 0) {
          const option = document.createElement("option");
          option.value = batch.id;
          option.textContent = new Date(batch.created_at).toLocaleString() + " · " +
            batch.status + " · " + (batch.total_products || 0) + " products · " +
            failedProductIds.length + " failed/partial products · " + failedImages + " failed images";
          select.appendChild(option);
        }

        lines.push("BATCH " + batch.id);
        lines.push("  " + batch.status + " | " + batch.total_products + " products | completed " +
          batch.completed_products + " | partial " + batch.partial_products + " | failed " + batch.failed_products);
        for (const item of batch.items || []) {
          lines.push("  PRODUCT " + (item.product_name || item.product_id || "Unknown") +
            " | " + item.status + " | stage: " + (item.stage || "—") +
            " | images: " + item.uploaded_count + "/" + item.source_image_count);
          if (item.error_code || item.error_message) {
            lines.push("    ERROR " + (item.error_code || "") + " " + (item.error_message || ""));
          }
          const latest = new Map();
          for (const image of item.images || []) {
            const key = String(image.image_index);
            const previous = latest.get(key);
            if (!previous || Number(image.attempt_no) > Number(previous.attempt_no)) latest.set(key, image);
          }
          for (const image of latest.values()) {
            if (image.status === "failed") {
              lines.push("    IMAGE " + image.image_index + " | attempt " + image.attempt_no +
                " | " + image.stage + " | HTTP " + (image.http_status || "—") +
                " | " + (image.error_code || "") + " " + (image.error_message || ""));
              if (image.source_url) lines.push("      SOURCE " + image.source_url);
            }
          }
        }
        lines.push("");
      }
      $("history-result").textContent = lines.length ? lines.join("\n") : "No import history yet.";
      $("history-result").hidden = false;
      updateHistoryActionButtons();
      if (!silent) setStatus("Loaded " + batches.length + " import batch(es).", "success");
    } catch (error) {
      if (!silent) setStatus(error.message || "Unable to load import history.", "error");
    } finally {
      $("history-button").disabled = false;
    }
  }

  function updateHistoryActionButtons() {
    const selected = importHistoryBatches.get(String($("retry-batch-select").value));
    $("retry-failed-button").disabled = !selected || selected.failedImages <= 0;
    $("reimport-failed-products-button").disabled = !selected || selected.failedProductIds.length === 0;
  }

  async function reimportFailedProductsFromBatch() {
    const selected = importHistoryBatches.get(String($("retry-batch-select").value));
    if (!selected || !selected.failedProductIds.length) return;
    const ids = selected.failedProductIds;
    if (!window.confirm(
      "Create a NEW import batch for " + ids.length + " failed/partial product(s)?\\n\\n" +
      "The importer will rediscover official product pages and image URLs. Previous logs will be preserved."
    )) return;
    const button = $("reimport-failed-products-button");
    button.disabled = true;
    button.textContent = "Re-importing...";
    setStatus("Re-discovering official DJI pages and images for failed/partial products...", "info");
    try {
      const result = await callGalleryImporter({ product_ids: ids });
      $("import-result").textContent = JSON.stringify(result, null, 2);
      $("import-result").hidden = false;
      setStatus(
        "Re-import finished: " + Number(result.completed || 0) + " completed, " +
        Number(result.partial || 0) + " partial, " + Number(result.failed || 0) +
        " failed. A new batch was recorded; previous history remains unchanged.",
        result.failed || result.partial ? "error" : "success"
      );
      await loadImportHistory(true);
    } catch (error) {
      setStatus(error.message || "Re-import failed.", "error");
    } finally {
      button.textContent = "Re-import failed/partial products as a new batch";
      updateHistoryActionButtons();
    }
  }

  async function retryFailedImages() {
    const batchId = $("retry-batch-select").value;
    if (!batchId) return;
    $("retry-failed-button").disabled = true;
    $("retry-failed-button").textContent = "Retrying...";
    setStatus("Retrying failed images for the selected batch...", "info");
    try {
      const result = await callGalleryImporter({ action: "retry_failed_images", batch_id: batchId });
      $("import-result").textContent = JSON.stringify(result, null, 2);
      $("import-result").hidden = false;
      setStatus("Retry completed. Review the updated import history for the final result.", "success");
      await loadImportHistory(true);
    } catch (error) {
      setStatus(error.message || "Image retry failed.", "error");
    } finally {
      $("retry-failed-button").textContent = "Retry failed images";
      $("retry-failed-button").disabled = !$("retry-batch-select").value;
    }
  }

  let djiProducts = [];

  async function loadDjiProducts() {
    $("dji-product-list").textContent = "Loading DJI products...";
    try {
      const data = await callGalleryImporter({ action: "list_products" });
      djiProducts = data.products || [];
      renderDjiProducts(djiProducts);
    } catch (error) {
      $("dji-product-list").textContent = error.message || "Unable to load DJI products.";
    }
  }

  async function toggleProductPublication(product, button, statusNode) {
    const nextPublished = !product.is_published;
    const actionText = nextPublished ? "publish" : "unpublish";
    if (!window.confirm(
      "Are you sure you want to " + actionText + " this product?\\n\\n" +
      product.name + "\\n\\n" +
      (nextPublished
        ? "The product will become publicly visible according to its existing storefront settings."
        : "The product will be removed from public storefront listings.")
    )) return;

    button.disabled = true;
    const previousText = button.textContent;
    button.textContent = nextPublished ? "Publishing..." : "Unpublishing...";
    try {
      const result = await callGalleryImporter({
        action: "set_publication",
        product_id: product.id,
        is_published: nextPublished
      });
      product.is_published = result.product.is_published;
      statusNode.textContent = product.is_published ? "Currently published" : "Currently unpublished";
      button.textContent = product.is_published ? "Unpublish" : "Publish";
      button.classList.toggle("is-published", product.is_published);
      button.setAttribute("aria-label", (product.is_published ? "Unpublish " : "Publish ") + product.name);
      setStatus(
        product.name + (product.is_published ? " is now published." : " is now unpublished."),
        "success"
      );
    } catch (error) {
      button.textContent = previousText;
      setStatus(error.message || "Unable to update product publication status.", "error");
    } finally {
      button.disabled = false;
    }
  }

  function renderDjiProducts(products) {
    const container = $("dji-product-list");
    container.replaceChildren();
    if (!products.length) {
      container.textContent = "No DJI products found.";
      updateDjiSelectionCount();
      return;
    }
    for (const product of products) {
      const label = document.createElement("label");
      label.className = "product-option";
      label.dataset.search = (product.name + " " + product.slug).toLowerCase();

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = product.id;
      checkbox.addEventListener("change", () => {
        const checked = [...container.querySelectorAll('input[type="checkbox"]:checked')];
        if (checked.length > 20) {
          checkbox.checked = false;
          setStatus("A batch can contain at most 20 products.", "error");
        }
        updateDjiSelectionCount();
      });

      const text = document.createElement("span");
      text.textContent = product.name + " · " + product.product_type;
      const publicationStatus = document.createElement("small");
      publicationStatus.className = "publication-status";
      publicationStatus.textContent = product.is_published ? "Currently published" : "Currently unpublished";
      const detail = document.createElement("small");
      detail.textContent = product.slug;
      text.appendChild(publicationStatus);
      text.appendChild(detail);

      const publishButton = document.createElement("button");
      publishButton.type = "button";
      publishButton.className = "publish-toggle" + (product.is_published ? " is-published" : "");
      publishButton.textContent = product.is_published ? "Unpublish" : "Publish";
      publishButton.setAttribute("aria-label", (product.is_published ? "Unpublish " : "Publish ") + product.name);
      publishButton.addEventListener("click", () => toggleProductPublication(product, publishButton, publicationStatus));

      label.appendChild(checkbox);
      label.appendChild(text);
      label.appendChild(publishButton);
      container.appendChild(label);
    }
    updateDjiSelectionCount();
  }

  function filterDjiProducts() {
    const query = $("dji-product-search").value.trim().toLowerCase();
    for (const label of $("dji-product-list").querySelectorAll(".product-option")) {
      label.hidden = query && !label.dataset.search.includes(query);
    }
  }

  function selectFirstTwentyVisible() {
    const container = $("dji-product-list");
    const checkboxes = [...container.querySelectorAll('.product-option:not([hidden]) input[type="checkbox"]')];
    let remaining = Math.max(0, 20 - container.querySelectorAll('input[type="checkbox"]:checked').length);
    for (const checkbox of checkboxes) {
      if (checkbox.checked || remaining <= 0) continue;
      checkbox.checked = true;
      remaining -= 1;
    }
    updateDjiSelectionCount();
    setStatus("Selected visible products up to the 20-product batch limit.", "info");
  }

  function clearDjiSelection() {
    $("dji-product-list").querySelectorAll('input[type="checkbox"]:checked')
      .forEach(checkbox => { checkbox.checked = false; });
    updateDjiSelectionCount();
  }

  function updateDjiSelectionCount() {
    const selected = $("dji-product-list").querySelectorAll('input[type="checkbox"]:checked').length;
    $("dji-selection-count").textContent = selected + " / 20 selected";
    $("import-button").disabled = selected === 0 || selected > 20;
  }

  async function importAllDjiProductsInBatches() {
    if (!djiProducts.length) {
      setStatus("The DJI product list is empty. Refresh the page and try again.", "error");
      return;
    }
    const total = djiProducts.length;
    const batchCount = Math.ceil(total / 20);
    if (!window.confirm(
      "Import official product images for all " + total + " DJI products?\\n\\n" +
      "The system will run " + batchCount + " sequential batches of up to 20 products. " +
      "Each batch is recorded separately in import history. Product prices, stock, publication status, SKU activation and purchasing settings will not be changed."
    )) return;

    const button = $("import-all-button");
    button.disabled = true;
    $("import-button").disabled = true;
    button.textContent = "Importing all products...";
    $("import-result").hidden = true;
    const summary = {
      total_products: total, batch_count: batchCount, completed_batches: 0,
      failed_requests: 0, completed_products: 0, partial_products: 0,
      failed_products: 0, batches: []
    };

    try {
      for (let offset = 0; offset < total; offset += 20) {
        const batchProducts = djiProducts.slice(offset, offset + 20);
        const batchNumber = Math.floor(offset / 20) + 1;
        $("bulk-import-progress").textContent =
          "Processing batch " + batchNumber + " / " + batchCount +
          " · products " + (offset + 1) + "–" + (offset + batchProducts.length) + " of " + total;
        setStatus("Importing batch " + batchNumber + " of " + batchCount + "...", "info");
        try {
          const data = await callGalleryImporter({ product_ids: batchProducts.map(product => product.id) });
          summary.completed_batches += 1;
          summary.completed_products += Number(data.completed || 0);
          summary.partial_products += Number(data.partial || 0);
          summary.failed_products += Number(data.failed || 0);
          summary.batches.push({
            batch_number: batchNumber, batch_id: data.batch_id || null,
            status: data.status || "unknown",
            total_products: data.total_products || batchProducts.length,
            completed: Number(data.completed || 0), partial: Number(data.partial || 0),
            failed: Number(data.failed || 0)
          });
        } catch (error) {
          summary.failed_requests += 1;
          summary.batches.push({
            batch_number: batchNumber, status: "request_failed",
            error: error.message || String(error)
          });
        }
      }
      $("import-result").textContent = JSON.stringify(summary, null, 2);
      $("import-result").hidden = false;
      $("bulk-import-progress").textContent =
        "Finished: " + summary.completed_batches + " / " + batchCount +
        " batches responded; " + summary.completed_products + " completed, " +
        summary.partial_products + " partial, " + summary.failed_products +
        " failed products; " + summary.failed_requests + " failed requests.";
      if (summary.failed_products || summary.partial_products || summary.failed_requests) {
        setStatus("Bulk import finished with errors or partial results. Review each batch in import history.", "error");
      } else {
        setStatus("Bulk import completed for all " + total + " products.", "success");
      }
      await loadImportHistory(true);
    } finally {
      button.disabled = false;
      button.textContent = "Import all DJI products in batches";
      updateDjiSelectionCount();
    }
  }

  async function importSelectedDjiProducts() {
    const selectedIds = [...$("dji-product-list").querySelectorAll('input[type="checkbox"]:checked')]
      .map(input => input.value);
    if (!selectedIds.length || selectedIds.length > 20) {
      setStatus("Select between 1 and 20 DJI products.", "error");
      return;
    }
    setStatus("Importing official DJI product images for " + selectedIds.length + " product(s)...", "info");
    $("import-button").disabled = true;
    $("import-button").textContent = "Importing...";
    $("import-result").hidden = true;
    try {
      const data = await callGalleryImporter({ product_ids: selectedIds });
      $("import-result").textContent = JSON.stringify(data, null, 2);
      $("import-result").hidden = false;
      if (data.status === "completed") {
        setStatus("DJI image import completed for " + data.completed + " product(s).", "success");
      } else if (data.status === "partial") {
        setStatus("DJI image import finished with partial failures. Review the batch history below.", "info");
      } else {
        setStatus("DJI image import failed for one or more products. Review the batch history below.", "error");
      }
      await loadImportHistory(true);
    } catch (error) {
      setStatus(error.message || "Product gallery import failed.", "error");
    } finally {
      $("import-button").textContent = "Import selected products";
      updateDjiSelectionCount();
    }
  }

  async function restoreSession() {
    if (!session?.access_token) {
      showSignedOut();
      return;
    }
    try {
      const admin = await verifyAdmin();
      showSignedIn(admin);
    } catch (error) {
      clearSession();
      setStatus(error.message || "Please sign in again.", "error");
    }
  }

  showSignedOut();
  restoreSession();
})();