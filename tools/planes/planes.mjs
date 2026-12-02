import puppeteer from "puppeteer-core"; import http from "http"; import fs from "fs"; import path from "path";
const root = "/tmp/sc";
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split("?")[0])); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "Content-Type": p.endsWith(".html") ? "text/html" : "text/javascript" }); r.end(d); }); }).listen(8199);
const W = 1600, H = 700;
const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], protocolTimeout: 600000 });
const pg = await b.newPage(); await pg.setViewport({ width: W, height: H }); pg.on("pageerror", (e) => console.log("E", e.message)); pg.on("console", (m) => { if (m.type() === "error") console.log("C", m.text()); });
await pg.goto(`http://localhost:8199/planes.html?w=${W}&h=${H}`, { waitUntil: "networkidle0" });
await pg.waitForFunction("window.ready", { timeout: 60000 });
const types = (process.argv[2] || "777-300ER,A350-1000,787-9,737-800,A321neo,F-22,F-15").split(",");
const meta = {};
fs.mkdirSync("/tmp/planes", { recursive: true });
for (const t of types) for (const night of [false, true]) {
  const r = await pg.evaluate((t, n) => window.render(t, n), t, night);
  const f = `/tmp/planes/${t}-${night ? "n" : "d"}.png`;
  fs.writeFileSync(f, Buffer.from(r.url.split(",")[1], "base64")); meta[`${t}-${night ? "n" : "d"}`] = r.pts;
}
fs.writeFileSync("/tmp/planes/meta.json", JSON.stringify(meta));
await b.close(); srv.close();
