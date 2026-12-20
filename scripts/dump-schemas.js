// Saves every Swiggy MCP tool name + input schema to schemas.json (run after connecting Swiggy in the app).
import "dotenv/config";
import fs from "node:fs";
import { listTools, SERVERS } from "../src/swiggy.js";

const out = {};
for (const server of Object.keys(SERVERS)) {
  try {
    out[server] = (await listTools(server)).map((t) => ({ name: t.name, inputSchema: t.inputSchema }));
    console.log(`${server}: ${out[server].length} tools`);
  } catch (e) {
    console.log(`${server}: failed (${e.message})`);
  }
}
fs.writeFileSync("schemas.json", JSON.stringify(out, null, 2));
console.log("Wrote schemas.json");
process.exit(0);
