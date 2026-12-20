const API_BASE = "https://thanksgiving-encyclopedia-assisted-relevance.trycloudflare.com";

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}

const initData = tg?.initData || "";
let currentUser = null;
let activeTask = null;

const headersJson = () => ({
  "Content-Type": "application/json",
  "X-Telegram-Init-Data": initData,
});

const headersAuthOnly = () => ({
  "X-Telegram-Init-Data": initData,
});

function showStatus(msg, ok = false) {
  const el = document.getElementById("statusBanner");
  el.textContent = msg;
  el.classList.toggle("ok", ok);
  el.classList.remove("hidden");
}

function clearStatus() {
  document.getElementById("statusBanner").classList.add("hidden");
}

async function apiFetch(path, opts = {}) {
  const res = await fetch(`${API_BASE}${path}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}

function switchTab(name) {
  document.querySelectorAll(".panel").forEach((p) => p.classList.add("hidden"));
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
  document.getElementById(`tab-${name}`).classList.remove("hidden");
  document.querySelector(`.tab-btn[data-tab="${name}"]`)?.classList.add("active");

  if (name === "tasks") loadTasks();
  if (name === "board") loadBoard();
  if (name === "admin") loadAdmin();
}

async function loadMe() {
  const me = await apiFetch("/api/me", { headers: headersAuthOnly() });
  currentUser = me;
  document.getElementById("userMeta").textContent = `ID: ${me.user_id} • ${me.username}`;
  document.getElementById("balanceBox").textContent = `${Number(me.balance_bdt).toFixed(2)} BDT`;
  document.getElementById("refLinkBox").textContent = me.referral_link;
  if (me.is_admin) document.getElementById("adminTabBtn").classList.remove("hidden");
}

async function loadTasks() {
  const box = document.getElementById("tasksList");
  const tasks = await apiFetch("/api/tasks", { headers: headersAuthOnly() });
  if (!tasks.length) {
    box.innerHTML = `<div class="item-card">🚫 বর্তমানে কোনো টাস্ক চালু নেই।</div>`;
    return;
  }
  box.innerHTML = "";
  tasks.forEach((t) => {
    const div = document.createElement("div");
    div.className = "item-card";
    div.innerHTML = `
      <div class="row-between">
        <strong>${t.title}</strong>
        <span class="badge cyan">${t.reward_bdt} BDT</span>
      </div>
      <p class="muted">${t.description || ""}</p>
      <button class="mini-btn ok" style="margin-top:8px">⚡ Start Work</button>
    `;
    div.querySelector("button").onclick = () => openWorkSession(t);
    box.appendChild(div);
  });
}

function openWorkSession(task) {
  activeTask = task;
  document.getElementById("workFlowCard").classList.remove("hidden");
  document.getElementById("workFlowTitle").textContent = `⚡ ${task.title} (${task.reward_bdt} BDT)`;
  document.getElementById("workFlowDesc").textContent = "তথ্য বা 2FA Key দিয়ে Account Registered চাপুন।";
  document.getElementById("submitTaskId").value = task.id;
  document.getElementById("totpBox").classList.add("hidden");
}

async function loadBoard() {
  const box = document.getElementById("boardList");
  const rows = await apiFetch("/api/leaderboard", { headers: headersAuthOnly() });
  box.innerHTML = rows.length
    ? rows.map((r, i) => `<div class="item-card">#${i + 1} <strong>${r.name}</strong> — ${r.points} pts</div>`).join("")
    : `<div class="item-card">📭 এখনো কোনো ডাটা নেই।</div>`;
}

async function loadAdmin() {
  const cfg = await apiFetch("/api/admin/config", { headers: headersAuthOnly() });
  document.getElementById("cfgTasks").checked = !!cfg.tasks_enabled;
  document.getElementById("cfgWithdraw").checked = !!cfg.withdraw_enabled;
  document.getElementById("cfgAutoPay").checked = !!cfg.auto_pay_enabled;

  const list = document.getElementById("adminWdList");
  const wds = await apiFetch("/api/admin/withdraws?status=pending", { headers: headersAuthOnly() });
  list.innerHTML = "";
  if (!wds.length) {
    list.innerHTML = `<div class="item-card">✅ কোনো পেন্ডিং Withdraw নেই।</div>`;
    return;
  }
  wds.forEach((w) => {
    const div = document.createElement("div");
    div.className = "item-card";
    div.innerHTML = `
      <div><strong>#${w.id}</strong> • User ${w.user_id} • ${w.amount_bdt} BDT</div>
      <div class="muted">${w.binance_id}</div>
      <div class="row-gap">
        <button class="mini-btn ok">Manual OK</button>
        <button class="mini-btn no">Reject</button>
      </div>
    `;
    const [okBtn, noBtn] = div.querySelectorAll("button");
    okBtn.onclick = () => actWithdraw(w.id, "approve_manual");
    noBtn.onclick = () => actWithdraw(w.id, "reject");
    list.appendChild(div);
  });
}

async function actWithdraw(id, action) {
  await apiFetch(`/api/admin/withdraws/${id}/${action}`, {
    method: "POST",
    headers: headersAuthOnly(),
  });
  showStatus(`Withdraw #${id} updated (${action})`, true);
  await loadMe();
  await loadAdmin();
}

document.querySelectorAll(".tab-btn").forEach((b) => {
  b.addEventListener("click", () => switchTab(b.dataset.tab));
});

document.getElementById("closeWorkBtn").onclick = () => {
  document.getElementById("workFlowCard").classList.add("hidden");
};

document.getElementById("genTotpBtn").onclick = () => {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const box = document.getElementById("totpBox");
  box.textContent = `🔐 2FA Code: ${code} (30s)`;
  box.classList.remove("hidden");
};

document.getElementById("finishWorkBtn").onclick = async () => {
  if (!activeTask) return;
  switchTab("submit");
  showStatus("প্রুফ ফাইল সিলেক্ট করে Submit Proof চাপুন।", true);
};

document.getElementById("submitProofBtn").onclick = async () => {
  const taskId = document.getElementById("submitTaskId").value.trim() || "TASK_01";
  const fileInput = document.getElementById("submitFile");
  if (!fileInput.files.length) return showStatus("আগে একটি ফাইল সিলেক্ট করুন।");

  const fd = new FormData();
  fd.append("task_id", taskId);
  fd.append("proof_file", fileInput.files[0]);

  await apiFetch("/api/submissions", {
    method: "POST",
    headers: headersAuthOnly(),
    body: fd,
  });
  fileInput.value = "";
  showStatus("✅ প্রুফ সাবমিট হয়েছে!", true);
};

document.getElementById("wdSubmitBtn").onclick = async () => {
  const method = document.getElementById("wdMethod").value;
  const num = document.getElementById("wdNumber").value.trim();
  const amt = parseFloat(document.getElementById("wdAmount").value);
  if (!num || !amt || amt <= 0) return showStatus("সঠিক তথ্য ও পরিমাণ দিন।");

  await apiFetch("/api/withdraws", {
    method: "POST",
    headers: headersJson(),
    body: JSON.stringify({ binance_id: `${method}:${num}`, amount_bdt: amt }),
  });
  showStatus("✅ Withdraw রিকোয়েস্ট পাঠানো হয়েছে!", true);
  await loadMe();
};

document.getElementById("copyRefBtn").onclick = async () => {
  const txt = document.getElementById("refLinkBox").textContent;
  await navigator.clipboard?.writeText(txt).catch(() => {});
  showStatus("📋 রেফার লিংক কপি হয়েছে!", true);
};

document.getElementById("saveCfgBtn").onclick = async () => {
  await apiFetch("/api/admin/config", {
    method: "POST",
    headers: headersJson(),
    body: JSON.stringify({
      tasks_enabled: document.getElementById("cfgTasks").checked,
      withdraw_enabled: document.getElementById("cfgWithdraw").checked,
      auto_pay_enabled: document.getElementById("cfgAutoPay").checked,
    }),
  });
  showStatus("✅ Config সেভ হয়েছে!", true);
};

(async () => {
  try {
    clearStatus();
    await loadMe();
    await loadTasks();
  } catch (e) {
    showStatus(`Error: ${e.message}`);
  }
})();
