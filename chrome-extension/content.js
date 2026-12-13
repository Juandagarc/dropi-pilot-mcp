(() => {
  const API_URL = "https://dropipilot.cerebria.co/api/pilar2/check-phone";
  const cache = new Map();
  let drawerEl = null;

  function ensureDrawer() {
    if (drawerEl) return drawerEl;
    drawerEl = document.createElement("div");
    drawerEl.id = "dropipilot-drawer";
    Object.assign(drawerEl.style, {
      position: "fixed",
      top: "20px",
      right: "20px",
      width: "340px",
      maxWidth: "90vw",
      background: "#FFF8EE",
      border: "3px solid #0F172A",
      borderRadius: "18px",
      boxShadow: "6px 6px 0px #0F172A",
      padding: "18px",
      zIndex: "999999",
      fontFamily: "'Trebuchet MS', 'Segoe UI', sans-serif",
      color: "#0F172A",
      display: "none",
    });
    document.body.appendChild(drawerEl);
    return drawerEl;
  }

  function openDrawer(phone, data) {
    const d = ensureDrawer();
    const sem = data.semaphore || "YELLOW";
    const bg = sem === "RED" ? "#FECACA" : sem === "YELLOW" ? "#FDE68A" : "#BBF7D0";
    const fp = data.fingerprint || {};
    const msg = encodeURIComponent(
      `Hola, te escribimos para confirmar tu pedido contraentrega (celular ${phone}) antes de despacharlo. ¿Nos confirmas tu dirección exacta?`
    );
    d.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:16px;color:#FF6B00;">DropiPilot MCP</strong>
        <button id="dp-close" style="border:2px solid #0F172A;background:#fff;border-radius:8px;padding:2px 8px;font-weight:800;cursor:pointer;">✕</button>
      </div>
      <div style="padding:10px;border-radius:12px;background:${bg};border:2px solid #0F172A;font-weight:800;font-size:13px;margin-bottom:10px;">
        ${sem} · Celular ${phone}
      </div>
      <div style="font-size:13px;line-height:1.5;margin-bottom:12px;">
        <div><strong>Entrega:</strong> ${fp.delivery_probability ?? 0}% | <strong>Devolución:</strong> ${fp.return_probability ?? 0}%</div>
        <div><strong>Perfil:</strong> ${fp.buyer_type || "N/A"} (${fp.risk_label || "N/A"})</div>
        <div style="margin-top:6px;">${data.recommendation || ""}</div>
      </div>
      <a href="https://wa.me/57${phone}?text=${msg}" target="_blank" rel="noopener noreferrer"
         style="display:block;text-align:center;padding:10px;border-radius:12px;background:#22C55E;color:#0F172A;border:2.5px solid #0F172A;font-weight:800;text-decoration:none;box-shadow:3px 3px 0px #0F172A;margin-bottom:8px;">
        Enviar WhatsApp de Confirmación
      </a>
      <a href="https://dropipilot.cerebria.co/" target="_blank" rel="noopener noreferrer"
         style="display:block;text-align:center;padding:8px;border-radius:12px;background:#FFFFFF;color:#0F172A;border:2px solid #0F172A;font-weight:700;text-decoration:none;font-size:12px;">
        Abrir Panel Completo
      </a>
    `;
    d.style.display = "block";
    d.querySelector("#dp-close").onclick = () => {
      d.style.display = "none";
    };
  }

  // La Cuenta Real de DropiPilot exige la clave de acceso del dueño de la tienda.
  function getAccessKey() {
    return new Promise((resolve) => {
      chrome.storage.local.get("dropipilotKey", (data) => {
        if (data && data.dropipilotKey) return resolve(data.dropipilotKey);
        const key = (window.prompt("Clave de acceso de DropiPilot (solo se pide una vez):") || "").trim();
        if (key) chrome.storage.local.set({ dropipilotKey: key });
        resolve(key || null);
      });
    });
  }

  async function checkPhone(phone) {
    if (cache.has(phone)) return cache.get(phone);
    const p = getAccessKey()
      .then((key) => key ? fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-DropiPilot-Key": key },
        body: JSON.stringify({ phone }),
      }) : null)
      .then((r) => {
        if (r && r.status === 401) chrome.storage.local.remove("dropipilotKey");
        return r && r.ok ? r.json() : null;
      })
      .catch(() => null);
    cache.set(phone, p);
    return p;
  }

  function scanAndInject() {
    const cells = document.querySelectorAll("td, div, span");
    for (const el of cells) {
      if (el.dataset.dpScanned || el.children.length > 0) continue;
      const txt = (el.textContent || "").trim();
      const m = txt.match(/^(?:\+?57)?(3\d{9})$/);
      if (!m) continue;
      el.dataset.dpScanned = "1";
      const phone = m[1];

      const badge = document.createElement("button");
      badge.type = "button";
      badge.textContent = "⏳";
      Object.assign(badge.style, {
        marginLeft: "6px",
        padding: "2px 8px",
        borderRadius: "999px",
        border: "2px solid #0F172A",
        background: "#E2E8F0",
        color: "#0F172A",
        fontSize: "11px",
        fontWeight: "800",
        cursor: "pointer",
      });
      el.appendChild(badge);

      checkPhone(phone).then((data) => {
        if (!data) {
          badge.remove();
          return;
        }
        const sem = data.semaphore || "YELLOW";
        const ret = Number(data.fingerprint?.return_probability ?? 0);
        const del = Number(data.fingerprint?.delivery_probability ?? (100 - ret));
        const estNet = Math.round((del / 100) * 32000 - (ret / 100) * 19000);
        const netTxt = estNet >= 0 ? `+$${Math.round(estNet / 1000)}k` : `-$${Math.abs(Math.round(estNet / 1000))}k`;
        badge.style.background = sem === "RED" ? "#FECACA" : sem === "YELLOW" ? "#FDE68A" : "#BBF7D0";
        badge.textContent = sem === "RED" ? `🔴 ${ret}% Dev · ${netTxt}` : sem === "YELLOW" ? `🟡 ${ret}% Dev · ${netTxt}` : `🟢 Segura · ${netTxt}`;
        badge.onclick = (e) => {
          e.stopPropagation();
          openDrawer(phone, data);
        };
      });
    }
  }

  let timer = null;
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(scanAndInject, 600);
  });
  obs.observe(document.body, { childList: true, subtree: true });
  setTimeout(scanAndInject, 1200);
})();
