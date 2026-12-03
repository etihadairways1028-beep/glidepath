import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { chatAdd, chatClear, chatList } from "../src/copilotchat";

function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async () => (db.prepare(sql).get(...(args as never[])) ?? null),
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => { db.prepare(sql).run(...(args as never[])); return { success: true }; },
  });
  return { prepare: (sql: string) => stmt(sql) } as unknown as D1Database;
}

describe("copilot conversation in the account", () => {
  it("keeps one conversation per account, in order, from any device", async () => {
    const db = fakeD1();
    await chatAdd(db, "u1", [{ who: "you", text: "Flaps two", src: "ipad" }, { who: "fo", text: "Flaps two.", src: "ipad" }]);
    await chatAdd(db, "u1", [{ who: "you", text: "When do we start down?", src: "sim" }]);
    await chatAdd(db, "u2", [{ who: "you", text: "someone else", src: "pc" }]);
    const l = await chatList(db, "u1");
    expect(l.map((x) => x.text)).toEqual(["Flaps two", "Flaps two.", "When do we start down?"]);
    expect(l[2]!.src).toBe("sim");
    expect((await chatList(db, "u1", l[1]!.id)).map((x) => x.text)).toEqual(["When do we start down?"]);
  });
  it("cleans what it's given and refuses empty lines", async () => {
    const db = fakeD1();
    expect(await chatAdd(db, "u1", [{ who: "admin", text: "x" }, { who: "you", text: "   " }])).toBe("Nothing to save.");
    const r = await chatAdd(db, "u1", [{ who: "you", text: "a".repeat(5000), src: "hacker" }]);
    expect(typeof r !== "string" && r[0]!.text.length).toBe(2000);
    expect(typeof r !== "string" && r[0]!.src).toBe(null);
  });
  it("keeps the last 200 lines, and Clear removes them", async () => {
    const db = fakeD1();
    for (let i = 0; i < 105; i++) await chatAdd(db, "u1", [{ who: "you", text: `q${i}` }, { who: "fo", text: `a${i}` }]);
    const l = await chatList(db, "u1");
    expect(l.length).toBe(200);
    expect(l.at(-1)!.text).toBe("a104");
    await chatClear(db, "u1");
    expect(await chatList(db, "u1")).toEqual([]);
  });
});
