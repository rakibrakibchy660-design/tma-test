const API_BASE = "https://thanksgiving-encyclopedia-assisted-relevance.trycloudflare.com";

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}
const initData = tg?.initData || "";
let activeTask = null;

const hJson = () => ({ "Content-Type": "application/json", "X-Telegram-Init-Data": initData });
const hAuth = () => ({ "X-Telegram-Init-Data": initData });

function banner(msg, ok = false) {
  const el = document.getElementById("statusBanner");
  el.textContent = msg;
  el.classList.toggle("ok", ok);
  el.classList.remove("hidden");
}

async function api(path, opts = {}) {
  const r = await fetch(`${API_BASE}${path}`, opts);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
  return d;
}

function switchTab(tab) {
  document.querySelectorAll(".panel").forEach((p) => p.classList.add("hidden"));
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
  document.getElementById(`tab-${tab}`).classList.remove("hidden");
  document.querySelector(`.tab-btn[data-tab="${tab}"]`)?.classList.add("active");
  if (tab === "tasks") { loadTasks(); loadMySubs(); }
  if (tab === "board") loadBoard();
  if (tab === "admin") loadAdmin();
}

async function loadMe() {
  const me = await api("/api/me", { headers: hAuth() });
  document.getElementById("userMeta").textContent =
    `ID: ${me.user_id} • ${me.username} • Done: ${me.completed_tasks} | Pending: ${me.pending_tasks}`;
  document.getElementById("balanceBox").textContent = `${Number(me.balance_bdt).toFixed(2)} BDT`;
  document.getElementById("refLinkBox").textContent = me.referral_link;
  if (me.is_admin) document.getElementById("adminTabBtn").classList.remove("hidden");
}

async function loadTasks() {
  const box = document.getElementById("tasksList");
  const tasks = await api("/api/tasks", { headers: hAuth() });
  if (!tasks.length) {
    box.innerHTML = `<div class="item-card">🚫 সব টাস্ক বর্তমানে বন্ধ আছে।</div>`;
    return;
  }
  box.innerHTML = "";
  tasks.forEach((t) => {
    const el = document.createElement("div");
    el.className = "item-card";
    el.innerHTML = `
      <div class="row-between"><strong>${t.title}</strong><span class="badge cyan">${t.reward_bdt} BDT</span></div>
      <p class="muted">${t.description}</p>
      <button class="mini-btn ok" style="margin-top:8px">⚡ Start ${t.category}</button>
    `;
    el.querySelector("button").onclick = () => openWork(t);
    box.appendChild(el);
  });
}

function openWork(t) {
  activeTask = t;
  document.getElementById("workFlowCard").classList.remove("hidden");
  document.getElementById("workFlowTitle").textContent = `⚡ ${t.title} (${t.reward_bdt} BDT)`;
  document.getElementById("workFlowDesc").textContent =
    t.category === "GM"
      ? "Field 1: Gmail | Field 2: Password | Field 3: 2FA Key | Field 4: 16-digit App Password"
      : t.category === "FB"
      ? "Field 1: UID | Field 2: Password | Field 3: Cookies"
      : "Field 1: Username | Field 2: Password | Field 3: 2FA Key";
  document.getElementById("submitCat").value = t.category;
  document.getElementById("submitTaskId").value = t.category;
}

async function loadMySubs() {
  const box = document.getElementById("tasksList");
  const rows = await api("/api/submissions/my", { headers: hAuth() });
  if (!rows.length) return;
  const hist = document.createElement("div");
  hist.className = "item-card";
  hist.innerHTML = `<strong>📋 Recent Submissions</strong>` + rows.slice(0, 5).map(
    (r) => `<div class="muted">${r.category} • ${r.task_code} • <b>${r.status}</b></div>`
  ).join("");
  box.appendChild(hist);
}

async function loadBoard() {
  const rows = await api("/api/leaderboard", { headers: hAuth() });
  document.getElementById("boardList").innerHTML = rows.length
    ? rows.map((r, i) => `<div class="item-card">#${i + 1} <strong>${r.name}</strong> — ${r.points} pts (${r.referrals} ref)</div>`).join("")
    : `<div class="item-card">📭 এখনো কোনো ডাটা নেই।</div>`;
}

async function loadAdmin() {
  const cfg = await api("/api/admin/config", { headers: hAuth() });
  document.getElementById("cfgTasks").checked = !!cfg.tasks_enabled;
  document.getElementById("cfgWithdraw").checked = !!cfg.withdraw_enabled;
  document.getElementById("cfgAutoPay").checked = !!cfg.auto_pay_enabled;

  const subs = await api("/api/admin/submissions", { headers: hAuth() });
  const subBox = document.createElement("div");
  subBox.className = "stack";
  subBox.id = "adminSubList";
  const oldSub = document.getElementById("adminSubList");
  if (oldSub) oldSub.remove();

  subs.forEach((s) => {
    const d = document.createElement("div");
    d.className = "item-card";
    d.innerHTML = `
      <div><strong>${s.category}</strong> • ${s.task_code} • User ${s.user_id}</div>
      <div class="muted">${s.field1 || ""}</div>
      <div class="row-gap">
        <button class="mini-btn ok">Approve</button>
        <button class="mini-btn no">Reject</button>
      </div>
    `;
    const [a, r] = d.querySelectorAll("button");
    a.onclick = async () => { await api(`/api/admin/submissions/${s.id}/approve`, { method: "POST", headers: hAuth() }); loadAdmin(); loadMe(); };
    r.onclick = async () => { await api(`/api/admin/submissions/${s.id}/reject`, { method: "POST", headers: hAuth() }); loadAdmin(); loadMe(); };
    subBox.appendChild(d);
  });
  document.getElementById("tab-admin").appendChild(subBox);

  const wds = await api("/api/admin/withdraws?status=pending", { headers: hAuth() });
  const wdBox = document.getElementById("adminWdList");
  wdBox.innerHTML = "";
  wds.forEach((w) => {
    const d = document.createElement("div");
    d.className = "item-card";
    d.innerHTML = `
      <div>#${w.id} • ${w.method} • ${w.amount_bdt} BDT • User ${w.user_id}</div>
      <div class="muted">${w.receiver}</div>
      <div class="row-gap">
        <button class="mini-btn ok">Manual OK</button>
        <button class="mini-btn no">Reject</button>
      </div>
    `;
    const [ok, no] = d.querySelectorAll("button");
    ok.onclick = async () => { await api(`/api/admin/withdraws/${w.id}/approve_manual`, { method: "POST", headers: hAuth() }); loadAdmin(); loadMe(); };
    no.onclick = async () => { await api(`/api/admin/withdraws/${w.id}/reject`, { method: "POST", headers: hAuth() }); loadAdmin(); loadMe(); };
    wdBox.appendChild(d);
  });
}

document.querySelectorAll(".tab-btn").forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
document.getElementById("closeWorkBtn").onclick = () => document.getElementById("workFlowCard").classList.add("hidden");

document.getElementById("genTotpBtn").onclick = () => {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const box = document.getElementById("totpBox");
  box.textContent = `🔐 2FA Code: ${code} (30s)`;
  box.classList.remove("hidden");
};

document.getElementById("finishWorkBtn").onclick = async () => {
  if (!activeTask) return banner("আগে একটি টাস্ক সিলেক্ট করুন।");
  const f1 = document.getElementById("workInput1").value.trim();
  const f2 = document.getElementById("workInput2").value.trim();
  const res = await api("/api/work/submit", {
    method: "POST",
    headers: hJson(),
    body: JSON.stringify({ category: activeTask.category, field1: f1, field2: f2 }),
  });
  document.getElementById("workInput1").value = "";
  document.getElementById("workInput2").value = "";
  document.getElementById("workFlowCard").classList.add("hidden");
  banner(`✅ জমা হয়েছে! Code: ${res.task_code}`, true);
  await loadMe();
  await loadTasks();
};

document.getElementById("submitProofBtn").onclick = async () => {
  const file = document.getElementById("submitFile").files[0];
  if (!file) return banner("Excel/Proof ফাইল সিলেক্ট করুন।");
  const fd = new FormData();
  fd.append("category", document.getElementById("submitCat").value);
  fd.append("task_id", document.getElementById("submitTaskId").value || "FILE_SUB");
  fd.append("proof_file", file);
  await api("/api/submissions", { method: "POST", headers: hAuth(), body: fd });
  document.getElementById("submitFile").value = "";
  banner("✅ ফাইল সাবমিট হয়েছে!", true);
  await loadMe();
};

document.getElementById("wdSubmitBtn").onclick = async () => {
  const method = document.getElementById("wdMethod").value;
  const receiver = document.getElementById("wdNumber").value.trim();
  const amount_bdt = parseFloat(document.getElementById("wdAmount").value);
  if (!receiver || !amount_bdt) return banner("সঠিক তথ্য ও পরিমাণ দিন।");
  await api("/api/withdraws", { method: "POST", headers: hJson(), body: JSON.stringify({ method, receiver, amount_bdt }) });
  banner("✅ Withdraw রিকোয়েস্ট জমা হয়েছে!", true);
  await loadMe();
};

document.getElementById("copyRefBtn").onclick = async () => {
  await navigator.clipboard?.writeText(document.getElementById("refLinkBox").textContent).catch(() => {});
  banner("📋 রেফার লিংক কপি হয়েছে!", true);
};

document.getElementById("saveCfgBtn").onclick = async () => {
  const cur = await api("/api/admin/config", { headers: hAuth() });
  await api("/api/admin/config", {
    method: "POST",
    headers: hJson(),
    body: JSON.stringify({
      ...cur,
      tasks_enabled: document.getElementById("cfgTasks").checked,
      withdraw_enabled: document.getElementById("cfgWithdraw").checked,
      auto_pay_enabled: document.getElementById("cfgAutoPay").checked,
    }),
  });
  banner("✅ Config সেভ হয়েছে!", true);
};

(async () => {
  try {
    await loadMe();
    await loadTasks();
    await loadMySubs();
  } catch (e) {
    banner(`Error: ${e.message}`);
  }
})();
