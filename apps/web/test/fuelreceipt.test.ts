import { beforeAll, describe, expect, it } from "vitest";

// node has no localStorage: a tiny one for the tracker
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

const { store } = await import("../src/data/store");
const { startFuelWatch } = await import("../src/data/fuelReceipt");

const frame = (t: number, kg: number, opts: { ground?: boolean; eng?: boolean } = {}) => ({
  t, position: { onGround: opts.ground ?? true }, fuel: { totalKg: kg }, engines: [{ running: opts.eng ?? false }, { running: false }],
});
const feed = (id: string, ...fs: ReturnType<typeof frame>[]) => { for (const f of fs) store.set({ flight: { id, departureIcao: "EDDF" } as never, frame: f as never }); };
const rec = (id: string) => (JSON.parse(mem.get("gp.fuel") ?? "{}") as Record<string, { beforeKg: number; afterKg: number; done: boolean; icao: string }>)[id];

describe("fuel receipt", () => {
  beforeAll(() => startFuelWatch());

  it("records the real uplift on the ground with engines off, then closes at engine start", () => {
    feed("f1", frame(1, 3000), frame(2, 2900), frame(3, 2900), frame(4, 6000), frame(5, 12400), frame(6, 12400));
    expect(rec("f1")).toMatchObject({ beforeKg: 2900, afterKg: 12400, done: false, icao: "EDDF" });
    feed("f1", frame(7, 12390, { eng: true }));
    expect(rec("f1")!.done).toBe(true);
    // fuel added after engine start doesn't change the receipt
    feed("f1", frame(8, 15000, { eng: false }));
    expect(rec("f1")!.afterKg).toBe(12400);
  });

  it("makes no receipt when no fuel was loaded", () => {
    feed("f2", frame(1, 8000), frame(2, 7990), frame(3, 7995), frame(4, 7900, { eng: true }));
    expect(rec("f2")).toBeUndefined();
  });

  it("ignores fuel going up in the air", () => {
    feed("f3", frame(1, 9000, { ground: false }), frame(2, 12000, { ground: false }));
    expect(rec("f3")).toBeUndefined();
  });
});
