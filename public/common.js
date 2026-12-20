// Shared helpers for the host and group pages.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => (n < 0 ? "−" : "") + "₹" + Math.abs(Math.round(Number(n) || 0)).toLocaleString("en-IN");
const dot = (isVeg) => `<i class="dot ${isVeg ? "veg" : "nonveg"}" title="${isVeg ? "Veg" : "Non-veg"}"></i>`;
const OCC = { Birthday: "🎂", Placement: "💼", Results: "📜", Achievement: "🏆", "Just because": "✨" };
const fmtTime = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

async function api(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["x-token"] = token;
  const r = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Something went wrong (${r.status})`), { status: r.status });
  return j;
}

let toastTimer;
function toast(msg, kind = "ok") {
  const t = $("toast");
  t.innerHTML = `<div class="pop flex items-center gap-2 px-4 py-3 rounded-2xl shadow-lift text-sm font-semibold ${kind === "ok" ? "bg-ink text-white" : "bg-nonveg text-white"}">${kind === "ok" ? "✓" : "!"} ${esc(msg)}</div>`;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 2600);
}

// Who am I in a group? Each browser tab can be a different person (sessionStorage),
// and the host's identity is also remembered across tabs (localStorage).
const ident = {
  get: (id) => JSON.parse(sessionStorage.getItem(`grp:${id}`) || "null"),
  set: (id, v) => sessionStorage.setItem(`grp:${id}`, JSON.stringify(v)),
  host: (id) => JSON.parse(localStorage.getItem(`host:${id}`) || "null"),
  setHost: (id, v) => localStorage.setItem(`host:${id}`, JSON.stringify(v)),
  myGroups: () => JSON.parse(localStorage.getItem("my-groups") || "[]"),
  addGroup: (g) => localStorage.setItem("my-groups", JSON.stringify([g, ...ident.myGroups().filter((x) => x.id !== g.id)].slice(0, 5))),
};
