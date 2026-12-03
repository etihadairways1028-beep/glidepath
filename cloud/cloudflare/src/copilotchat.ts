/**
 * The copilot conversation, kept in the account so it's the same on the iPad, on the PC and in the
 * cockpit panel inside MSFS. Only the last 200 lines are kept; "Clear" removes them all.
 */
type DB = D1Database;
export interface ChatLine { id: number; at: number; who: "you" | "fo"; text: string; src: string | null }
const SOURCES = new Set(["ipad", "phone", "pc", "sim", "web"]);

export async function chatList(db: DB, userId: string, after = 0): Promise<ChatLine[]> {
  const r = await db.prepare("SELECT id, at, who, text, src FROM copilot_chat WHERE user_id = ? AND id > ? ORDER BY id DESC LIMIT 200").bind(userId, after).all<ChatLine>();
  return (r.results ?? []).reverse();
}

/** Add lines (the pilot's and the copilot's). Returns the stored lines. */
export async function chatAdd(db: DB, userId: string, lines: unknown): Promise<ChatLine[] | string> {
  const list = (Array.isArray(lines) ? lines : []).slice(0, 4);
  const clean: Array<{ who: "you" | "fo"; text: string; src: string | null }> = [];
  for (const l of list) {
    const o = (l ?? {}) as { who?: unknown; text?: unknown; src?: unknown };
    const who = o.who === "fo" ? "fo" : o.who === "you" ? "you" : null;
    const text = typeof o.text === "string" ? o.text.replace(/\s+/g, " ").trim().slice(0, 2000) : "";
    if (!who || !text) continue;
    clean.push({ who, text, src: typeof o.src === "string" && SOURCES.has(o.src) ? o.src : null });
  }
  if (!clean.length) return "Nothing to save.";
  const now = Date.now();
  const out: ChatLine[] = [];
  for (const [i, c] of clean.entries()) {
    const r = await db.prepare("INSERT INTO copilot_chat (user_id, at, who, text, src) VALUES (?, ?, ?, ?, ?) RETURNING id").bind(userId, now + i, c.who, c.text, c.src).first<{ id: number }>();
    out.push({ id: r?.id ?? 0, at: now + i, ...c });
  }
  // Keep the last 200.
  await db.prepare("DELETE FROM copilot_chat WHERE user_id = ? AND id NOT IN (SELECT id FROM copilot_chat WHERE user_id = ? ORDER BY id DESC LIMIT 200)").bind(userId, userId).run();
  return out;
}

export async function chatClear(db: DB, userId: string): Promise<void> {
  await db.prepare("DELETE FROM copilot_chat WHERE user_id = ?").bind(userId).run();
}
