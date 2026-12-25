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


  async function callGalleryImporter(payload) {
    await refreshSessionIfNeeded();
    const response = await fetch(SUPABASE_URL + "/functions/v1/admin-import-dji-product-galleries", {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) clearSession();
      throw new Error((data.error || data.message || "Request failed (" + response.status + ")") +
        (data.detail ? " — " + JSON.stringify(data.detail) : ""));
    }
    return data;
  }

  let djiProducts = [];
  let busy = false;
  let downloadProgress = null;
  let progressPolling = false;
  let autoRepairBatchId = null;
  let autoRepairPolling = false;
  let autoRepairWatching = false;
  const pageSize = 20;
  let downloadPage = 1;
  let readyPage = 1;
  let activeTab = "download";
  let downloadFilter = "all";
  const downloadSelection = new Set();
  const readySelection = new Set();

  function showSignedIn(admin) {
    currentAdmin = admin;
    $("login-panel").hidden = true;
    $("admin-panel").hidden = false;
    $("logout-button").hidden = false;
    $("admin-email").textContent = admin.user.email;
    $("admin-role").textContent = admin.role === "super_admin" ? "Super administrator" : "Administrator";
    loadDjiProducts();
  }

  $("tab-download").addEventListener("click", () => switchTab("download"));
  $("tab-ready").addEventListener("click", () => switchTab("ready"));
  $("download-search").addEventListener("input", () => { downloadPage = 1; renderDownloadList(); });
  $("ready-search").addEventListener("input", () => { readyPage = 1; renderReadyList(); });
  $("publication-filter").addEventListener("change", () => { readyPage = 1; readySelection.clear(); renderReadyList(); });
  $("ready-sort").addEventListener("change", () => { readyPage = 1; renderReadyList(); });
  $("download-select-page").addEventListener("click", selectDownloadPage);
  $("download-clear").addEventListener("click", () => { downloadSelection.clear(); renderDownloadList(); });
  $("ready-select-page").addEventListener("click", selectReadyPage);
  $("ready-select-all").addEventListener("click", selectAllReady);
  $("ready-clear").addEventListener("click", () => { readySelection.clear(); renderReadyList(); });
  $("download-selected").addEventListener("click", downloadSelected);
  $("retry-selected").addEventListener("click", retrySelected);
  $("bulk-publish").addEventListener("click", () => bulkSetPublication(true));
  $("bulk-unpublish").addEventListener("click", () => bulkSetPublication(false));
  $("download-prev").addEventListener("click", () => { downloadPage = Math.max(1, downloadPage - 1); renderDownloadList(); });
  $("download-next").addEventListener("click", () => { downloadPage += 1; renderDownloadList(); });
  $("ready-prev").addEventListener("click", () => { readyPage = Math.max(1, readyPage - 1); renderReadyList(); });
  $("ready-next").addEventListener("click", () => { readyPage += 1; renderReadyList(); });

  function switchTab(tab) {
    activeTab = tab;
    $("download-workspace").hidden = tab !== "download";
    $("ready-workspace").hidden = tab !== "ready";
    $("tab-download").classList.toggle("active", tab === "download");
    $("tab-ready").classList.toggle("active", tab === "ready");
  }

  async function loadSourceIndexStatus() {
    const node = $("source-index-status");
    if (!node) return;
    try {
      const data = await callGalleryImporter({ action: "source_discovery_status" });
      const counts = data.sitemaps || {};
      node.textContent = "DJI 官方来源索引：已收录 " + Number(data.indexed_urls || 0) +
        " 个官方页面；站点地图已完成 " + Number(counts.completed || 0) +
        " 份，排队 " + Number(counts.queued || 0) +
        " 份，处理中 " + Number(counts.running || 0) +
        " 份，失败 " + Number(counts.failed || 0) + " 份。";
    } catch (error) {
      node.textContent = "DJI 官方来源索引尚未初始化；请先执行数据库迁移 006。";
    }
  }

  async function loadDjiProducts() {
    $("download-list").textContent = "正在读取 DJI 商品列表…";
    try {
      const data = await callGalleryImporter({ action: "list_products" });
      djiProducts = data.products || [];
      downloadPage = 1;
      readyPage = 1;
      renderAll();
      setStatus("已读取 " + djiProducts.length + " 个 DJI 商品。", "success");
      loadSourceIndexStatus();
      if (!autoRepairPolling) {
        try {
          const active = await callGalleryImporter({ action: "auto_repair_status" });
          if (active.active && active.batch_id) {
            autoRepairBatchId = active.batch_id;
            downloadProgress = {
              ids: active.product_ids || [],
              label: "后台自动修复进度",
              finished: false,
              serverStats: active.counts || null,
            };
            autoRepairPolling = true;
            renderAll();
            pollAutoRepair();
          } else {
            watchAutoRepair();
          }
        } catch (_) {
          watchAutoRepair();
        }
      }
    } catch (error) {
      $("download-list").textContent = error.message || "无法读取 DJI 商品列表。";
      setStatus(error.message || "无法读取 DJI 商品列表。", "error");
    }
  }

  function pendingProducts() { return djiProducts.filter(p => p.download_status !== "downloaded"); }
  function readyProducts() {
    let list = djiProducts.filter(p => p.download_status === "downloaded");
    const filter = $("publication-filter").value;
    if (filter === "published") list = list.filter(p => p.is_published);
    if (filter === "unpublished") list = list.filter(p => !p.is_published);
    const direction = $("ready-sort").value === "oldest" ? 1 : -1;
    return list.sort((a, b) => {
      const aTime = Date.parse(a.latest_import_finished_at || "") || 0;
      const bTime = Date.parse(b.latest_import_finished_at || "") || 0;
      return (aTime - bTime) * direction || String(a.name || "").localeCompare(String(b.name || ""), "zh-CN");
    });
  }
  function matches(p, query) { return !query || (p.name + " " + p.slug).toLowerCase().includes(query); }
  function filteredPending() { const q = $("download-search").value.trim().toLowerCase(); return pendingProducts().filter(p => matches(p,q)).filter(p => downloadFilter === "failed" ? p.download_status === "failed" : downloadFilter === "not_started" ? p.download_status === "not_downloaded" : downloadFilter === "queued" ? p.download_status === "queued" : downloadFilter === "downloading" ? ["downloading","queued"].includes(p.download_status) : true); }
  function filteredReady() { const q = $("ready-search").value.trim().toLowerCase(); return readyProducts().filter(p => matches(p,q)); }
  function pageSlice(list, page) {
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    const safe = Math.min(page, pages);
    return { rows:list.slice((safe-1)*pageSize,safe*pageSize), page:safe, pages };
  }

  function renderAll() {
    renderDownloadProgress();
    const pending = pendingProducts();
    const ready = djiProducts.filter(p => p.download_status === "downloaded");
    const failed = pending.filter(p => ["failed","partial"].includes(p.download_status)).length;
    const notStarted = pending.filter(p => p.download_status === "not_downloaded").length;
    const downloading = pending.filter(p => p.download_status === "downloading").length;
    const queued = pending.filter(p => p.download_status === "queued").length;
    $("download-summary").replaceChildren();
    addSummaryChip("download-summary",pending.length+" 个待下载（含失败）",()=>{switchTab("download");downloadFilter="all";$("download-search").value="";downloadPage=1;renderDownloadList();});
    addSummaryChip("download-summary",notStarted+" 个尚未尝试",()=>{switchTab("download");downloadFilter="not_started";$("download-search").value="";downloadPage=1;renderDownloadList();});
    addSummaryChip("download-summary",queued+" 个后台排队中",()=>{switchTab("download");downloadFilter="queued";$("download-search").value="";downloadPage=1;renderDownloadList();});
    addSummaryChip("download-summary",downloading+" 个下载处理中",()=>{switchTab("download");downloadFilter="downloading";$("download-search").value="";downloadPage=1;renderDownloadList();});
    addSummaryChip("download-summary",failed+" 个下载失败",()=>{switchTab("download");downloadFilter="failed";$("download-search").value="";downloadPage=1;renderDownloadList();});
    $("ready-summary").replaceChildren();
    addSummaryChip("ready-summary",ready.length+" 个图库完整",()=>{$("publication-filter").value="all";readyPage=1;readySelection.clear();renderReadyList();});
    addSummaryChip("ready-summary",ready.filter(p=>p.is_published).length+" 个已发布",()=>{$("publication-filter").value="published";readyPage=1;readySelection.clear();renderReadyList();});
    addSummaryChip("ready-summary",ready.filter(p=>!p.is_published).length+" 个未发布",()=>{$("publication-filter").value="unpublished";readyPage=1;readySelection.clear();renderReadyList();});
    renderDownloadList(); renderReadyList();
  }
  function renderDownloadProgress() {
    const panel = $("download-progress");
    if (!panel) return;
    if (!downloadProgress) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const products = downloadProgress.ids.map(id => djiProducts.find(p => p.id === id)).filter(Boolean);
    const serverStats = downloadProgress.serverStats;
    const done = serverStats
      ? Number(serverStats.completed || 0) + Number(serverStats.failed || 0)
      : products.filter(p => p.latest_import_status === "completed" || p.download_status === "downloaded" || p.latest_import_status === "partial" || p.latest_import_status === "failed").length;
    const running = serverStats
      ? Number(serverStats.running || 0)
      : products.filter(p => p.latest_import_status === "running" && p.download_status !== "queued" || p.download_status === "downloading").length;
    const waiting = serverStats
      ? Number(serverStats.queued || 0)
      : Math.max(0, downloadProgress.ids.length - done - running);
    const current = products.find(p => p.latest_import_status === "running" && p.download_status === "downloading");
    const currentImageTotal = Number(current?.source_image_count || 0);
    const currentImageDone = Number(current?.uploaded_count || 0) + Number(current?.failed_count || 0);
    const currentFraction = current ? (currentImageTotal > 0 ? Math.min(0.99, currentImageDone / currentImageTotal) : 0.03) : 0;
    const total = serverStats ? Number(serverStats.total || downloadProgress.ids.length) : downloadProgress.ids.length;
    const progressUnits = Math.min(total, done + currentFraction);
    const percent = total ? Math.floor(progressUnits / total * 100) : 100;
    const failed = serverStats
      ? Number(serverStats.failed || 0)
      : products.filter(p => p.latest_import_status === "failed" || p.latest_import_status === "partial").length;
    $("download-progress-title").textContent = downloadProgress.label + " · " + percent + "% · 商品 " + done + " / " + total + " 个已处理";
    $("download-progress-meta").textContent = "已成功 " + (serverStats ? Number(serverStats.completed || 0) : products.filter(p => p.latest_import_status === "completed" || p.download_status === "downloaded").length) + " 个 · 处理中 " + running + " 个 · 失败 " + failed + " 个 · 后台排队 " + waiting + " 个";
    $("download-progress-percent").textContent = percent + "%";
    $("download-progress-bar").max = downloadProgress.ids.length || 1;
    $("download-progress-bar").value = downloadProgress.finished ? (downloadProgress.ids.length || 1) : progressUnits;
    $("download-progress-current").textContent = downloadProgress.finished
      ? (failed > 0
          ? "本次处理已结束，但有 " + failed + " 个商品下载失败；失败商品仍保留在待下载列表。只有全部图片成功的商品才会移入“已下载商品”。"
          : "本次处理已结束，全部成功商品已移入“已下载商品”。")
      : current
        ? "当前商品：" + current.name + (currentImageTotal > 0
            ? " · 已处理 " + (currentImageDone) + " / " + currentImageTotal + " 张（成功 " + Number(current.uploaded_count || 0) + "，失败 " + Number(current.failed_count || 0) + "）"
            : " · 正在读取 DJI 官方商品页面")
        : waiting ? (autoRepairPolling ? "后台任务已排队；关闭页面后仍会继续自动处理。" : "正在准备下一个商品…") : "正在确认最终结果…";
    const details = products.map(p => {
      const state = p.download_status === "queued" ? "后台排队中"
        : p.latest_import_status === "running" || p.download_status === "downloading" ? "下载中"
        : p.latest_import_status === "completed" || p.download_status === "downloaded" ? "已完成"
        : p.latest_import_status === "partial" || p.latest_import_status === "failed" ? "下载失败"
        : "等待中";
      const count = Number(p.source_image_count || 0);
      const progress = count ? " · " + (Number(p.uploaded_count || 0) + Number(p.failed_count || 0)) + "/" + count + " 张" : "";
      return p.name + "：" + state + progress;
    });
    $("download-progress-details").textContent = details.join("；");
  }

  async function pollDownloadProgress() {
    if (!progressPolling || !downloadProgress) return;
    try {
      const data = await callGalleryImporter({ action: "list_products" });
      djiProducts = data.products || djiProducts;
      renderAll();
    } catch (_) { /* A transient poll failure must not interrupt the download request. */ }
    if (progressPolling) window.setTimeout(pollDownloadProgress, 1600);
  }

  function addSummaryChip(id,value,onClick){
    const n=document.createElement("button");n.type="button";n.className="summary-chip";n.textContent=value;
    n.setAttribute("aria-label",value+"，点击筛选商品");n.title="点击查看对应商品";n.style.cursor="pointer";n.addEventListener("click",onClick);$(id).appendChild(n);
  }

  function formatDownloadFinishedAt(value) {
    if (!value) return "暂无完成时间";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "完成时间未知";
    const formatted = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).format(date).replace(/\//g, "-");
    return formatted + "（北京时间）";
  }

  function makeRow(product, mode) {
    const row=document.createElement("div");row.className="product-row";
    const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.value=product.id;
    const selected=mode==="download"?downloadSelection:readySelection;checkbox.checked=selected.has(product.id);
    checkbox.addEventListener("change",()=>{
      if(checkbox.checked){
        if(mode==="download"&&downloadSelection.size>=20&&!downloadSelection.has(product.id)){checkbox.checked=false;setStatus("每批最多只能选择 20 个待下载商品。","error");return;}
        selected.add(product.id);
      }else selected.delete(product.id);
      updateSelectionCounts();
    });
    const main=document.createElement("div");main.className="product-main";
    const name=document.createElement("div");name.className="product-name";name.textContent=product.name;
    const meta=document.createElement("div");meta.className="product-meta";meta.textContent=product.slug+" · "+product.image_count+" 张已存储图片";
    if(mode==="ready"){
      const completed=document.createElement("div");completed.className="product-meta";
      completed.textContent="最近完成："+formatDownloadFinishedAt(product.latest_import_finished_at)+" · 本次下载成功 "+Number(product.uploaded_count||0)+"/"+Number(product.source_image_count||0)+" 张";
      main.appendChild(completed);
    }
    const pill=document.createElement("span");pill.className="status-pill "+product.download_status;
    pill.textContent=({not_downloaded:"尚未下载",queued:"后台排队中",downloading:"下载处理中",partial:"下载失败",failed:"下载失败",downloaded:"已完整下载"})[product.download_status]||"状态未知";
    main.append(name,meta,pill);
    if(mode==="ready"){
      const pub=document.createElement("span");pub.className="status-pill "+(product.is_published?"downloaded":"");pub.textContent=product.is_published?"已发布到网站":"尚未发布";main.appendChild(pub);
    }else if(product.error_message||product.error_code){
      const err=document.createElement("div");err.className="error-detail";err.textContent=[product.error_code,product.error_message].filter(Boolean).join(" · ");main.appendChild(err);
    }
    row.append(checkbox,main);
    if(mode==="download"&&product.download_status==="failed"){
      const retry=document.createElement("button");retry.type="button";retry.className="secondary row-action";retry.textContent="重试";retry.addEventListener("click",()=>retryOne(product));row.appendChild(retry);
    }
    return row;
  }

  function renderDownloadList(){
    const list=filteredPending(),page=pageSlice(list,downloadPage);downloadPage=page.page;
    const box=$("download-list");box.replaceChildren();
    if(!page.rows.length){const empty=document.createElement("div");empty.className="empty";empty.textContent="没有待下载商品。所有商品图库均已完整下载。";box.appendChild(empty);}
    else page.rows.forEach(p=>box.appendChild(makeRow(p,"download")));
    $("download-page-label").textContent="第 "+page.page+" / "+page.pages+" 页 · 共 "+list.length+" 个";
    $("download-prev").disabled=page.page<=1;$("download-next").disabled=page.page>=page.pages;updateSelectionCounts();
  }
  function renderReadyList(){
    const list=filteredReady(),page=pageSlice(list,readyPage);readyPage=page.page;
    const box=$("ready-list");box.replaceChildren();
    if(!page.rows.length){const empty=document.createElement("div");empty.className="empty";empty.textContent="当前筛选条件下没有已下载商品。";box.appendChild(empty);}
    else page.rows.forEach(p=>box.appendChild(makeRow(p,"ready")));
    $("ready-page-label").textContent="第 "+page.page+" / "+page.pages+" 页 · 共 "+list.length+" 个";
    $("ready-prev").disabled=page.page<=1;$("ready-next").disabled=page.page>=page.pages;updateSelectionCounts();
  }

  function updateSelectionCounts(){
    $("download-selection-count").textContent="已选择 "+downloadSelection.size+" / 20";
    $("download-selected").disabled=busy||downloadSelection.size===0;
    const retryable=[...downloadSelection].some(id=>{const p=djiProducts.find(x=>x.id===id);return p&&p.download_status==="failed";});
    $("retry-selected").disabled=busy||!retryable;
    const failedCount=djiProducts.filter(p=>p.download_status==="failed").length;
    $("auto-repair-all").disabled=busy||autoRepairPolling||failedCount===0;
    $("auto-repair-all").textContent=autoRepairPolling?"后台自动修复进行中…":failedCount?"强制重试全部失败商品（"+failedCount+"）":"暂无失败商品";
    $("ready-selection-count").textContent="已选择 "+readySelection.size+" 个商品";
    $("bulk-publish").disabled=busy;
    $("bulk-publish").textContent=readySelection.size ? "批量发布到首页（"+readySelection.size+"）" : "批量发布到首页（先选择商品）";
    $("bulk-unpublish").disabled=busy;
    $("bulk-unpublish").textContent=readySelection.size ? "批量取消发布（"+readySelection.size+"）" : "批量取消发布（先选择商品）";
  }
  function selectDownloadPage(){pageSlice(filteredPending(),downloadPage).rows.forEach(p=>{if(downloadSelection.size<20||downloadSelection.has(p.id))downloadSelection.add(p.id);});renderDownloadList();}
  function selectReadyPage(){pageSlice(filteredReady(),readyPage).rows.forEach(p=>readySelection.add(p.id));renderReadyList();}
  function selectAllReady(){filteredReady().forEach(p=>readySelection.add(p.id));renderReadyList();setStatus("已选择当前筛选条件下全部 "+readySelection.size+" 个商品（包括其他分页）。","info");}

  async function runBusy(message,fn){
    if(busy)return;busy=true;updateSelectionCounts();setStatus(message,"info");
    try{await fn();}catch(error){setStatus(error.message||"操作失败。","error");}
    finally{busy=false;updateSelectionCounts();}
  }
  async function downloadSelected(){
    const ids=[...downloadSelection].slice(0,20);if(!ids.length)return;
    await runBusy("正在下载所选 "+ids.length+" 个商品的官方图库…",async()=>{
      downloadProgress = { ids, label: "批量下载进度" };
      renderDownloadProgress();
      progressPolling = true;
      window.setTimeout(pollDownloadProgress, 300);
      try {
        const result=await callGalleryImporter({action:"import",product_ids:ids});
        progressPolling = false;
        await loadDjiProducts();
        downloadSelection.clear();$("download-search").value="";
        const failedCount=Number(result.failed||0)+Number(result.partial||0);
        setStatus("本批下载完成："+Number(result.completed||0)+" 个成功，"+failedCount+" 个失败。",failedCount?"error":"success");
        downloadProgress.finished = true;
      } finally {
        progressPolling = false;
        if (downloadProgress) downloadProgress.finished = true;
        renderDownloadProgress();
      }
    });
  }
  async function autoRepairAll(){
    if(busy||autoRepairPolling)return;
    const failedCount=djiProducts.filter(p=>p.download_status==="failed").length;
    if(!failedCount){setStatus("当前没有需要自动修复的失败商品。","info");return;}
    await runBusy("正在提交后台自动修复任务…",async()=>{
      const result=await callGalleryImporter({action:"auto_repair_start",force:true});
      if(!Number(result.total_products||0)){
        setStatus(result.message||"当前没有需要自动修复的失败商品。","info");
        return;
      }
      autoRepairBatchId=result.batch_id;
      downloadProgress={
        ids:result.product_ids||[],
        label:"后台自动修复进度",
        finished:false,
        serverStats:{total:Number(result.total_products||0),queued:Number(result.total_products||0),running:0,completed:0,failed:0}
      };
      autoRepairPolling=true;
      renderAll();
      setStatus("已将 "+Number(result.total_products||0)+" 个失败商品交给后台自动修复。页面关闭后，后台仍会继续探测官方地区来源、下载图片并自动重试。","success");
      pollAutoRepair();
    });
  }

  function watchAutoRepair(){
    if(autoRepairWatching||autoRepairPolling)return;
    autoRepairWatching=true;
    const check=async()=>{
      loadSourceIndexStatus();
      if(autoRepairPolling){autoRepairWatching=false;return;}
      try{
        const active=await callGalleryImporter({action:"auto_repair_status"});
        if(active.active&&active.batch_id){
          autoRepairBatchId=active.batch_id;
          downloadProgress={
            ids:active.product_ids||[],
            label:"后台自动修复进度",
            finished:false,
            serverStats:active.counts||null,
          };
          autoRepairPolling=true;
          autoRepairWatching=false;
          renderAll();
          pollAutoRepair();
          return;
        }
      }catch(_){/* The scheduled backend worker continues even if the status endpoint is briefly unavailable. */}
      window.setTimeout(check,15000);
    };
    check();
  }

  async function pollAutoRepair(){
    if(!autoRepairPolling||!autoRepairBatchId)return;
    try{
      const [status,data]=await Promise.all([
        callGalleryImporter({action:"auto_repair_status",batch_id:autoRepairBatchId}),
        callGalleryImporter({action:"list_products"})
      ]);
      djiProducts=data.products||djiProducts;
      if(downloadProgress)downloadProgress.serverStats=status.counts||null;
      renderAll();
      if(status.status!=="running"||!status.active){
        autoRepairPolling=false;
        if(downloadProgress)downloadProgress.finished=true;
        renderAll();
        const counts=status.counts||{};
        const failed=Number(counts.failed||0);
        setStatus(
          "后台自动修复已结束：成功 "+Number(counts.completed||0)+" 个，仍失败 "+failed+" 个。失败商品保留在待下载列表，可在后续自动修复批次继续处理。",
          failed?"error":"success"
        );
        updateSelectionCounts();
        watchAutoRepair();
        return;
      }
    }catch(error){
      setStatus("后台自动修复仍在运行；本次进度刷新暂时失败，系统会继续重试读取。"+(error?.message?" "+error.message:""),"info");
    }
    window.setTimeout(pollAutoRepair,3000);
  }

  async function retryProduct(product){
    if(product.can_retry_images)return callGalleryImporter({action:"retry_product",product_id:product.id});
    return callGalleryImporter({action:"import",product_ids:[product.id]});
  }
  async function retryOne(product){
    await runBusy("正在重试 "+product.name+"…",async()=>{
      downloadProgress = { ids:[product.id], label:"商品重试进度", finished:false };
      renderDownloadProgress();
      progressPolling = true;
      window.setTimeout(pollDownloadProgress, 250);
      try {
        const result=await retryProduct(product);
        progressPolling = false;
        await loadDjiProducts();
        const status=result.status||result.results?.[0]?.status||"unknown";
        downloadProgress.finished = true;
        setStatus(product.name+" 重试结果："+(status==="completed"?"下载成功":"下载失败")+(Number(result.failed||0)?"，仍有 "+Number(result.failed)+" 张图片失败。":"。"),status==="completed"?"success":"error");
      } finally {
        progressPolling = false;
        if (downloadProgress) downloadProgress.finished = true;
        renderDownloadProgress();
      }
    });
  }
  async function retrySelected(){
    const products=[...downloadSelection].map(id=>djiProducts.find(p=>p.id===id)).filter(p=>p&&p.download_status==="failed");
    if(!products.length)return;
    await runBusy("正在逐个重试 "+products.length+" 个失败商品…",async()=>{
      const ids=products.map(p=>p.id);
      downloadProgress = { ids, label: "失败商品重试进度" };
      renderDownloadProgress();
      progressPolling = true;
      window.setTimeout(pollDownloadProgress, 300);
      const results=[];
      try {
        for(const p of products){try{results.push(await retryProduct(p));}catch(e){results.push({status:"request_failed",error:e.message});}}
        await loadDjiProducts();
        downloadSelection.clear();
        const ok=results.filter(r=>r.status==="completed"||r.results?.[0]?.status==="completed").length;
        downloadProgress.finished = true;
        setStatus("重试结束："+ok+" 个商品已完整下载；"+(results.length-ok)+" 个仍下载失败，继续留在待下载列表。",ok===results.length?"success":"error");
      } finally {
        progressPolling = false;
        if (downloadProgress) downloadProgress.finished = true;
        renderDownloadProgress();
      }
    });
  }
  async function bulkSetPublication(isPublished){
    if(!readySelection.size){setStatus("请先勾选商品，或点击“全选所有筛选结果”，然后再执行批量发布。","info");return;}
    const selected=[...readySelection].map(id=>djiProducts.find(p=>p.id===id)).filter(p=>p&&p.is_published!==isPublished);
    const ids=selected.map(p=>p.id);if(!ids.length){setStatus(isPublished?"所选商品均已发布，无需重复发布。":"所选商品均未发布，无需取消发布。","info");return;}
    const label=isPublished?"发布到网站首页":"从网站取消发布";
    if(!window.confirm("确定将选中的 "+ids.length+" 个商品"+label+"吗？"))return;
    await runBusy("正在批量更新 "+ids.length+" 个商品的发布状态…",async()=>{
      const result=await callGalleryImporter({action:"set_publication_bulk",product_ids:ids,is_published:isPublished});
      const updated=new Map((result.products||[]).map(p=>[p.id,p]));
      djiProducts=djiProducts.map(p=>updated.has(p.id)?{...p,is_published:updated.get(p.id).is_published}:p);
      readySelection.clear();renderAll();
      setStatus("已成功更新 "+Number(result.updated_count||0)+" 个商品的发布状态。","success");
    });
  }

  $("auto-repair-all").addEventListener("click",autoRepairAll);

  async function restoreSession(){
    if(!session?.access_token){showSignedOut();return;}
    try{showSignedIn(await verifyAdmin());}
    catch(error){clearSession();setStatus(error.message||"Please sign in again.","error");}
  }
  showSignedOut();
  restoreSession();
})();