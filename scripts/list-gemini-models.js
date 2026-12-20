// Lists Gemini models your key can use for generateContent.
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

if (!process.env.GEMINI_API_KEY) { console.log("Set GEMINI_API_KEY in .env first."); process.exit(1); }
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const pager = await ai.models.list();
for await (const m of pager) {
  if ((m.supportedActions || []).includes("generateContent") && /flash/i.test(m.name)) console.log(m.name.replace("models/", ""));
}
