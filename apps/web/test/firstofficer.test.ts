import { describe, expect, it } from "vitest";
import { hasWake, parseCommand, parseReply } from "../src/data/firstOfficer";
import { lists } from "../src/data/checklists";

const L = lists("airbus");
const id = (t: string) => { const c = parseCommand(t, L); return c.kind === "checklist" ? c.id : `(${c.kind})`; };

describe("talking first officer: understanding", () => {
  it("hears the wake word the ways speech engines write it", () => {
    for (const t of ["Glidepath, fuel check", "glide path how long", "Hey guide path", "OK Glidepath"]) expect(hasWake(t)).toBe(true);
    expect(hasWake("before start checklist")).toBe(false);
  });
  it("finds the right checklist from what you say", () => {
    for (const l of L) expect(id(`Glidepath, ${l.title} checklist`)).toBe(l.id);
    expect(id("run the before take off checklist")).toBe(L.find((l) => /take-?off/i.test(l.title) && /before/i.test(l.title))?.id);
    expect(id("checklist please")).toBe(null);
  });
  it("answers flight questions from data", () => {
    expect(parseCommand("Glidepath, when do we start down?", L)).toEqual({ kind: "question", q: "descent" });
    expect(parseCommand("how's our fuel", L)).toEqual({ kind: "question", q: "fuel" });
    expect(parseCommand("what's the weather at the destination", L)).toEqual({ kind: "question", q: "weather" });
    expect(parseCommand("will we be on time", L)).toEqual({ kind: "question", q: "arrival" });
    expect(parseCommand("how was my landing", L)).toEqual({ kind: "question", q: "landing" });
    expect(parseCommand("glidepath stop", L)).toEqual({ kind: "stop" });
    expect(parseCommand("what's the cruise speed of an A350", L).kind).toBe("ai");
  });
  it("understands checklist answers", () => {
    expect(parseReply("set")).toBe("ok");
    expect(parseReply("Checked")).toBe("ok");
    expect(parseReply("on and armed")).toBe("ok");
    expect(parseReply("say again")).toBe("repeat");
    expect(parseReply("skip that")).toBe("skip");
    expect(parseReply("stop the checklist")).toBe("stop");
    expect(parseReply("")).toBe(null);
  });
});
