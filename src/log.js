// Live call log shown in the "Under the hood" panel of the prototype.
let nextId = 1;
export const logs = [];

export function logStart(source, tool, args) {
  const entry = { id: nextId++, t: Date.now(), source, tool, args: args ?? {}, status: "running" };
  logs.push(entry);
  if (logs.length > 300) logs.shift();
  return entry;
}

export function logEnd(entry, ok, note) {
  entry.status = ok ? "ok" : "error";
  entry.ms = Date.now() - entry.t;
  entry.note = note;
}

export function logsSince(id) {
  return logs.filter((l) => l.id > id || l.status === "running");
}
