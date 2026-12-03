import { describe, expect, it } from "vitest";
import { parseAction, spokenNumber } from "../src/actions";

const a = (t: string, ac: string | null = null) => parseAction(t, ac);
describe("the copilot's hands: understanding cockpit requests", () => {
  it("reads spoken numbers", () => {
    expect(spokenNumber("two seven zero")).toBe(270);
    expect(spokenNumber("270")).toBe(270);
    expect(spokenNumber("five thousand")).toBe(5000);
    expect(spokenNumber("niner")).toBe(9);
  });
  it("flaps: positions, up, full, and Boeing degrees", () => {
    expect(a("flaps two")).toMatchObject({ capability: "flaps.set", value: 2, say: "Flaps 2." });
    expect(a("Flaps up")).toMatchObject({ capability: "flaps.set", value: 0 });
    expect(a("flaps full", "A20N")).toMatchObject({ capability: "flaps.set", value: -1 });
    expect(a("flaps 5", "B738")).toMatchObject({ capability: "flaps.set", value: 3, say: "Flaps 5." });
    expect(a("flaps 15", "B738")).toMatchObject({ value: 5 });
    expect(a("flaps 40", "B738")).toMatchObject({ value: -1 });
    expect(a("flaps 20", "B77W")).toMatchObject({ value: 4 });
    expect(a("flaps 7", "B738")).toMatchObject({ problem: expect.stringContaining("isn't a setting") });
    expect(a("flaps 15", null)).toMatchObject({ problem: expect.stringContaining("lever position") });
  });
  it("gear, parking brake, lights", () => {
    expect(a("gear up")).toMatchObject({ capability: "gear", value: false });
    expect(a("Gear down please")).toMatchObject({ capability: "gear", value: true });
    expect(a("parking brake set")).toMatchObject({ capability: "brake.parking", value: true });
    expect(a("release the parking brake")).toMatchObject({ capability: "brake.parking", value: false });
    expect(a("landing lights on")).toMatchObject({ capability: "lights.landing", value: true });
    expect(a("strobes off")).toMatchObject({ capability: "lights.strobe", value: false });
    expect(a("turn on the beacon")).toMatchObject({ capability: "lights.beacon", value: true });
  });
  it("autopilot and its targets", () => {
    expect(a("autopilot on")).toMatchObject({ capability: "ap.master", value: true });
    expect(a("autopilot off")).toMatchObject({ capability: "ap.master", value: false });
    expect(a("heading two seven zero")).toMatchObject({ capability: "ap.heading", value: 270, say: "Heading 270." });
    expect(a("climb flight level three five zero")).toMatchObject({ capability: "ap.altitude", value: 35000 });
    expect(a("altitude five thousand")).toMatchObject({ capability: "ap.altitude", value: 5000 });
    expect(a("descend to 3000 feet")).toMatchObject({ capability: "ap.altitude", value: 3000 });
    expect(a("speed two five zero")).toMatchObject({ capability: "ap.speed", value: 250 });
  });
  it("questions are not actions", () => {
    expect(a("when do we start down?")).toBeNull();
    expect(a("how much fuel do we have")).toBeNull();
    expect(a("what are the flaps for landing")).toBeNull();
  });
});

describe("what speech recognition writes", () => {
  it("hears 'flaps too' as flaps two", () => {
    expect(parseAction("Flaps too.", "A320")).toMatchObject({ capability: "flaps.set", value: 2 });
    expect(parseAction("flaps tree", "A320")).toMatchObject({ capability: "flaps.set", value: 3 });
  });
});
