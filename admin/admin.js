(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const state = {
    apiBase: "",
    view: "overview",
    overview: null,
    orders: [],
    products: [],
    ads: null,
    research: [],
    settings: [],
  };

  const statusLabels = {
    created: "Creado",
    confirmed: "Confirmado",
    packed: "Empacado",
    shipped: "Enviado",
    delivered: "Entregado",
    paid: "Pagado",
    cancelled: "Cancelado",
    returned: "Devuelto",
  };

  const money = (value) => `S/ ${Number(value || 0).toFixed(2)}`;

  const escapeHtml = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");

  const formatDate = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
  };

  const toast = (message) => {
    const el = $("[data-toast]");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-visible");
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => el.classList.remove("is-visible"), 3200);
  };

  const api = async (path, options = {}) => {
    const base = state.apiBase.replace(/\/+$/, "");
    const response = await fetch(`${base}${path}`, {
      credentials: "include",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    if (response.status === 401) {
      showLogin();
      throw new Error("Sesión expirada");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `Error HTTP ${response.status}`);
    }
    return data;
  };

  const showLogin = () => {
    $("[data-login-view]").hidden = false;
    $("[data-app-view]").hidden = true;
  };

  const showApp = () => {
    $("[data-login-view]").hidden = true;
    $("[data-app-view]").hidden = false;
    $("[data-api-label]").textContent = state.apiBase.replace(/^https?:\/\//, "");
  };

  const setView = (view) => {
    state.view = view;
    $$("[data-view]").forEach((button) => button.classList.toggle("is-active", button.dataset.view === view));
    $$("[data-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.panel !== view;
    });
    if (view === "orders") loadOrders();
    if (view === "products") loadProducts();
    if (view === "ads") loadAds();
    if (view === "research") loadResearch();
    if (view === "settings") loadSettings();
  };

  const renderOverview = () => {
    const data = state.overview;
    if (!data) return;
    const cards = [
      { label: "Ventas hoy", value: money(data.today.revenue), note: `${data.today.orders} pedidos` },
      { label: "Ventas 7 días", value: money(data.week.revenue), note: `${data.week.orders} pedidos` },
      { label: "Ventas 30 días", value: money(data.month.revenue), note: `${data.month.orders} pedidos` },
      { label: "Pendientes", value: String(data.pending), note: "por confirmar / empacar" },
      { label: "Gasto ads 7d", value: money(data.ads.spend), note: `${data.ads.leads} leads` },
      { label: "CPA", value: data.ads.cpa === null ? "—" : money(data.ads.cpa), note: "costo por lead" },
      { label: "ROAS", value: data.ads.roas === null ? "—" : `${data.ads.roas.toFixed(2)}x`, note: "ventas / gasto" },
      { label: "Stock bajo", value: String((data.lowStock || []).length), note: "productos < 20" },
    ];
    $("[data-overview-cards]").innerHTML = cards.map((card) => `
      <article class="admin-card">
        <span class="admin-stat-label">${escapeHtml(card.label)}</span>
        <p class="admin-stat-value">${escapeHtml(card.value)}</p>
        <p class="admin-stat-note">${escapeHtml(card.note)}</p>
      </article>
    `).join("");

    const series = data.series || [];
    const max = Math.max(1, ...series.map((item) => item.revenue));
    $("[data-chart]").innerHTML = series.length
      ? series.map((item) => {
          const height = Math.max(3, Math.round((item.revenue / max) * 100));
          const day = String(item.day || "").slice(5).replace("-", "/");
          return `<div class="admin-bar" title="${escapeHtml(item.day)} · ${money(item.revenue)} · ${item.orders} pedidos">
            <div class="admin-bar-fill" style="height:${height}%"></div>
            <span class="admin-bar-label">${escapeHtml(day)}</span>
          </div>`;
        }).join("")
      : '<p class="admin-muted">Todavía no hay ventas en los últimos 14 días.</p>';

    const alerts = [];
    if (data.pending) alerts.push(`<div class="admin-alert"><strong>${data.pending} pedido(s) pendientes</strong>Confirma y empaca para no perder la venta.</div>`);
    for (const product of data.lowStock || []) {
      alerts.push(`<div class="admin-alert"><strong>Stock bajo: ${escapeHtml(product.name)}</strong>Quedan ${product.stock} unidades.</div>`);
    }
    if (!data.ads.spend) alerts.push('<div class="admin-alert"><strong>Meta Ads sin datos</strong>Conecta la cuenta para ver gasto, CPA y ROAS.</div>');
    $("[data-alerts]").innerHTML = alerts.join("") || '<div class="admin-alert"><strong>Todo en orden</strong>No hay alertas por ahora.</div>';
    $("[data-updated]").textContent = `Actualizado ${new Date().toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}`;
  };

  const loadOverview = async () => {
    state.overview = await api("/api/admin/overview");
    renderOverview();
  };

  const renderOrders = () => {
    const body = $("[data-orders-body]");
    if (!state.orders.length) {
      body.innerHTML = '<tr><td colspan="7" class="admin-empty">No hay pedidos con ese filtro.</td></tr>';
      return;
    }
    body.innerHTML = state.orders.map((order) => {
      const dropi = order.dropi_order_id
        ? `<span class="admin-pill is-ok">${escapeHtml(order.dropi_order_id)}</span>`
        : order.dropi_status === "error"
          ? `<span class="admin-pill is-bad">Error</span>`
          : order.dropi_status === "skipped"
            ? `<span class="admin-pill is-warn">Omitido</span>`
            : '<span class="admin-pill">—</span>';
      const options = Object.entries(statusLabels).map(([value, label]) =>
        `<option value="${value}"${value === order.status ? " selected" : ""}>${label}</option>`
      ).join("");
      return `<tr>
        <td><strong>${escapeHtml(order.order_code)}</strong><br><small>${escapeHtml(formatDate(order.created_at))}</small></td>
        <td>${escapeHtml(order.product_name)}<br><small>${escapeHtml(order.pack_label || order.pack_id)}</small></td>
        <td><strong>${money(order.total)}</strong></td>
        <td>${escapeHtml(order.name)}<br><small>${escapeHtml(order.phone)} · ${escapeHtml(order.city)}</small></td>
        <td><select data-order-status-select="${escapeHtml(order.order_code)}">${options}</select></td>
        <td>${dropi}${order.dropi_error ? `<br><small>${escapeHtml(order.dropi_error)}</small>` : ""}</td>
        <td><a class="admin-pill" href="https://wa.me/51${escapeHtml(order.phone)}?text=${encodeURIComponent(`Hola ${order.name}, te escribimos por tu pedido ${order.order_code} de Pazify.`)}" target="_blank" rel="noopener">WhatsApp</a></td>
      </tr>`;
    }).join("");
  };

  const loadOrders = async () => {
    const search = $("[data-order-search]")?.value.trim() || "";
    const status = $("[data-order-status]")?.value || "";
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (status) params.set("status", status);
    const data = await api(`/api/admin/orders${params.toString() ? `?${params}` : ""}`);
    state.orders = data.orders || [];
    renderOrders();
  };

  const renderProducts = () => {
    const body = $("[data-products-body]");
    if (!state.products.length) {
      body.innerHTML = '<tr><td colspan="6" class="admin-empty">No hay productos.</td></tr>';
      return;
    }
    body.innerHTML = state.products.map((product) => {
      const packs = (product.packs || []).map((pack) =>
        `<div><strong>${escapeHtml(pack.label)}</strong> · ${money(pack.price)} · margen ${money(pack.margin)} (${pack.marginPct}%)</div>`
      ).join("");
      return `<tr>
        <td><strong>${escapeHtml(product.name)}</strong><br><small>${escapeHtml(product.slug)}</small></td>
        <td>${escapeHtml(product.sku || "—")}</td>
        <td><input type="number" min="0" value="${product.stock}" data-product-stock="${escapeHtml(product.id)}" style="width:5.5rem"></td>
        <td><label><input type="checkbox" data-product-active="${escapeHtml(product.id)}"${product.active ? " checked" : ""}> Activo</label></td>
        <td>${packs}</td>
        <td>${product.dropi_active ? '<span class="admin-pill is-ok">Dropi activo</span>' : '<span class="admin-pill is-warn">Dropi inactivo</span>'}</td>
      </tr>`;
    }).join("");
  };

  const loadProducts = async () => {
    const data = await api("/api/admin/products");
    state.products = data.products || [];
    renderProducts();
  };

  const renderAds = () => {
    const data = state.ads || {};
    const metrics = data.metrics || [];
    const totals = metrics.reduce((acc, row) => {
      acc.spend += row.spend_cents || 0;
      acc.leads += row.leads || 0;
      acc.revenue += row.revenue_cents || 0;
      return acc;
    }, { spend: 0, leads: 0, revenue: 0 });
    const cpa = totals.leads ? totals.spend / totals.leads / 100 : null;
    const roas = totals.spend ? totals.revenue / totals.spend : null;
    $("[data-ads-cards]").innerHTML = [
      { label: "Gasto 30d", value: money(totals.spend / 100) },
      { label: "Leads", value: String(totals.leads) },
      { label: "Ventas atribuidas", value: money(totals.revenue / 100) },
      { label: "CPA / ROAS", value: `${cpa === null ? "—" : money(cpa)} / ${roas === null ? "—" : `${roas.toFixed(2)}x`}` },
    ].map((card) => `<article class="admin-card"><span class="admin-stat-label">${card.label}</span><p class="admin-stat-value">${card.value}</p></article>`).join("");
    const body = $("[data-ads-body]");
    body.innerHTML = metrics.length
      ? metrics.map((row) => `<tr><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.campaign_name || row.campaign_id || "—")}</td><td>${money((row.spend_cents || 0) / 100)}</td><td>${row.leads || 0}</td><td>${row.purchases || 0}</td><td>${row.leads ? money((row.spend_cents / 100) / row.leads) : "—"}</td><td>${row.spend_cents ? `${((row.revenue_cents || 0) / row.spend_cents).toFixed(2)}x` : "—"}</td></tr>`).join("")
      : '<tr><td colspan="7" class="admin-empty">Sin métricas de Meta Ads. Conecta la cuenta para empezar.</td></tr>';
  };

  const loadAds = async () => {
    state.ads = await api("/api/admin/ads");
    renderAds();
  };

  const renderResearch = () => {
    const body = $("[data-research-body]");
    body.innerHTML = state.research.length
      ? state.research.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.supplier || "—")}</td><td>${row.cost_cents ? money(row.cost_cents / 100) : "—"}</td><td>${row.stock ?? "—"}</td><td>${row.margin_cents ? money(row.margin_cents / 100) : "—"}</td><td>${row.score ?? "—"}</td><td><span class="admin-pill ${row.verdict === "TEST" ? "is-ok" : row.verdict === "DISCARD" ? "is-bad" : "is-warn"}">${escapeHtml(row.verdict || "—")}</span></td></tr>`).join("")
      : '<tr><td colspan="7" class="admin-empty">Aún no hay candidatos. Ejecuta el pipeline de investigación con Dropi.</td></tr>';
  };

  const loadResearch = async () => {
    const data = await api("/api/admin/research");
    state.research = data.candidates || [];
    renderResearch();
  };

  const loadSettings = async () => {
    const data = await api("/api/admin/settings");
    state.settings = data.settings || [];
    const values = Object.fromEntries(state.settings.map((row) => [row.key, row.value]));
    const form = $("[data-settings-form]");
    if (!form) return;
    form.shipping_cost_cents.value = Number(values.shipping_cost_cents || 1000) / 100;
    form.cod_rejection_rate.value = Number(values.cod_rejection_rate || 0.15) * 100;
    form.target_cpa_cents.value = Number(values.target_cpa_cents || 2200) / 100;
    form.max_daily_budget_cents.value = Number(values.max_daily_budget_cents || 4000) / 100;
  };

  const loadAll = async () => {
    try {
      await Promise.all([loadOverview(), loadOrders(), loadProducts(), loadAds(), loadResearch(), loadSettings()]);
    } catch (error) {
      toast(error.message);
    }
  };

  const bind = () => {
    const isLocal = ["127.0.0.1", "localhost"].includes(window.location.hostname);
    const stored = window.localStorage.getItem("pazify_api_base");
    const configured = window.PAZIFY_API_BASE || "";
    const input = $('[data-login-form] input[name="apiBase"]');
    if (input) input.value = stored || configured || (isLocal ? "http://127.0.0.1:8787" : "");

    $("[data-login-form]")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const apiBase = form.apiBase.value.trim().replace(/\/+$/, "");
      const password = form.password.value;
      const error = $("[data-login-error]");
      error.textContent = "";
      state.apiBase = apiBase;
      try {
        await api("/api/admin/login", {
          method: "POST",
          body: JSON.stringify({ password }),
        });
        window.localStorage.setItem("pazify_api_base", apiBase);
        form.password.value = "";
        showApp();
        await loadAll();
      } catch (err) {
        error.textContent = err.message || "No se pudo iniciar sesión.";
      }
    });

    $$("[data-view]").forEach((button) => {
      button.addEventListener("click", () => setView(button.dataset.view));
    });

    $("[data-refresh]")?.addEventListener("click", async () => {
      try {
        await loadAll();
        toast("Datos actualizados");
      } catch (error) {
        toast(error.message);
      }
    });

    $("[data-research-import]")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const result = await api("/api/admin/research/import", {
          method: "POST",
          body: JSON.stringify(data),
        });
        toast(`${result.imported || 0} candidato(s) importado(s)`);
        await loadResearch();
      } catch (error) {
        toast(error.message);
      } finally {
        event.target.value = "";
      }
    });

    $("[data-sync-ads]")?.addEventListener("click", async () => {
      try {
        const result = await api("/api/admin/ads/sync", { method: "POST" });
        toast(`Meta: ${result.count || 0} fila(s) sincronizada(s)`);
        await loadAds();
        await loadOverview();
      } catch (error) {
        toast(error.message);
      }
    });

    $("[data-logout]")?.addEventListener("click", async () => {
      try {
        await api("/api/admin/logout", { method: "POST" });
      } catch {
        /* noop */
      }
      showLogin();
    });

    $("[data-order-search]")?.addEventListener("input", () => {
      window.clearTimeout(bind.orderTimer);
      bind.orderTimer = window.setTimeout(loadOrders, 300);
    });
    $("[data-order-status]")?.addEventListener("change", loadOrders);

    document.addEventListener("change", async (event) => {
      const statusSelect = event.target.closest("[data-order-status-select]");
      if (statusSelect) {
        const code = statusSelect.dataset.orderStatusSelect;
        try {
          await api(`/api/admin/orders/${encodeURIComponent(code)}`, {
            method: "PATCH",
            body: JSON.stringify({ status: statusSelect.value }),
          });
          toast(`Pedido ${code} actualizado`);
          await loadOverview();
        } catch (error) {
          toast(error.message);
        }
        return;
      }

      const activeToggle = event.target.closest("[data-product-active]");
      if (activeToggle) {
        try {
          await api(`/api/admin/products/${encodeURIComponent(activeToggle.dataset.productActive)}`, {
            method: "PATCH",
            body: JSON.stringify({ active: activeToggle.checked }),
          });
          toast("Producto actualizado");
          await loadProducts();
        } catch (error) {
          toast(error.message);
        }
        return;
      }

      const stockInput = event.target.closest("[data-product-stock]");
      if (stockInput) {
        try {
          await api(`/api/admin/products/${encodeURIComponent(stockInput.dataset.productStock)}`, {
            method: "PATCH",
            body: JSON.stringify({ stock: Number(stockInput.value) || 0 }),
          });
          toast("Stock actualizado");
        } catch (error) {
          toast(error.message);
        }
      }
    });

    $("[data-settings-form]")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      try {
        await api("/api/admin/settings", {
          method: "PATCH",
          body: JSON.stringify({
            shipping_cost_cents: Math.round(Number(form.shipping_cost_cents.value) * 100),
            cod_rejection_rate: Number(form.cod_rejection_rate.value) / 100,
            target_cpa_cents: Math.round(Number(form.target_cpa_cents.value) * 100),
            max_daily_budget_cents: Math.round(Number(form.max_daily_budget_cents.value) * 100),
          }),
        });
        $("[data-settings-note]").textContent = "Ajustes guardados.";
        toast("Ajustes guardados");
        await loadProducts();
      } catch (error) {
        $("[data-settings-note]").textContent = error.message;
      }
    });

    window.setInterval(() => {
      if (!$("[data-app-view]").hidden) {
        loadOverview().catch(() => {});
      }
    }, 60000);
  };

  bind();
})();
