/**
 * The Glidepath Bridge window: setup the first time, then a small status home.
 *
 *   Welcome → Account (sign in or create one) → Network (finds this PC's networks and opens
 *   Windows Firewall with one permission prompt) → How it works → Extras → Home.
 *
 * Served only to someone at this PC (see server.ts). Everything shown is read from this
 * Bridge; nothing is invented. Client code avoids backticks so it can live in this string.
 */
import { BRIDGE_VERSION } from "./config.js";

const MARK_SRC = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="lb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4FB2FF"/><stop offset=".55" stop-color="#0A6CFF"/><stop offset="1" stop-color="#0646C9"/></linearGradient><linearGradient id="ls" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient><linearGradient id="lp" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".6" stop-color="#fff"/></linearGradient><clipPath id="lc"><path d="M50 0C88 0 100 12 100 50S88 100 50 100 0 88 0 50 12 0 50 0Z"/></clipPath></defs><g clip-path="url(#lc)"><rect width="100" height="100" fill="url(#lb)"/><path d="M-5 74 L105 52 L105 100 L-5 100Z" fill="#003A9E" opacity=".35"/><path d="M14 28 C40 30 58 46 76 70" fill="none" stroke="url(#lp)" stroke-width="9" stroke-linecap="round"/><circle cx="76" cy="70" r="7.5" fill="#fff"/><path d="M60 82 h30" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/><path d="M64 89 h22" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/><rect width="100" height="52" fill="url(#ls)"/></g><path d="M50 1C87 1 99 13 99 50S87 99 50 99 1 87 1 50 13 1 50 1Z" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/></svg>`;
let markN = 0;
/** Each copy of the logo needs its own gradient ids, or a hidden copy blanks the others. */
const mark = (): string => { const n = ++markN; return MARK_SRC.replace(/id="(l[bspc])"/g, `id="$1${n}"`).replace(/url\(#(l[bspc])\)/g, `url(#$1${n})`); };

const I = {
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  wifi: '<svg viewBox="0 0 24 24"><path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  pc: '<svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M8 21h8M12 17v4"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 18h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.3 9.1 4.5 4.5 0 0 0 7 18z"/></svg>',
  ipad: '<svg viewBox="0 0 24 24"><rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  plane: '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  dev: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 11l8-4M8 13l8 4"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  power: '<svg viewBox="0 0 24 24"><path d="M12 3v8M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>',
};

const CSS = `
:root{color-scheme:dark;--bg:#040913;--ink:#F4F8FF;--ink2:rgba(222,233,255,.72);--ink3:rgba(200,215,245,.48);--blue:#2F8CFF;--blue2:#0A6CFF;--ok:#34D399;--warn:#FFB547;--bad:#FF6B6B;--line:rgba(255,255,255,.12)}
*{box-sizing:border-box}[hidden]{display:none!important}html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--ink);font:15px/1.5 Inter,"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden;user-select:none}
input,button{font:inherit;color:inherit}
.sky{position:fixed;inset:0;z-index:0;overflow:hidden;background:radial-gradient(120% 80% at 50% 120%,#0B2350 0%,rgba(11,35,80,0) 60%),linear-gradient(180deg,#030711,#06102A 60%,#0A1A3E)}
.sky i{position:absolute;border-radius:50%;filter:blur(80px);opacity:.38;animation:drift 26s ease-in-out infinite alternate}
.sky i:nth-child(1){width:560px;height:560px;left:-120px;top:-180px;background:#1E5BFF}
.sky i:nth-child(2){width:480px;height:480px;right:-140px;top:120px;background:#0FA3FF;opacity:.2;animation-duration:32s}
.sky i:nth-child(3){width:620px;height:300px;left:30%;bottom:-160px;background:#3A2CFF;opacity:.2;animation-duration:38s}
.sky b{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:56px 56px;mask-image:radial-gradient(70% 60% at 50% 45%,#000,transparent)}
@keyframes drift{to{transform:translate(60px,40px) scale(1.08)}}
.app{position:relative;z-index:1;display:grid;grid-template-columns:260px 1fr;height:100%;gap:18px;padding:18px}
.app.home{grid-template-columns:1fr}
.glass{position:relative;border-radius:28px;background:linear-gradient(145deg,rgba(255,255,255,.13),rgba(255,255,255,.04) 40%,rgba(255,255,255,.03) 70%,rgba(255,255,255,.09));backdrop-filter:blur(26px) saturate(170%);-webkit-backdrop-filter:blur(26px) saturate(170%);box-shadow:inset 1.2px 1.2px 0 -.2px rgba(255,255,255,.55),inset -1px -1px 0 -.2px rgba(255,255,255,.22),inset 0 0 0 .5px rgba(255,255,255,.16),0 30px 60px -30px rgba(0,0,0,.7)}
.glass.soft{border-radius:20px;background:rgba(255,255,255,.055);box-shadow:inset 1px 1px 0 -.2px rgba(255,255,255,.35),inset 0 0 0 .5px rgba(255,255,255,.12)}
.rail{display:flex;flex-direction:column;padding:22px 16px}
.brand{display:flex;align-items:center;gap:12px;padding:4px 8px 26px}
.brand svg{width:40px;height:40px;filter:drop-shadow(0 10px 18px rgba(10,108,255,.55))}
.brand b{display:block;font-size:17px;letter-spacing:-.01em}.brand small{color:var(--ink3);font-size:12px}
.steps{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.steps li{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:16px;color:var(--ink3);transition:background .25s,color .25s}
.steps li .si{width:32px;height:32px;border-radius:11px;display:grid;place-items:center;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14);flex:none;transition:background .3s}
.steps li .si svg,.ic svg,.btn svg,.tile svg,.node svg,.found svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.steps li.on{background:rgba(47,140,255,.14);color:var(--ink);box-shadow:inset 0 0 0 .5px rgba(120,180,255,.35)}
.steps li.on .si{background:linear-gradient(160deg,#4FA6FF,#0A6CFF);color:#fff;box-shadow:0 8px 18px -8px rgba(10,108,255,.9)}
.steps li.done{color:var(--ink2)}.steps li.done .si{background:rgba(52,211,153,.16);color:var(--ok)}
.rail-foot{margin-top:auto;padding:8px;color:var(--ink3);font-size:12px}
.main{position:relative;overflow:hidden;display:flex;flex-direction:column}
.view{position:absolute;inset:0;padding:40px 50px 26px;display:flex;flex-direction:column;opacity:0;transform:translateY(14px) scale(.985);pointer-events:none;transition:opacity .45s cubic-bezier(.2,.8,.2,1),transform .55s cubic-bezier(.2,.8,.2,1);overflow-y:auto}
.view.on{opacity:1;transform:none;pointer-events:auto}
.kicker{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#7DB8FF}
h1{font-size:34px;line-height:1.1;letter-spacing:-.025em;margin:10px 0 10px;font-weight:750}
h2{font-size:20px;margin:0 0 6px;letter-spacing:-.01em}
.lede{color:var(--ink2);font-size:16px;max-width:580px;margin:0 0 22px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.grow{flex:1}
.foot{margin-top:auto;padding-top:22px;display:flex;gap:12px;align-items:center}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;border:0;cursor:pointer;padding:13px 22px;border-radius:999px;font-weight:650;font-size:15px;background:rgba(255,255,255,.08);box-shadow:inset 1px 1px 0 -.2px rgba(255,255,255,.45),inset 0 0 0 .5px rgba(255,255,255,.16);transition:transform .18s,box-shadow .2s,background .2s,opacity .2s}
.btn:hover{transform:translateY(-1px);background:rgba(255,255,255,.13)}
.btn:active{transform:scale(.97)}
.btn.primary{background:linear-gradient(180deg,#4CA2FF,#0A6CFF);color:#fff;box-shadow:inset 0 1px .5px rgba(255,255,255,.65),0 14px 30px -12px rgba(10,108,255,.95)}
.btn.primary:hover{box-shadow:inset 0 1px .5px rgba(255,255,255,.65),0 18px 36px -12px rgba(10,108,255,1)}
.btn.big{padding:16px 30px;font-size:16px}
.btn.ghost{background:transparent;box-shadow:none;color:var(--ink2)}.btn.ghost:hover{color:var(--ink);background:rgba(255,255,255,.06)}
.btn[disabled]{opacity:.5;pointer-events:none}
.btn.busy{pointer-events:none}.btn.busy::after{content:"";width:14px;height:14px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
/* welcome */
.hero{align-items:center;justify-content:center;text-align:center}
.hero .mk{width:110px;height:110px;margin:0 auto 24px;filter:drop-shadow(0 26px 40px rgba(10,108,255,.6));animation:float 6s ease-in-out infinite}
.hero h1{font-size:44px}.hero .lede{margin:0 auto 30px}
@keyframes float{50%{transform:translateY(-8px)}}
.chips{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:22px;color:var(--ink3);font-size:13px}
.chips span{padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.12)}
/* account */
.seg{display:inline-flex;padding:4px;border-radius:999px;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14);margin-bottom:20px}
.seg button{border:0;background:transparent;padding:9px 18px;border-radius:999px;cursor:pointer;color:var(--ink2);font-weight:600}
.seg button.on{background:rgba(255,255,255,.14);color:var(--ink);box-shadow:inset 1px 1px 0 -.2px rgba(255,255,255,.5)}
.form{display:grid;gap:12px;max-width:420px}
.field{display:grid;gap:6px}.field span{font-size:13px;color:var(--ink2);font-weight:600}
.field input{width:100%;padding:14px 16px;border-radius:16px;border:0;outline:0;background:rgba(3,10,26,.55);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),inset 0 2px 8px rgba(0,0,0,.3);transition:box-shadow .2s;user-select:text}
.field input:focus{box-shadow:inset 0 0 0 1.5px var(--blue),0 0 0 4px rgba(47,140,255,.18)}
.msg{min-height:20px;font-size:14px;color:var(--warn)}.msg.ok{color:var(--ok)}
.signed{display:flex;align-items:center;gap:16px;padding:18px 20px;max-width:520px}
.av{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:19px;background:linear-gradient(150deg,#5BB0FF,#2A5CFF);box-shadow:0 10px 22px -10px rgba(47,107,255,.9);flex:none}
.small{font-size:13px;color:var(--ink3)}
a{color:#8CC2FF}
.shake{animation:shake .4s}@keyframes shake{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}
/* network */
.netwrap{display:grid;grid-template-columns:220px 1fr;gap:28px;align-items:start}
.radar{position:relative;width:210px;height:210px;margin:6px auto 0}
.radar i{position:absolute;inset:0;border-radius:50%;border:1px solid rgba(120,180,255,.35);animation:ring 2.8s ease-out infinite;opacity:0}
.radar i:nth-child(2){animation-delay:.9s}.radar i:nth-child(3){animation-delay:1.8s}
.radar.idle i{animation:none;opacity:.25;transform:scale(.7)}.radar.idle i:nth-child(2){transform:scale(.85)}.radar.idle i:nth-child(3){transform:scale(1)}
@keyframes ring{0%{transform:scale(.25);opacity:.9}100%{transform:scale(1);opacity:0}}
.radar .sweep{position:absolute;inset:8px;border-radius:50%;background:conic-gradient(from 0deg,rgba(47,140,255,.35),rgba(47,140,255,0) 25%);animation:spin 2.4s linear infinite;mask:radial-gradient(circle,transparent 18%,#000 19%)}
.radar.idle .sweep{display:none}
.radar .core{position:absolute;left:50%;top:50%;width:74px;height:74px;margin:-37px;border-radius:24px;display:grid;place-items:center;background:linear-gradient(160deg,#4FA6FF,#0A55E0);box-shadow:inset 0 1px .5px rgba(255,255,255,.6),0 18px 40px -12px rgba(10,108,255,.9)}
.radar .core svg{width:34px;height:34px;fill:none;stroke:#fff;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.radar .blip{position:absolute;width:10px;height:10px;border-radius:50%;background:#7FE3FF;box-shadow:0 0 14px #7FE3FF;opacity:0;transform:scale(.3);transition:opacity .5s,transform .5s}
.radar .blip.on{opacity:1;transform:none}
.founds{display:grid;gap:8px}
.found{display:flex;align-items:center;gap:14px;padding:10px 14px;opacity:0;transform:translateX(16px);transition:opacity .5s,transform .5s}
.found.on{opacity:1;transform:none}
.found .ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:rgba(47,140,255,.16);color:#8CC2FF;flex:none}
.found.good .ic{background:rgba(52,211,153,.15);color:var(--ok)}.found.need .ic{background:rgba(255,181,71,.15);color:var(--warn)}
.found b{display:block;font-size:15px}.found span{color:var(--ink3);font-size:13px}
.ask{margin-top:12px;padding:14px 18px;display:none}.ask h2{font-size:17px}.ask.on{display:block;animation:pop .5s cubic-bezier(.2,.9,.3,1.3)}
@keyframes pop{from{opacity:0;transform:scale(.96)}}
/* how it works */
.flow{display:grid;grid-template-columns:1fr 70px 1fr 70px 1fr;align-items:stretch;margin:6px 0 22px}
.node{padding:22px 18px;text-align:center}
.node .ic{width:56px;height:56px;border-radius:18px;margin:0 auto 14px;display:grid;place-items:center;background:linear-gradient(160deg,rgba(79,166,255,.35),rgba(10,108,255,.18));box-shadow:inset 0 0 0 .5px rgba(150,200,255,.4)}
.node .ic svg{width:28px;height:28px;stroke:#BFE0FF}
.node b{display:block;margin-bottom:6px}.node span{font-size:13px;color:var(--ink2)}
.wire{position:relative;align-self:center;height:2px;margin:0 6px;background:rgba(120,180,255,.2);border-radius:2px;overflow:hidden}
.wire::after{content:"";position:absolute;top:0;left:-40%;width:40%;height:100%;background:linear-gradient(90deg,transparent,#7FC4FF,transparent);animation:flow 1.8s linear infinite}
.wire.b::after{animation-delay:.9s}
@keyframes flow{to{left:100%}}
.tip{padding:16px 20px;display:flex;gap:14px;align-items:center}
.tip .ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:rgba(52,211,153,.14);color:var(--ok);flex:none}
.tip .ic svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8}
/* extras */
.opts{display:grid;gap:10px;max-width:640px}
.opt{display:flex;align-items:center;gap:16px;padding:16px 18px}
.opt .t{flex:1}.opt b{display:block}.opt span{font-size:13px;color:var(--ink3)}
.sw{position:relative;width:52px;height:31px;flex:none;appearance:none;-webkit-appearance:none;border-radius:999px;background:rgba(255,255,255,.14);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.2);cursor:pointer;transition:background .25s;margin:0}
.sw::after{content:"";position:absolute;top:3px;left:3px;width:25px;height:25px;border-radius:50%;background:#fff;box-shadow:0 3px 8px rgba(0,0,0,.35);transition:transform .3s cubic-bezier(.2,.9,.3,1.2)}
.sw:checked{background:linear-gradient(180deg,#4CA2FF,#0A6CFF)}.sw:checked::after{transform:translateX(21px)}
.opt input.txt{width:200px;padding:10px 14px;border-radius:12px;border:0;outline:0;background:rgba(3,10,26,.55);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);user-select:text}
.opt input.txt:focus{box-shadow:inset 0 0 0 1.5px var(--blue)}
.addons{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;max-width:640px;margin-top:4px}
.addon{padding:12px 14px;font-size:13px}.addon b{display:block;font-size:14px}.addon .st{color:var(--ink3)}.addon.up .st{color:var(--ok)}
.sub{margin:22px 0 10px;font-size:13px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--ink3)}
/* home */
.homev{padding:26px 34px 22px;justify-content:center}
.top{display:flex;align-items:center;gap:14px;margin-bottom:22px}
.top svg{width:38px;height:38px;filter:drop-shadow(0 10px 18px rgba(10,108,255,.55))}
.top b{font-size:17px}.top .small{display:block}
.status{display:flex;align-items:center;gap:26px;padding:26px 30px;margin-bottom:16px}
.orb{position:relative;width:92px;height:92px;border-radius:50%;flex:none;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#7CC0FF,#0A6CFF 60%,#0645B8);box-shadow:inset 0 2px 1px rgba(255,255,255,.6),0 22px 50px -14px rgba(10,108,255,.95)}
.orb svg{width:40px;height:40px;fill:#fff}
.orb::before{content:"";position:absolute;inset:-10px;border-radius:50%;border:1.5px solid rgba(120,190,255,.45);animation:halo 2.6s ease-out infinite}
.orb.ok{background:radial-gradient(circle at 35% 30%,#8BF0C4,#16B57A 60%,#0B7A52);box-shadow:inset 0 2px 1px rgba(255,255,255,.6),0 22px 50px -14px rgba(22,181,122,.9)}
.orb.ok::before{border-color:rgba(120,240,190,.45)}
.orb.idle::before{animation:none;opacity:.3}
@keyframes halo{0%{transform:scale(.9);opacity:1}100%{transform:scale(1.25);opacity:0}}
.status h1{font-size:30px;margin:4px 0 4px}.status p{margin:0;color:var(--ink2)}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.tile{padding:18px}
.tile .h{display:flex;align-items:center;gap:8px;color:var(--ink3);font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:12px}
.tile .v{font-size:18px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile .d{font-size:13px;color:var(--ink2);margin-top:3px;min-height:20px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ink3);margin-right:6px;vertical-align:1px}
.dot.ok{background:var(--ok);box-shadow:0 0 10px var(--ok)}.dot.warn{background:var(--warn)}.dot.bad{background:var(--bad)}
.actions{display:flex;gap:12px;align-items:center;margin-top:18px;flex-wrap:wrap}
.ver{margin-left:auto;color:var(--ink3);font-size:12px}
@media (max-width:860px){.app{grid-template-columns:1fr}.rail{display:none}.tiles{grid-template-columns:repeat(2,1fr)}.netwrap{grid-template-columns:1fr}.view{padding:30px 26px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

export function bridgePage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Glidepath Bridge</title><style>${CSS}</style></head><body>
<div class="sky" aria-hidden="true"><i></i><i></i><i></i><b></b></div>
<div class="app" id="app">
  <aside class="rail glass" id="rail">
    <div class="brand">${mark()}<div><b>Glidepath Bridge</b><small>Setup</small></div></div>
    <ol class="steps" id="steps">
      <li data-s="account"><span class="si">${I.user}</span>Your account</li>
      <li data-s="network"><span class="si">${I.wifi}</span>Network</li>
      <li data-s="how"><span class="si">${I.book}</span>How it works</li>
      <li data-s="extras"><span class="si">${I.plus}</span>Extras</li>
    </ol>
    <div class="rail-foot">Version ${BRIDGE_VERSION}</div>
  </aside>
  <main class="main glass" id="main">

    <section class="view hero" data-v="welcome">
      <div class="mk">${mark()}</div>
      <div class="kicker">Glidepath Bridge</div>
      <h1>Your sim, on your iPad.</h1>
      <p class="lede">Sign in once on this PC and once on your iPad with the same account. Glidepath connects them by itself, at home or anywhere else. No codes.</p>
      <div><button class="btn primary big" data-go="account">Get started</button></div>
      <div class="chips"><span>Microsoft Flight Simulator 2020 and 2024</span><span>Free</span><span>Takes about a minute</span></div>
    </section>

    <section class="view" data-v="account">
      <div class="kicker">Step 1 of 4</div>
      <h1>Your Glidepath account</h1>
      <p class="lede">Your iPad finds this PC through your account. Use the same one on both.</p>
      <div id="acct-in" hidden>
        <div class="seg" role="tablist"><button class="on" data-mode="in">Sign in</button><button data-mode="up">Create account</button></div>
        <form class="form" id="acct-form" autocomplete="on">
          <label class="field" id="f-name" hidden><span>Your name</span><input id="a-name" autocomplete="name" placeholder="Optional"></label>
          <label class="field"><span>Email</span><input id="a-email" type="email" autocomplete="email" required></label>
          <label class="field"><span>Password</span><input id="a-pw" type="password" autocomplete="current-password" required minlength="8"></label>
          <div class="msg" id="a-msg" role="status"></div>
          <div class="row"><button class="btn primary big" id="a-go" type="submit">Sign in</button><a class="small" id="a-forgot" href="https://glidepath-ad9.pages.dev/app/#/account" target="_blank" rel="noreferrer">Forgot password?</a></div>
        </form>
      </div>
      <div id="acct-done" hidden>
        <div class="signed glass soft"><div class="av" id="a-av">G</div><div class="grow"><b id="a-who"></b><div class="small" id="a-link"></div></div><button class="btn ghost" id="a-out">Sign out</button></div>
      </div>
      <div class="foot"><button class="btn ghost" data-go="welcome">Back</button><span class="grow"></span><button class="btn primary" id="acct-next" data-go="network" disabled>Continue</button></div>
    </section>

    <section class="view" data-v="network">
      <div class="kicker">Step 2 of 4</div>
      <h1>Your network</h1>
      <p class="lede" id="n-lede">Looking at the networks this PC is on, so your iPad can reach it directly on the same Wi-Fi.</p>
      <div class="netwrap">
        <div class="radar" id="radar"><i></i><i></i><i></i><div class="sweep"></div>
          <span class="blip" style="left:24%;top:30%"></span><span class="blip" style="left:72%;top:22%"></span><span class="blip" style="left:80%;top:64%"></span><span class="blip" style="left:30%;top:76%"></span>
          <div class="core">${I.pc}</div></div>
        <div>
          <div class="founds" id="founds"></div>
          <div class="ask glass soft" id="ask">
            <h2>Allow Glidepath on your network?</h2>
            <p class="small" style="margin:0 0 12px">Windows will ask once. Choose <b>Yes</b>.</p>
            <div class="row"><button class="btn primary" id="n-allow">${I.shield} Allow</button><button class="btn ghost" id="n-skip">Not now</button></div>
            <div class="msg" id="n-msg"></div>
          </div>
        </div>
      </div>
      <div class="foot"><button class="btn ghost" data-go="account">Back</button><span class="grow"></span><button class="btn ghost" id="n-rescan">Scan again</button><button class="btn primary" data-go="how">Continue</button></div>
    </section>

    <section class="view" data-v="how">
      <div class="kicker">Step 3 of 4</div>
      <h1>How it works</h1>
      <p class="lede">Keep the Bridge running while you fly. That's all you do on this PC.</p>
      <div class="flow">
        <div class="node glass soft"><div class="ic">${I.pc}</div><b>This PC</b><span>The Bridge reads your flight from MSFS, many times a second.</span></div>
        <div class="wire"></div>
        <div class="node glass soft"><div class="ic">${I.cloud}</div><b>Your account</b><span id="h-acct">Links this PC to your devices. Nothing to set up.</span></div>
        <div class="wire b"></div>
        <div class="node glass soft"><div class="ic">${I.ipad}</div><b>Your iPad</b><span>Open Glidepath, sign in with the same account. It connects by itself.</span></div>
      </div>
      <div class="tip glass soft"><div class="ic">${I.check}</div><div><b>On your iPad:</b> open <a href="https://glidepath-ad9.pages.dev/app/" target="_blank" rel="noreferrer">glidepath-ad9.pages.dev/app</a> in Safari, sign in as <b id="h-email">your account</b>, and add it to your Home Screen. It finds this PC on the same Wi-Fi or anywhere else.</div></div>
      <div class="foot"><button class="btn ghost" data-go="network">Back</button><span class="grow"></span><button class="btn primary" data-go="extras">Continue</button></div>
    </section>

    <section class="view" data-v="extras">
      <div class="kicker">Step 4 of 4</div>
      <h1>Extras</h1>
      <p class="lede">Optional. Change any of these later from the Bridge home.</p>
      <div class="opts">
        <label class="opt glass soft"><div class="t"><b>Start with Windows</b><span>The Bridge opens quietly when you sign in to Windows, ready before you start the sim.</span></div><input type="checkbox" class="sw" id="o-boot"></label>
        <label class="opt glass soft"><div class="t"><b>Open Glidepath on this PC too</b><span>Opens the full app in its own window whenever the Bridge starts.</span></div><input type="checkbox" class="sw" id="o-app"></label>
        <div class="opt glass soft"><div class="t"><b>SimBrief username</b><span>Your latest plan loads by itself on every device.</span></div><input class="txt" id="o-sb" placeholder="Optional" autocomplete="off" spellcheck="false"></div>
      </div>
      <div class="sub">Cockpit add-ons on this PC</div>
      <div class="addons" id="addons"><div class="addon glass soft"><span class="st">Checking…</span></div></div>
      <div class="foot"><button class="btn ghost" data-go="how">Back</button><span class="grow"></span><button class="btn primary big" id="finish">Finish</button></div>
    </section>

    <section class="view homev" data-v="home">
      <div class="top">${mark()}<div><b>Glidepath Bridge</b><span class="small" id="h-sub"></span></div></div>
      <div class="status glass soft"><div class="orb idle" id="orb">${I.plane}</div><div class="grow"><div class="kicker" id="s-k">Status</div><h1 id="s-h">Starting…</h1><p id="s-p"></p></div></div>
      <div class="tiles">
        <div class="tile glass soft"><div class="h">${I.plane}Simulator</div><div class="v" id="t-sim">…</div><div class="d" id="t-sim2"></div></div>
        <div class="tile glass soft"><div class="h">${I.user}Account</div><div class="v" id="t-acct">…</div><div class="d" id="t-acct2"></div></div>
        <div class="tile glass soft"><div class="h">${I.dev}Devices</div><div class="v" id="t-dev">…</div><div class="d" id="t-dev2"></div></div>
        <div class="tile glass soft"><div class="h">${I.wifi}Network</div><div class="v" id="t-net">…</div><div class="d" id="t-net2"></div></div>
      </div>
      <div class="tip glass soft" style="margin-top:14px"><div class="ic">${I.ipad.replace("<svg", '<svg fill="none" stroke="currentColor" stroke-width="1.8"')}</div><div><b>On your iPad:</b> open <a href="https://glidepath-ad9.pages.dev/app/" target="_blank" rel="noreferrer">glidepath-ad9.pages.dev/app</a> and sign in as <b id="h-email2">your account</b>. It connects by itself, on this Wi-Fi or anywhere else.</div></div>
      <div class="actions">
        <button class="btn primary" id="h-open">${I.open} Open Glidepath on this PC</button>
        <button class="btn" id="h-setup">Settings</button>
        <a class="btn ghost" href="/status">Diagnostics</a>
        <span class="ver">Version ${BRIDGE_VERSION}</span>
        <button class="btn ghost" id="h-quit" title="Stops the Bridge. Your iPad disconnects until you open it again.">${I.power} Quit</button>
      </div>
    </section>
  </main>
</div>
<script>
(function(){
var $=function(id){return document.getElementById(id)};
var ORDER=["account","network","how","extras"];
var st=null,view="",net=null,scanning=false,mode="in";
function api(p,b){return fetch(p,b===undefined?{cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error||"Something went wrong. Try again.");return j})})}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function go(v){
  if(v===view)return;view=v;
  document.querySelectorAll(".view").forEach(function(e){e.classList.toggle("on",e.getAttribute("data-v")===v)});
  $("app").classList.toggle("home",v==="home"||v==="welcome");$("rail").hidden=(v==="home"||v==="welcome");
  var i=ORDER.indexOf(v);
  document.querySelectorAll("#steps li").forEach(function(li,k){li.classList.toggle("on",k===i);li.classList.toggle("done",i>k||(k===0&&st&&st.cloud.signedIn&&i!==0))});
  if(v==="network")scan();
  if(v==="extras")loadExtras();
  if(v==="account")setTimeout(function(){var e=$("a-email");if(e&&!st.cloud.signedIn)e.focus()},350);
}
document.addEventListener("click",function(e){var b=e.target.closest("[data-go]");if(b){e.preventDefault();go(b.getAttribute("data-go"))}});

/* ---- account ---- */
document.querySelectorAll(".seg button").forEach(function(b){b.onclick=function(){mode=b.getAttribute("data-mode");document.querySelectorAll(".seg button").forEach(function(x){x.classList.toggle("on",x===b)});$("f-name").hidden=mode!=="up";$("a-go").textContent=mode==="up"?"Create account":"Sign in";$("a-pw").setAttribute("autocomplete",mode==="up"?"new-password":"current-password");$("a-msg").textContent="";$("a-forgot").hidden=mode==="up"}});
$("acct-form").onsubmit=function(e){e.preventDefault();var g=$("a-go"),m=$("a-msg");m.textContent="";m.className="msg";g.classList.add("busy");
  var body={email:$("a-email").value,password:$("a-pw").value};var p="/api/cloud/login";if(mode==="up"){p="/api/bridge/signup";body.name=$("a-name").value}
  api(p,body).then(function(){$("a-pw").value="";return refresh()}).then(function(){g.classList.remove("busy");setTimeout(function(){go("network")},700)}).catch(function(err){g.classList.remove("busy");m.textContent=err.message;var f=$("acct-form");f.classList.remove("shake");void f.offsetWidth;f.classList.add("shake")})};
$("a-out").onclick=function(){if(!confirm("Sign this PC out? Your iPad won't find it until you sign in again."))return;api("/api/cloud/logout",{}).then(refresh)};
function paintAccount(){var c=st.cloud;$("acct-in").hidden=c.signedIn;$("acct-done").hidden=!c.signedIn;$("acct-next").disabled=!c.signedIn;
  if(c.signedIn){$("a-who").textContent=c.name?c.name+" · "+c.email:c.email;$("a-av").textContent=(c.name||c.email||"G").trim().charAt(0).toUpperCase();
    $("a-link").innerHTML=c.online?'<span class="dot ok"></span>This PC is linked. Your iPad can find it now.':(c.error?'<span class="dot warn"></span>'+esc(c.error):'<span class="dot warn"></span>Linking this PC…');
    $("h-email").textContent=c.email}}

/* ---- network ---- */
function item(cls,icon,t,s){return '<div class="found glass soft '+cls+'"><div class="ic">'+icon+'</div><div><b>'+esc(t)+'</b><span>'+esc(s)+'</span></div></div>'}
var ICW='${I.wifi.replace(/'/g, "\\'")}',ICP='${I.pc.replace(/'/g, "\\'")}',ICD='${I.dev.replace(/'/g, "\\'")}',ICS='${I.shield.replace(/'/g, "\\'")}';
function scan(){if(scanning)return;scanning=true;var r=$("radar");r.classList.remove("idle");$("founds").innerHTML="";$("ask").classList.remove("on");$("n-msg").textContent="";
  document.querySelectorAll(".blip").forEach(function(b){b.classList.remove("on")});
  var t0=Date.now();
  api("/api/bridge/network").then(function(n){net=n;var wait=Math.max(0,1600-(Date.now()-t0));setTimeout(function(){showNet(n)},wait)}).catch(function(){scanning=false;r.classList.add("idle");$("founds").innerHTML=item("need",ICS,"Couldn't read this PC's networks","Your iPad can still connect through your account.");reveal()})}
function showNet(n){var h="";
  if(!n.adapters.length)h+=item("need",ICW,"No network found","Connect this PC to Wi-Fi or a cable. Your iPad can still use your account once it's online.");
  n.adapters.forEach(function(a,k){var nm=a.kind==="wifi"&&n.ssid?"Wi-Fi · "+n.ssid:(a.kind==="wifi"?"Wi-Fi":a.kind==="ethernet"?"Ethernet":a.name);h+=item("good",a.kind==="wifi"?ICW:ICP,nm,"This PC is "+a.address)});
  if(n.devices!=null&&n.adapters.length)h+=item("",ICD,n.devices===1?"1 other device nearby":n.devices+" other devices nearby","On the same network as this PC");
  if(n.firewall==="open")h+=item("good",ICS,"Open to your network","Devices on your Wi-Fi can reach the Bridge");
  else if(n.firewall==="closed")h+=item("need",ICS,"Blocked by Windows Firewall","Your iPad can still connect through your account");
  $("founds").innerHTML=h;reveal();
  var blips=document.querySelectorAll(".blip");for(var i=0;i<Math.min(blips.length,(n.devices||0)+n.adapters.length);i++)(function(b,i){setTimeout(function(){b.classList.add("on")},200+i*260)})(blips[i],i);
  setTimeout(function(){$("radar").classList.add("idle");scanning=false;if(n.firewall==="closed")$("ask").classList.add("on")},400+document.querySelectorAll(".found").length*240);
  $("n-lede").textContent=n.firewall==="open"?"All set. On the same Wi-Fi your iPad connects straight to this PC; anywhere else, through your account.":n.firewall==="closed"?"Found your network. One more thing: let devices on it reach the Bridge.":"Found your network. Your iPad connects on the same Wi-Fi, or anywhere through your account."}
function reveal(){document.querySelectorAll(".found").forEach(function(f,i){setTimeout(function(){f.classList.add("on")},120+i*240)})}
$("n-rescan").onclick=function(){scan()};
$("n-skip").onclick=function(){$("ask").classList.remove("on")};
$("n-allow").onclick=function(){var b=$("n-allow"),m=$("n-msg");b.classList.add("busy");m.className="msg";m.textContent="Choose Yes on the Windows prompt…";
  api("/api/bridge/network/allow",{}).then(function(r){b.classList.remove("busy");if(r.firewall==="open"){m.className="msg ok";m.textContent="Done. Devices on your Wi-Fi can reach the Bridge.";setTimeout(scan,900)}else m.textContent=r.error||"That didn't work. Try again."}).catch(function(e){b.classList.remove("busy");m.textContent=e.message})};

/* ---- extras ---- */
function loadExtras(){$("o-boot").checked=!!st.startWithWindows;$("o-boot").closest(".opt").hidden=st.startWithWindows===null;$("o-app").checked=!!st.openAppOnStart;$("o-sb").value=st.simbriefUser||"";
  api("/api/addons").then(function(list){$("addons").innerHTML=list.map(function(a){return '<div class="addon glass soft'+(a.up?" up":"")+'"><b>'+esc(a.name)+'</b><span class="st">'+(a.up?"Found, shows in Glidepath":"Not running now")+'</span></div>'}).join("")||'<div class="addon glass soft"><span class="st">None found</span></div>'}).catch(function(){$("addons").innerHTML=""})}
$("o-boot").onchange=function(){api("/api/bridge/options",{startWithWindows:this.checked}).then(function(r){st.startWithWindows=r.startWithWindows;$("o-boot").checked=!!r.startWithWindows})};
$("o-app").onchange=function(){api("/api/bridge/options",{openAppOnStart:this.checked})};
$("o-sb").onchange=function(){api("/api/bridge/options",{simbriefUser:this.value.trim()}).catch(function(e){alert(e.message)})};
$("finish").onclick=function(){api("/api/bridge/options",{setupDone:true,simbriefUser:$("o-sb").value.trim()}).catch(function(){}).then(function(){st.setupDone=true;go("home");paintHome()})};

/* ---- home ---- */
function paintHome(){var s=st.sim,c=st.cloud,ok=s.state==="connected";
  var orb=$("orb");orb.className="orb"+(ok&&c.online?" ok":ok||c.online?"":" idle");
  $("s-k").textContent=ok&&c.online?"Ready":"Status";
  $("s-h").textContent=ok&&s.flying?"Tracking your flight":ok?"Connected to "+(s.name||"the sim"):s.state==="searching"?"Waiting for the sim":"Sim not connected";
  $("s-p").textContent=ok?(st.devices>0?"Your iPad is getting live data.":"Open Glidepath on your iPad and sign in as "+(c.email||"your account")+"."):"Start Microsoft Flight Simulator and load a flight. The Bridge connects by itself.";
  $("t-sim").innerHTML=(ok?'<span class="dot ok"></span>':'<span class="dot warn"></span>')+esc(ok?(s.name||"Connected"):"Waiting");$("t-sim2").textContent=s.aircraft||(ok?"":"MSFS 2020 or 2024");
  $("t-acct").innerHTML=(c.signedIn?(c.online?'<span class="dot ok"></span>':'<span class="dot warn"></span>'):'<span class="dot bad"></span>')+esc(c.signedIn?(c.name||c.email):"Not signed in");$("t-acct2").textContent=c.signedIn?(c.online?c.email:(c.error||"Connecting…")):"Sign in from Settings";
  $("t-dev").textContent=st.devices===0?"None yet":st.devices===1?"1 connected":st.devices+" connected";$("t-dev2").textContent=st.devices?"Live now":"iPad, phone or laptop";
  if(net){var w=net.adapters[0];$("t-net").innerHTML=(net.firewall==="closed"?'<span class="dot warn"></span>':'<span class="dot ok"></span>')+esc(w?(w.kind==="wifi"&&net.ssid?net.ssid:(w.kind==="wifi"?"Wi-Fi":w.kind==="ethernet"?"Ethernet":w.name)):"Offline");$("t-net2").textContent=net.firewall==="closed"?"Same Wi-Fi blocked; account works":w?w.address:""}
  $("h-sub").textContent=c.signedIn?"Signed in as "+c.email:"Not signed in";$("h-email2").textContent=c.email||"your account";}
$("h-open").onclick=function(){api("/api/bridge/open-app",{}).catch(function(){location.href="/app/"})};
$("h-setup").onclick=function(){go("account")};
$("h-quit").onclick=function(){if(!confirm("Quit Glidepath Bridge? Your iPad disconnects until you open it again."))return;api("/api/bridge/quit",{}).catch(function(){});document.body.innerHTML='<div style="display:grid;place-items:center;height:100%;color:#9FB4D8;font:16px Segoe UI,sans-serif">Glidepath Bridge has stopped. You can close this window.</div>'};

function refresh(){return api("/api/bridge/state").then(function(s){st=s;paintAccount();if(view==="home")paintHome();return s})}
refresh().then(function(s){go(s.setupDone&&s.cloud.signedIn?"home":"welcome");if(view==="home")api("/api/bridge/network").then(function(n){net=n;paintHome()}).catch(function(){})}).catch(function(){document.body.innerHTML='<p style="padding:40px;color:#ccc;font-family:sans-serif">The Bridge isn\\'t answering. Close this window and open Glidepath Bridge again.</p>'});
setInterval(function(){refresh().catch(function(){})},2500);
setInterval(function(){if(view==="home")api("/api/bridge/network").then(function(n){net=n;paintHome()}).catch(function(){})},30000);
})();
</script></body></html>`;
}
