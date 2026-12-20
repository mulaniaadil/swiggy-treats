import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import QRCode from "qrcode";
import { startLogin, finishLogin, isLoggedIn, logout, callTool } from "./swiggy.js";
import { searchRestaurants, getMenu, getOptions, createGroup, getGroup, joinGroup, setMemberLines, setMemberStatus, removeMember, setLocked, setMode, setPickup, setCompleted, buildCart, applyCoupon, refreshCoupons, publicView, CREDITS } from "./groups.js";
import { logs, logsSince } from "./log.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, "..", "public");
const app = express();
app.use(express.json());
app.use(express.static(PUBLIC));

const PORT = process.env.PORT || 3000;
const addressBook = new Map(); // addressId -> line, from get_addresses

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (e) {
    const msg = String(e.message || e);
    if (msg === "NOT_LOGGED_IN") return res.status(401).json({ error: "The host's Swiggy session ended. Connect Swiggy again." });
    res.status(e.status || 500).json({ error: msg });
  }
};
const tok = (req) => String(req.get("x-token") || "");

// ---------- Swiggy login (host account) ----------
app.get("/login", async (req, res) => {
  try { res.redirect(await startLogin()); } catch (e) { res.status(500).send(`Could not start Swiggy login: ${e.message}`); }
});
app.get("/callback", async (req, res) => {
  try {
    if (req.query.error) throw new Error(String(req.query.error_description || req.query.error));
    await finishLogin(String(req.query.code), String(req.query.state));
    res.redirect("/?connected=1");
  } catch (e) {
    res.status(500).send(`Swiggy login failed: ${e.message} <p><a href="/login">Try again</a></p>`);
  }
});
app.post("/api/logout", wrap(async () => { logout(); return { ok: true }; }));
app.get("/api/status", wrap(async () => ({ swiggy: isLoggedIn() })));
app.get("/api/logs", (req, res) => {
  if (req.query.from) {
    const from = Number(req.query.from), to = Number(req.query.to) || Infinity;
    return res.json(logs.filter((l) => l.id > from && l.id <= to));
  }
  res.json(logsSince(Number(req.query.since) || 0));
});

// ---------- host setup ----------
app.get("/api/addresses", wrap(async () => {
  const data = await callTool("food", "get_addresses", {});
  const addresses = (data.addresses || []).map((a) => ({ id: a.id, label: a.addressTag || a.addressCategory || "Saved", line: String(a.addressLine || "").replace(/^[^:]{1,30}:\s*/, "") }));
  for (const a of addresses) addressBook.set(a.id, a.line);
  return { addresses, defaultId: data.resolution?.defaultAddressId || addresses[0]?.id || null };
}));
app.get("/api/restaurants", wrap(async (req) => {
  if (!req.query.addressId) throw Object.assign(new Error("Choose a delivery address."), { status: 400 });
  return { restaurants: await searchRestaurants(String(req.query.q || "").slice(0, 80), String(req.query.addressId)) };
}));
app.post("/api/groups", wrap(async (req) => {
  const b = req.body || {};
  const { group, member } = createGroup({ ...b, addressLine: addressBook.get(b.addressId) || null });
  return { id: group.id, memberId: member.id, token: member.token };
}));

// ---------- group (everyone with the link) ----------
app.get("/api/groups/:id", wrap(async (req) => publicView(getGroup(req.params.id), tok(req))));
app.get("/api/groups/:id/menu", wrap(async (req) => {
  const g = getGroup(req.params.id);
  return getMenu(g.restaurant.id, g.addressId);
}));
app.get("/api/groups/:id/options/:itemId", wrap(async (req) => {
  const g = getGroup(req.params.id);
  return getOptions(g.restaurant.id, req.params.itemId, g.addressId);
}));
app.post("/api/groups/:id/join", wrap(async (req) => {
  const { group, member } = joinGroup(req.params.id, req.body || {});
  return { memberId: member.id, token: member.token, group: publicView(group) };
}));
app.put("/api/groups/:id/members/:mid/lines", wrap(async (req) => publicView(await setMemberLines(req.params.id, req.params.mid, tok(req), req.body?.lines), tok(req))));
app.post("/api/groups/:id/members/:mid/status", wrap(async (req) => publicView(setMemberStatus(req.params.id, req.params.mid, tok(req), req.body || {}), tok(req))));

// ---------- host only ----------
app.post("/api/groups/:id/mode", wrap(async (req) => publicView(setMode(req.params.id, tok(req), req.body || {}), tok(req))));
app.post("/api/groups/:id/pickup", wrap(async (req) => publicView(setPickup(req.params.id, tok(req), req.body || {}), tok(req))));
app.post("/api/groups/:id/complete", wrap(async (req) => publicView(setCompleted(req.params.id, tok(req), req.body?.completed), tok(req))));
app.delete("/api/groups/:id/members/:mid", wrap(async (req) => publicView(removeMember(req.params.id, tok(req), req.params.mid), tok(req))));
app.post("/api/groups/:id/lock", wrap(async (req) => publicView(setLocked(req.params.id, tok(req), req.body?.locked), tok(req))));
app.post("/api/groups/:id/coupon", wrap(async (req) => publicView(await applyCoupon(req.params.id, tok(req), req.body?.code), tok(req))));
app.post("/api/groups/:id/coupons/refresh", wrap(async (req) => publicView(await refreshCoupons(req.params.id, tok(req)), tok(req))));
app.post("/api/groups/:id/cart", wrap(async (req) => publicView(await buildCart(req.params.id, tok(req)), tok(req))));

// QR code for a group's own invite link (SVG). Only encodes this server's /g/<id> links.
app.get("/api/groups/:id/qr.svg", async (req, res) => {
  try {
    getGroup(req.params.id);
    const url = `${req.protocol}://${req.get("host")}/g/${req.params.id}`;
    res.type("image/svg+xml").send(await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#1C1F26", light: "#FFFFFF" } }));
  } catch (e) { res.status(e.status || 500).send(""); }
});
app.get("/api/credits", (req, res) => res.json(CREDITS));

app.get("/g/:id", (req, res) => res.sendFile(path.join(PUBLIC, "group.html")));

app.listen(PORT, () => {
  console.log(`Swiggy Group Orders prototype running at http://localhost:${PORT}`);
  console.log(`Swiggy: ${isLoggedIn() ? "connected" : "not connected"}`);
});
