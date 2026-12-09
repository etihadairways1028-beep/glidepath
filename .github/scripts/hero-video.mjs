// Records the website's hero loop from the live app: the demo flight in cruise on the Command Centre,
// with real map tiles. Silent, ~14 s, H.264 MP4 + WebM + a poster frame.
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const SITE = process.env.SITE || "https://glidepath-ad9.pages.dev";
const out = "/tmp/pp/shots"; mkdirSync(out, { recursive: true });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const b = await puppeteer.launch({ executablePath: process.env.CHROME, headless: "new", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1600,1000"] });
const pg = await b.newPage(); await pg.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await pg.goto(SITE + "/app/?demo=1#/home", { waitUntil: "networkidle2", timeout: 60000 });
await pg.addStyleTag({ content: ".gs-stack, .wn-sheet, .wn-back { display: none !important; }" });
await sleep(38000); // the demo climbs out towards cruise
await pg.evaluate(() => document.querySelector(".cc-map .gp-seg button")?.click()); // 3D
await sleep(9000);
const rec = await pg.screencast({ path: `${out}/hero-raw.webm` });
await sleep(15000);
await rec.stop();
await pg.screenshot({ path: `${out}/hero-poster.jpg`, type: "jpeg", quality: 88 });
await b.close();
const sh = (c) => { console.log(c); execSync(c, { stdio: "inherit" }); };
sh(`ffmpeg -y -i ${out}/hero-raw.webm -vf "fps=30,scale=1600:-2" -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart -an ${out}/hero-loop.mp4`);
sh(`ffmpeg -y -i ${out}/hero-raw.webm -vf "fps=30,scale=1600:-2" -c:v libvpx-vp9 -b:v 0 -crf 36 -an ${out}/hero-loop.webm`);
sh(`ls -la ${out}`);
writeFileSync(`${out}/done.txt`, "ok");
