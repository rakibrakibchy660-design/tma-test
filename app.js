const API_BASE = "https://delivering-hiking-generally-equivalent.trycloudflare.com";
const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();
}

const initData = tg?.initData || "";

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (initData) headers["X-Telegram-Init-Data"] = initData;
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || `HTTP ${res.status}`);
  return data;
}

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`panel-${btn.dataset.tab}`).classList.add("active");
  });
});

async function bootstrap() {
  const me = await api("/api/me");
  document.getElementById("userMeta").textContent = `ID: ${me.user_id} • ${me.username || "Member"}`;
  document.getElementById("balanceBadge").textContent = `${Number(me.balance_bdt).toFixed(2)} BDT`;
  document.getElementById("refLink").textContent = me.referral_link || "N/A";

  if (me.is_admin) {
    document.getElementById("adminTab").hidden = false;
    loadAdmin();
  }

  const tasks = await api("/api/tasks");
  document.getElementById("taskList").innerHTML = tasks.map((t) => `
    <div class="item">
      <strong>${t.title}</strong> <span class="muted">(${t.reward_bdt} BDT)</span>
      <div class="muted">${t.description || ""}</div>
    </div>
  `).join("") || `<div class="muted">কোনো অ্যাক্টিভ টাস্ক নেই।</div>`;

  const board = await api("/api/leaderboard");
  document.getElementById("boardList").innerHTML = board.map((r, i) => `
    <div class="item row"><span>#${i + 1} ${r.name}</span><strong>${r.points} pts</strong></div>
  `).join("") || `<div class="muted">লিডারবোর্ড খালি।</div>`;
}

async function loadAdmin() {
  const cfg = await api("/api/admin/config");
  document.getElementById("toggleTasks").checked = !!cfg.tasks_enabled;
  document.getElementById("toggleWithdraw").checked = !!cfg.withdraw_enabled;
  document.getElementById("toggleAutoPay").checked = !!cfg.auto_pay_enabled;

  const pending = await api("/api/admin/withdraws?status=pending");
  document.getElementById("pendingWdList").innerHTML = pending.map((w) => `
    <div class="item">
      <div><strong>WD #${w.id}</strong> • Binance ID: ${w.binance_id}</div>
      <div class="muted">${w.amount_bdt} BDT • ${w.status}</div>
      <div style="margin-top:8px;display:flex;gap:8px;">
        <button class="btn primary" onclick="decideWd(${w.id}, 'approve_manual')">Manual OK</button>
        <button class="btn" onclick="decideWd(${w.id}, 'reject')">Reject</button>
      </div>
    </div>
  `).join("") || `<div class="muted">পেন্ডিং উইথড্র নেই।</div>`;
}

window.decideWd = async (id, action) => {
  try {
    await api(`/api/admin/withdraws/${id}/${action}`, { method: "POST" });
    tg?.showAlert?.(`WD #${id} আপডেট হয়েছে।`);
    loadAdmin();
  } catch (e) {
    tg?.showAlert?.(e.message);
  }
};

document.getElementById("submitForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const fd = new FormData(e.target);
    await api("/api/submissions", { method: "POST", body: fd });
    tg?.showAlert?.("প্রুফ সাবমিট হয়েছে!");
    e.target.reset();
  } catch (err) {
    tg?.showAlert?.(err.message);
  }
});

document.getElementById("withdrawForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const fd = new FormData(e.target);
    const payload = {
      binance_id: fd.get("binance_id").trim(),
      amount_bdt: Number(fd.get("amount_bdt")),
    };
    const res = await api("/api/withdraws", { method: "POST", body: JSON.stringify(payload) });
    tg?.showAlert?.(`রিকোয়েস্ট জমা হয়েছে: WD #${res.id}`);
    e.target.reset();
    bootstrap();
  } catch (err) {
    tg?.showAlert?.(err.message);
  }
});

["toggleTasks", "toggleWithdraw", "toggleAutoPay"].forEach((id) => {
  document.getElementById(id).addEventListener("change", async () => {
    try {
      await api("/api/admin/config", {
        method: "POST",
        body: JSON.stringify({
          tasks_enabled: document.getElementById("toggleTasks").checked,
          withdraw_enabled: document.getElementById("toggleWithdraw").checked,
          auto_pay_enabled: document.getElementById("toggleAutoPay").checked,
        }),
      });
      tg?.showPopup?.({ title: "Saved", message: "Admin toggle আপডেট হয়েছে।", buttons: [{ type: "ok" }] });
    } catch (err) {
      tg?.showAlert?.(err.message);
    }
  });
});

bootstrap().catch((err) => {
  document.getElementById("userMeta").textContent = `Error: ${err.message}`;
});
