// The group page. Everyone with the link picks from the real Swiggy menu; the host puts it all in one Swiggy cart.
// Real: menus, prices, cart and bill (Swiggy MCP). Demo only, and labelled as such: payment status and Squad Credits.
const GID = location.pathname.split("/").pop();
const G = {
  me: ident.get(GID), group: null, menu: null, lines: [], dirty: false, saving: false, saveTimer: null,
  q: "", vegOnly: false, options: new Map(), busy: null, view: location.hash === "#checkout" ? "checkout" : "menu", skew: 0,
};
const PALETTE = ["#FC8019", "#0F8A65", "#3B44B5", "#C2185B", "#00838F", "#6D4C41", "#7B1FA2", "#EF6C00"];
const colorFor = (id) => PALETTE[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETTE.length];
const avatar = (m, size = 32) => `<div class="avatar text-white" style="background:${colorFor(m.id)};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${esc((m.name || "?")[0].toUpperCase())}</div>`;

const isHost = () => !!G.group?.isHost;
const meM = () => G.group?.members.find((m) => m.id === G.me?.memberId) || null;
const hostM = () => G.group?.members.find((m) => m.isHost);
const hostName = () => hostM()?.name || "The host";
const canPick = () => !!G.me && (!G.group.locked || isHost());
const capFor = () => (G.group?.style === "cap" && !isHost() ? G.group.cap : null);
const linesTotal = (ls) => ls.reduce((s, l) => s + l.price * l.qty, 0);
const keyOf = (l) => `${l.id}|${(l.choices || []).map((c) => `${c.groupId}:${c.id}`).sort().join(",")}`;
const isSplit = () => G.group?.mode === "split";

// ---------- load & live updates ----------
async function load() {
  try {
    G.group = await api(`/api/groups/${GID}`, { token: G.me?.token });
    G.skew = G.group.now - Date.now();
  } catch (e) {
    $("head").innerHTML = `<div class="card p-10 text-center"><div class="text-3xl">⌛</div><div class="font-bold text-lg mt-2">${esc(e.message)}</div><a class="btn-primary inline-block mt-5" href="/">Start a new group order</a></div>`;
    return;
  }
  if (G.me && !meM()) { G.me = null; sessionStorage.removeItem(`grp:${GID}`); }
  syncLines();
  renderAll();
  if (!G.me) openJoin();
  if (new URLSearchParams(location.search).get("new")) { history.replaceState(null, "", location.pathname); setTimeout(() => { confetti(); shareSheet(); }, 300); }
  try { G.menu = await api(`/api/groups/${GID}/menu`); } catch (e) { G.menuError = e.message; }
  renderView();
  setInterval(poll, 2500);
  setInterval(tickCountdown, 1000);
}

function syncLines() {
  if (G.dirty || G.saving) return;
  G.lines = (meM()?.lines || []).map((l) => ({ ...l }));
}

async function poll() {
  if (G.dirty || G.saving || G.busy || document.hidden) return;
  try {
    const g = await api(`/api/groups/${GID}`, { token: G.me?.token });
    const { now, ...rest } = g; const { now: _n, ...old } = G.group;
    if (JSON.stringify(rest) === JSON.stringify(old)) return;
    const before = G.group;
    G.group = g;
    if (G.me && !meM()) { toast("The host removed you from this group", "err"); G.me = null; sessionStorage.removeItem(`grp:${GID}`); }
    syncLines();
    notify(before, g);
    renderAll(true);
  } catch { /* keep the last good state */ }
}

function notify(a, b) {
  const was = new Set(a.members.map((m) => m.id));
  for (const m of b.members) if (!was.has(m.id) && m.id !== G.me?.memberId) toast(`${m.name} joined the group`);
  for (const m of b.members) {
    const o = a.members.find((x) => x.id === m.id);
    if (!o || m.id === G.me?.memberId) continue;
    if (!o.done && m.done) toast(`${m.name} finished choosing`);
    if (o.paid !== m.paid && m.paid && !m.isHost) toast(`${m.name} marked their share as paid (demo)`);
  }
  if ((a.mode !== b.mode || a.cap !== b.cap) && !isHost()) toast(b.mode === "treat" ? `${hostName()} is treating everyone now 🎉` : b.mode === "chipin" ? `${hostName()} covers up to ${inr(b.cap)} of your share 🤝` : "This order is now split by what each person orders");
  if (b.pickup?.collectorId && b.pickup.collectorId !== a.pickup?.collectorId) {
    const c = b.members.find((m) => m.id === b.pickup.collectorId);
    if (c) toast(c.id === G.me?.memberId ? "You're collecting the order at the gate 🛵" : `${c.name} will collect the order 🛵`);
  }
  if (!a.cart && b.cart && !isHost()) toast("The Swiggy cart is ready. See the bill in Review & pay");
  if (!a.locked && b.locked && !isHost()) toast("Ordering has closed");
  if (!a.completed && b.completed) { toast("Squad Credits earned! 🎉"); confetti(); }
}

function renderAll(keepScroll) {
  renderHead();
  renderTabs();
  renderView(keepScroll);
}

// ---------- header ----------
function countdownText() {
  const g = G.group;
  if (!g.closesAt) return null;
  const ms = Date.parse(g.closesAt) - (Date.now() + G.skew);
  if (g.locked && ms <= 0) return { text: "Ordering closed", urgent: false, closed: true };
  if (ms <= 0) return { text: "Closing now…", urgent: true };
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return { text: `Closes in ${h ? `${h}h ${m}m` : m ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`}`, urgent: ms < 10 * 60000 };
}
function tickCountdown() {
  const c = G.group && countdownText();
  document.querySelectorAll("[data-countdown]").forEach((el) => { if (c) { el.textContent = c.text; el.classList.toggle("urgent", !!c.urgent); } });
  if (c && c.text === "Closing now…" && !G.group.locked) poll();
}
function modeBadge(g) {
  if (g.mode === "treat") return `<span class="badge badge-overall">🎉 Treat · ${esc(hostName())} pays</span>`;
  if (g.mode === "chipin") return `<span class="badge badge-chip">🤝 Chip-in · ${esc(hostName())} covers ${inr(g.cap)} each</span>`;
  return `<span class="badge badge-value">🧾 Split · everyone pays their share</span>`;
}
function renderHead() {
  const g = G.group, r = g.restaurant, c = countdownText();
  $("who").textContent = G.me ? `You're ${meM()?.name}${isHost() ? " (host)" : ""}` : g.name;
  $("btn-share").classList.toggle("hidden", !G.me);
  document.title = `${g.name} · Swiggy Treats`;
  $("head").innerHTML = `
    <div class="card overflow-hidden">
      <div class="flex flex-col md:flex-row">
        <div class="md:w-60 h-36 md:h-auto bg-brand-50 shrink-0 relative">${r.imageUrl ? `<img src="${esc(r.imageUrl)}" alt="" class="w-full h-full object-cover" onerror="this.remove()">` : ""}</div>
        <div class="p-5 md:p-6 flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            ${modeBadge(g)}
            ${g.cap && g.mode === "treat" ? `<span class="tag">Up to ${inr(g.cap)} each</span>` : ""}
            ${c ? `<span class="countdown ${c.urgent ? "urgent" : ""}" data-countdown>${esc(c.text)}</span>` : ""}
            ${g.locked && !c?.closed ? `<span class="tag !bg-ink !text-white">Ordering closed</span>` : ""}
          </div>
          <h1 class="text-2xl md:text-[32px] leading-tight font-extrabold tracking-tight mt-2">${esc(g.name)}</h1>
          <div class="text-[15px] mt-1"><span class="font-bold">${esc(r.name)}</span> <span class="text-muted">· ${[r.rating ? `<span class="font-bold text-veg">★ ${esc(r.rating)}</span>` : "", esc((r.eta || "").toLowerCase()), esc((r.cuisines || []).slice(0, 2).join(", "))].filter(Boolean).join(" · ")}</span></div>
          <div class="text-sm text-muted mt-1">Hosted by ${esc(hostName())}${g.addressLine ? ` · Delivering to ${esc(g.addressLine.split(",").slice(0, 2).join(","))}` : ""}</div>
        </div>
      </div>
    </div>`;
}
function renderTabs() {
  const g = G.group;
  const billReady = !!g.cart;
  $("tabs").innerHTML = `<div class="seg">
    <button class="${G.view === "menu" ? "on" : ""}" onclick="setView('menu')">Menu & group</button>
    <button class="${G.view === "checkout" ? "on" : ""}" onclick="setView('checkout')">Review & pay ${billReady ? `<span class="dotlive"></span>` : ""}</button>
  </div>`;
}
function setView(v) {
  G.view = v;
  history.replaceState(null, "", v === "checkout" ? "#checkout" : location.pathname);
  renderTabs(); renderView();
  window.scrollTo({ top: $("tabs").offsetTop - 80, behavior: "smooth" });
}
window.setView = setView;

function renderView(keepScroll) {
  const y = window.scrollY;
  if (G.view === "checkout") renderCheckout(); else renderMenuView();
  if (keepScroll) window.scrollTo(0, y);
  renderMobileBar();
}

// ---------- menu view ----------
function renderMenuView() {
  const v = $("view");
  if (!$("menu-col")) v.innerHTML = `<div class="grid lg:grid-cols-[1fr_380px] gap-6 items-start"><section id="menu-col" class="card p-5 md:p-6 min-w-0"></section><aside id="side" class="space-y-5 lg:sticky lg:top-24"></aside></div>`;
  renderMenu();
  renderSide();
}

function renderMenu() {
  const col = $("menu-col");
  if (!G.menu) {
    col.innerHTML = G.menuError ? `<div class="py-10 text-center"><div class="font-bold">Couldn't load the menu</div><p class="text-sm text-muted mt-1">${esc(G.menuError)}</p><button class="btn-primary mt-4" onclick="location.reload()">Try again</button></div>`
      : `<div class="space-y-4">${Array.from({ length: 4 }, () => `<div class="flex gap-4"><div class="flex-1 space-y-2"><div class="skeleton h-4 w-1/2"></div><div class="skeleton h-3 w-1/4"></div><div class="skeleton h-3 w-3/4"></div></div><div class="skeleton w-[132px] h-[112px]"></div></div>`).join("")}</div>`;
    return;
  }
  const q = G.q.toLowerCase();
  let cats = G.menu.categories
    .map((c) => ({ ...c, items: c.items.filter((i) => (!G.vegOnly || i.isVeg) && (!q || i.name.toLowerCase().includes(q) || (i.description || "").toLowerCase().includes(q))) }))
    .filter((c) => c.items.length);
  if (q) { const seen = new Set(); cats = cats.map((c) => ({ ...c, items: c.items.filter((i) => !seen.has(i.id) && seen.add(i.id)) })).filter((c) => c.items.length); }
  const cap = capFor();
  const left = cap != null ? cap - linesTotal(G.lines) : Infinity;
  const hadFocus = document.activeElement?.id === "menu-q";
  const caret = hadFocus ? document.activeElement.selectionStart : null;
  col.innerHTML = `
    <div class="flex flex-wrap items-center gap-3">
      <div class="font-extrabold text-lg">Menu</div>
      ${cap != null ? `<span class="tag ${left <= 0 ? "!bg-[#FDECEE] !text-[#B4232F]" : "tag-real"}">${inr(Math.max(0, left))} left of your ${inr(cap)}</span>` : ""}
      ${G.group.locked && !isHost() ? `<span class="tag !bg-ink !text-white">Ordering closed</span>` : ""}
      <label class="ml-auto flex items-center gap-2 text-sm font-semibold cursor-pointer select-none"><span class="toggle ${G.vegOnly ? "on" : ""}"><input type="checkbox" id="veg-only" ${G.vegOnly ? "checked" : ""} class="sr-only"><i></i></span>${dot(true)} Veg only</label>
    </div>
    <div class="relative mt-4"><input id="menu-q" class="input !py-3 !pl-10" placeholder="Search for dishes" value="${esc(G.q)}"><svg class="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></div>
    ${!q && G.me ? groupPicks() : ""}
    <div class="flex gap-2 overflow-x-auto mt-3 pb-1 no-scrollbar" id="cat-nav">${cats.map((c, i) => `<button class="cat-chip" data-cat="${i}">${esc(c.title)} <span class="text-muted">${c.items.length}</span></button>`).join("")}</div>
    <div id="menu-body">${cats.length ? cats.map((c, ci) => `<div id="cat-${ci}" class="pt-6 scroll-mt-24"><div class="font-extrabold text-[17px]">${esc(c.title)} <span class="text-muted font-semibold">(${c.items.length})</span></div>${c.items.map((it) => itemRow(it, left)).join("")}</div>`).join("")
      : `<div class="py-12 text-center text-muted">No dishes match${G.q ? ` “${esc(G.q)}”` : ""}${G.vegOnly ? " in veg" : ""}.</div>`}</div>`;
  if (hadFocus) { const el = $("menu-q"); el.focus(); el.setSelectionRange(caret, caret); }
  $("menu-q").addEventListener("input", (e) => { G.q = e.target.value; renderMenu(); });
  $("veg-only").addEventListener("change", (e) => { G.vegOnly = e.target.checked; renderMenu(); });
  $("cat-nav").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (b) $(`cat-${b.dataset.cat}`).scrollIntoView({ behavior: "smooth" }); });
}

// Dishes friends in this group already picked, so deciding is easier. One tap adds the exact same dish and size.
function groupPicks() {
  const picks = new Map();
  for (const m of G.group.members) {
    if (m.id === G.me?.memberId) continue;
    for (const l of m.lines) {
      const k = keyOf(l);
      const p = picks.get(k) || { line: l, who: [] };
      if (!p.who.includes(m)) p.who.push(m);
      picks.set(k, p);
    }
  }
  const list = [...picks.values()].filter((p) => !G.vegOnly || p.line.isVeg).sort((a, b) => b.who.length - a.who.length).slice(0, 8);
  G.picks = list.map((p) => p.line);
  if (!list.length || !canPick()) return "";
  return `<div class="mt-4"><div class="text-xs font-bold text-muted uppercase tracking-wider">Picked by your group</div>
    <div class="flex gap-3 overflow-x-auto mt-2 pb-1 no-scrollbar">${list.map((p, i) => `
      <div class="pick">
        ${p.line.imageUrl ? `<img src="${esc(p.line.imageUrl)}" alt="" loading="lazy" onerror="this.remove()">` : `<div class="ph"></div>`}
        <div class="p-2.5"><div class="flex items-center gap-1.5">${dot(p.line.isVeg)}<span class="text-[13px] font-bold truncate">${esc(p.line.name)}</span></div>
          ${p.line.label ? `<div class="text-[11px] text-muted truncate">${esc(p.line.label)}</div>` : ""}
          <div class="flex items-center gap-1.5 mt-1.5"><div class="flex -space-x-1.5">${p.who.slice(0, 3).map((m) => avatar(m, 18)).join("")}</div><span class="text-[11px] text-muted truncate">${esc(p.who.map((m) => m.name).join(", "))}</span></div>
          <div class="flex items-center justify-between mt-2"><span class="text-sm font-bold">${inr(p.line.price)}</span><button class="same-btn" data-same="${i}">+ Same</button></div></div>
      </div>`).join("")}</div></div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-same]");
  if (!b || !G.picks) return;
  const l = G.picks[Number(b.dataset.same)];
  if (!l) return;
  if (!G.me) return openJoin();
  putLine({ id: l.id, name: l.name, isVeg: l.isVeg, imageUrl: l.imageUrl, choices: (l.choices || []).map((c) => ({ ...c })), label: l.label || "", price: l.price, qty: 1 });
});

function itemRow(it, left) {
  const qty = G.lines.filter((l) => l.id === it.id).reduce((s, l) => s + l.qty, 0);
  const pick = canPick() || !G.me;
  const tooPricey = left !== Infinity && it.price > left;
  // who else in the group picked this dish
  const others = G.group.members.filter((m) => m.id !== G.me?.memberId && m.lines.some((l) => l.id === it.id));
  let ctrl = "";
  if (!it.inStock) ctrl = `<button class="add-btn" disabled>SOLD OUT</button>`;
  else if (pick && qty) ctrl = `<div class="add-step"><button data-dec="${esc(it.id)}" aria-label="Remove one">−</button><span>${qty}</span><button data-inc="${esc(it.id)}" aria-label="Add one" ${tooPricey ? "disabled" : ""}>+</button></div>`;
  else if (pick) ctrl = `<button class="add-btn" data-add="${esc(it.id)}" ${tooPricey ? `disabled title="Over your limit"` : ""}>ADD</button>`;
  return `<div class="menu-item">
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-2">${dot(it.isVeg)}${it.isBestseller ? `<span class="text-[11px] font-bold text-[#C25A06]">★ Bestseller</span>` : ""}</div>
      <div class="font-bold text-[16px] mt-1">${esc(it.name)}</div>
      <div class="font-semibold mt-0.5">${inr(it.price)}${it.hasVariants ? `<span class="text-xs text-muted font-medium"> · more sizes</span>` : ""}</div>
      ${it.rating ? `<div class="text-xs font-bold text-veg mt-1">★ ${esc(it.rating)}</div>` : ""}
      ${it.description ? `<div class="text-sm text-muted mt-1.5 line-clamp-2">${esc(it.description)}</div>` : ""}
      ${others.length ? `<div class="flex items-center gap-1.5 mt-2"><div class="flex -space-x-1.5">${others.slice(0, 4).map((m) => avatar(m, 20)).join("")}</div><span class="text-xs text-muted">${esc(others.map((m) => m.name).slice(0, 2).join(", "))}${others.length > 2 ? ` +${others.length - 2}` : ""} picked this</span></div>` : ""}
      ${tooPricey && pick && it.inStock && G.me ? `<div class="text-xs text-[#B5560A] font-semibold mt-1">Over your ${inr(capFor())} limit</div>` : ""}
    </div>
    <div class="menu-img ${ctrl ? "mb-3" : ""}">${it.imageUrl ? `<img src="${esc(it.imageUrl)}" alt="" loading="lazy" onerror="this.outerHTML='<div class=ph></div>'">` : `<div class="ph"></div>`}${ctrl}
      ${it.hasVariants && pick && it.inStock ? `<div class="text-[10px] text-muted text-center mt-4">Customisable</div>` : ""}</div>
  </div>`;
}

document.addEventListener("click", (e) => {
  const add = e.target.closest("[data-add]"), inc = e.target.closest("[data-inc]"), dec = e.target.closest("[data-dec]");
  if (add) addItem(add.dataset.add); else if (inc) incItem(inc.dataset.inc); else if (dec) decItem(dec.dataset.dec);
});
const findItem = (id) => { for (const c of G.menu.categories) for (const i of c.items) if (i.id === id) return i; return null; };

function addItem(id) {
  if (!G.me) return openJoin();
  const it = findItem(id);
  if (!it) return;
  if (!it.hasVariants) return putLine({ id: it.id, name: it.name, isVeg: it.isVeg, imageUrl: it.imageUrl, choices: [], label: "", price: it.price, qty: 1 });
  openOptions(it);
}
function incItem(id) { const last = [...G.lines].reverse().find((l) => l.id === id); if (!last) return addItem(id); changeQty(keyOf(last), 1); }
function decItem(id) { const last = [...G.lines].reverse().find((l) => l.id === id); if (last) changeQty(keyOf(last), -1); }
function putLine(line) {
  const cap = capFor();
  if (cap != null && linesTotal(G.lines) + line.price > cap) return toast(`That would go over your ${inr(cap)} limit`, "err");
  const cur = G.lines.find((l) => keyOf(l) === keyOf(line));
  if (cur) cur.qty += line.qty; else G.lines.push({ ...line });
  queueSave();
}
function changeQty(k, d) {
  const cur = G.lines.find((l) => keyOf(l) === k);
  if (!cur) return;
  if (d > 0 && capFor() != null && linesTotal(G.lines) + cur.price > capFor()) return toast(`That would go over your ${inr(capFor())} limit`, "err");
  if (d > 0 && cur.qty >= 20) return toast("That's the most of one dish per person", "err");
  cur.qty += d;
  if (cur.qty <= 0) G.lines = G.lines.filter((l) => l !== cur);
  queueSave();
}
function removeMine(k) { G.lines = G.lines.filter((l) => keyOf(l) !== k); queueSave(); }
function shareDish(encodedKey) {
  if (G.group.mode !== "split") return;
  const key = decodeURIComponent(encodedKey);
  const line = G.lines.find((l) => keyOf(l) === key);
  if (!line) return;
  const others = G.group.members.filter((m) => m.rsvp !== "out" && m.id !== G.me.memberId);
  if (!others.length) return toast("Invite someone to the group before sharing a dish", "err");
  const selected = new Set(line.sharedWith || [G.me.memberId]);
  sheet(`<div class="flex items-start gap-3"><div class="flex-1"><div class="font-extrabold text-xl">Share this dish</div><p class="text-sm text-muted mt-1">Choose who is sharing the full item. Make sure they agree before saving. The bill divides its price equally.</p></div><button class="btn-ghost" onclick="closeSheet()" aria-label="Close">✕</button></div>
    <div class="mt-4 rounded-xl bg-[#F7F7F9] p-3"><div class="font-semibold">${esc(line.name)}${line.label ? ` · ${esc(line.label)}` : ""}</div><div class="text-sm text-muted">${line.qty} × ${inr(line.price)} · ${inr(line.qty * line.price)} total</div></div>
    <div class="mt-3 space-y-1"><label class="flex items-center gap-3 rounded-xl px-3 py-2.5 bg-brand-50"><input type="checkbox" checked disabled><span class="text-sm font-semibold">${esc(meM()?.name || "You")} <span class="text-muted font-normal">(adding this dish)</span></span></label>
    ${others.map((m) => `<label class="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-[#F7F7F9]"><input type="checkbox" data-share-member value="${esc(m.id)}" ${selected.has(m.id) ? "checked" : ""}><span class="text-sm font-semibold">${esc(m.name)}</span></label>`).join("")}</div>
    <div class="grid grid-cols-2 gap-2 mt-4"><button class="btn-secondary" onclick="closeSheet()">Cancel</button><button class="btn-primary" onclick="saveDishShare('${encodeURIComponent(key)}')">Save sharing</button></div>`);
}
function saveDishShare(encodedKey) {
  const key = decodeURIComponent(encodedKey);
  const line = G.lines.find((l) => keyOf(l) === key);
  if (!line) return closeSheet();
  const selected = [...document.querySelectorAll("[data-share-member]:checked")].map((el) => el.value);
  line.sharedWith = [...new Set([G.me.memberId, ...selected])];
  closeSheet();
  queueSave();
  toast(line.sharedWith.length > 1 ? `Split across ${line.sharedWith.length} people` : "Dish assigned to you");
}
window.shareDish = shareDish; window.saveDishShare = saveDishShare;
window.changeQty = changeQty; window.removeMine = removeMine;

function queueSave() {
  G.dirty = true;
  renderView(true);
  clearTimeout(G.saveTimer);
  G.saveTimer = setTimeout(save, 350);
}
async function save() {
  G.dirty = false; G.saving = true;
  const lines = G.lines.map((l) => ({ id: l.id, qty: l.qty, choices: (l.choices || []).map((c) => ({ groupId: c.groupId, id: c.id })), sharedWith: l.sharedWith || [G.me.memberId] }));
  try {
    G.group = await api(`/api/groups/${GID}/members/${G.me.memberId}/lines`, { method: "PUT", body: { lines }, token: G.me.token });
  } catch (e) {
    toast(e.message, "err");
    G.group = await api(`/api/groups/${GID}`, { token: G.me?.token }).catch(() => G.group);
  }
  G.saving = false;
  if (!G.dirty) syncLines();
  renderAll(true);
}

// ---------- options sheet (sizes etc., from Swiggy) ----------
async function openOptions(it) {
  sheet(`<div class="flex items-start gap-3"><div class="flex-1"><div class="flex items-center gap-2">${dot(it.isVeg)}<span class="text-xs text-muted">Customise</span></div><div class="font-extrabold text-lg mt-1">${esc(it.name)}</div></div><button class="btn-ghost" onclick="closeSheet()" aria-label="Close">✕</button></div>
    <div id="opt-body" class="mt-3 space-y-2"><div class="skeleton h-10"></div><div class="skeleton h-10"></div></div>`);
  let opts = G.options.get(it.id);
  try { if (!opts) { opts = await api(`/api/groups/${GID}/options/${it.id}`); G.options.set(it.id, opts); } }
  catch (e) { $("opt-body").innerHTML = `<p class="text-sm text-nonveg">${esc(e.message)}</p>`; return; }
  const cap = capFor();
  const left = cap != null ? cap - linesTotal(G.lines) : Infinity;
  const choicePrice = (c) => (opts.priceModel === "combination" ? c.price : it.price + c.price);
  const priceOf = (sel) => opts.groups.reduce((p, g) => { const c = g.choices.find((x) => x.id === sel[g.groupId]); return opts.priceModel === "combination" ? c?.price || p : p + (c?.price || 0); }, it.price);
  const sel = {};
  for (const g of opts.groups) { const fits = g.choices.filter((c) => choicePrice(c) <= left); sel[g.groupId] = (fits.find((c) => c.isDefault) || fits[0] || g.choices.find((c) => c.isDefault) || g.choices[0]).id; }
  const paint = () => {
    const price = priceOf(sel);
    $("opt-body").innerHTML = opts.groups.map((g) => `<div class="text-sm font-bold mt-2">${esc(g.name)}</div>${g.choices.map((c) => {
      const p = opts.priceModel === "combination" ? inr(c.price) : c.price ? `+${inr(c.price)}` : "";
      return `<label class="opt"><input type="radio" name="g${esc(g.groupId)}" value="${esc(c.id)}" ${sel[g.groupId] === c.id ? "checked" : ""}><span class="flex-1 font-semibold">${esc(c.name)}</span><span class="text-sm">${p}</span></label>`;
    }).join("")}`).join("") + `
      ${price > left ? `<div class="text-sm font-semibold text-[#B5560A] mt-3">This is over your ${inr(cap)} limit (${inr(left)} left).</div>` : ""}
      <button id="opt-add" class="btn-primary w-full mt-5" ${price > left ? "disabled" : ""}>Add item · ${inr(price)}</button>`;
    $("opt-body").querySelectorAll("input[type=radio]").forEach((r) => r.addEventListener("change", () => { sel[r.name.slice(1)] = r.value; paint(); }));
    $("opt-add").addEventListener("click", () => {
      const choices = opts.groups.map((g) => { const c = g.choices.find((x) => x.id === sel[g.groupId]); return { groupId: g.groupId, id: c.id, name: c.name }; });
      putLine({ id: it.id, name: it.name, isVeg: it.isVeg, imageUrl: it.imageUrl, choices, label: choices.map((c) => c.name).join(", "), price: priceOf(sel), qty: 1 });
      closeSheet();
    });
  };
  paint();
}

function sheet(html) { $("sheet").innerHTML = `<div class="sheet-bg" onclick="if(event.target===this)closeSheet()"><div class="sheet">${html}</div></div>`; }
function closeSheet() { $("sheet").innerHTML = ""; }
window.closeSheet = closeSheet;

// ---------- guest onboarding ----------
function openJoin() {
  const g = G.group, r = g.restaurant, hostIdent = ident.host(GID), c = countdownText();
  const how = g.mode === "treat"
    ? `${esc(hostName())} is paying for everyone.${g.cap ? ` Pick anything up to <b>${inr(g.cap)}</b>.` : " Pick what you'd like."}`
    : g.mode === "chipin"
      ? `${esc(hostName())} covers the first <b>${inr(g.cap)}</b> of your share. Order more if you like: you only pay the extra.`
      : "Pick your own food. You'll pay your share: your food plus a fair part of delivery and taxes.";
  sheet(`
    <div class="rounded-2xl overflow-hidden bg-brand-50 h-28 relative -mx-1">${r.imageUrl ? `<img src="${esc(r.imageUrl)}" class="w-full h-full object-cover" alt="" onerror="this.remove()">` : ""}
      <div class="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent"></div>
      <div class="absolute bottom-3 left-4 right-4 text-white"><div class="text-xs font-semibold opacity-90">${esc(hostName())} invited you</div><div class="font-extrabold text-xl leading-tight">${esc(g.name)}</div></div></div>
    <div class="flex flex-wrap items-center gap-2 mt-3">${modeBadge(g)}${c ? `<span class="countdown ${c.urgent ? "urgent" : ""}" data-countdown>${esc(c.text)}</span>` : ""}</div>
    <div class="text-sm mt-2"><b>${esc(r.name)}</b> <span class="text-muted">· ${esc((r.eta || "").toLowerCase())}${r.rating ? ` · ★ ${esc(r.rating)}` : ""}</span></div>
    <p class="text-sm text-muted mt-1">${how}</p>
    ${g.locked ? `<p class="text-sm text-nonveg font-semibold mt-4">Ordering for this group has closed.</p>` : `
    <input id="join-name" class="input mt-4" maxlength="30" placeholder="Your name" autocomplete="given-name">
    <div class="flex gap-2 mt-3">
      <button class="chip flex-1 on" data-diet="non-veg"><span class="inline-flex items-center gap-2">${dot(false)}Non-veg</span></button>
      <button class="chip flex-1" data-diet="veg"><span class="inline-flex items-center gap-2">${dot(true)}Veg</span></button>
    </div>
    <label class="flex items-start gap-3 mt-3 rounded-2xl border border-dashed border-brand/60 bg-brand-50/60 p-3 cursor-pointer">
      <input type="checkbox" id="join-new" class="mt-1 accent-[#FC8019] w-4 h-4">
      <span class="text-sm"><b>New to Swiggy?</b> Get <b>${inr(50)} bonus Squad Credits</b> on your first group order.<span class="block text-[11px] text-muted mt-0.5">Illustrative prototype reward, not an official Swiggy offer.</span></span>
    </label>
    <button id="join-go" class="btn-primary w-full mt-4">Join and pick my food</button>
    <p class="text-[11px] text-muted mt-2 text-center">Prototype: you join with just your name. No Swiggy account is created or signed in.</p>`}
    ${hostIdent ? `<button id="as-host" class="btn-ghost w-full mt-2 text-sm">Continue as ${esc(hostName())} (host)</button>` : ""}
    <button class="btn-ghost w-full mt-1 text-sm" onclick="closeSheet()">Just look at the menu</button>`);
  let diet = "non-veg";
  $("sheet").querySelectorAll("[data-diet]").forEach((b) => b.addEventListener("click", () => { diet = b.dataset.diet; $("sheet").querySelectorAll("[data-diet]").forEach((x) => x.classList.toggle("on", x === b)); }));
  $("join-name")?.focus();
  $("join-name")?.addEventListener("keydown", (e) => { if (e.key === "Enter") $("join-go").click(); });
  $("join-go")?.addEventListener("click", async () => {
    const name = $("join-name").value.trim();
    if (!name) return $("join-name").focus();
    try {
      const r = await api(`/api/groups/${GID}/join`, { method: "POST", body: { name, diet, newUser: $("join-new").checked } });
      G.me = { memberId: r.memberId, token: r.token };
      ident.set(GID, G.me);
      G.group = await api(`/api/groups/${GID}`, { token: G.me.token });
      syncLines(); closeSheet(); renderAll(true);
      toast(`You're in, ${meM().name}! Add what you'd like 🎉`);
    } catch (e) { toast(e.message, "err"); }
  });
  $("as-host")?.addEventListener("click", async () => {
    G.me = hostIdent; ident.set(GID, hostIdent);
    G.group = await api(`/api/groups/${GID}`, { token: G.me.token });
    syncLines(); closeSheet(); renderAll(true);
  });
}
window.openJoin = openJoin;

async function setStatus(body, memberId) {
  try {
    G.group = await api(`/api/groups/${GID}/members/${memberId || G.me.memberId}/status`, { method: "POST", body, token: G.me.token });
    renderAll(true);
    if (body.done) toast(`Done! ${isHost() ? "Everyone" : hostName()} can see your order`);
    if (body.paid === true) toast(memberId && memberId !== G.me.memberId ? "Marked as paid (demo)" : "Marked as paid (demo). No money was moved");
  } catch (e) { toast(e.message, "err"); }
}
window.setStatus = setStatus;

// ---------- side panel: my order + group dashboard ----------
function renderSide() {
  const parts = [];
  parts.push(G.me ? myOrderCard() : `<div class="card p-5"><div class="font-bold">Hungry?</div><p class="text-sm text-muted mt-1">Join the group to add your own food.</p><button class="btn-primary w-full mt-4" onclick="openJoin()">Join this order</button></div>`);
  parts.push(dashboardCard());
  parts.push(pickupCard());
  $("side").innerHTML = parts.join("");
}

function myOrderCard() {
  const me = meM(), cap = capFor(), total = linesTotal(G.lines);
  const rows = G.lines.length ? G.lines.map((l) => `<li class="flex items-center gap-2 py-2.5">${dot(l.isVeg)}<div class="flex-1 min-w-0"><div class="text-sm font-semibold leading-tight">${esc(l.name)}</div>${l.label ? `<div class="text-xs text-muted">${esc(l.label)}</div>` : ""}</div>
      ${canPick() ? `<div class="qty"><button onclick="changeQty('${esc(keyOf(l))}',-1)" aria-label="Remove one">−</button><span>${l.qty}</span><button onclick="changeQty('${esc(keyOf(l))}',1)" aria-label="Add one">+</button></div>` : `<span class="text-sm font-bold">× ${l.qty}</span>`}
      <div class="w-14 text-right text-sm font-semibold">${inr(l.price * l.qty)}</div>
      ${canPick() && G.group.mode === "split" ? `<button class="text-xs font-semibold ${l.sharedWith?.length > 1 ? "text-brand" : "text-muted"} px-1" onclick="shareDish('${encodeURIComponent(keyOf(l))}')">${l.sharedWith?.length > 1 ? `Shared · ${l.sharedWith.length}` : "Share"}</button>` : ""}
      ${canPick() ? `<button class="text-muted hover:text-nonveg px-0.5" onclick="removeMine('${esc(keyOf(l))}')" aria-label="Remove ${esc(l.name)}">✕</button>` : ""}</li>`).join("")
    : `<li class="py-6 text-center text-sm text-muted">Nothing yet. Tap <b class="text-[#1BA672]">ADD</b> on anything you like.</li>`;
  const done = me?.done;
  return `<div class="card p-5">
    <div class="flex items-center gap-3">${avatar(me, 30)}<div class="font-extrabold text-lg flex-1">Your order</div>${G.saving || G.dirty ? `<span class="text-xs text-muted flex items-center gap-1.5"><span class="spinner !w-3 !h-3"></span>Saving</span>` : G.lines.length ? `<span class="text-xs text-veg font-semibold">✓ Saved</span>` : ""}</div>
    <ul class="divide-y divide-line mt-2">${rows}</ul>
    <div class="flex justify-between items-center mt-1 pt-3 border-t border-line"><span class="text-sm text-muted">Your item total</span><span class="font-extrabold">${inr(total)}</span></div>
    ${cap != null ? `<div class="mt-3"><div class="flex justify-between text-xs font-semibold"><span class="text-muted">Your limit</span><span>${inr(total)} of ${inr(cap)}</span></div><div class="bar mt-1.5"><div style="width:${Math.min(100, (total / cap) * 100)}%"></div></div></div>` : ""}
    ${G.group.mode === "treat" && !isHost() && G.lines.length ? `<div class="text-xs text-veg font-semibold mt-3">🎉 ${esc(hostName())} is paying for this</div>` : ""}
    ${G.group.mode === "chipin" && !isHost() && G.lines.length ? `<div class="mt-3 rounded-xl bg-[#EEF0FB] text-[#3B44B5] text-xs p-2.5"><b>🤝 ${esc(hostName())} covers ${inr(G.group.cap)}</b> of your share. ${total > G.group.cap ? `Your food is ${inr(total - G.group.cap)} over, so you'll pay about that plus a little delivery and tax.` : "Your food fits. You may owe a few rupees of delivery and tax."} Exact amount after the Swiggy cart is updated.</div>` : ""}
    ${G.lines.length && canPick() ? `<button class="${done ? "btn-secondary" : "btn-primary"} w-full mt-4" onclick="setStatus({done:${!done}})">${done ? "✓ Done. Tap to keep editing" : "I'm done choosing"}</button>` : ""}
  </div>`;
}

function dashboardCard() {
  const g = G.group, t = g.totals, c = countdownText();
  const stat = (n, label) => `<div class="stat"><div class="text-[22px] font-extrabold leading-none">${n}</div><div class="text-[11px] text-muted mt-1">${label}</div></div>`;
  const status = (m) => m.isHost ? `<span class="tag">Host</span>` : m.done ? `<span class="tag tag-real">Done ✓</span>` : m.lines.length ? `<span class="tag tag-sim">Choosing…</span>` : `<span class="tag">Joined</span>`;
  const people = g.members.map((m) => `
    <li class="py-3 fade-in">
      <div class="flex items-center gap-3">
        ${avatar(m)}
        <div class="flex-1 min-w-0"><div class="font-semibold text-sm truncate">${esc(m.name)}${m.id === G.me?.memberId ? " <span class='text-muted font-medium'>(you)</span>" : ""}</div>
          <div class="text-xs text-muted">${m.items ? `${m.items} item${m.items === 1 ? "" : "s"}` : "No items yet"}${m.diet ? ` · ${m.diet === "veg" ? "Veg" : "Non-veg"}` : ""}${m.newUser ? ` · <span class="text-veg font-semibold">New to Swiggy</span>` : ""}${G.group.pickup?.collectorId === m.id ? " · 🛵 Collecting" : ""}</div></div>
        <div class="text-right"><div class="text-sm font-bold">${inr(m.subtotal)}</div>${status(m)}</div>
        ${isHost() && !m.isHost ? `<button class="text-muted hover:text-nonveg px-1" title="Remove ${esc(m.name)}" onclick="removeMember('${esc(m.id)}')">✕</button>` : ""}
      </div>
      ${m.lines.length && m.id !== G.me?.memberId ? `<ul class="mt-2 ml-11 space-y-1">${m.lines.map((l, i) => `<li class="flex items-center gap-2 text-xs">${dot(l.isVeg)}<span class="flex-1">${l.qty} × ${esc(l.name)}${l.label ? ` <span class="text-muted">(${esc(l.label)})</span>` : ""}${(l.sharedWith || []).length > 1 ? ` <span class="text-brand">· shared</span>` : ""}</span><span class="text-muted">${inr(l.lineTotal)}</span>${isHost() ? `<button class="text-muted hover:text-nonveg" title="Remove this item" onclick="removeLine('${esc(m.id)}',${i})">✕</button>` : ""}</li>`).join("")}</ul>` : ""}
    </li>`).join("");
  return `<div class="card p-5">
    <div class="flex items-center justify-between"><div class="font-extrabold text-lg">Group order</div>${c ? `<span class="countdown ${c.urgent ? "urgent" : ""}" data-countdown>${esc(c.text)}</span>` : `<span class="flex items-center gap-1.5 text-xs text-muted"><span class="dotlive"></span>Live</span>`}</div>
    <div class="grid grid-cols-4 gap-2 mt-3">${stat(t.joined, "joined")}${stat(t.added, "added items")}${stat(t.done, "done")}${stat(inr(t.menu), "item value")}</div>
    ${t.newUsers ? `<div class="mt-2 rounded-xl bg-[#E8F6F0] text-[#0B6B4F] text-xs font-semibold px-3 py-2">🌱 ${t.newUsers} ${t.newUsers === 1 ? "person is" : "people are"} new to Swiggy, brought in by this group</div>` : ""}
    <ul class="divide-y divide-line mt-2">${people}</ul>
    <div class="flex justify-between items-center pt-3 border-t border-line text-sm"><span class="text-muted">${t.items} item${t.items === 1 ? "" : "s"} across ${t.added} ${t.added === 1 ? "person" : "people"}</span><span class="font-extrabold">${inr(t.menu)}</span></div>
    <div class="grid ${isHost() ? "grid-cols-2" : "grid-cols-1"} gap-2 mt-4">
      ${isHost() ? `<button class="btn-secondary !py-2.5 text-sm" onclick="shareSheet()">Invite friends</button>` : ""}
      <button class="btn-primary !py-2.5 text-sm" onclick="setView('checkout')">Review & pay →</button>
    </div>
    ${isHost() ? `<button class="btn-ghost w-full mt-1 text-xs" onclick="toggleLock()">${g.locked ? "Reopen ordering" : "Close ordering now"}</button>` : ""}
  </div>`;
}

// ---------- gate pickup ----------
// Delivery partners can't enter the halls, so one person meets them at one point. Shared with the group only.
function pickupCard() {
  const g = G.group, p = g.pickup || {}, c = g.members.find((m) => m.id === p.collectorId);
  const mine = c && c.id === G.me?.memberId;
  const hostCtl = isHost() ? `
    <div class="flex gap-2 mt-3"><input id="pk-point" class="input !py-2 text-sm flex-1" maxlength="60" placeholder="e.g. LBS Hall main gate" value="${esc(p.point || "")}"><button class="btn-secondary !py-2 !px-3 text-sm" onclick="savePickupPoint()">Save</button></div>
    <select id="pk-who" class="input !py-2 text-sm mt-2" onchange="setCollector(this.value)"><option value="">Who collects? Nobody yet</option>${g.members.map((m) => `<option value="${esc(m.id)}" ${m.id === p.collectorId ? "selected" : ""}>${esc(m.name)}${m.isHost ? " (you)" : ""}</option>`).join("")}</select>` : "";
  const volunteer = G.me && !isHost() ? (mine ? `<button class="btn-ghost w-full mt-2 text-xs" onclick="setCollector('')">I can't collect any more</button>` : !c ? `<button class="btn-secondary w-full mt-3 !py-2.5 text-sm" onclick="setCollector('${esc(G.me.memberId)}')">🙋 I'll collect it</button>` : "") : "";
  return `<div class="card p-5">
    <div class="flex items-center gap-2"><span class="text-lg">🛵</span><div class="font-extrabold text-lg flex-1">Gate pickup</div></div>
    <div class="mt-2 text-sm"><div class="flex gap-2"><span class="text-muted w-20 shrink-0">Meet at</span><b>${p.point ? esc(p.point) : `<span class="text-muted font-medium">Not set yet</span>`}</b></div>
      <div class="flex gap-2 mt-1"><span class="text-muted w-20 shrink-0">Collector</span>${c ? `<b>${esc(c.name)}${mine ? " (you)" : ""}</b>` : `<span class="text-muted">Nobody yet</span>`}</div></div>
    ${hostCtl}${volunteer}
    <p class="text-[11px] text-muted mt-3">Delivery partners can't enter the halls, so one person meets them. Shared with the group only, not sent to Swiggy.</p>
  </div>`;
}
async function setPickup(body) {
  try { G.group = await api(`/api/groups/${GID}/pickup`, { method: "POST", body, token: G.me.token }); renderAll(true); return true; }
  catch (e) { toast(e.message, "err"); return false; }
}
async function savePickupPoint() { if (await setPickup({ point: $("pk-point").value })) toast("Pickup point saved"); }
function setCollector(id) { setPickup({ collectorId: id || null }); }
window.savePickupPoint = savePickupPoint; window.setCollector = setCollector;

async function removeLine(memberId, idx) {
  const m = G.group.members.find((x) => x.id === memberId);
  const lines = m.lines.filter((_, i) => i !== idx).map((l) => ({ id: l.id, qty: l.qty, choices: l.choices, sharedWith: l.sharedWith }));
  try { G.group = await api(`/api/groups/${GID}/members/${memberId}/lines`, { method: "PUT", body: { lines }, token: G.me.token }); renderAll(true); toast(`Removed from ${m.name}'s order`); }
  catch (e) { toast(e.message, "err"); }
}
async function removeMember(memberId) {
  const m = G.group.members.find((x) => x.id === memberId);
  if (!confirm(`Remove ${m.name} and their order from the group?`)) return;
  try { G.group = await api(`/api/groups/${GID}/members/${memberId}`, { method: "DELETE", token: G.me.token }); renderAll(true); toast(`${m.name} removed`); }
  catch (e) { toast(e.message, "err"); }
}
async function toggleLock() {
  try { G.group = await api(`/api/groups/${GID}/lock`, { method: "POST", body: { locked: !G.group.locked }, token: G.me.token }); renderAll(true); toast(G.group.locked ? "Ordering closed" : "Ordering reopened"); }
  catch (e) { toast(e.message, "err"); }
}
window.removeLine = removeLine; window.removeMember = removeMember; window.toggleLock = toggleLock;

// ---------- review & pay ----------
function consolidated() {
  const map = new Map();
  for (const m of G.group.members.filter((x) => x.rsvp !== "out")) for (const l of m.lines) {
    const k = keyOf(l);
    const row = map.get(k) || { ...l, qty: 0, who: [] };
    row.qty += l.qty; row.who.push({ m, qty: l.qty, sharedWith: l.sharedWith || [m.id] });
    map.set(k, row);
  }
  return [...map.values()];
}

function estimatedFoodShares(g) {
  const active = g.members.filter((m) => m.rsvp !== "out");
  const activeIds = new Set(active.map((m) => m.id));
  const food = new Map();
  for (const owner of active) for (const l of owner.lines) {
    const ids = [...new Set([...(Array.isArray(l.sharedWith) ? l.sharedWith : []), owner.id].filter((id) => activeIds.has(id)))];
    const portion = (l.price * l.qty) / Math.max(1, ids.length);
    for (const id of ids) food.set(id, (food.get(id) || 0) + portion);
  }
  const shares = new Map([...food].map(([id, amount]) => [id, Math.round(amount)]));
  const total = [...shares.values()].reduce((sum, amount) => sum + amount, 0);
  const host = active.find((m) => m.isHost && shares.has(m.id)) || active.find((m) => shares.has(m.id));
  if (host) shares.set(host.id, shares.get(host.id) + Math.round(g.totals.menu) - total);
  return shares;
}

function renderCheckout() {
  const g = G.group;
  const rows = consolidated();
  const estimates = estimatedFoodShares(g);
  const people = g.members.filter((m) => m.lines.length || g.bill?.rows.some((r) => r.memberId === m.id) || estimates.has(m.id));
  const order = `<div class="card p-5 md:p-6">
    <div class="flex items-center justify-between gap-3"><div><div class="text-xs font-bold text-muted uppercase tracking-wider">Consolidated order</div><div class="font-extrabold text-xl mt-0.5">${esc(g.restaurant.name)}</div></div>
      <div class="text-right"><div class="font-extrabold text-xl">${inr(g.totals.menu)}</div><div class="text-xs text-muted">${g.totals.items} items · menu prices</div></div></div>
    ${rows.length ? `<ul class="divide-y divide-line mt-3">${rows.map((r) => `<li class="flex items-start gap-3 py-3">
        ${r.imageUrl ? `<img src="${esc(r.imageUrl)}" class="w-12 h-12 rounded-xl object-cover shrink-0" alt="" onerror="this.remove()">` : `<div class="w-12 h-12 rounded-xl bg-[#F4F5F7] shrink-0"></div>`}
        <div class="flex-1 min-w-0"><div class="flex items-center gap-2">${dot(r.isVeg)}<span class="font-semibold">${esc(r.name)}</span></div>${r.label ? `<div class="text-xs text-muted">${esc(r.label)}</div>` : ""}
          <div class="flex flex-wrap gap-1.5 mt-1.5">${r.who.map(({ m, qty, sharedWith }) => `<span class="who" style="--c:${colorFor(m.id)}">${esc(m.name)} × ${qty}${sharedWith.length > 1 ? ` · shared with ${sharedWith.filter((id) => id !== m.id).map((id) => esc(G.group.members.find((x) => x.id === id)?.name || "member")).join(", ")}` : ""}</span>`).join("")}</div></div>
        <div class="text-right shrink-0"><div class="font-bold">× ${r.qty}</div><div class="text-sm text-muted">${inr(r.price * r.qty)}</div></div></li>`).join("")}</ul>`
      : `<div class="py-10 text-center text-sm text-muted">Nobody has added anything yet. <button class="link" onclick="setView('menu')">Open the menu</button></div>`}
    ${people.length ? `<div class="mt-4 pt-4 border-t border-line"><div class="text-xs font-bold text-muted uppercase tracking-wider">By person</div>
      <div class="grid sm:grid-cols-2 gap-2 mt-2">${people.map((m) => { const share = g.bill?.rows.find((r) => r.memberId === m.id); const sharedCount = g.members.reduce((n, owner) => n + owner.lines.filter((l) => owner.id !== m.id && (l.sharedWith || [owner.id]).includes(m.id)).length, 0); const activity = [m.items ? `${m.items} ordered` : "", sharedCount ? `${sharedCount} shared` : ""].filter(Boolean).join(" · "); const amount = share ? share.share : estimates.get(m.id); const title = share ? "Bill share" : "Estimated food share"; return `<div class="flex items-center gap-2 rounded-xl bg-[#F7F7F9] px-3 py-2">${avatar(m, 24)}<span class="text-sm font-semibold flex-1 truncate">${esc(m.name)}</span><span class="text-xs text-muted">${activity || "Shared item"}</span><span class="text-sm font-bold" title="${title}: ${inr(amount || 0)}">${inr(amount || 0)}</span></div>`; }).join("")}</div><p class="text-[11px] text-muted mt-2">${g.bill ? "Amounts show each person's final bill share, including shared dishes and allocated fees." : "Estimated from menu prices. Update the Swiggy cart for final prices, fees and discounts."}</p></div>` : ""}
  </div>`;
  // DOM order (order, bill, credits) is the phone order; on desktop the bill sits in its own right column.
  const credits = creditsCard();
  $("view").innerHTML = `<div class="grid lg:grid-cols-[1fr_420px] gap-5 items-start">
    <div class="space-y-5">${order}<div class="hidden lg:block">${credits}</div></div>
    <div class="space-y-5 lg:sticky lg:top-24">${payCard()}<div class="lg:hidden">${credits}</div></div>
  </div>`;
}

function modeSwitch() {
  const g = G.group;
  if (!isHost()) return "";
  return `<div class="seg seg-3 w-full mt-3">
    <button class="${g.mode === "treat" ? "on" : ""}" onclick="switchMode('treat')">🎉 Treat</button>
    <button class="${g.mode === "chipin" ? "on" : ""}" onclick="switchMode('chipin')">🤝 Chip-in</button>
    <button class="${g.mode === "split" ? "on" : ""}" onclick="switchMode('split')">🧾 Split</button></div>
    ${g.mode === "chipin" ? `<div class="flex items-center gap-2 mt-2 text-sm"><span class="text-muted">You cover per person: ₹</span><input id="chip-amt" type="number" min="50" step="10" value="${g.cap || ""}" class="w-24 border border-line rounded-lg px-2.5 py-1.5 font-bold"><button class="btn-secondary !py-1.5 !px-3 text-sm" onclick="switchMode('chipin', Number($('chip-amt').value))">Update</button></div>` : ""}`;
}
// A starting chip-in amount: the median friend's food, rounded down to ₹50.
function suggestChip() {
  const f = G.group.members.filter((m) => !m.isHost && m.subtotal).map((m) => m.subtotal).sort((a, b) => a - b);
  const mid = f.length ? f[Math.floor((f.length - 1) / 2)] : 200;
  return Math.max(50, Math.floor(mid / 50) * 50);
}
async function switchMode(mode, amount) {
  if (G.group.mode === mode && amount === undefined) return;
  const cap = mode === "chipin" ? amount || G.group.cap || suggestChip() : mode === "treat" && G.group.mode === "treat" ? G.group.cap : null;
  G.busy = "mode";
  try {
    G.group = await api(`/api/groups/${GID}/mode`, { method: "POST", body: { mode, cap }, token: G.me.token });
    toast(mode === "treat" ? "Treat mode: you pay the whole bill" : mode === "chipin" ? `Chip-in: you cover up to ${inr(cap)} of each friend's share` : "Split mode: everyone pays their share");
    if (mode === "treat") confetti();
  } catch (e) { toast(e.message, "err"); }
  G.busy = null; renderAll(true);
}
window.switchMode = switchMode;

function payCard() {
  const g = G.group, b = g.bill, p = g.cart?.pricing;
  const head = `<div class="flex items-center justify-between"><div class="font-extrabold text-lg">Bill & payment</div>${modeBadge(g)}</div>${modeSwitch()}`;
  const empty = !g.totals.items;
  if (!g.cart) {
    return `<div class="card p-5 md:p-6">${head}
      <div class="mt-5 rounded-2xl bg-[#F7F7F9] p-5 text-center">
        <div class="text-2xl">🛒</div>
        <div class="font-bold mt-1">${empty ? "No items yet" : isHost() ? "Ready when you are" : `Waiting for ${esc(hostName())}`}</div>
        <p class="text-sm text-muted mt-1">${empty ? "Once people add food, the host puts it all in one Swiggy cart." : isHost() ? `Put all ${g.totals.items} items into your Swiggy cart to get Swiggy's final bill, with delivery and taxes.` : "The host will update the Swiggy cart. The final bill and your share will appear here."}</p>
      </div>
      ${isHost() ? `<button class="btn-primary w-full mt-4" ${empty || G.busy ? "disabled" : ""} onclick="buildCart()">${G.busy === "cart" ? `<span class="inline-flex items-center gap-2"><span class="spinner !border-white/40 !border-t-white"></span>Updating Swiggy cart…</span>` : "Update Swiggy cart"}</button>
        <p class="text-[11px] text-muted mt-2 text-center">This fills your Swiggy cart. It does not place an order.</p>` : ""}
    </div>`;
  }
  const row = (k, v, cls = "") => `<div class="flex justify-between py-1 ${cls}"><span>${k}</span><span>${v}</span></div>`;
  const charges = `<div class="text-sm mt-4">
      ${row("Item total", inr(p.item_total))}
      ${row("Delivery fee", inr(p.delivery_charge || 0))}
      ${row("Taxes & charges", inr(p.taxes_and_charges || 0))}
      ${b.discount >= 1 ? row("Discounts", "−" + inr(b.discount), "text-veg font-semibold") : ""}
      <div class="flex justify-between pt-2 mt-1 border-t border-line font-extrabold text-lg"><span>To pay</span><span>${inr(b.toPay)}</span></div>
    </div>
    ${g.cart.missing?.length ? `<div class="mt-2 text-xs font-semibold text-nonveg">Swiggy didn't add: ${g.cart.missing.map(esc).join(", ")}</div>` : ""}
    ${Math.abs(p.item_total - g.totals.menu) >= 1 ? `<div class="mt-2 rounded-xl bg-[#FFF6E5] text-[#8A5300] text-xs p-2.5">Swiggy priced the items at <b>${inr(p.item_total)}</b> (menu prices: ${inr(g.totals.menu)}). ${[...new Set(g.cart.items.map((i) => i.label).filter(Boolean))].length ? `The restaurant added default options such as “${esc(g.cart.items.find((i) => i.label).label)}”. ` : ""}Everyone's share uses Swiggy's prices.</div>` : ""}
    <details class="mt-2"><summary class="text-xs font-semibold text-muted">Swiggy cart items (${g.cart.items.reduce((s, i) => s + i.qty, 0)})</summary>
      <ul class="mt-2 space-y-1 text-xs">${g.cart.items.map((i) => `<li class="flex gap-2"><span class="flex-1">${i.qty} × ${esc(i.name)}${i.label ? ` <span class="text-muted">(${esc(i.label)})</span>` : ""}</span><span>${inr(i.listTotal ?? i.total)}</span></li>`).join("")}</ul>
      <p class="text-[11px] text-muted mt-2">Prices come from Swiggy's cart. Some restaurants add default options, so the cart can differ from menu prices.</p></details>`;
  const pk = g.pickup || {}, collector = g.members.find((m) => m.id === pk.collectorId);
  const ready = `<div class="flex items-center gap-2 mt-4 rounded-xl bg-[#E8F6F0] text-[#0B6B4F] px-3 py-2.5 text-sm font-semibold"><span class="w-5 h-5 rounded-full bg-veg text-white grid place-items-center text-[10px] shrink-0">✓</span>Swiggy cart updated. Not ordered yet: ${esc(hostName())} reviews and pays in the Swiggy app.</div>
    ${pk.point || collector ? `<div class="mt-2 text-sm rounded-xl bg-[#F7F7F9] px-3 py-2.5">🛵 ${collector ? `<b>${esc(collector.name)}</b> collects` : "Collect"}${pk.point ? ` at <b>${esc(pk.point)}</b>` : ""}${collector ? "" : ` · <span class="text-muted">nobody's collecting yet</span>`}</div>` : ""}`;

  let pay;
  if (g.mode === "treat") {
    pay = `<div class="mt-4 rounded-2xl bg-brand-50 p-4">
      <div class="flex items-center gap-3">${avatar(hostM(), 36)}<div class="flex-1"><div class="font-extrabold">${esc(hostName())} pays for everyone</div><div class="text-xs text-muted">${b.rows.length} ${b.rows.length === 1 ? "person" : "people"} eating · nobody else pays anything</div></div><div class="font-extrabold text-xl">${inr(b.toPay)}</div></div>
      <ul class="mt-3 space-y-1.5">${b.rows.map((r) => `<li class="flex items-center gap-2 text-sm"><span class="flex-1">${esc(r.name)}'s food</span><span class="text-muted">${inr(r.food)}</span><span class="tag tag-real">Treated</span></li>`).join("")}</ul></div>`;
  } else {
    const chip = g.mode === "chipin";
    const status = (r) => r.isHost ? `<span class="tag">Pays Swiggy</span>` : !r.owes ? `<span class="tag tag-real">Covered</span>` : r.paid ? `<span class="tag tag-real">Paid</span>` : `<span class="tag tag-sim">Pending</span>`;
    pay = `<div class="mt-4">
      <div class="flex items-center justify-between"><div class="font-bold">Who pays what</div><span class="tag tag-sim">Demo payments</span></div>
      <div class="text-xs text-muted mt-1">${chip ? `Each share is the person's own food plus a fair part of delivery and taxes. ${esc(hostName())} covers the first ${inr(g.cap)} of every friend's share; friends pay only what's above it.` : `Each person pays Swiggy's price for their own items and any shared dish portions, plus a share of delivery, taxes and discounts (${inr(b.extras)}) in proportion to their food.`}</div>
      <table class="w-full text-sm mt-3"><thead><tr class="text-[11px] text-muted text-left"><th class="font-semibold pb-1.5">Person</th>${chip ? `<th class="font-semibold pb-1.5 text-right">Share</th><th class="font-semibold pb-1.5 text-right">Covered</th>` : `<th class="font-semibold pb-1.5 text-right">Food</th><th class="font-semibold pb-1.5 text-right">+ Share</th>`}<th class="font-semibold pb-1.5 text-right">${chip ? "Pays" : "Owes"}</th><th></th></tr></thead>
        <tbody>${b.rows.map((r) => `<tr class="border-t border-line ${r.memberId === G.me?.memberId ? "bg-brand-50/50" : ""}">
          <td class="py-2"><div class="flex items-center gap-2">${avatar(G.group.members.find((m) => m.id === r.memberId), 22)}<span class="font-semibold">${esc(r.name)}</span></div></td>
          ${chip ? `<td class="text-right">${inr(r.share)}</td><td class="text-right text-veg">${r.isHost ? "" : "−" + inr(r.covered)}</td>` : `<td class="text-right">${inr(r.food)}</td><td class="text-right text-muted">${inr(r.extras)}</td>`}
          <td class="text-right font-extrabold">${inr(r.isHost ? (chip ? b.hostPays : r.share) : r.owes)}</td>
          <td class="text-right pl-2">${status(r)}</td></tr>`).join("")}
          <tr class="border-t-2 border-ink/80 font-extrabold"><td class="py-2">Total</td>${chip ? `<td class="text-right">${inr(b.toPay)}</td><td class="text-right text-veg">−${inr(b.covered)}</td>` : `<td class="text-right">${inr(b.rows.reduce((s, r) => s + r.food, 0))}</td><td class="text-right">${inr(b.rows.reduce((s, r) => s + r.extras, 0))}</td>`}<td class="text-right">${inr(b.toPay)}</td><td></td></tr></tbody></table>
      <div class="text-xs text-muted mt-1">${chip ? `${esc(hostName())}'s ${inr(b.hostPays)} includes the ${inr(b.covered)} chipped in for friends. ` : ""}Adds up to ${inr(b.toPay)}, exactly Swiggy's bill.</div>
      <div class="mt-4 rounded-xl bg-[#F7F7F9] p-3">
        <div class="flex justify-between text-sm font-semibold"><span>Paid back to ${esc(hostName())}</span><span>${inr(b.collected)} of ${inr(b.owed)}</span></div>
        <div class="bar mt-2"><div style="width:${b.owed ? Math.round((b.collected / b.owed) * 100) : 0}%;background:#0F8A65"></div></div>
        <div class="text-xs text-muted mt-1.5">${b.rows.filter((r) => !r.isHost && r.owes && r.paid).length} of ${b.rows.filter((r) => !r.isHost && r.owes).length} friends paid${b.pending > 0 ? ` · ${inr(b.pending)} pending` : b.owed ? " · all settled 🎉" : " · nobody owes anything"}</div>
      </div>
      ${myPayAction(b)}
      ${isHost() ? hostPayActions(b) : ""}
      <p class="text-[11px] text-muted mt-3">Demo flow: marking a share as paid doesn't move any money. In a real launch this would use a supported payment integration.</p>
    </div>`;
  }
  const hostBtns = isHost() ? `<div class="grid grid-cols-1 gap-2 mt-4">
      <button class="btn-secondary" ${G.busy ? "disabled" : ""} onclick="buildCart()">${G.busy === "cart" ? `<span class="inline-flex items-center gap-2"><span class="spinner"></span>Updating…</span>` : "Update Swiggy cart again"}</button>
    </div>` : "";
  return `<div class="card p-5 md:p-6 pop" id="bill">${head}${ready}${charges}${offersBlock()}${pay}${hostBtns}</div>`;
}

// ---------- group offers: real Swiggy savings and coupons for this cart ----------
function offersBlock() {
  const g = G.group, c = g.cart, sv = c.savings || {}, cp = c.coupons;
  const saved = [
    sv.itemDeals >= 1 ? `<li class="flex justify-between"><span>Restaurant deals on items</span><span>−${inr(sv.itemDeals)}</span></li>` : "",
    sv.coupon ? `<li class="flex justify-between"><span>Coupon <b>${esc(sv.coupon.code || "")}</b> applied</span><span>−${inr(sv.coupon.amount)}</span></li>` : "",
    sv.freeDelivery ? `<li class="flex justify-between"><span>Free delivery</span><span>✓</span></li>` : "",
  ].filter(Boolean);
  const list = cp?.list || [];
  const coupons = list.length ? `<ul class="mt-2 space-y-2">${list.map((k) => `
      <li class="coupon ${k.applicable === false ? "off" : ""}">
        <div class="flex-1 min-w-0"><div class="flex items-center gap-2"><span class="code">${esc(k.code)}</span>${k.discount ? `<span class="text-xs font-bold text-veg">Save ${inr(k.discount)}</span>` : ""}</div>
          ${k.title ? `<div class="text-xs mt-1">${esc(k.title)}</div>` : ""}${k.detail ? `<div class="text-[11px] text-muted">${esc(k.detail)}</div>` : ""}
          ${k.applicable === false && k.message ? `<div class="text-[11px] text-[#B5560A] font-semibold mt-0.5">${esc(k.message)}</div>` : ""}</div>
        ${sv.coupon?.code === k.code ? `<span class="tag tag-real">Applied ✓</span>` : isHost() && k.applicable !== false ? `<button class="same-btn" ${G.busy ? "disabled" : ""} onclick="applyCoupon('${esc(k.code)}')">Apply</button>` : k.applicable ? `<span class="tag">Available</span>` : ""}
      </li>`).join("")}</ul>`
    : `<p class="text-xs text-muted mt-1.5">${cp?.error ? esc(cp.error) : "Swiggy has no coupons for this restaurant right now."} Swiggy lists cash-on-delivery coupons here; app-only payment offers show up in the Swiggy app at checkout.</p>`;
  const codeBox = isHost() ? `<div class="flex gap-2 mt-3"><input id="coupon-code" class="input !py-2 text-sm flex-1" maxlength="30" placeholder="Have a code? e.g. from the Swiggy app" style="text-transform:uppercase" value="${esc(G.couponDraft || "")}" oninput="G.couponDraft=this.value"><button class="btn-secondary !py-2 !px-3 text-sm" ${G.busy ? "disabled" : ""} onclick="applyCoupon($('coupon-code').value)">${G.busy === "coupon" ? "Applying…" : "Apply"}</button></div>
    <button class="text-[11px] text-muted underline mt-1.5" onclick="refreshCoupons()">Check Swiggy for coupons again</button>` : "";
  return `<div class="mt-4 rounded-2xl border border-line p-4">
    <div class="flex items-center gap-2"><span>🏷️</span><div class="font-bold flex-1">Group offers</div><span class="tag tag-real">Live from Swiggy</span></div>
    ${saved.length ? `<ul class="mt-2 space-y-1 text-sm text-veg font-semibold">${saved.join("")}</ul><div class="text-[11px] text-muted mt-1">Already in the total above, and shared fairly in the bill below.</div>` : ""}
    ${coupons}${codeBox}
  </div>`;
}
async function applyCoupon(code) {
  code = String(code || "").trim();
  if (!code) return $("coupon-code")?.focus();
  G.busy = "coupon"; renderView(true);
  try {
    G.group = await api(`/api/groups/${GID}/coupon`, { method: "POST", body: { code }, token: G.me.token });
    G.couponDraft = "";
    toast(`Coupon applied in your Swiggy cart: −${inr(G.group.cart.savings.coupon.amount)}`);
  } catch (e) {
    toast(e.message, "err");
    G.group = await api(`/api/groups/${GID}`, { token: G.me.token }).catch(() => G.group);
  }
  G.busy = null; renderAll(true);
}
async function refreshCoupons() {
  try { G.group = await api(`/api/groups/${GID}/coupons/refresh`, { method: "POST", body: {}, token: G.me.token }); renderAll(true); toast(G.group.cart.coupons.list.length ? "Coupons updated" : "Still no Swiggy coupons for this restaurant"); }
  catch (e) { toast(e.message, "err"); }
}
window.applyCoupon = applyCoupon; window.refreshCoupons = refreshCoupons;

function myPayAction(b) {
  const r = b.rows.find((x) => x.memberId === G.me?.memberId);
  if (!r || r.isHost) return "";
  if (!r.owes) return `<div class="mt-4 rounded-2xl bg-[#E8F6F0] text-[#0B6B4F] p-4 text-sm font-semibold">🎉 ${esc(hostName())} covered your whole ${inr(r.share)} share. You pay nothing.</div>`;
  return `<div class="mt-4 rounded-2xl border border-line p-4 flex items-center gap-3">
    <div class="flex-1"><div class="text-xs text-muted">You pay</div><div class="font-extrabold text-xl">${inr(r.owes)}</div><div class="text-xs text-muted">to ${esc(hostName())} · ${r.covered ? `${inr(r.share)} share − ${inr(r.covered)} covered` : `${inr(r.food)} food + ${inr(r.extras)} shared`}</div></div>
    ${r.paid ? `<button class="btn-secondary !py-2.5 text-sm" onclick="setStatus({paid:false})">✓ Paid · undo</button>` : `<button class="btn-primary !py-2.5 text-sm" onclick="setStatus({paid:true})">Mark as paid (demo)</button>`}
  </div>`;
}
function hostPayActions(b) {
  const pending = b.rows.filter((r) => !r.isHost && r.owes && !r.paid);
  if (!pending.length) return "";
  return `<div class="mt-3"><div class="text-[11px] font-bold text-muted uppercase tracking-wider">Got paid outside the app?</div>
    <div class="flex flex-wrap gap-2 mt-2">${pending.map((r) => `<button class="chip !py-1.5 !text-[13px]" onclick="setStatus({paid:true},'${esc(r.memberId)}')">Mark ${esc(r.name)} paid</button>`).join("")}</div></div>`;
}

async function buildCart() {
  G.busy = "cart"; renderView(true);
  try {
    G.group = await api(`/api/groups/${GID}/cart`, { method: "POST", body: {}, token: G.me.token });
    toast("Swiggy cart updated. Nothing has been ordered");
  } catch (e) { toast(e.message, "err"); }
  G.busy = null; renderAll(true);
}
window.buildCart = buildCart;

// ---------- Squad Credits (illustrative) ----------
function creditsCard() {
  const g = G.group, cr = g.credits;
  const C = { perMember: 30, firstOrderBonus: 50, ...(cr || {}) };
  const mine = cr?.rows.find((r) => r.memberId === G.me?.memberId);
  const credited = cr?.status === "credited";
  const wallet = mine ? mine.total : 0;
  const eligible = (cr?.rows || []);
  return `<div class="credits card overflow-hidden">
    <div class="credits-top p-5 md:p-6 text-white">
      <div class="flex items-center gap-2"><span class="text-xl">🪙</span><div class="font-extrabold text-lg">Squad Credits</div><span class="ml-auto text-[10px] font-bold uppercase tracking-wider bg-white/20 rounded-full px-2 py-1">Illustrative</span></div>
      <div class="grid sm:grid-cols-[1fr_auto] gap-4 items-end mt-4">
        <div><div class="text-sm opacity-90">Everyone who orders together earns credits in their own wallet once the group order is completed.</div>
          <div class="flex flex-wrap gap-2 mt-3 text-xs font-semibold"><span class="bg-white/20 rounded-full px-2.5 py-1">${inr(C.perMember)} per person</span><span class="bg-white/20 rounded-full px-2.5 py-1">+${inr(C.firstOrderBonus)} first Squad order bonus</span></div></div>
        ${G.me ? `<div class="wallet"><div class="text-[11px] font-semibold text-muted">Your wallet</div><div class="text-3xl font-extrabold text-ink leading-none mt-1 ${credited ? "pop" : ""}">${inr(credited ? wallet : 0)}</div><div class="text-[11px] mt-1 ${credited ? "text-veg font-semibold" : "text-muted"}">${credited ? "Credited ✓" : mine ? `${inr(wallet)} pending` : "Add food to earn"}</div></div>` : ""}
      </div>
    </div>
    <div class="p-5 md:p-6">
      ${eligible.length ? `<ul class="space-y-2">${eligible.map((r) => { const m = g.members.find((x) => x.id === r.memberId); return `<li class="flex items-center gap-3">${avatar(m, 28)}<span class="text-sm font-semibold flex-1">${esc(r.name)}${r.bonus ? ` <span class="tag tag-sim ml-1">First Squad order +${inr(r.bonus)}</span>` : ""}</span><span class="text-sm font-extrabold">${inr(r.total)}</span><span class="tag ${credited ? "tag-real" : ""}">${credited ? "Credited" : "Pending"}</span></li>`; }).join("")}</ul>`
        : `<p class="text-sm text-muted">Credits appear here once the Swiggy cart is updated. Everyone with food in the order is eligible.</p>`}
      ${isHost() && g.totals.newUsers ? `<div class="mt-4 rounded-xl bg-[#E8F6F0] text-[#0B6B4F] text-sm p-3">🌱 This group brought <b>${g.totals.newUsers} new ${g.totals.newUsers === 1 ? "customer" : "customers"}</b> to Swiggy: ${esc(g.members.filter((m) => m.newUser).map((m) => m.name).join(", "))}.</div>` : ""}
      ${G.me && !isHost() ? `<div class="mt-4 rounded-2xl border border-dashed border-brand/60 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div class="flex-1"><div class="font-bold">Your turn to host?</div><div class="text-sm text-muted">Start your own group order${mine ? `. Your ${inr(mine.total)} in credits would apply to it (illustrative)` : ""}.</div></div>
        <a class="btn-primary text-center !py-2.5 text-sm" href="/?name=${encodeURIComponent(meM()?.name || "")}">Host your own group →</a></div>` : ""}
      ${isHost() && g.cart ? `<button class="btn-secondary w-full mt-4 text-sm" onclick="markCompleted(${!g.completed})">${g.completed ? "Undo: order not completed (demo)" : "Simulate: order placed & delivered (demo)"}</button>` : ""}
      <p class="text-[11px] text-muted mt-3">Prototype assumption: reward values and eligibility are illustrative, not an official Swiggy offer. Credits would apply to a future eligible order.</p>
    </div>
  </div>`;
}
async function markCompleted(v) {
  try {
    G.group = await api(`/api/groups/${GID}/complete`, { method: "POST", body: { completed: v }, token: G.me.token });
    renderAll(true);
    if (v) { confetti(); toast("Squad Credits credited to everyone's wallet (demo)"); }
  } catch (e) { toast(e.message, "err"); }
}
window.markCompleted = markCompleted;

// ---------- invite ----------
function shareText() {
  const g = G.group, url = location.origin + location.pathname;
  const c = g.closesAt ? ` before ${new Date(g.closesAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : "";
  const pk = g.pickup?.point ? ` Pickup at ${g.pickup.point}.` : "";
  return (g.mode === "treat"
    ? `🎉 ${g.name}! ${hostName()} is treating us at ${g.restaurant.name}. Pick what you want${g.cap ? ` (up to ₹${g.cap})` : ""}${c}: ${url}`
    : g.mode === "chipin"
      ? `🤝 ${g.name}: ordering from ${g.restaurant.name}. ${hostName()} covers ₹${g.cap} each, you pay only above that. Add your food${c}: ${url}`
      : `🧾 ${g.name}: ordering from ${g.restaurant.name}. Add your food${c}, you pay your fair share: ${url}`) + pk;
}
function shareSheet() {
  const text = shareText();
  sheet(`<div class="flex items-start"><div class="flex-1"><div class="font-extrabold text-xl">Invite your squad</div><p class="text-sm text-muted mt-1">Share the link or let friends scan the code.</p></div><button class="btn-ghost" onclick="closeSheet()" aria-label="Close">✕</button></div>
    <div class="flex flex-col sm:flex-row gap-4 mt-4 items-center">
      <img src="/api/groups/${esc(GID)}/qr.svg" alt="QR code for the group link" class="w-36 h-36 rounded-xl border border-line p-1.5 bg-white">
      <div class="flex-1 w-full"><div class="rounded-2xl bg-[#F7F7F9] p-3 text-sm leading-relaxed break-words">${esc(text)}</div></div>
    </div>
    <div class="grid grid-cols-2 gap-2 mt-4"><button class="btn-primary" onclick="copyShare()">Copy invite</button><a class="btn-secondary text-center" href="${esc(location.pathname)}" target="_blank" rel="noopener">Open as a guest ↗</a></div>
    <p class="text-[11px] text-muted mt-3">This prototype runs on this computer, so the link and QR code open here. For a demo, open the link in another tab or window: each tab can join as a different person.</p>`);
}
async function copyShare() {
  try { await navigator.clipboard.writeText(shareText()); toast("Invite copied. Paste it in your group chat"); closeSheet(); }
  catch { toast("Couldn't copy. Select the text and copy it", "err"); }
}
window.shareSheet = shareSheet; window.copyShare = copyShare;
$("btn-share").addEventListener("click", shareSheet);

// ---------- mobile bar ----------
function renderMobileBar() {
  const bar = $("mobile-bar");
  if (!G.me) { bar.classList.add("hidden"); return; }
  const n = G.lines.reduce((s, l) => s + l.qty, 0);
  const share = G.group.bill?.rows.find((r) => r.memberId === G.me.memberId);
  const right = G.view === "menu" ? `<button class="font-extrabold" onclick="setView('checkout')">Review & pay ›</button>` : `<button class="font-extrabold" onclick="setView('menu')">‹ Menu</button>`;
  const treatBill = G.group.mode === "treat" && G.group.bill;
  const title = share && G.group.mode === "chipin" ? (isHost() ? `You pay ${inr(G.group.bill.hostPays)} after chip-ins` : share.owes ? `You pay ${inr(share.owes)}` : `Covered by ${hostName()} 🎉`)
    : share && isSplit() ? `Your share ${inr(share.share)}`
    : treatBill && isHost() ? `You pay ${inr(treatBill.toPay)} for everyone`
    : treatBill && n ? `${hostName()}'s treat 🎉 You pay ₹0`
    : n ?`${n} item${n === 1 ? "" : "s"} · ${inr(linesTotal(G.lines))}` : "Your order is empty";
  bar.innerHTML = `<div class="m-3 rounded-2xl bg-[#1BA672] text-white shadow-lift flex items-center px-4 py-3"><div class="flex-1"><div class="font-extrabold">${title}</div><div class="text-[11px] opacity-90">${G.group.totals.joined} in the group${G.group.cart ? " · cart updated" : ""}</div></div>${right}</div>`;
  bar.classList.remove("hidden");
}

// ---------- confetti ----------
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("confetti"), ctx = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const colors = ["#FC8019", "#FFB067", "#0F8A65", "#FFD166", "#1C1F26"];
  const parts = Array.from({ length: 80 }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 11 - 4, r: Math.random() * 5 + 3, c: colors[(Math.random() * colors.length) | 0], a: Math.random() * 6, s: (Math.random() - 0.5) * 0.3 }));
  let f = 0;
  (function tick() {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of parts) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += p.s; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.max(0, 1 - f / 75); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); }
    if (++f < 80) requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
  })();
}

load();
