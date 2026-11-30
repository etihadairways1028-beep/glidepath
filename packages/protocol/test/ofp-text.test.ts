import { describe, expect, it } from "vitest";
import { ofpText } from "../src/simbrief";

describe("ofpText", () => {
  it("turns SimBrief's OFP html into plain text with page breaks", () => {
    const j = { text: { plan_html: '<div style="line-height:14px"><pre><b>[ OFP ]</b>\nGLD401  EDDF-EGLL<br>FUEL &nbsp;5400 &amp; ALTN &lt;EGKK&gt;<h2 style="page-break-after: always;"> </h2>PAGE 2<script>alert(1)</script></pre></div>' } };
    const t = ofpText(j)!;
    expect(t).toContain("[ OFP ]");
    expect(t).toContain("FUEL  5400 & ALTN <EGKK>");
    expect(t).toContain("\f");
    expect(t).toContain("PAGE 2");
    expect(t).not.toMatch(/<\/?(b|pre|div|h2|script)|alert/);
  });
  it("returns null when there is no OFP", () => {
    expect(ofpText({})).toBeNull();
    expect(ofpText({ text: { plan_html: "  " } })).toBeNull();
  });
});
