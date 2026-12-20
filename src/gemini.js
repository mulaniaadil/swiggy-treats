// Gemini helper: JSON-only answers, logged in the same activity log as the Swiggy calls.
// Free-tier models sometimes return 503 "high demand", so we retry once and then try a backup model.
import { GoogleGenAI } from "@google/genai";
import { logStart, logEnd } from "./log.js";

export const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const BACKUP = process.env.GEMINI_BACKUP_MODEL || "gemini-3.1-flash-lite";
const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

export const geminiReady = () => Boolean(ai);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retryable = (e) => /503|UNAVAILABLE|high demand|429|RESOURCE_EXHAUSTED|overloaded/i.test(String(e?.message || e));

async function once(model, purpose, prompt) {
  const entry = logStart("gemini", purpose, { model });
  try {
    const r = await ai.models.generateContent({ model, contents: prompt, config: { responseMimeType: "application/json", temperature: 0.3 } });
    const json = JSON.parse(r.text);
    logEnd(entry, true, "ok");
    return json;
  } catch (e) {
    logEnd(entry, false, String(e.message || e).slice(0, 200));
    throw e;
  }
}

export async function askJSON(purpose, prompt) {
  if (!ai) throw new Error("GEMINI_API_KEY not set");
  const attempts = [MODEL, MODEL, BACKUP].filter((m, i, a) => m && (i < 2 || m !== a[0]));
  let lastErr;
  for (let i = 0; i < attempts.length; i++) {
    try {
      return await once(attempts[i], purpose, prompt);
    } catch (e) {
      lastErr = e;
      if (!retryable(e)) throw e;
      await sleep(600 * (i + 1));
    }
  }
  throw lastErr;
}
