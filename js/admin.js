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