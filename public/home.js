// Host: set up a group order and pick the restaurant.
const H = { mode: null, occasion: null, addresses: [], addressId: "", restaurants: [], nameTouched: false };
const OCCASIONS = { ...OCC, Hangout: "🍕" };

function show(step) {
  for (const s of ["setup", "rest"]) $(`s-${s}`).classList.toggle("hidden", s !== step);
  window.scrollTo({ top: 0, behavior: "smooth" });
}
window.show = show;

async function init() {
  $("occasions").innerHTML = Object.entries(OCCASIONS).map(([o, e]) => `<button class="chip" data-occ="${esc(o)}">${e} ${esc(o)}</button>`).join("");
  $("quick").innerHTML = ["Biryani", "Pizza", "Chinese", "Burger", "North Indian", "Rolls", "Momos", "Desserts"].map((q) => `<button class="chip !py-1.5 !text-[13px]" data-q="${q}">${q}</button>`).join("");
  const mine = ident.myGroups();
  if (mine.length) $("my-groups").innerHTML = `<div class="flex flex-wrap items-center gap-2 text-sm"><span class="text-muted">Your group orders:</span>${mine.map((g) => `<a class="chip !py-1.5 !text-[13px]" href="/g/${esc(g.id)}">${esc(g.title)}</a>`).join("")}</div>`;
  let status;
  try { status = await api("/api/status"); } catch { $("account").innerHTML = `<span class="text-nonveg">Server not reachable</span>`; return; }
  $("account").innerHTML = status.swiggy
    ? `<span class="flex items-center gap-1.5 font-semibold text-veg whitespace-nowrap"><span class="w-2 h-2 rounded-full bg-veg"></span><span class="hidden sm:inline">Swiggy </span>connected</span><button class="btn-ghost text-xs" id="logout">Log out</button>`
    : `<a href="/login" class="btn-primary !py-2 !px-4 text-sm">Connect Swiggy</a>`;
  $("logout")?.addEventListener("click", async () => { await api("/api/logout", { method: "POST", body: {} }); location.reload(); });
  if (!status.swiggy) return;
  try {
    const a = await api("/api/addresses");
    H.addresses = a.addresses;
    H.addressId = a.defaultId || a.addresses[0]?.id || "";
    $("address").innerHTML = a.addresses.length
      ? a.addresses.map((x) => `<option value="${esc(x.id)}" ${x.id === H.addressId ? "selected" : ""}>${esc(x.label)} · ${esc(x.line.slice(0, 46))}</option>`).join("")
      : `<option value="">No saved addresses in Swiggy</option>`;
  } catch { $("address").innerHTML = `<option value="">Couldn't load addresses</option>`; }
  if (new URLSearchParams(location.search).get("connected")) { history.replaceState(null, "", "/"); toast("Swiggy connected"); }
}

document.addEventListener("click", (e) => {
  const m = e.target.closest("[data-mode]");
  if (m) {
    H.mode = m.dataset.mode;
    document.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x.dataset.mode === H.mode));
    $("treat-opts").classList.toggle("hidden", H.mode === "split");
    const chip = H.mode === "chipin";
    $("cap-label").innerHTML = chip ? "You cover per person:" : `Limit per person <span class="font-normal text-muted">(optional)</span>:`;
    $("cap").placeholder = chip ? "e.g. 200" : "No limit";
    $("cap-help").textContent = chip ? "Anyone whose share is above this pays you the difference. Nobody is blocked from ordering." : "Leave empty to let everyone order freely. With a limit, nobody can add more than that.";
    suggestName();
  }
  const o = e.target.closest("[data-occ]");
  if (o) {
    H.occasion = H.occasion === o.dataset.occ ? null : o.dataset.occ;
    document.querySelectorAll("[data-occ]").forEach((x) => x.classList.toggle("on", x.dataset.occ === H.occasion));
    suggestName();
  }
  const q = e.target.closest("[data-q]");
  if (q) { $("rest-q").value = q.dataset.q; findRestaurants(q.dataset.q); }
  const r = e.target.closest("[data-rest]");
  if (r) createGroup(H.restaurants[Number(r.dataset.rest)], r);
});
// Suggest a group name until the host types their own.
function suggestName() {
  if (H.nameTouched) return;
  const who = $("host-name").value.trim();
  const day = new Date().toLocaleDateString("en-IN", { weekday: "long" });
  let name = "";
  if (!H.mode) name = "";
  else if (H.mode !== "split") name = `${who ? who + "'s " : ""}${H.occasion && H.occasion !== "Hangout" ? H.occasion + " " : ""}Treat`;
  else if (H.mode === "split") name = H.occasion && H.occasion !== "Hangout" ? `${H.occasion} ${H.occasion === "Just because" ? "Order" : "Party"}` : `${day} Hostel Hangout`;
  $("group-name").value = name;
}
$("host-name").addEventListener("input", suggestName);
{
  const q = new URLSearchParams(location.search);
  if (q.get("name")) { $("host-name").value = q.get("name").slice(0, 30); history.replaceState(null, "", "/"); }
}
$("group-name").addEventListener("input", () => (H.nameTouched = !!$("group-name").value.trim()));
$("address").addEventListener("change", (e) => (H.addressId = e.target.value));

$("btn-next").addEventListener("click", () => {
  if (!H.mode) return toast("Choose how you're paying first", "err");
  if (!$("host-name").value.trim()) { $("host-name").focus(); return toast("Add your name so friends know who's ordering", "err"); }
  if (!H.addressId) return toast("Connect Swiggy and choose an address", "err");
  if (H.mode === "treat" && $("cap").value && !(Number($("cap").value) >= 50)) { $("cap").focus(); return toast("Set a limit of at least ₹50, or leave it empty", "err"); }
  if (H.mode === "chipin" && !(Number($("cap").value) >= 50)) { $("cap").focus(); return toast("Set how much you'll cover per person (at least ₹50)", "err"); }
  if ($("closes").value && !closesAtISO()) { $("closes").focus(); return toast("Pick a closing time later today", "err"); }
  const addr = H.addresses.find((a) => a.id === H.addressId);
  $("rest-sub").textContent = `Restaurants open now that deliver to ${addr ? addr.line.split(",").slice(0, 2).join(",") : "you"}.`;
  show("rest");
  if (!H.restaurants.length) { $("rest-q").value = "Biryani"; findRestaurants("Biryani"); }
});
$("rest-form").addEventListener("submit", (e) => { e.preventDefault(); findRestaurants($("rest-q").value.trim()); });

async function findRestaurants(q) {
  $("rest-list").innerHTML = Array.from({ length: 6 }, () => `<div class="card overflow-hidden"><div class="skeleton !rounded-none h-40"></div><div class="p-4 space-y-2"><div class="skeleton h-5 w-2/3"></div><div class="skeleton h-3 w-1/2"></div></div></div>`).join("");
  try {
    const { restaurants } = await api(`/api/restaurants?q=${encodeURIComponent(q || "")}&addressId=${encodeURIComponent(H.addressId)}`);
    H.restaurants = restaurants;
    $("rest-list").innerHTML = restaurants.length ? restaurants.map((r, i) => `
      <button class="card rest-card overflow-hidden fade-in" data-rest="${i}">
        <div class="h-40 bg-brand-50 relative">${r.imageUrl ? `<img src="${esc(r.imageUrl)}" alt="" class="w-full h-full object-cover" loading="lazy" onerror="this.remove()">` : ""}
          ${r.offer ? `<div class="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent text-white font-extrabold text-sm px-4 pt-8 pb-2">${esc(typeof r.offer === "string" ? r.offer : r.offer.header || "")}</div>` : ""}</div>
        <div class="p-4">
          <div class="font-extrabold text-[17px] leading-tight">${esc(r.name)}</div>
          <div class="text-sm mt-1 flex items-center gap-1.5">${r.rating ? `<span class="inline-flex items-center gap-1 font-bold"><span class="w-4 h-4 rounded-full bg-veg text-white grid place-items-center text-[9px]">★</span>${esc(r.rating)}</span><span class="text-muted">·</span>` : ""}<span class="font-semibold">${esc((r.eta || "").toLowerCase())}</span></div>
          <div class="text-sm text-muted mt-0.5 truncate">${esc(r.cuisines.slice(0, 3).join(", "))}</div>
          <div class="text-xs text-muted mt-0.5">${esc([r.area, r.costForTwo].filter(Boolean).join(" · "))}</div>
        </div>
      </button>`).join("")
      : `<div class="col-span-full card p-8 text-center"><div class="text-3xl">🍽️</div><div class="font-bold mt-2">Nothing open for “${esc(q)}” right now</div><p class="text-sm text-muted mt-1">Try another dish or cuisine.</p></div>`;
  } catch (e) {
    $("rest-list").innerHTML = `<div class="col-span-full card p-8 text-center"><div class="font-bold">Couldn't load restaurants</div><p class="text-sm text-muted mt-1">${esc(e.message)}</p><button class="btn-primary mt-4" onclick="findRestaurants($('rest-q').value)">Try again</button></div>`;
  }
}
window.findRestaurants = findRestaurants;

async function createGroup(r, el) {
  el.style.opacity = ".6";
  try {
    const body = {
      hostName: $("host-name").value.trim(), name: $("group-name").value.trim(), mode: H.mode, cap: H.mode !== "split" ? Number($("cap").value) || null : null, pickup: $("pickup").value.trim(),
      occasion: H.occasion, closesAt: closesAtISO(), addressId: H.addressId,
      restaurant: { id: r.id, name: r.name, rating: r.rating, eta: r.eta, imageUrl: r.imageUrl, cuisines: r.cuisines, area: r.area, costForTwo: r.costForTwo },
    };
    const g = await api("/api/groups", { method: "POST", body });
    const me = { memberId: g.memberId, token: g.token };
    ident.set(g.id, me);
    ident.setHost(g.id, me);
    ident.addGroup({ id: g.id, title: $("group-name").value.trim() || `${{ treat: "Treat", chipin: "Chip-in", split: "Split" }[H.mode]} · ${r.name}` });
    location.href = `/g/${g.id}?new=1`;
  } catch (e) {
    el.style.opacity = "";
    toast(e.message, "err");
  }
}

// "21:30" -> today at 21:30 (local), or null if it has already passed.
function closesAtISO() {
  const v = $("closes").value;
  if (!v) return null;
  const [h, m] = v.split(":").map(Number);
  const d = new Date(); d.setHours(h, m, 0, 0);
  return d > new Date() ? d.toISOString() : null;
}

init();
