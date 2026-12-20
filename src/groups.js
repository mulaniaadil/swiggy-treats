// Group orders: one host, many members, one real Swiggy cart.
// Everything priced here comes from Swiggy MCP (menus, options, cart bill). Nothing is ordered or paid.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { callTool } from "./swiggy.js";

const STORE = path.resolve(process.cwd(), ".groups.json");
const groups = new Map();
try {
  for (const g of JSON.parse(fs.readFileSync(STORE, "utf8"))) groups.set(g.id, g);
} catch { /* first run */ }
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(STORE, JSON.stringify([...groups.values()]), () => {}), 200);
}

const token = () => crypto.randomBytes(12).toString("hex");
const shortId = () => crypto.randomBytes(4).toString("hex");
const cleanName = (n) => String(n || "").replace(/\s*\(Ad\)\s*$/i, "").trim();
const httpError = (status, msg) => Object.assign(new Error(msg), { status });
// Keep cart diagnostics to field names only; MCP payloads can contain private data.
function responseShape(value) {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value !== "object") return typeof value;
  const keys = Object.keys(value);
  const nested = ["data", "cart", "result"].filter((key) => Object.hasOwn(value, key))
    .map((key) => value[key] === null ? `${key}:null` : value[key] && typeof value[key] === "object" ? `${key}:{${Object.keys(value[key]).slice(0, 8).join(",")}}` : `${key}:${typeof value[key]}`);
  const status = ["statusCode", "statusMessage", "statusTitle", "successful", "errorCodes"]
    .filter((key) => Object.hasOwn(value, key))
    .map((key) => `${key}=${Array.isArray(value[key]) ? value[key].slice(0, 4).join("|") : String(value[key]).slice(0, 100)}`);
  return `{${keys.slice(0, 8).join(",")}}${status.length ? ` ${status.join("; ")}` : ""}${nested.length ? ` ${nested.join(" ")}` : ""}`;
}

// ---------- restaurants ----------
export async function searchRestaurants(query, addressId) {
  const data = await callTool("food", "search_restaurants", { query: query || "restaurants", addressId });
  return (data.restaurants || [])
    .filter((r) => !r.availabilityStatus || r.availabilityStatus === "OPEN")
    .map((r) => ({
      id: String(r.id), name: cleanName(r.name), cuisines: r.cuisines || [], rating: r.avgRating ?? null, ratingCount: r.totalRatings || null,
      eta: r.deliveryTimeRange || null, etaMinutes: Number(r.deliveryTimeMinutes) || null, costForTwo: r.costForTwo || null,
      area: r.areaName || null, distanceKm: r.distanceKm ?? null, imageUrl: r.imageUrl || null, offer: r.offer || r.aggregatedDiscountInfo || null,
    }));
}

// ---------- menus (all pages, cached 10 min) ----------
const menuCache = new Map();
export async function getMenu(restaurantId, addressId) {
  const key = `${restaurantId}|${addressId}`;
  const hit = menuCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.menu;
  let page = 1, meta = null;
  const cats = [];
  for (; page <= 6; page++) {
    const m = await callTool("food", "get_restaurant_menu", { restaurantId: String(restaurantId), addressId, page, pageSize: 8 });
    meta = meta || m.restaurant || {};
    cats.push(...(m.categories || []));
    if (!m.hasMore) break;
  }
  const seen = new Set();
  const categories = [];
  const walk = (c, prefix) => {
    const title = prefix ? `${prefix} · ${c.title}` : c.title;
    const items = [];
    for (const it of c.items || []) {
      if (!it.id || !(Number(it.price) > 0)) continue;
      items.push({
        id: String(it.id), name: it.name, price: Number(it.price), isVeg: !!it.isVeg, isBestseller: !!it.isBestseller,
        rating: it.rating || null, description: it.description || "", imageUrl: it.imageUrl || null,
        inStock: it.inStock !== 0, hasVariants: !!it.hasVariants, hasAddons: !!it.hasAddons, repeat: seen.has(String(it.id)),
      });
      seen.add(String(it.id));
    }
    if (items.length) categories.push({ title, items });
    for (const s of c.subcategories || []) walk(s, c.title);
  };
  for (const c of cats) walk(c, "");
  const menu = {
    restaurant: { id: String(restaurantId), name: cleanName(meta.name), rating: meta.avgRating ?? null, eta: meta.slaString || null, area: meta.areaName || meta.locality || null, cuisines: meta.cuisines || [], costForTwo: meta.costForTwoMessage || null, imageUrl: meta.imageUrl || null },
    categories,
  };
  menuCache.set(key, { at: Date.now(), menu });
  return menu;
}
function menuIndex(menu) {
  const m = new Map();
  for (const c of menu.categories) for (const i of c.items) if (!m.has(i.id)) m.set(i.id, i);
  return m;
}

// ---------- options (sizes etc.) come from search_menu ----------
const optionCache = new Map();
export async function getOptions(restaurantId, itemId, addressId) {
  const key = `${restaurantId}|${itemId}`;
  if (optionCache.has(key)) return optionCache.get(key);
  const menu = await getMenu(restaurantId, addressId);
  const item = menuIndex(menu).get(String(itemId));
  if (!item) throw httpError(404, "That dish isn't on this menu any more.");
  if (!item.hasVariants) return { itemId: item.id, groups: [] };
  const found = await callTool("food", "search_menu", { query: item.name.slice(0, 120), addressId, restaurantIdOfAddedItem: String(restaurantId) });
  const hit = (found.items || []).find((x) => String(x.menu_item_id) === item.id);
  if (!hit) throw httpError(502, "Swiggy didn't return the options for this dish. Try another one.");
  let groups;
  if (hit.variantsV2?.length) {
    groups = hit.variantsV2.map((g) => ({ format: "v2", groupId: String(g.groupId ?? g.group_id), name: g.name || "Choose one",
      choices: (g.variations || []).filter((v) => v.inStock !== 0).map((v) => ({ id: String(v.id ?? v.variation_id), name: v.name, price: Number(v.price) || 0, isDefault: !!v.default, isVeg: v.isVeg })) }));
  } else if (hit.variations?.length) {
    groups = hit.variations.map((g) => ({ format: "legacy", groupId: String(g.groupId ?? g.group_id), name: g.name || "Choose one",
      choices: (g.variations || g.choices || []).filter((v) => v.inStock !== 0).map((v) => ({ id: String(v.id ?? v.variation_id), name: v.name, price: Number(v.price) || 0, isDefault: !!v.default })) }));
  } else groups = [];
  const out = { itemId: item.id, priceModel: hit.priceModel || null, groups: groups.filter((g) => g.choices.length) };
  optionCache.set(key, out);
  return out;
}

// A line is one dish with one set of choices. Its key keeps "Half" and "Full" apart.
const lineKey = (l) => `${l.id}|${(l.choices || []).map((c) => `${c.groupId}:${c.id}`).sort().join(",")}`;

// Check a member's lines against the real menu and options; return priced, normalised lines.
async function priceLines(group, memberId, lines) {
  const menu = await getMenu(group.restaurant.id, group.addressId);
  const idx = menuIndex(menu);
  const out = new Map();
  for (const raw of Array.isArray(lines) ? lines : []) {
    const item = idx.get(String(raw.id));
    const qty = Math.max(0, Math.min(20, Math.round(Number(raw.qty) || 0)));
    if (!item || !qty) continue;
    if (!item.inStock) throw httpError(400, `${item.name} is out of stock.`);
    let price = item.price, choices = [], label = "";
    if (item.hasVariants) {
      const opts = await getOptions(group.restaurant.id, item.id, group.addressId);
      for (const g of opts.groups) {
        const want = (raw.choices || []).find((c) => String(c.groupId) === g.groupId);
        const pick = g.choices.find((c) => c.id === String(want?.id)) || g.choices.find((c) => c.isDefault) || g.choices[0];
        choices.push({ groupId: g.groupId, id: pick.id, name: pick.name, format: g.format });
        // "combination" pricing: the chosen size's price is the dish price; otherwise it's an add-on amount.
        price = opts.priceModel === "combination" ? pick.price || price : price + pick.price;
      }
      label = choices.map((c) => c.name).join(", ");
    }
    const activeIds = new Set(group.members.filter((x) => x.rsvp !== "out").map((x) => x.id));
    const requested = Array.isArray(raw.sharedWith) ? raw.sharedWith.map(String).filter((id) => activeIds.has(id)) : [];
    const sharedWith = [...new Set([...(requested.length ? requested : [memberId]), memberId].filter((id) => activeIds.has(id)))];
    // Sharing is available in Split mode. Treat mode keeps the stored selection harmlessly
    // so switching modes back does not erase a group's split setup.
    const line = { id: item.id, name: item.name, isVeg: item.isVeg, imageUrl: item.imageUrl, choices, label, price, qty, sharedWith };
    const k = lineKey(line);
    if (out.has(k)) out.get(k).qty += qty; else out.set(k, line);
  }
  return [...out.values()].map((l) => ({ ...l, key: lineKey(l), lineTotal: l.price * l.qty }));
}
const subtotal = (lines) => lines.reduce((s, l) => s + l.lineTotal, 0);

// ---------- groups ----------
// Squad Credits are an illustrative prototype assumption, not an official Swiggy offer.
export const CREDITS = { perMember: 30, firstOrderBonus: 50 };

// Three ways to pay: treat (host pays all), chipin (host covers up to ₹cap of each friend's share,
// friends pay the rest), split (everyone pays their own share).
const MODES = ["treat", "chipin", "split"];
const normMode = (m) => (MODES.includes(m) ? m : "split"); // older saved groups used "hangout"
for (const g of groups.values()) {
  g.mode = normMode(g.mode);
  if (g.mode === "treat") g.style = g.cap ? "cap" : "open"; else if (g.mode === "split") { g.style = null; g.cap = null; }
  g.pickup = g.pickup || { point: null, collectorId: null };
  g.name = g.name || `${g.members.find((m) => m.isHost)?.name || "Host"}'s ${g.mode === "treat" ? "Treat" : "Group Order"}`;
  for (const m of g.members) { m.paid = !!m.paid; m.newUser = !!m.newUser; m.rsvp = m.rsvp === "out" ? "out" : "in"; }
}

function applyMode(g, mode, cap) {
  const next = normMode(mode);
  const capN = Math.round(Number(cap) || 0);
  if (next === "treat" && capN && capN < 50) throw httpError(400, "Set a per-person limit of at least ₹50, or leave it empty.");
  if (next === "chipin" && !(capN >= 50)) throw httpError(400, "Chip-in needs an amount you'll cover per person (at least ₹50).");
  g.mode = next;
  g.cap = next === "split" ? null : capN || null;
  // style "cap" = a hard per-person limit (treat only); chip-in never blocks anyone, they just pay the extra.
  g.style = next === "treat" ? (g.cap ? "cap" : "open") : next === "chipin" ? "chipin" : null;
}

export function createGroup({ name, hostName, mode, cap, occasion, closesAt, pickup, restaurant, addressId, addressLine }) {
  if (!restaurant?.id) throw httpError(400, "Pick a restaurant first.");
  if (!addressId) throw httpError(400, "Choose a delivery address.");
  const hn = String(hostName || "").trim().slice(0, 30);
  if (!hn) throw httpError(400, "Add your name.");
  const close = closesAt ? new Date(closesAt) : null;
  if (close && (isNaN(close) || close < Date.now())) throw httpError(400, "The closing time has already passed.");
  const host = { id: shortId(), name: hn, token: token(), isHost: true, diet: null, lines: [], done: false, rsvp: "in", paid: false, newUser: false, joinedAt: Date.now() };
  const g = {
    id: shortId(), createdAt: Date.now(), hostToken: host.token, name: "", mode: "split", style: null, cap: null,
    occasion: occasion || null, closesAt: close ? close.toISOString() : null, locked: false, completed: false,
    restaurant, addressId, addressLine: addressLine || null, members: [host], cart: null,
    pickup: { point: String(pickup || "").trim().slice(0, 60) || null, collectorId: null },
  };
  applyMode(g, mode, cap);
  g.name = String(name || "").trim().slice(0, 50) || `${hn}'s ${g.mode === "split" ? "Group Order" : occasion ? `${occasion} Treat` : "Treat"}`;
  groups.set(g.id, g);
  save();
  return { group: g, member: host };
}

export function getGroup(id) {
  const g = groups.get(id);
  if (!g) throw httpError(404, "This group order doesn't exist any more.");
  // Ordering closes on its own at the deadline.
  if (g.closesAt && !g.locked && Date.now() > Date.parse(g.closesAt)) { g.locked = true; save(); }
  return g;
}
function auth(g, memberId, tok) {
  const m = g.members.find((x) => x.id === memberId);
  if (!m || m.token !== tok) throw httpError(403, "You can only change your own order.");
  return m;
}
const isHost = (g, tok) => !!tok && tok === g.hostToken;
function requireHost(g, tok, what) { if (!isHost(g, tok)) throw httpError(403, `Only the host can ${what}.`); }
// Any change to what's being ordered makes the old cart (and its payments) out of date.
function invalidate(g) { g.cart = null; g.completed = false; for (const m of g.members) m.paid = false; }

export function joinGroup(id, { name, diet, newUser }) {
  const g = getGroup(id);
  const clean = String(name || "").trim().slice(0, 30);
  if (!clean) throw httpError(400, "Please add your name.");
  if (g.locked) throw httpError(409, "Ordering for this group has closed.");
  if (g.members.length >= 30) throw httpError(409, "This group is full.");
  let n = clean, k = 2;
  while (g.members.some((x) => x.name.toLowerCase() === n.toLowerCase())) n = `${clean} ${k++}`;
  const m = { id: shortId(), name: n, token: token(), isHost: false, diet: diet === "veg" ? "veg" : diet === "non-veg" ? "non-veg" : null, lines: [], done: false, rsvp: "in", paid: false, newUser: !!newUser, joinedAt: Date.now() };
  g.members.push(m);
  save();
  return { group: g, member: m };
}

export async function setMemberLines(id, memberId, tok, lines) {
  const g = getGroup(id);
  const host = isHost(g, tok);
  const m = host ? g.members.find((x) => x.id === memberId) : auth(g, memberId, tok);
  if (!m) throw httpError(404, "Member not found.");
  if (g.locked && !host) throw httpError(409, "Ordering for this group has closed.");
  const priced = await priceLines(g, m.id, lines);
  if (g.style === "cap" && !m.isHost && subtotal(priced) > g.cap) throw httpError(400, `That's over your ₹${g.cap} limit (₹${subtotal(priced)}).`);
  m.lines = priced.map(({ lineTotal, key, ...l }) => l);
  m.done = false;
  invalidate(g);
  save();
  return g;
}

export function setMemberStatus(id, memberId, tok, { done, diet, paid }) {
  const g = getGroup(id);
  const host = isHost(g, tok);
  const m = host ? g.members.find((x) => x.id === memberId) : auth(g, memberId, tok);
  if (!m) throw httpError(404, "Member not found.");
  if (done !== undefined) m.done = !!done;
  if (diet !== undefined) m.diet = diet === "veg" ? "veg" : diet === "non-veg" ? "non-veg" : null;
  if (paid !== undefined) {
    if (g.mode === "treat" || !g.cart) throw httpError(409, "Payments are tracked once a split or chip-in bill is ready.");
    m.paid = !!paid; // demo only: no money moves
  }
  save();
  return g;
}

export function removeMember(id, tok, memberId) {
  const g = getGroup(id);
  requireHost(g, tok, "remove people");
  const before = g.members.length;
  g.members = g.members.filter((m) => m.isHost || m.id !== memberId);
  if (g.pickup?.collectorId === memberId) g.pickup.collectorId = null;
  for (const m of g.members) for (const line of m.lines) {
    if (Array.isArray(line.sharedWith)) line.sharedWith = line.sharedWith.filter((id) => id !== memberId);
  }
  if (g.members.length !== before) invalidate(g);
  save();
  return g;
}

export function setLocked(id, tok, locked) {
  const g = getGroup(id);
  requireHost(g, tok, "close ordering");
  g.locked = !!locked;
  if (!locked && g.closesAt && Date.now() > Date.parse(g.closesAt)) g.closesAt = null; // reopening clears a passed deadline
  save();
  return g;
}

export function setMode(id, tok, { mode, cap }) {
  const g = getGroup(id);
  requireHost(g, tok, "change how the bill is paid");
  applyMode(g, mode, cap);
  for (const m of g.members) m.paid = false; // the cart and prices stay the same; only who pays changes
  save();
  return g;
}

// Gate pickup: delivery partners can't enter the halls, so one person collects at one point.
// The host sets the point and can pick anyone; a member can volunteer (or step back) themselves.
// This is shared with the group only; it is not sent to Swiggy.
export function setPickup(id, tok, { point, collectorId }) {
  const g = getGroup(id);
  const host = isHost(g, tok);
  const me = g.members.find((m) => m.token === tok);
  if (!me) throw httpError(403, "Join the group first.");
  if (point !== undefined) {
    if (!host) throw httpError(403, "Only the host can set the pickup point.");
    g.pickup.point = String(point || "").trim().slice(0, 60) || null;
  }
  if (collectorId !== undefined) {
    const target = collectorId ? g.members.find((m) => m.id === collectorId) : null;
    if (collectorId && !target) throw httpError(404, "Member not found.");
    if (!host && collectorId && collectorId !== me.id) throw httpError(403, "You can only volunteer yourself.");
    if (!host && !collectorId && g.pickup.collectorId !== me.id) throw httpError(403, "Only the host can change who collects.");
    g.pickup.collectorId = target ? target.id : null;
  }
  save();
  return g;
}

export function setCompleted(id, tok, completed) {
  const g = getGroup(id);
  requireHost(g, tok, "mark the order");
  if (completed && !g.cart) throw httpError(409, "Update the Swiggy cart first.");
  g.completed = !!completed; // demo only: we can't see orders placed in the Swiggy app
  save();
  return g;
}

// Everything the group orders, merged into one list of cart lines.
function orderLines(g) {
  const merged = new Map();
  for (const m of g.members.filter((x) => x.rsvp !== "out")) for (const l of m.lines) {
    const k = lineKey(l);
    const cur = merged.get(k) || { ...l, qty: 0 };
    cur.qty += l.qty;
    merged.set(k, cur);
  }
  return [...merged.values()];
}

// Put the group's order into the host's real Swiggy cart. This never places an order.
export async function buildCart(id, tok) {
  const g = getGroup(id);
  requireHost(g, tok, "update the Swiggy cart");
  const lines = orderLines(g);
  if (!lines.length) throw httpError(400, "Nobody has added anything yet.");
  const cartItems = lines.map((l) => {
    const item = { menu_item_id: l.id, quantity: l.qty };
    const v2 = (l.choices || []).filter((c) => c.format !== "legacy").map((c) => ({ group_id: c.groupId, variation_id: c.id }));
    const legacy = (l.choices || []).filter((c) => c.format === "legacy").map((c) => ({ group_id: c.groupId, variation_id: c.id }));
    if (v2.length) item.variantsV2 = v2;
    if (legacy.length) item.variants = legacy;
    return item;
  });
  const upd = await callTool("food", "update_food_cart", { restaurantId: g.restaurant.id, restaurantName: g.restaurant.name, addressId: g.addressId, cartItems });
  let view = null;
  try { view = await callTool("food", "get_food_cart", { addressId: g.addressId, restaurantName: g.restaurant.name }); } catch { /* use update response */ }
  readCart(g, view?.data || upd?.data || view || upd || {}, upd?.statusMessage, lines, { get: view, update: upd });
  g.cart.coupons = await fetchCoupons(g);
  g.completed = false;
  for (const m of g.members) m.paid = false;
  save();
  return g;
}

// Turn Swiggy's cart response into g.cart: lines, pricing, offers, and anything Swiggy didn't add.
function readCart(g, d, statusMessage, lines = orderLines(g), responses = {}) {
  const items = (d.items || []).map((i) => {
    const choices = (i.variants || i.variantsV2 || []).map((v) => ({ groupId: String(v.group_id ?? v.groupId), id: String(v.variation_id ?? v.variationId), name: v.name }));
    return { key: lineKey({ id: String(i.menu_item_id), choices }), id: String(i.menu_item_id), name: i.name, qty: Number(i.quantity) || 0, total: Number(i.final_price ?? i.subtotal ?? i.total) || 0, subtotal: Number(i.subtotal) || null, label: choices.map((c) => c.name).filter(Boolean).join(", "), imageUrl: i.imageUrl || null, isVeg: String(i.is_veg) === "1" };
  });
  const pricing = d.pricing || null;
  if (!pricing || !items.length) {
    const getShape = responses.get === undefined ? "not used" : responseShape(responses.get);
    const updateShape = responses.update === undefined ? responseShape(d) : responseShape(responses.update);
    const status = statusMessage ? ` Swiggy said: ${String(statusMessage).slice(0, 120)}` : "";
    throw httpError(502, `Swiggy cart response was missing items/pricing (get_food_cart: ${getShape}; update_food_cart: ${updateShape}).${status}`);
  }
  // Show each line at its pre-discount cart price so lines add up to Swiggy's item total; discounts are shown once.
  for (const i of items) i.listTotal = Number(i.subtotal) || i.total;
  if (Math.abs(items.reduce((s, i) => s + i.listTotal, 0) - Number(pricing.item_total || 0)) > 1) for (const i of items) i.listTotal = i.total;
  const missing = lines.filter((l) => !matchCart(items, l)).map((l) => l.name + (l.label ? ` (${l.label})` : ""));
  const offers = d.offers || {};
  // Real savings Swiggy already gives this cart. A coupon only counts once coupon_discount > 0;
  // with 0 it is just Swiggy's suggestion, not applied (per Swiggy MCP's own note).
  const couponDiscount = Number(offers.coupon_discount) || 0;
  // Swiggy spreads a coupon across the line prices, so take the coupon out to get the restaurant's own deals.
  const lineCuts = items.reduce((s, i) => s + (Number(i.subtotal) || i.total) - i.total, 0);
  const itemDeals = Math.max(0, Math.round(lineCuts - couponDiscount));
  const savings = {
    coupon: couponDiscount > 0 ? { code: offers.coupon_applied || null, amount: Math.round(couponDiscount) } : null,
    itemDeals, // sum of pre-discount line prices minus what Swiggy charges for them
    freeDelivery: !!offers.free_delivery_applied,
  };
  g.cart = { at: Date.now(), items, pricing, offers, missing, savings, coupons: g.cart?.coupons || null };
}

// Live Swiggy coupons for this restaurant and cart. Best effort: a failure just means none to show.
// Swiggy MCP returns cash-on-delivery-valid coupons only ("filter_applied": "COD only").
async function fetchCoupons(g) {
  try {
    const r = await callTool("food", "fetch_food_coupons", { restaurantId: g.restaurant.id, addressId: g.addressId });
    const d = r?.data || r || {};
    const list = [];
    for (const sec of d.coupon_sections || d.sections || []) {
      for (const c of sec.coupons || sec.offers || sec.items || []) {
        // Live shape: { id, applicable, title: "FLAT100", subtitle: "Save ₹99 on this order!" }; the code is the title.
        const code = c.code || c.couponCode || c.coupon_code || (/^[A-Z0-9_-]{3,30}$/.test(String(c.title || "").trim()) ? String(c.title).trim() : null);
        if (!code) continue;
        const ok = c.applicable ?? c.is_applicable ?? c.isApplicable ?? c.valid ?? null;
        const text = String(c.subtitle || c.sub_title || c.description || "");
        const saveMatch = text.match(/₹\s?([\d,]+)/);
        list.push({
          code: String(code),
          title: String(text || (c.title !== code ? c.title : "") || "").slice(0, 120),
          detail: String(c.description && c.subtitle ? c.description : "").slice(0, 160),
          discount: Math.round(Number(c.discount_amount ?? c.discountAmount ?? c.discount ?? (saveMatch ? saveMatch[1].replace(/,/g, "") : 0))) || null,
          applicable: ok === null ? null : !!ok,
          message: String(c.message || c.applicability_message || c.reason || c.unapplicable_reason || "").slice(0, 160),
          section: String(sec.title || sec.name || sec.header || "").slice(0, 60),
        });
      }
    }
    return { at: Date.now(), list, total: d.summary?.total_coupons ?? list.length, filter: d.summary?.filter_applied || null };
  } catch (e) {
    return { at: Date.now(), list: [], total: 0, error: "Couldn't load coupons from Swiggy." };
  }
}

// Apply a coupon to the host's real Swiggy cart, then re-read the cart so the bill uses Swiggy's new total.
export async function applyCoupon(id, tok, code) {
  const g = getGroup(id);
  requireHost(g, tok, "apply a coupon");
  if (!g.cart) throw httpError(409, "Update the Swiggy cart first.");
  const couponCode = String(code || "").trim().toUpperCase().slice(0, 30);
  if (!/^[A-Z0-9_-]{2,30}$/.test(couponCode)) throw httpError(400, "Enter a valid coupon code.");
  let res;
  try { res = await callTool("food", "apply_food_coupon", { couponCode, addressId: g.addressId }); }
  catch (e) { throw httpError(400, `Swiggy didn't accept ${couponCode}: ${e.message}`); }
  let view = null;
  try { view = await callTool("food", "get_food_cart", { addressId: g.addressId, restaurantName: g.restaurant.name }); } catch { /* fall back to apply response */ }
  readCart(g, view?.data || res?.data || view || res || {}, res?.statusMessage);
  for (const m of g.members) m.paid = false;
  g.completed = false;
  save();
  if (!g.cart.savings.coupon) {
    const why = res?.statusMessage || res?.message || res?.data?.message || "";
    throw httpError(400, `Swiggy didn't apply ${couponCode}${why && !/success/i.test(why) ? `: ${why}` : ". The cart doesn't qualify for it."}`);
  }
  return g;
}

export async function refreshCoupons(id, tok) {
  const g = getGroup(id);
  requireHost(g, tok, "check coupons");
  if (!g.cart) throw httpError(409, "Update the Swiggy cart first.");
  g.cart.coupons = await fetchCoupons(g);
  save();
  return g;
}

// Find the cart line for one of our lines. Some restaurants add their own default option
// (e.g. "With extra cheese") to dishes listed without options, so fall back to the dish id.
function matchCart(items, line) {
  return items.find((i) => i.key === lineKey(line)) || (!(line.choices || []).length ? items.find((i) => i.id === line.id) : null) || null;
}

// Who pays what. Each person's food is Swiggy's cart price for their own dishes (after item discounts).
// Delivery, taxes and bill-level discounts are shared in proportion to each person's food.
// Shares are whole rupees and always add up to Swiggy's "to pay"; the host absorbs the rounding.
function bill(g) {
  const { items, pricing } = g.cart;
  const toPay = Math.round(Number(pricing.to_pay) || 0);
  const unitOf = (l) => { const i = matchCart(items, l); return i && i.qty ? i.total / i.qty : l.price; };
  const active = g.members.filter((m) => m.rsvp !== "out");
  const activeIds = new Set(active.map((m) => m.id));
  const foodByMember = new Map();
  const itemsByMember = new Map();
  for (const owner of active) for (const l of owner.lines) {
    const ids = [...new Set([...(Array.isArray(l.sharedWith) ? l.sharedWith : []), owner.id].filter((id) => activeIds.has(id)))];
    const share = (unitOf(l) * l.qty) / Math.max(1, ids.length);
    for (const id of ids) {
      foodByMember.set(id, (foodByMember.get(id) || 0) + share);
      if (id === owner.id) itemsByMember.set(id, (itemsByMember.get(id) || 0) + l.qty);
    }
  }
  const rows = active.filter((m) => foodByMember.has(m.id)).map((m) => ({
    memberId: m.id, name: m.name, isHost: m.isHost, paid: m.isHost || m.paid,
    items: itemsByMember.get(m.id) || 0,
    food: foodByMember.get(m.id) || 0,
  }));
  const food = rows.reduce((s, r) => s + r.food, 0);
  const extras = toPay - food;
  for (const r of rows) { r.extras = food ? (extras * r.food) / food : 0; r.share = Math.round(r.food + r.extras); }
  const hostRow = rows.find((r) => r.isHost) || rows[0];
  if (hostRow) hostRow.share += toPay - rows.reduce((s, r) => s + r.share, 0);
  for (const r of rows) { r.food = Math.round(r.food); r.extras = r.share - r.food; } // keep food + extras = share exactly
  // What each friend pays back to the host, by mode. The host pays Swiggy and keeps the rest.
  for (const r of rows) {
    if (r.isHost) continue;
    r.covered = g.mode === "treat" ? r.share : g.mode === "chipin" ? Math.min(g.cap || 0, r.share) : 0;
    r.owes = r.share - r.covered;
    if (!r.owes) r.paid = true;
  }
  if (hostRow) { hostRow.covered = 0; hostRow.owes = 0; }
  const others = rows.filter((r) => !r.isHost);
  const hostPays = toPay - others.reduce((s, r) => s + r.owes, 0); // host's net cost after friends pay back
  const discount = Math.round(Number(pricing.item_total || 0) + Number(pricing.delivery_charge || 0) + Number(pricing.taxes_and_charges || 0) - Number(pricing.to_pay || 0));
  // The host pays Swiggy; friends owe the host their shares (demo status only).
  const owed = others.reduce((s, r) => s + r.owes, 0);
  const collected = others.filter((r) => r.paid).reduce((s, r) => s + r.owes, 0);
  const covered = others.reduce((s, r) => s + r.covered, 0);
  return { toPay, food: Math.round(food), extras: Math.round(extras), discount: Math.max(0, discount), rows, owed, collected, pending: owed - collected, covered, hostPays };
}

// What anyone in the group may see (no tokens).
export function publicView(g, tok) {
  const members = g.members.map((m) => ({
    id: m.id, name: m.name, isHost: m.isHost, diet: m.diet, done: m.done, rsvp: m.rsvp, paid: m.isHost || m.paid, newUser: m.newUser,
    lines: m.lines.map((l) => ({ ...l, lineTotal: l.price * l.qty })), subtotal: m.lines.reduce((s, l) => s + l.price * l.qty, 0),
    items: m.lines.reduce((s, l) => s + l.qty, 0),
  }));
  const active = members.filter((m) => m.rsvp !== "out");
  const b = g.cart ? bill(g) : null;
  const credits = b ? {
    status: g.completed ? "credited" : "pending", ...CREDITS,
    // Eligible: everyone with food in this order, plus the host (who places it).
    rows: active.filter((m) => m.isHost || m.lines.length).map((m) => ({ memberId: m.id, name: m.name, isHost: m.isHost, base: CREDITS.perMember, bonus: m.newUser ? CREDITS.firstOrderBonus : 0, total: CREDITS.perMember + (m.newUser ? CREDITS.firstOrderBonus : 0) })),
  } : null;
  return {
    id: g.id, name: g.name, mode: g.mode, style: g.style, cap: g.cap, occasion: g.occasion, closesAt: g.closesAt, locked: g.locked, completed: !!g.completed, pickup: g.pickup,
    restaurant: g.restaurant, addressLine: g.addressLine, members,
    totals: {
      joined: active.length, added: active.filter((m) => m.lines.length).length, done: active.filter((m) => m.done).length,
      items: active.reduce((s, m) => s + m.items, 0), menu: active.reduce((s, m) => s + m.subtotal, 0),
      newUsers: active.filter((m) => m.newUser).length, // guests new to Swiggy: the acquisition the group brings in
    },
    cart: g.cart, bill: b, credits, isHost: isHost(g, tok), now: Date.now(),
  };
}
