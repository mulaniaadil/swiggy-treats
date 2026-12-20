// Swiggy MCP connection: OAuth 2.1 + PKCE login, one MCP client per server,
// and a hard allowlist so the prototype can never place an order or book a table.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { logStart, logEnd } from "./log.js";

const BASE = "https://mcp.swiggy.com";
export const SERVERS = {
  food: `${BASE}/food`,
  im: `${BASE}/im`,
  dineout: `${BASE}/dineout`,
  scenes: `${BASE}/scenes`,
};
const PORT = process.env.PORT || 3000;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
const AUTH_FILE = path.resolve(".swiggy-auth.json"); // local only, git-ignored

// Read-only tools plus cart edits. Nothing here places an order, pays, or books.
const ALLOWED_TOOLS = new Set([
  // Food
  "get_addresses", "search_restaurants", "get_restaurant_menu", "search_menu",
  "update_food_cart", "get_food_cart", "flush_food_cart", "fetch_food_coupons", "apply_food_coupon",
  // Instamart
  "search_products", "your_go_to_items", "update_cart", "get_cart",
  // Dineout
  "search_restaurants_dineout", "get_restaurant_details", "get_available_slots",
  // Scenes
  "discover_events", "get_events_collection", "get_event_details",
]);

// ---------- token store ----------
let store = {};
try { store = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")); } catch { store = {}; }
const saveStore = () => fs.writeFileSync(AUTH_FILE, JSON.stringify(store, null, 2));

let meta;
async function discover() {
  if (meta) return meta;
  const fallback = {
    authorization_endpoint: `${BASE}/auth/authorize`,
    token_endpoint: `${BASE}/auth/token`,
    registration_endpoint: `${BASE}/auth/register`,
  };
  try {
    const r = await fetch(`${BASE}/.well-known/oauth-authorization-server`);
    meta = r.ok ? { ...fallback, ...(await r.json()) } : fallback;
  } catch {
    meta = fallback;
  }
  return meta;
}

async function ensureClientRegistered() {
  if (store.clientId && store.redirectUri === REDIRECT_URI) return store.clientId;
  const m = await discover();
  const r = await fetch(m.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Swiggy Treats (local prototype)",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.client_id) throw new Error(`Client registration failed (${r.status}): ${JSON.stringify(j)}`);
  store.clientId = j.client_id;
  store.redirectUri = REDIRECT_URI;
  saveStore();
  return store.clientId;
}

const pending = new Map(); // state -> code_verifier

export async function startLogin() {
  const clientId = await ensureClientRegistered();
  const m = await discover();
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("base64url");
  pending.set(state, verifier);
  const u = new URL(m.authorization_endpoint);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    scope: "mcp:tools",
  }).toString();
  return u.toString();
}

function saveTokens(j) {
  store.accessToken = j.access_token;
  if (j.refresh_token) store.refreshToken = j.refresh_token;
  store.expiresAt = Date.now() + (Number(j.expires_in) || 3600) * 1000;
  saveStore();
  resetClients();
}

export async function finishLogin(code, state) {
  const verifier = pending.get(state);
  if (!verifier) throw new Error("Login session expired or state mismatch. Please try connecting again.");
  pending.delete(state);
  const m = await discover();
  const r = await fetch(m.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT_URI,
      client_id: store.clientId,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Token exchange failed (${r.status}): ${j.error || ""} ${j.error_description || ""}`);
  saveTokens(j);
}

async function refresh() {
  if (!store.refreshToken) throw new Error("NOT_LOGGED_IN");
  const m = await discover();
  const r = await fetch(m.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "refresh_token", refresh_token: store.refreshToken, client_id: store.clientId }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    logout();
    throw new Error("NOT_LOGGED_IN");
  }
  saveTokens(j);
}

async function accessToken() {
  if (!store.accessToken) throw new Error("NOT_LOGGED_IN");
  if (Date.now() > (store.expiresAt || 0) - 60_000) await refresh();
  return store.accessToken;
}

export function isLoggedIn() {
  return Boolean(store.accessToken);
}

export function logout() {
  delete store.accessToken;
  delete store.refreshToken;
  delete store.expiresAt;
  saveStore();
  resetClients();
}

// ---------- MCP clients ----------
const clients = {};
function resetClients() {
  for (const k of Object.keys(clients)) {
    clients[k].client.close().catch(() => {});
    delete clients[k];
  }
}

async function getClient(server) {
  const token = await accessToken();
  const cached = clients[server];
  if (cached && cached.token === token) return cached.client;
  if (cached) cached.client.close().catch(() => {});
  const transport = new StreamableHTTPClientTransport(new URL(SERVERS[server]), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: "swiggy-treats-prototype", version: "0.1.0" });
  await client.connect(transport);
  clients[server] = { client, token };
  return client;
}

function isAuthError(e) {
  const s = String(e?.message || e) + String(e?.code || "");
  return /401|419|-32001|unauthori[sz]ed|invalid_token|Cannot resolve session/i.test(s);
}

// Read the tool result the way Swiggy's docs describe:
// structuredContent first; otherwise the first text block is a {success, data, message} envelope.
function unwrap(res) {
  let sc = res.structuredContent;
  if (!sc) {
    const text = res.content?.find((c) => c.type === "text")?.text;
    try { sc = JSON.parse(text); } catch { sc = { text }; }
  }
  if (res.isError || sc?.success === false) {
    const msg = sc?.error?.message || sc?.message || sc?.text || res.content?.[0]?.text || "Swiggy tool error";
    throw new Error(msg);
  }
  // Keep a successful envelope when data is explicitly null so callers can
  // distinguish an empty Swiggy response from a missing/unwrapped payload.
  return sc?.data !== undefined && sc.data !== null ? sc.data : sc;
}

function summarize(data) {
  if (data === null) return "null";
  if (data === undefined) return "undefined";
  if (typeof data !== "object") return typeof data;
  const parts = [];
  const walk = (value, prefix = "", depth = 0) => {
    if (!value || typeof value !== "object" || depth > 2) return;
    for (const [k, v] of Object.entries(value)) {
      const name = prefix ? `${prefix}.${k}` : k;
      if (Array.isArray(v)) parts.push(`${v.length} ${name}`);
      else if (v && typeof v === "object") {
        parts.push(`${name} object`);
        walk(v, name, depth + 1);
      } else parts.push(`${name}:${typeof v}`);
    }
  };
  walk(data);
  return parts.length ? parts.slice(0, 8).join(", ") : "empty object";
}

export async function callTool(server, name, args = {}) {
  if (!ALLOWED_TOOLS.has(name)) throw new Error(`Blocked in prototype: ${name} (no real orders or bookings)`);
  const entry = logStart(`swiggy/${server}`, name, args);
  const run = async () => unwrap(await (await getClient(server)).callTool({ name, arguments: args }));
  try {
    let data;
    try {
      data = await run();
    } catch (e) {
      if (!isAuthError(e)) throw e;
      resetClients();
      await refresh();
      data = await run();
    }
    logEnd(entry, true, summarize(data));
    return data;
  } catch (e) {
    logEnd(entry, false, String(e.message || e).slice(0, 200));
    throw e;
  }
}

export async function listTools(server) {
  const client = await getClient(server);
  const out = [];
  let cursor;
  do {
    const r = await client.listTools(cursor ? { cursor } : {});
    out.push(...r.tools);
    cursor = r.nextCursor;
  } while (cursor);
  return out;
}
