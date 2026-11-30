/**
 * Write on a chart: the chart PDF is drawn here (with pdf.js, loaded only when you ask for it),
 * and the same ink tools as the OFP sit on top. Notes are kept per chart on this device.
 */
import { useEffect, useRef, useState } from "react";
import { InkPage } from "./Ink";

const PAGE_W = 1000; // the chart's width in ink coordinates

export default function ChartInk({ load, storeKey, title }: { load: () => Promise<ArrayBuffer>; storeKey: string; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [h, setH] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const [pdfjs, worker, bytes] = await Promise.all([
          import("pdfjs-dist"),
          // bundled as a normal .js worker, so it loads from the Bridge as well as the website
          import("pdfjs-dist/build/pdf.worker.min.mjs?worker"),
          load(),
        ]);
        if (!pdfjs.GlobalWorkerOptions.workerPort) pdfjs.GlobalWorkerOptions.workerPort = new worker.default();
        const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
        const page = await doc.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const cssScale = PAGE_W / base.width;
        // sharp on Retina, but within iPad Safari's canvas size limit
        const px = Math.min(2.5, window.devicePixelRatio * 1.5, Math.sqrt(14e6 / (base.width * base.height)) / cssScale);
        const vp = page.getViewport({ scale: cssScale * px });
        const c = canvas.current;
        if (stop || !c) return;
        c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        c.style.width = `${PAGE_W}px`; c.style.height = `${Math.round(base.height * cssScale)}px`;
        await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        if (!stop) setH(Math.round(base.height * cssScale));
      } catch (e) {
        if (!stop) setErr((e as Error).message || "Couldn't open this chart for writing.");
      }
    })();
    return () => { stop = true; };
  }, [storeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="muted" style={{ padding: 20 }}>Couldn't open this chart for writing: {err}</p>;
  return (
    <div className="chart-ink">
      {h === null && <p className="muted" style={{ padding: 20 }}>Getting the chart ready to write on…</p>}
      <div style={h === null ? { position: "absolute", visibility: "hidden" } : undefined}>
        <InkPage storeKey={storeKey} width={PAGE_W} height={h ?? 1300}>
          <canvas ref={canvas} className="chart-canvas" aria-label={title} role="img" />
        </InkPage>
      </div>
    </div>
  );
}
