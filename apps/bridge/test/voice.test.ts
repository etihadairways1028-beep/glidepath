import { describe, expect, it } from "vitest";
import { Callouts, headset, keyClick, pttLabel, readWav, spoken, validPtt, writeWav } from "../src/voice.js";

const fr = (o: { g?: boolean; ias?: number; gs?: number; vs?: number; agl?: number; msl?: number; gear?: boolean }) => ({
  position: { onGround: o.g ?? false, altAglFt: o.agl ?? 0, altMslFt: o.msl ?? o.agl ?? 0 },
  speed: { iasKt: o.ias ?? 0, gsKt: o.gs ?? o.ias ?? 0, vsFpm: o.vs ?? 0 },
  controls: { gearDown: o.gear ?? true },
}) as never;

describe("first officer callouts", () => {
  it("calls a takeoff: eighty knots, then positive rate, then ten thousand", () => {
    const c = new Callouts(); const said: string[] = []; let t = 0;
    const step = (o: Parameters<typeof fr>[0]) => { const s = c.update(fr(o), (t += 1000)); if (s) said.push(s); };
    step({ g: true, ias: 0, gs: 0 }); step({ g: true, ias: 40 }); step({ g: true, ias: 79 }); step({ g: true, ias: 85 }); step({ g: true, ias: 140 });
    step({ g: false, ias: 150, agl: 5, vs: 200 }); step({ g: false, ias: 155, agl: 60, vs: 1800 }); step({ g: false, ias: 160, agl: 300, vs: 2200 });
    step({ g: false, ias: 250, agl: 9000, msl: 9900, vs: 2000, gear: false }); step({ g: false, ias: 250, agl: 9200, msl: 10100, vs: 2000, gear: false });
    expect(said).toEqual(["Eighty knots.", "Positive rate.", "Passing ten thousand."]);
  });
  it("calls an approach and the landing roll, once each", () => {
    const c = new Callouts(); const said: string[] = []; let t = 0;
    const step = (o: Parameters<typeof fr>[0]) => { const s = c.update(fr(o), (t += 1000)); if (s) said.push(s); };
    step({ agl: 3000, vs: -700, ias: 150 }); step({ agl: 1100, vs: -700, ias: 140 }); step({ agl: 950, vs: -700, ias: 140 }); step({ agl: 900, vs: -700, ias: 140 });
    step({ agl: 520, vs: -700, ias: 138 }); step({ agl: 480, vs: -700, ias: 138 }); step({ agl: 10, vs: -600, ias: 135 });
    step({ g: true, ias: 120 }); step({ g: true, ias: 90 }); step({ g: true, ias: 65 }); step({ g: true, ias: 20, gs: 20 });
    expect(said).toEqual(["One thousand. Stable.", "Five hundred.", "Seventy knots."]);
  });
  it("says nothing about the approach with the gear up", () => {
    const c = new Callouts(); c.update(fr({ agl: 1100, vs: -700, gear: false })); expect(c.update(fr({ agl: 900, vs: -700, gear: false }))).toBeNull();
  });
});

describe("spoken text", () => {
  it("says flight levels, airports and units the way pilots do", () => {
    expect(spoken("Climbing to FL350 for EGCC, 2000 fpm, 250 kt.")).toBe("Climbing to flight level three five zero for E G C C, 2000 feet per minute, 250 knots.");
    expect(spoken("**LNAV** engaged")).toBe("LNAV engaged");
  });
});

describe("push-to-talk bindings", () => {
  it("takes joystick buttons and modified keys only", () => {
    expect(validPtt("joystick:0:button:3")).toBe(true);
    expect(validPtt("shift+ctrl+t")).toBe(true);
    expect(validPtt("t")).toBe(false);
    expect(validPtt("joystick:0:XAxis")).toBe(false);
    expect(validPtt("")).toBe(true);
    expect(pttLabel("joystick:1:button:0")).toBe("Joystick 2, button 1");
    expect(pttLabel("ctrl+alt+p")).toBe("Ctrl + Alt + P");
  });
});

describe("headset sound", () => {
  it("keeps a WAV readable, adds key clicks at both ends, and stays in range", () => {
    const rate = 22050, src = new Int16Array(rate / 2).map((_, k) => Math.round(Math.sin(k * 0.1) * 20000));
    const w = readWav(writeWav(rate, headset(rate, src)))!;
    expect(w.rate).toBe(rate);
    expect(w.samples.length).toBeGreaterThan(src.length);
    expect(Math.max(...w.samples)).toBeLessThanOrEqual(32767);
    expect(readWav(keyClick())!.samples.length).toBeGreaterThan(500);
  });
});
