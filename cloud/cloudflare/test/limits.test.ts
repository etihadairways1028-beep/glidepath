import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { aiChat, aiChatStream, transcribe, AI_SPENT, VOICE_SPENT, NEURON_BUDGET, NEURONS_PER_ANSWER, sttNeurons, outOfAllowance } from "../src/ai";

// What happens when the free Workers AI allowance runs out (10,000 Neurons a day for the account).
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async () => (db.prepare(sql).get(...(args as never[])) ?? null),
    run: async () => { db.prepare(sql).run(...(args as never[])); return { success: true }; },
  });
  return { raw: db, prepare: (sql: string) => stmt(sql), batch: async (list: Array<{ run: () => Promise<unknown> }>) => { for (const s of list) await s.run(); return []; } };
}
const day = () => new Date().toISOString().slice(0, 10);
const used = (DB: ReturnType<typeof fakeD1>) => (DB.raw.prepare("SELECT n FROM ai_usage WHERE day = ? AND user_id = '*neurons'").get(day()) as { n: number } | undefined)?.n ?? 0;
const ask = { messages: [{ role: "user", content: "When do I start down?" }], facts: {} };
const clip = new Uint8Array(12_000).fill(7).buffer;           // about 4 seconds of speech
// The error Workers AI gives once the day's free Neurons are gone.
const SPENT_ERR = new Error("4006: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.");

describe("free allowance", () => {
  it("knows Cloudflare's out-of-allowance error from an ordinary model failure", () => {
    expect(outOfAllowance(SPENT_ERR)).toBe(true);
    expect(outOfAllowance(new Error("model retired"))).toBe(false);
  });
  it("counts answers and voice against one shared budget", async () => {
    const DB = fakeD1();
    const AI = { run: async (m: string) => (m.includes("whisper") ? { text: "When do we start down?" } : { response: "In 12 minutes." }) };
    expect((await aiChat({ DB: DB as never, AI: AI as never }, "u1", ask)).status).toBe(200);
    expect((await transcribe({ DB: DB as never, AI: AI as never }, "u1", clip)).status).toBe(200);
    expect(used(DB)).toBe(NEURONS_PER_ANSWER + sttNeurons(clip.byteLength));
    expect(sttNeurons(clip.byteLength)).toBeLessThan(6);
  });
  it("stops before the budget, with a clear message and without calling the model", async () => {
    const DB = fakeD1(); let calls = 0;
    DB.raw.prepare("INSERT INTO ai_usage (day, user_id, n) VALUES (?, '*neurons', ?)").run(day(), NEURON_BUDGET - 2);
    const AI = { run: async () => { calls++; return { response: "ok", text: "ok" }; } };
    const a = await aiChat({ DB: DB as never, AI: AI as never }, "u1", ask);
    expect(a.status).toBe(429); expect(a.body.error).toBe(AI_SPENT);
    const s = await aiChatStream({ DB: DB as never, AI: AI as never }, "u1", ask);
    expect("status" in s && s.status).toBe(429);
    const v = await transcribe({ DB: DB as never, AI: AI as never }, "u1", clip);
    expect(v.status).toBe(429); expect(v.body.error).toBe(VOICE_SPENT);
    expect(calls).toBe(0);
  });
  it("when Cloudflare says the allowance is gone: a clear message, and nobody else waits on the model today", async () => {
    const DB = fakeD1(); let calls = 0;
    const AI = { run: async () => { calls++; throw SPENT_ERR; } };
    const v = await transcribe({ DB: DB as never, AI: AI as never }, "u1", clip);
    expect(v.status).toBe(429); expect(v.body.error).toBe(VOICE_SPENT);
    expect(calls).toBe(1);                                     // no point trying the second voice model
    const a = await aiChat({ DB: DB as never, AI: AI as never }, "u2", ask);
    expect(a.status).toBe(429); expect(a.body.error).toBe(AI_SPENT);
    expect(calls).toBe(1);                                     // the day is marked spent: no more calls
    const s = await aiChatStream({ DB: DB as never, AI: AI as never }, "u3", ask);
    expect("status" in s && s.status).toBe(429);
  });
  it("the streaming answer also stops cleanly when the allowance runs out mid-day", async () => {
    const DB = fakeD1();
    const AI = { run: async () => { throw SPENT_ERR; } };
    const s = await aiChatStream({ DB: DB as never, AI: AI as never }, "u1", ask);
    expect("status" in s && s.status).toBe(429);
    expect("body" in s && s.body.error).toBe(AI_SPENT);
    expect(used(DB)).toBe(NEURON_BUDGET);
  });
  it("a failing model is still 'try again', not 'allowance used'", async () => {
    const DB = fakeD1();
    const AI = { run: async () => { throw new Error("internal error"); } };
    const v = await transcribe({ DB: DB as never, AI: AI as never }, "u1", clip);
    expect(v.status).toBe(502);
    expect(used(DB)).toBe(0);
  });
});
