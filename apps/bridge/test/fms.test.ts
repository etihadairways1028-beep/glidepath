import { describe, expect, it } from "vitest";
import { blankScreen, fbwScreen, fenixScreen, FmsState, pmdgScreen, put, readPage, withSdk, type FmsProcs } from "../src/fms.js";

// FlyByWire DEPARTURES page, as its setTemplate lays it out (title; RWY / TRANS / SID; values).
const fbwDep = (color: string) => ({
  title: "{sp}DEPARTURES {small}FROM{end} {green}EGLL{end}{sp}{sp}{sp}",
  lines: [
    ["{sp}RWY", "TRANS{sp}", "SID{sp}"],
    [`{${color}}27R{end}`, `{${color}}BPK{end}`, `{${color}}\xa0BPK7G{end}{sp}{sp}`],
    ["SIDS", "TRANS", "AVAILABLE\xa0"],
    ["{cyan}{BPK7G{end}", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["{ERASE", "INSERT*", ""],
  ],
});
const fbwArr = {
  title: "{sp}ARRIVAL {small}TO{end} {green}EGCC{end}{sp}",
  lines: [
    ["{sp}APPR", "STAR{sp}", "{sp}VIA"],
    ["{green}ILS23R    {end}{green}MIRSI{end}", "{green}MIRSI1R{end}", ""],
    ["", "TRANS{sp}"],
    ["", "{green}LAKEY{end}"],
    ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""], ["", "", ""],
  ],
};

describe("MCDU pages", () => {
  it("reads a FlyByWire departure page", () => {
    const p = readPage(fbwScreen(fbwDep("green"))!);
    expect(p.page).toBe("airbus-dep");
    expect(p.airport).toBe("EGLL");
    expect(p.values.depRunway).toEqual({ v: "27R", active: true });
    expect(p.values.sid).toEqual({ v: "BPK7G", active: true });
    expect(p.values.sidTrans).toEqual({ v: "BPK", active: true });
  });
  it("reads a FlyByWire arrival page", () => {
    const p = readPage(fbwScreen(fbwArr)!);
    expect(p.page).toBe("airbus-arr");
    expect(p.values.approach?.v).toBe("ILS23R");
    expect(p.values.arrRunway?.v).toBe("23R");
    expect(p.values.star?.v).toBe("MIRSI1R");
    expect(p.values.appTrans?.v).toBe("MIRSI");
    expect(p.values.starTrans?.v).toBe("LAKEY");
  });
  it("reads a Fenix departure page (XML with colour codes)", () => {
    const xml = "<root><title>w DEPARTURES FROM gEGLL</title><line>s RWY      SID    TRANS</line><line>g27R      BPK7G    BPK</line><line></line></root>";
    const p = readPage(fenixScreen(xml));
    expect(p.page).toBe("airbus-dep");
    expect(p.values.sid).toEqual({ v: "BPK7G", active: true });
    expect(p.values.depRunway?.v).toBe("27R");
    expect(p.values.sidTrans?.v).toBe("BPK");
  });
  it("treats dashes and NONE as nothing chosen", () => {
    const xml = "<root><title>DEPARTURES FROM EGLL</title><line> RWY      SID    TRANS</line><line>y27R     ------  ------</line></root>";
    const p = readPage(fenixScreen(xml));
    expect(p.values.depRunway).toEqual({ v: "27R", active: false });
    expect(p.values.sid).toBeUndefined();
  });
  it("reads a PMDG departures page (<SEL> / <ACT>)", () => {
    const s = blankScreen();
    put(s, 0, 0, "      EGLL DEPARTURES   ", "w");
    put(s, 1, 0, " SIDS    RTE 1  RUNWAYS ", "w");
    put(s, 2, 0, "BPK7G  <ACT>  <SEL>  27R", "g");
    put(s, 3, 0, " TRANS                  ", "w");
    put(s, 4, 0, "BPK     <SEL>           ", "w");
    const p = readPage(s);
    expect(p.page).toBe("boeing-dep");
    expect(p.values.sid).toEqual({ v: "BPK7G", active: true });
    expect(p.values.depRunway?.v).toBe("27R");
    expect(p.values.sidTrans?.v).toBe("BPK");
  });
  it("decodes PMDG's column-by-column cells", () => {
    const buf = Buffer.alloc(24 * 14 * 3 + 1);
    const text = "EGLL DEPARTURES";
    for (let c = 0; c < text.length; c++) buf[(c * 14 + 0) * 3] = text.charCodeAt(c);
    expect(pmdgScreen(buf)!.rows[0]!.startsWith("EGLL DEPARTURES")).toBe(true);
  });
});

describe("FMS state", () => {
  it("keeps a temporary choice until the flight plan shows it", () => {
    const got: FmsProcs[] = [];
    const st = new FmsState((p) => got.push(p));
    st.screen("FlyByWire MCDU", fbwScreen(fbwDep("yellow"))!);
    expect(got.length).toBe(0);
    const fpln = blankScreen(); put(fpln, 0, 0, " FROM            AFR12 ", "w"); put(fpln, 3, 0, "BPK7G", "g");
    st.screen("FlyByWire MCDU", fpln);
    expect(got.at(-1)).toMatchObject({ origin: "EGLL", depRunway: "27R", sid: "BPK7G", sidTrans: "BPK" });
  });
  it("adds the arrival to the departure", () => {
    const got: FmsProcs[] = [];
    const st = new FmsState((p) => got.push(p));
    st.screen("FlyByWire MCDU", fbwScreen(fbwDep("green"))!);
    st.screen("FlyByWire MCDU", fbwScreen(fbwArr)!);
    expect(got.at(-1)).toMatchObject({ origin: "EGLL", sid: "BPK7G", dest: "EGCC", star: "MIRSI1R", approach: "ILS23R", arrRunway: "23R" });
  });
});

describe("PMDG options file", () => {
  it("adds an [SDK] section", () => {
    expect(withSdk("[Main]\nA=1\n")).toBe("[Main]\nA=1\n\n[SDK]\nEnableDataBroadcast=1\nEnableCDUBroadcast.0=1\n");
  });
  it("switches existing keys on and keeps the rest", () => {
    expect(withSdk("[SDK]\r\nEnableDataBroadcast=0\r\nX=2\r\n[Other]\r\nY=1")).toBe("[SDK]\r\nEnableDataBroadcast=1\r\nX=2\r\nEnableCDUBroadcast.0=1\r\n[Other]\r\nY=1");
  });
  it("changes nothing when already on", () => {
    const t = "[SDK]\nEnableDataBroadcast=1\nEnableCDUBroadcast.0=1\n";
    expect(withSdk(t)).toBe(t);
  });
});
