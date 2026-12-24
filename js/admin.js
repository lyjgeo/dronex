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
    $("import-button").disabled = false;
    loadImportHistory(true);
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

  $("import-button").addEventListener("click", importDjiAir3sGallery);
  $("history-button").addEventListener("click", () => loadImportHistory());
  $("retry-batch-select").addEventListener("change", () => {
    $("retry-failed-button").disabled = !$("retry-batch-select").value;
  });
  $("retry-failed-button").addEventListener("click", retryFailedImages);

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

  async function loadImportHistory(silent = false) {
    if (!silent) setStatus("Loading import history...", "info");
    $("history-button").disabled = true;
    try {
      const data = await callGalleryImporter({ action: "history" });
      const batches = data.batches || [];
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

        if (failedImages > 0) {
          const option = document.createElement("option");
          option.value = batch.id;
          option.textContent = new Date(batch.created_at).toLocaleString() + " · " +
            batch.status + " · " + (batch.total_products || 0) + " products · " + failedImages + " failed images";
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
      $("retry-failed-button").disabled = !select.value;
      if (!silent) setStatus("Loaded " + batches.length + " import batch(es).", "success");
    } catch (error) {
      if (!silent) setStatus(error.message || "Unable to load import history.", "error");
    } finally {
      $("history-button").disabled = false;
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

  async function importDjiAir3sGallery() {
    setStatus("Importing official DJI Air 3S product images...", "info");
    $("import-button").disabled = true;
    $("import-button").textContent = "Importing...";
    $("import-result").hidden = true;
    try {
      await refreshSessionIfNeeded();
      const response = await fetch(SUPABASE_URL + "/functions/v1/admin-import-dji-product-galleries", {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: "Bearer " + session.access_token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ product_ids: ["5ad1f1ab-eeeb-4891-b174-ee064ac5edb4"] })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) clearSession();
        throw new Error((data.error || data.message || "Product gallery import failed (" + response.status + ")") + (data.detail ? " — " + JSON.stringify(data.detail) : ""));
      }
      $("import-result").textContent = JSON.stringify(data, null, 2);
      $("import-result").hidden = false;
      const result = data.results?.[0];
      if (result?.status === "completed") {
        setStatus("DJI Air 3S gallery imported: " + result.uploaded + " images.", "success");
      } else if (result?.status === "partial") {
        setStatus("DJI Air 3S gallery partially imported: " + result.uploaded + " images. See details below.", "info");
      } else {
        setStatus("DJI Air 3S gallery import failed. See details below.", "error");
      }
    } catch (error) {
      setStatus(error.message || "Product gallery import failed.", "error");
    } finally {
      $("import-button").disabled = false;
      $("import-button").textContent = "Import DJI Air 3S gallery";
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