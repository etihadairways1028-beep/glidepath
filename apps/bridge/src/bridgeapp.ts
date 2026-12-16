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
  home: '<svg viewBox="0 0 24 24"><path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/></svg>',
  puzzle: '<svg viewBox="0 0 24 24"><path d="M9 4.5a2 2 0 1 1 4 0V6h4a1 1 0 0 1 1 1v4h-1.5a2 2 0 1 0 0 4H18v4a1 1 0 0 1-1 1h-4v-1.5a2 2 0 1 0-4 0V20H5a1 1 0 0 1-1-1v-4h1.5a2 2 0 1 0 0-4H4V7a1 1 0 0 1 1-1h4z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  laptop: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
};

const CSS = `
:root{color-scheme:dark;--bg:#0B0D11;--ink:#F5F6F8;--ink2:rgba(235,238,244,.70);--ink3:rgba(220,225,235,.44);--blue:#2F8CFF;--blue2:#0A6CFF;--ok:#34D399;--warn:#FFB547;--bad:#FF6B6B;--line:rgba(255,255,255,.12)}
*{box-sizing:border-box}[hidden]{display:none!important}html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--ink);font:15px/1.5 Inter,"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden;user-select:none}
input,button{font:inherit;color:inherit}
.sky{position:fixed;inset:0;z-index:0;overflow:hidden;background:radial-gradient(90% 70% at 50% -10%,#1A1E26 0%,rgba(26,30,38,0) 60%),linear-gradient(180deg,#0E1015,#0A0C10 70%,#08090C)}
.sky i{position:absolute;border-radius:50%;filter:blur(90px);opacity:.10;animation:drift 26s ease-in-out infinite alternate}
.sky i:nth-child(1){width:560px;height:560px;left:-120px;top:-180px;background:#1E5BFF}
.sky i:nth-child(2){width:480px;height:480px;right:-140px;top:120px;background:#5F6B80;opacity:.10;animation-duration:32s}
.sky i:nth-child(3){width:620px;height:300px;left:30%;bottom:-160px;background:#3B4352;opacity:.14;animation-duration:38s}
.sky b{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.022) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.022) 1px,transparent 1px);background-size:56px 56px;mask-image:radial-gradient(70% 60% at 50% 45%,#000,transparent)}
@keyframes drift{to{transform:translate(60px,40px) scale(1.08)}}
.app{position:relative;z-index:1;display:grid;grid-template-columns:260px 1fr;height:100%;gap:18px;padding:18px}
.app.home{grid-template-columns:1fr}
.glass{position:relative;border-radius:24px;background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.035) 45%,rgba(255,255,255,.045));backdrop-filter:blur(18px) saturate(110%);-webkit-backdrop-filter:blur(18px) saturate(110%);box-shadow:inset 1.2px 1.2px 0 -.2px rgba(255,255,255,.55),inset -1px -1px 0 -.2px rgba(255,255,255,.22),inset 0 0 0 .5px rgba(255,255,255,.16),0 30px 60px -30px rgba(0,0,0,.7)}
.glass.soft{border-radius:16px;background:rgba(255,255,255,.04);box-shadow:inset 1px 1px 0 -.2px rgba(255,255,255,.35),inset 0 0 0 .5px rgba(255,255,255,.12)}
.rail{display:flex;flex-direction:column;padding:22px 16px}
.brand{display:flex;align-items:center;gap:12px;padding:4px 8px 26px}
.brand svg{width:38px;height:38px;filter:drop-shadow(0 6px 12px rgba(0,0,0,.5))}
.brand b{display:block;font-size:16px;letter-spacing:-.01em;white-space:nowrap}.brand small{display:block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.brand small{color:var(--ink3);font-size:12px}
.steps{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.steps li{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:16px;color:var(--ink3);transition:background .25s,color .25s}
.steps li .si{width:32px;height:32px;border-radius:11px;display:grid;place-items:center;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14);flex:none;transition:background .3s}
.steps li .si svg,.ic svg,.btn svg,.tile svg,.node svg,.found svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.steps li.on{background:rgba(255,255,255,.08);color:var(--ink);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.16)}
.steps li.on .si{background:var(--blue);color:#fff}
.steps li.done{color:var(--ink2)}.steps li.done .si{background:rgba(52,211,153,.16);color:var(--ok)}
.rail-foot{margin-top:auto;padding:8px;color:var(--ink3);font-size:12px}
.main{position:relative;overflow:hidden;display:flex;flex-direction:column}
.view{position:absolute;inset:0;padding:40px 50px 26px;display:flex;flex-direction:column;opacity:0;transform:translateY(14px) scale(.985);pointer-events:none;transition:opacity .45s cubic-bezier(.2,.8,.2,1),transform .55s cubic-bezier(.2,.8,.2,1);overflow-y:auto}
.view.on{opacity:1;transform:none;pointer-events:auto}
.kicker{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--ink3)}
h1{font-size:34px;line-height:1.1;letter-spacing:-.025em;margin:10px 0 10px;font-weight:750}
h2{font-size:20px;margin:0 0 6px;letter-spacing:-.01em}
.lede{color:var(--ink2);font-size:16px;max-width:580px;margin:0 0 22px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.grow{flex:1}
.foot{margin-top:auto;padding-top:22px;display:flex;gap:12px;align-items:center}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;border:0;cursor:pointer;padding:13px 22px;border-radius:999px;font-weight:650;font-size:15px;background:rgba(255,255,255,.08);box-shadow:inset 1px 1px 0 -.2px rgba(255,255,255,.45),inset 0 0 0 .5px rgba(255,255,255,.16);transition:transform .18s,box-shadow .2s,background .2s,opacity .2s}
.btn:hover{transform:translateY(-1px);background:rgba(255,255,255,.13)}
.btn:active{transform:scale(.97)}
.btn.primary{background:linear-gradient(180deg,#3E95FF,#1C72F2);color:#fff;box-shadow:inset 0 1px .5px rgba(255,255,255,.45),0 8px 18px -10px rgba(28,114,242,.8)}
.btn.primary:hover{box-shadow:inset 0 1px .5px rgba(255,255,255,.45),0 10px 22px -10px rgba(28,114,242,.9)}
.btn.big{padding:16px 30px;font-size:16px}
.btn.ghost{background:transparent;box-shadow:none;color:var(--ink2)}.btn.ghost:hover{color:var(--ink);background:rgba(255,255,255,.06)}
.btn[disabled]{opacity:.5;pointer-events:none}
.btn.busy{pointer-events:none}.btn.busy::after{content:"";width:14px;height:14px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
/* welcome */
.hero{align-items:center;justify-content:center;text-align:center}
.hero .mk{width:104px;height:104px;margin:0 auto 24px;filter:drop-shadow(0 18px 30px rgba(0,0,0,.6));animation:float 6s ease-in-out infinite}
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
.field input{width:100%;padding:14px 16px;border-radius:12px;border:0;outline:0;background:rgba(0,0,0,.35);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),inset 0 2px 8px rgba(0,0,0,.3);transition:box-shadow .2s;user-select:text}
.field input:focus{box-shadow:inset 0 0 0 1.5px var(--blue),0 0 0 4px rgba(47,140,255,.18)}
.msg{min-height:20px;font-size:14px;color:var(--warn)}.msg.ok{color:var(--ok)}
.signed{display:flex;align-items:center;gap:16px;padding:18px 20px;max-width:520px}
.av{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:19px;background:linear-gradient(150deg,#59636F,#343B46);box-shadow:inset 0 1px .5px rgba(255,255,255,.35);flex:none}
.small{font-size:13px;color:var(--ink3)}
a{color:#8CC2FF}
.shake{animation:shake .4s}@keyframes shake{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}
/* network */
.netwrap{display:grid;grid-template-columns:220px 1fr;gap:28px;align-items:start}
.radar{position:relative;width:210px;height:210px;margin:6px auto 0}
.radar i{position:absolute;inset:0;border-radius:50%;border:1px solid rgba(255,255,255,.18);animation:ring 2.8s ease-out infinite;opacity:0}
.radar i:nth-child(2){animation-delay:.9s}.radar i:nth-child(3){animation-delay:1.8s}
.radar.idle i{animation:none;opacity:.25;transform:scale(.7)}.radar.idle i:nth-child(2){transform:scale(.85)}.radar.idle i:nth-child(3){transform:scale(1)}
@keyframes ring{0%{transform:scale(.25);opacity:.9}100%{transform:scale(1);opacity:0}}
.radar .sweep{position:absolute;inset:8px;border-radius:50%;background:conic-gradient(from 0deg,rgba(90,166,255,.22),rgba(90,166,255,0) 25%);animation:spin 2.4s linear infinite;mask:radial-gradient(circle,transparent 18%,#000 19%)}
.radar.idle .sweep{display:none}
.radar .core{position:absolute;left:50%;top:50%;width:74px;height:74px;margin:-37px;border-radius:24px;display:grid;place-items:center;background:linear-gradient(160deg,#3A414C,#22272F);box-shadow:inset 0 1px .5px rgba(255,255,255,.3),0 14px 30px -14px rgba(0,0,0,.8)}
.radar .core svg{width:34px;height:34px;fill:none;stroke:#fff;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.radar .blip{position:absolute;width:9px;height:9px;border-radius:50%;background:#5AA6FF;box-shadow:0 0 10px rgba(90,166,255,.8);opacity:0;transform:scale(.3);transition:opacity .5s,transform .5s}
.radar .blip.on{opacity:1;transform:none}
.founds{display:grid;gap:8px}
.found{display:flex;align-items:center;gap:14px;padding:10px 14px;opacity:0;transform:translateX(16px);transition:opacity .5s,transform .5s}
.found.on{opacity:1;transform:none}
.found .ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:rgba(255,255,255,.07);color:#C9D2E0;flex:none}
.found.good .ic{background:rgba(52,211,153,.15);color:var(--ok)}.found.need .ic{background:rgba(255,181,71,.15);color:var(--warn)}
.found b{display:block;font-size:15px}.found span{color:var(--ink3);font-size:13px}
.ask{margin-top:12px;padding:14px 18px;display:none}.ask h2{font-size:17px}.ask.on{display:block;animation:pop .5s cubic-bezier(.2,.9,.3,1.3)}
@keyframes pop{from{opacity:0;transform:scale(.96)}}
/* how it works */
.flow{display:grid;grid-template-columns:1fr 70px 1fr 70px 1fr;align-items:stretch;margin:6px 0 22px}
.node{padding:22px 18px;text-align:center}
.node .ic{width:56px;height:56px;border-radius:18px;margin:0 auto 14px;display:grid;place-items:center;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.16)}
.node .ic svg{width:28px;height:28px;stroke:#DCE3EE}
.node b{display:block;margin-bottom:6px}.node span{font-size:13px;color:var(--ink2)}
.wire{position:relative;align-self:center;height:2px;margin:0 6px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden}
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
.sw:checked{background:#2F86F6}.sw:checked::after{transform:translateX(21px)}
.opt input.txt{width:200px;padding:10px 14px;border-radius:10px;border:0;outline:0;background:rgba(0,0,0,.35);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);user-select:text}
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
.orb{position:relative;width:92px;height:92px;border-radius:50%;flex:none;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#8E99AB,#4A5466 60%,#2D3440);box-shadow:inset 0 2px 1px rgba(255,255,255,.45),0 18px 40px -16px rgba(0,0,0,.8)}
.orb svg{width:40px;height:40px;fill:#fff}
.orb::before{content:"";position:absolute;inset:-10px;border-radius:50%;border:1.5px solid rgba(255,255,255,.22);animation:halo 2.6s ease-out infinite}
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

/* ---- app shell (after setup) ---- */
.nav{list-style:none;margin:0;padding:0;display:none;gap:4px}
.app.shell .nav{display:grid}.app.shell .steps{display:none}
.nav button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;border-radius:14px;color:var(--ink2);cursor:pointer;font-weight:550;transition:background .2s,color .2s}
.nav button svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.nav button:hover{background:rgba(255,255,255,.06);color:var(--ink)}
.nav button.on{background:rgba(255,255,255,.08);color:#fff;box-shadow:inset 3px 0 0 var(--blue),inset 0 0 0 .5px rgba(255,255,255,.12)}
.nav button.on svg{color:#5AA6FF}
.nav .badge{margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:10px;display:grid;place-items:center;font-size:11px;font-weight:800;background:var(--blue);color:#fff}
.nav .badge:empty{display:none}
.app.shell{grid-template-columns:232px 1fr}
.app.shell .main{display:grid;grid-template-rows:1fr auto}
.app.shell .view{bottom:44px}
.pg{padding:28px 34px 22px}
.pghead{display:flex;align-items:center;gap:14px;margin-bottom:18px}
.pghead h1{font-size:26px;margin:0}
.pghead .grow{flex:1}
.chip{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;font-size:13px;font-weight:600;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 .5px rgba(255,255,255,.14);color:var(--ink2);white-space:nowrap}
.statusbar{position:absolute;left:0;right:0;bottom:0;height:44px;display:none;align-items:center;gap:18px;padding:0 22px;font-size:12.5px;color:var(--ink3);border-top:1px solid rgba(255,255,255,.07);background:rgba(0,0,0,.22);border-radius:0 0 24px 24px}
.app.shell .statusbar{display:flex}
.statusbar b{color:var(--ink2);font-weight:600}
.statusbar .sp{flex:1}
.hero2{display:grid;grid-template-columns:auto 1fr auto;gap:22px;align-items:center;padding:22px 24px;margin-bottom:14px}
.hero2 .orb{width:76px;height:76px}.hero2 .orb svg{width:34px;height:34px}
.hero2 h2{font-size:24px;margin:2px 0 2px;letter-spacing:-.02em}
.hero2 p{margin:0;color:var(--ink2);font-size:14px}
.route{display:flex;align-items:center;gap:10px;font-weight:750;font-size:20px;letter-spacing:.02em}
.route i{width:44px;height:2px;background:linear-gradient(90deg,rgba(140,194,255,.2),#8CC2FF,rgba(140,194,255,.2));border-radius:2px;position:relative}
.route i::after{content:"";position:absolute;right:-2px;top:-3px;border:4px solid transparent;border-left-color:#8CC2FF}
.phase{display:inline-block;margin-top:4px;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#5AA6FF}
.inst{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:14px}
.ro{padding:16px 18px 14px;border-radius:20px;position:relative;overflow:hidden}
.ro .k{font-size:11px;font-weight:800;letter-spacing:.12em;color:var(--ink3)}
.ro .n{font-family:"Cascadia Mono","Segoe UI Variable Display",Consolas,ui-monospace,monospace;font-variant-numeric:tabular-nums;font-size:32px;font-weight:650;letter-spacing:-.02em;margin-top:6px;color:#fff;transition:color .3s;white-space:nowrap}
.ro .u{font-size:12px;color:var(--ink3);margin-left:3px;font-family:inherit}
.ro .s{font-size:12px;color:var(--ink3);margin-top:2px;min-height:16px}
.ro.dim .n{color:var(--ink3)}
.ro .bar{position:absolute;left:0;bottom:0;height:2px;background:#5AA6FF;opacity:.8;transition:width .8s cubic-bezier(.2,.8,.2,1)}
.tiles3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.rows{display:grid;gap:8px}
.co-top{display:flex;gap:22px;align-items:center;padding:22px;margin-bottom:10px}
.co-talk{flex:none;width:150px;height:150px;border-radius:50%;border:0;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#fff;font:600 14px/1.2 inherit;background:radial-gradient(120% 120% at 30% 15%,rgba(255,255,255,.18),rgba(255,255,255,.04) 60%),#2a2f36;box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 10px 30px -12px rgba(0,0,0,.7);transition:transform .15s,box-shadow .2s,background .2s}
.co-talk svg{width:38px;height:38px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.co-talk:active,.co-talk.live{transform:scale(.96)}
.co-talk.live{background:radial-gradient(120% 120% at 30% 15%,rgba(255,255,255,.25),rgba(255,255,255,.05) 60%),#1f9d6b;box-shadow:0 0 0 6px rgba(31,157,107,.25),0 0 40px rgba(31,157,107,.45)}
.co-talk.busy{background:#3a4552}
.co-turn{flex:1;min-width:0}.co-turn b{display:block;font-size:16px;line-height:1.35}
.co-reply{color:var(--ink2,#cfd6de)}
.co-state{font-size:13px;padding:6px 12px;border-radius:99px;background:rgba(255,255,255,.07)}
.co-state.listening{background:rgba(31,157,107,.25);color:#7ee2b8}.co-state.thinking,.co-state.speaking{background:rgba(255,200,80,.16);color:#ffd88a}
.opt select.txt{width:220px;padding:10px 12px;border-radius:10px;border:0;outline:0;background:rgba(0,0,0,.35);color:inherit;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}

.rowi{display:flex;align-items:center;gap:14px;padding:14px 16px}
.rowi .ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:rgba(255,255,255,.07);color:#C9D2E0;flex:none}
.rowi .ic svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.rowi b{display:block}.rowi .small{display:block}
.rowi .grow{flex:1;min-width:0}
.empty{padding:34px;text-align:center;color:var(--ink2)}
.empty .ic{width:56px;height:56px;margin:0 auto 12px;border-radius:18px;display:grid;place-items:center;background:rgba(255,255,255,.07);color:#C9D2E0}
.empty .ic svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.7}
.log{font:12.5px/1.55 "Cascadia Mono",Consolas,ui-monospace,monospace;padding:14px 16px;max-height:calc(100vh - 230px);overflow:auto;user-select:text;white-space:pre-wrap;word-break:break-word}
.log .l{padding:2px 0;color:var(--ink2)}.log .w{color:var(--warn)}.log .e{color:var(--bad)}.log .t{color:var(--ink3)}
.set{display:grid;gap:10px;max-width:760px}
.sech{margin:18px 0 8px;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--ink3)}
.prog{height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;margin-top:8px}.prog i{display:block;height:100%;background:linear-gradient(90deg,#2F8CFF,#7FD1FF);transition:width .4s}
.fade-num{animation:fadeNum .35s}
@keyframes fadeNum{from{opacity:.55}}

@media (max-width:860px){.app{grid-template-columns:1fr}.rail{display:none}.tiles{grid-template-columns:repeat(2,1fr)}.netwrap{grid-template-columns:1fr}.view{padding:30px 26px}}
/* inside the desktop app: our own title bar (Windows draws the buttons on the right) */
.titlebar{display:none;position:fixed;top:0;left:0;right:0;height:36px;z-index:50;-webkit-app-region:drag;align-items:center;gap:10px;padding:0 16px;font-size:12.5px;font-weight:600;color:var(--ink3)}
.titlebar svg{width:16px;height:16px}
body.desk .titlebar{display:flex}
body.desk .app{padding-top:40px}
body.desk .titlebar a,body.desk .titlebar button{-webkit-app-region:no-drag}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

export function bridgePage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Glidepath Bridge</title><link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${Buffer.from(MARK_SRC).toString("base64")}"><style>${CSS}</style></head><body>
<div class="sky" aria-hidden="true"><i></i><i></i><i></i><b></b></div>
<div class="titlebar">${mark()}Glidepath Bridge</div>
<div class="app" id="app">
  <aside class="rail glass" id="rail">
    <div class="brand">${mark()}<div><b>Glidepath Bridge</b><small>Setup</small></div></div>
    <ol class="steps" id="steps">
      <li data-s="account"><span class="si">${I.user}</span>Your account</li>
      <li data-s="network"><span class="si">${I.wifi}</span>Network</li>
      <li data-s="how"><span class="si">${I.book}</span>How it works</li>
      <li data-s="extras"><span class="si">${I.plus}</span>Extras</li>
    </ol>
    <ul class="nav" id="nav">
      <li><button data-p="p-overview">${I.home}Overview</button></li>
      <li><button data-p="p-devices">${I.dev}Devices<span class="badge" id="nb-dev"></span></button></li>
      <li><button data-p="p-network">${I.wifi}Network</button></li>
      <li><button data-p="p-copilot">${I.mic}Copilot<span class="badge" id="nb-co"></span></button></li>
      <li><button data-p="p-addons">${I.puzzle}Add-ons</button></li>
      <li><button data-p="p-activity">${I.list}Activity</button></li>
      <li><button data-p="p-settings">${I.gear}Settings<span class="badge" id="nb-upd"></span></button></li>
    </ul>
    <div class="rail-foot" id="rail-foot">Version ${BRIDGE_VERSION}</div>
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
            <h2>Optional: faster on your Wi-Fi</h2>
            <p class="small" style="margin:0 0 12px">Smoother live data at home. Windows asks once. You can skip this: everything works through your account.</p>
            <div class="row"><button class="btn" id="n-allow">${I.shield} Turn on</button><button class="btn primary" id="n-skip" data-go="how">Skip</button></div>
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

    <section class="view pg" data-v="p-overview">
      <div class="pghead"><h1>Overview</h1><span class="grow"></span><span class="chip" id="o-chip"><span class="dot"></span>Starting…</span><button class="btn primary" id="h-open">${I.open} Open Glidepath</button></div>
      <div class="hero2 glass soft"><div class="orb idle" id="orb">${I.plane}</div><div><div class="kicker" id="s-k">Status</div><h2 id="s-h">Starting…</h2><p id="s-p"></p></div><div id="o-route"></div></div>
      <div class="inst" id="inst">
        <div class="ro glass soft dim" id="r-alt"><div class="k">ALTITUDE</div><div class="n">—</div><div class="s"></div><i class="bar"></i></div>
        <div class="ro glass soft dim" id="r-gs"><div class="k">GROUND SPEED</div><div class="n">—</div><div class="s"></div><i class="bar"></i></div>
        <div class="ro glass soft dim" id="r-ias"><div class="k">AIRSPEED</div><div class="n">—</div><div class="s"></div><i class="bar"></i></div>
        <div class="ro glass soft dim" id="r-vs"><div class="k">VERTICAL SPEED</div><div class="n">—</div><div class="s"></div><i class="bar"></i></div>
        <div class="ro glass soft dim" id="r-hdg"><div class="k">HEADING</div><div class="n">—</div><div class="s"></div><i class="bar"></i></div>
        <div class="ro glass soft dim" id="r-wind"><div class="k">WIND</div><div class="n">—</div><div class="s"></div><i class="bar"></i></div>
      </div>
      <div class="tiles3">
        <div class="tile glass soft"><div class="h">${I.user}Account</div><div class="v" id="t-acct">…</div><div class="d" id="t-acct2"></div></div>
        <div class="tile glass soft" data-jump="p-devices" style="cursor:pointer"><div class="h">${I.dev}Devices</div><div class="v" id="t-dev">…</div><div class="d" id="t-dev2"></div></div>
        <div class="tile glass soft" data-jump="p-network" style="cursor:pointer"><div class="h">${I.wifi}Network</div><div class="v" id="t-net">…</div><div class="d" id="t-net2"></div></div>
      </div>
      <div class="tip glass soft" id="o-tip" style="margin-top:12px"><div class="ic">${I.ipad.replace("<svg", '<svg fill="none" stroke="currentColor" stroke-width="1.8"')}</div><div><b>On your iPad:</b> open <a href="https://glidepath-ad9.pages.dev/app/" target="_blank" rel="noreferrer">glidepath-ad9.pages.dev/app</a> and sign in as <b id="h-email2">your account</b>. It connects by itself, on this Wi-Fi or anywhere else.</div></div>
    </section>

    <section class="view pg" data-v="p-devices">
      <div class="pghead"><h1>Devices</h1><span class="grow"></span><span class="chip" id="d-chip">0 connected</span></div>
      <div class="rows" id="d-list"></div>
      <p class="small" style="margin-top:14px">Any iPad, iPhone or computer signed in to <b id="d-email">your account</b> connects by itself. Closing Glidepath on a device removes it from this list.</p>
    </section>

    <section class="view pg" data-v="p-network">
      <div class="pghead"><h1>Network</h1><span class="grow"></span><button class="btn" id="pn-rescan">Scan again</button></div>
      <div class="rows" id="pn-list"><div class="empty glass soft">Scanning…</div></div>
      <div class="ask glass soft" id="pn-ask"><h2>Optional: faster on your Wi-Fi</h2><p class="small" style="margin:0 0 12px">Lets your iPad connect straight to this PC at home, for smoother live data. Windows asks once for permission. Not needed: everything already works through your account.</p><div class="row"><button class="btn" id="pn-allow">${I.shield} Turn on</button></div><div class="msg" id="pn-msg"></div></div>
      <p class="small" style="margin-top:14px">On the same Wi-Fi, Glidepath opened from this PC's address talks to the Bridge directly. Everywhere else it goes through your account, encrypted.</p>
    </section>

    <section class="view pg" data-v="p-copilot">
      <div class="pghead"><h1>Copilot</h1><span class="grow"></span><span class="co-state" id="pc-state">Ready</span></div>
      <div class="co-top glass soft">
        <button class="co-talk" id="pc-talk" type="button" aria-label="Hold to talk to your copilot">${I.mic}<span id="pc-talk-t">Hold to talk</span></button>
        <div class="co-turn"><div class="small">You said</div><b id="pc-heard">Nothing yet. Press your push-to-talk and speak, like on the radio.</b><div class="small" style="margin-top:10px">Copilot</div><b id="pc-reply" class="co-reply">–</b><div class="small" id="pc-line" style="margin-top:10px"></div></div>
      </div>
      <div class="msg" id="pc-err"></div>
      <div class="set">
        <div class="sech">Push-to-talk</div>
        <div class="opt glass soft"><div class="t"><b id="pc-ptt">Not set</b><span id="pc-ptt-s">Pick a joystick or yoke button, or Ctrl/Shift/Alt + a key. It works while you fly, even with the sim in front.</span></div><button class="btn primary" id="pc-learn">Set button</button><button class="btn ghost" id="pc-clear">Clear</button></div>
        <label class="opt glass soft"><div class="t"><b>Press once to talk, press again to send</b><span>Off: talk while you hold the button.</span></div><input type="checkbox" class="sw" id="pc-toggle"></label>
        <div class="sech">Voice</div>
        <label class="opt glass soft"><div class="t"><b>Copilot answers out loud</b><span>Through your PC's speakers or headset.</span></div><input type="checkbox" class="sw" id="pc-speak"></label>
        <label class="opt glass soft"><div class="t"><b>Standard callouts</b><span>Eighty knots, V1, rotate, positive rate, one thousand, minimums…</span></div><input type="checkbox" class="sw" id="pc-callouts"></label>
        <label class="opt glass soft"><div class="t"><b>Headset radio sound</b><span>A narrow radio band with a soft hiss. Off: a plain voice.</span></div><input type="checkbox" class="sw" id="pc-headset"></label>
        <div class="opt glass soft"><div class="t"><b>Copilot voice</b><span id="pc-vs">Windows voices on this PC.</span></div><select class="txt" id="pc-voice"></select><button class="btn ghost" id="pc-test">Test</button></div>
      </div>
      <p class="small" style="margin-top:14px">Ask things like "gear up", "set heading two seven zero", "landing lights on", "what's our fuel", or "brief the approach". Speech uses your Glidepath account's free voice allowance when signed in, and Windows speech recognition otherwise. Everything else runs on this PC.</p>
    </section>

    <section class="view pg" data-v="p-addons">
      <div class="pghead"><h1>Add-ons</h1><span class="grow"></span><button class="btn" id="pa-rescan">Check again</button></div>
      <div class="rows" id="pa-list"><div class="empty glass soft">Checking…</div></div>
      <p class="small" style="margin-top:14px">Cockpit tablets and tools from other add-ons that Glidepath can show. They appear here while they're running on this PC.</p>
      <div class="sech" style="margin-top:22px">Your aircraft's MCDU</div>
      <p class="small" style="margin:0 0 10px">The runways, SID, STAR, approach and transitions you put in the MCDU go straight into your flight plan in Glidepath.</p>
      <div class="rows" id="pf-list"></div>
      <div class="opt glass soft" style="margin-top:8px" id="pf-now"><div class="t"><b>In the MCDU now</b><span id="pf-text">Nothing read yet. Open the DEPARTURE or ARRIVAL page as you set up the flight.</span></div></div>
      <div class="msg" id="pf-msg"></div>
    </section>

    <section class="view pg" data-v="p-activity">
      <div class="pghead"><h1>Activity</h1><span class="grow"></span><button class="btn" id="pl-copy">Copy</button><a class="btn ghost" href="/status">Diagnostics</a></div>
      <div class="log glass soft" id="pl-log">Loading…</div>
    </section>

    <section class="view pg" data-v="p-settings">
      <div class="pghead"><h1>Settings</h1></div>
      <div class="set">
        <div class="sech">Account</div>
        <div class="signed glass soft" style="max-width:none"><div class="av" id="ps-av">G</div><div class="grow"><b id="ps-who"></b><div class="small" id="ps-link"></div></div><button class="btn ghost" id="ps-out">Sign out</button></div>
        <div class="sech">Startup</div>
        <label class="opt glass soft" id="ps-boot-row"><div class="t"><b>Start with Windows</b><span>Opens quietly when you sign in to Windows.</span></div><input type="checkbox" class="sw" id="ps-boot"></label>
        <label class="opt glass soft"><div class="t"><b>Open Glidepath on this PC too</b><span>Opens the full app whenever the Bridge starts.</span></div><input type="checkbox" class="sw" id="ps-app"></label>
        <div class="sech">Flight planning</div>
        <div class="opt glass soft"><div class="t"><b>SimBrief username</b><span>Your latest plan loads by itself on every device.</span></div><input class="txt" id="ps-sb" placeholder="Optional" autocomplete="off" spellcheck="false"></div>
        <div class="sech">Updates</div>
        <div class="opt glass soft"><div class="t"><b id="pu-h">Glidepath Bridge ${BRIDGE_VERSION}</b><span id="pu-s">Checking…</span><div class="prog" id="pu-prog" hidden><i></i></div></div><button class="btn" id="pu-btn">Check now</button></div>
        <div class="sech">More</div>
        <div class="row"><button class="btn" id="ps-setup">Run setup again</button><button class="btn ghost" id="h-quit">${I.power} Quit Bridge</button></div>
        <p class="small">Closing this window keeps the Bridge running, so your iPad stays connected. Open it again from the Start menu. Quit stops it.</p>
      </div>
    </section>

    <div class="statusbar" id="sbar"><span id="sb-sim"></span><span id="sb-fps"></span><span id="sb-dev"></span><span class="sp"></span><span id="sb-up"></span><span>v${BRIDGE_VERSION}</span></div>
  </main>
</div>
<script>
(function(){
var $=function(id){return document.getElementById(id)};
if(/[?&]shell=1/.test(location.search)||/Electron/.test(navigator.userAgent))document.body.classList.add("desk");
var ORDER=["account","network","how","extras"];
var st=null,view="",net=null,scanning=false,mode="in";
var down=false;
function api(p,b){return fetch(p,b===undefined?{cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).catch(function(){lost();throw new Error("The Bridge isn't answering. It's restarting or was closed. This window reconnects by itself; if not, open Glidepath Bridge from the Start menu.")}).then(function(r){if(down)back();return r.json().catch(function(){return{}}).then(function(j){if(!r.ok)throw new Error(j.error||"Something went wrong. Try again.");return j})})}
/* The Bridge restarted (an update) or was quit: say so, then reload when it's back. */
function lost(){if(down)return;down=true;var d=document.createElement("div");d.id="lost";d.setAttribute("role","alert");d.style.cssText="position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:99;padding:12px 18px;border-radius:14px;background:#2A1F12;color:#FFD08A;box-shadow:0 10px 30px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,181,71,.35);font-size:14px;font-weight:600";d.textContent="Reconnecting to the Bridge…";document.body.appendChild(d);
  (function ping(){fetch("/healthz",{cache:"no-store"}).then(function(r){if(r.ok)location.reload();else setTimeout(ping,1500)}).catch(function(){setTimeout(ping,1500)})})()}
function back(){down=false;var d=document.getElementById("lost");if(d)d.remove()}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
var APP=["p-overview","p-devices","p-network","p-copilot","p-addons","p-activity","p-settings"];
function go(v){
  if(v==="home")v=lastPage||"p-overview";
  if(v===view)return;view=v;
  var inApp=APP.indexOf(v)>=0;if(inApp){lastPage=v;try{sessionStorage.setItem("gpb.page",v)}catch(e){}}
  document.querySelectorAll(".view").forEach(function(e){e.classList.toggle("on",e.getAttribute("data-v")===v)});
  $("app").classList.toggle("home",v==="welcome");$("app").classList.toggle("shell",inApp);$("rail").hidden=(v==="welcome");
  document.querySelector(".brand small").textContent=inApp?(st&&st.cloud.email?st.cloud.email:"Ready"):"Setup";
  document.querySelectorAll("#nav button").forEach(function(b){b.classList.toggle("on",b.getAttribute("data-p")===v)});
  var i=ORDER.indexOf(v);
  document.querySelectorAll("#steps li").forEach(function(li,k){li.classList.toggle("on",k===i);li.classList.toggle("done",i>k||(k===0&&st&&st.cloud.signedIn&&i!==0))});
  if(v==="network")scan();
  if(v==="extras")loadExtras();
  if(v==="account")setTimeout(function(){var e=$("a-email");if(e&&!st.cloud.signedIn)e.focus()},350);
  if(v==="p-copilot")pcLoad();if(v==="p-network")pnScan();if(v==="p-addons"){paLoad();pfLoad()}if(v==="p-activity")plLoad();if(v==="p-devices")pdLoad();if(v==="p-settings"){paintSettings();puLoad()}
  if(v==="p-overview")live();
}
var lastPage=null;try{lastPage=sessionStorage.getItem("gpb.page")}catch(e){}
document.querySelectorAll("#nav button").forEach(function(b){b.onclick=function(){go(b.getAttribute("data-p"))}});
document.addEventListener("click",function(e){var t=e.target.closest("[data-jump]");if(t)go(t.getAttribute("data-jump"))});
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
var I_PHONE='${I.phone}',I_LAPTOP='${I.laptop}',I_IPAD='${I.ipad}',ICC='${I.cloud}',ICZ='${I.puzzle}';
var ICW='${I.wifi.replace(/'/g, "\\'")}',ICP='${I.pc.replace(/'/g, "\\'")}',ICD='${I.dev.replace(/'/g, "\\'")}',ICS='${I.shield.replace(/'/g, "\\'")}';
function scan(){if(scanning)return;scanning=true;var r=$("radar");r.classList.remove("idle");$("founds").innerHTML="";$("ask").classList.remove("on");$("n-msg").textContent="";
  document.querySelectorAll(".blip").forEach(function(b){b.classList.remove("on")});
  var t0=Date.now();
  api("/api/bridge/network").then(function(n){net=n;var wait=Math.max(0,1600-(Date.now()-t0));setTimeout(function(){showNet(n)},wait)}).catch(function(){scanning=false;r.classList.add("idle");$("founds").innerHTML=item("need",ICS,"Couldn't read this PC's networks","Your iPad can still connect through your account.");reveal()})}
/* ---------- Copilot: push-to-talk, voice and callouts ---------- */
var pcSet=null,pcSeen=-1,pcLearn=0,pcLearnSince=0,pcTimer=0,pcHold=false;
function pcErr(t){$("pc-err").textContent=t||""}
function pcPaint(j){pcSet=j.settings;$("pc-ptt").textContent=j.pttLabel&&pcSet.ptt?j.pttLabel:"Not set";$("pc-toggle").checked=pcSet.mode==="toggle";$("pc-speak").checked=!!pcSet.speak;$("pc-callouts").checked=!!pcSet.callouts;$("pc-headset").checked=!!pcSet.headset;$("pc-talk-t").textContent=pcSet.mode==="toggle"?"Click to talk":"Hold to talk";
  if(j.voices){var sel=$("pc-voice"),h='<option value="">Automatic'+(j.using?" ("+j.using+")":"")+'</option>';j.voices.forEach(function(v){var L=j.labels||{};h+='<option value="'+v.replace(/"/g,"&quot;")+'"'+(v===pcSet.voiceName?" selected":"")+'>'+(L[v]||v).replace(/</g,"&lt;")+'</option>'});sel.innerHTML=h;$("pc-vs").textContent=j.supported===false?"Voice needs Windows.":(j.voices.length+" Windows voices on this PC.")}
  if(j.canBind===false)$("pc-ptt-s").textContent="Joystick buttons work while Microsoft Flight Simulator is running. A Ctrl/Shift/Alt key works any time this window is in front.";
  $("nb-co").textContent=pcSet.ptt?"":"!"}
function pcLoad(){api("/api/copilot/voice").then(pcPaint).catch(function(e){pcErr(e.message)});pcPoll()}
function pcSave(b){pcErr("");return api("/api/copilot/voice",b).then(function(j){pcPaint(j)}).catch(function(e){pcErr(e.message)})}
function pcPoll(){clearTimeout(pcTimer);if(view!=="p-copilot")return;api("/api/copilot/state").then(function(j){var v=j.voice||{},s=v.state||"idle";var el=$("pc-state");el.className="co-state "+s;el.textContent={idle:"Ready",listening:"Listening…",thinking:"Thinking…",speaking:"Speaking…"}[s]||"Ready";
  var t=$("pc-talk");t.classList.toggle("live",s==="listening");t.classList.toggle("busy",s==="thinking"||s==="speaking");
  if(v.error)pcErr(v.error);if(v.turn&&v.turn.n!==pcSeen){pcSeen=v.turn.n;if(v.turn.n>0){$("pc-heard").textContent=v.turn.heard||"(didn't catch that)";$("pc-reply").textContent=v.turn.reply||"–"}}
  $("pc-line").textContent=j.line||"";
  if(pcLearn&&v.learnedAt&&v.learnedAt>=pcLearnSince-2000){pcLearn=0;$("pc-learn").textContent="Set button";pcLoad();return}
  if(pcLearn&&Date.now()>pcLearn){pcLearn=0;$("pc-learn").textContent="Set button";$("pc-ptt").textContent=pcSet&&pcSet.ptt?$("pc-ptt").textContent:"Not set"}
}).catch(function(){}).then(function(){pcTimer=setTimeout(pcPoll,pcLearn?300:700)})}
function pcPtt(down){api("/api/copilot/ptt",{down:down}).then(function(j){if(j.error)pcErr(j.error)}).catch(function(e){pcErr(e.message)})}
(function(){var t=$("pc-talk");
  t.addEventListener("pointerdown",function(e){e.preventDefault();pcErr("");if(pcSet&&pcSet.mode==="toggle"){pcHold=!pcHold;t.classList.toggle("live",pcHold);pcPtt(pcHold);return}pcHold=true;t.classList.add("live");pcPtt(true)});
  function up(){if(pcSet&&pcSet.mode==="toggle")return;if(!pcHold)return;pcHold=false;t.classList.remove("live");pcPtt(false)}
  t.addEventListener("pointerup",up);t.addEventListener("pointerleave",up);t.addEventListener("pointercancel",up);
  $("pc-learn").onclick=function(){pcErr("");api("/api/copilot/learn",{}).then(function(){return true}).catch(function(e){pcErr(e.message+" You can still use Ctrl/Shift/Alt + a key.");return false}).then(function(){pcLearnSince=Date.now();pcLearn=pcLearnSince+10000;$("pc-ptt").textContent="Press a joystick button now, or Ctrl/Shift/Alt + a key…";$("pc-learn").textContent="Listening…";pcPoll()})};
  document.addEventListener("keydown",function(ev){if(!pcLearn||Date.now()>pcLearn)return;var k=(ev.key||"").toLowerCase();if(!/^[a-z0-9]$/.test(k))return;if(!ev.ctrlKey&&!ev.shiftKey&&!ev.altKey){pcErr("Hold Ctrl, Shift or Alt with the key, so it doesn't clash with the sim's own keys.");return}ev.preventDefault();pcLearn=0;$("pc-learn").textContent="Set button";pcSave({ptt:(ev.shiftKey?"shift+":"")+(ev.ctrlKey?"ctrl+":"")+(ev.altKey?"alt+":"")+k})});
  $("pc-clear").onclick=function(){pcSave({ptt:""})};
  $("pc-toggle").onchange=function(){pcSave({mode:this.checked?"toggle":"hold"})};
  $("pc-speak").onchange=function(){pcSave({speak:this.checked})};
  $("pc-callouts").onchange=function(){pcSave({callouts:this.checked})};
  $("pc-headset").onchange=function(){pcSave({headset:this.checked})};
  $("pc-voice").onchange=function(){pcSave({voiceName:this.value})};
  $("pc-test").onclick=function(){pcErr("");api("/api/copilot/say-test",{}).catch(function(e){pcErr(e.message)})};
})();
function showNet(n){var h="";
  if(!n.adapters.length)h+=item("need",ICW,"No network found","Connect this PC to Wi-Fi or a cable. Your iPad can still use your account once it's online.");
  n.adapters.forEach(function(a,k){var nm=a.kind==="wifi"&&n.ssid?"Wi-Fi · "+n.ssid:(a.kind==="wifi"?"Wi-Fi":a.kind==="ethernet"?"Ethernet":a.name);h+=item("good",a.kind==="wifi"?ICW:ICP,nm,"This PC is "+a.address)});
  if(n.devices!=null&&n.adapters.length)h+=item("",ICD,n.devices===1?"1 other device nearby":n.devices+" other devices nearby","On the same network as this PC");
  if(n.firewall==="open")h+=item("good",ICS,"Open to your network","Devices on your Wi-Fi can reach the Bridge");
  else if(n.firewall==="closed")h+=item("",ICS,"Fast same-Wi-Fi link: off (optional)","Everything works through your account");
  $("founds").innerHTML=h;reveal();
  var blips=document.querySelectorAll(".blip");for(var i=0;i<Math.min(blips.length,(n.devices||0)+n.adapters.length);i++)(function(b,i){setTimeout(function(){b.classList.add("on")},200+i*260)})(blips[i],i);
  setTimeout(function(){$("radar").classList.add("idle");scanning=false;if(n.firewall==="closed")$("ask").classList.add("on")},400+document.querySelectorAll(".found").length*240);
  $("n-lede").textContent=n.firewall==="open"?"All set. On the same Wi-Fi your iPad connects straight to this PC; anywhere else, through your account.":"All set. Your iPad connects through your account, on any Wi-Fi."}
function reveal(){document.querySelectorAll(".found").forEach(function(f,i){setTimeout(function(){f.classList.add("on")},120+i*240)})}
$("n-rescan").onclick=function(){scan()};
$("n-skip").onclick=function(){$("ask").classList.remove("on")};
$("n-allow").onclick=function(){var b=$("n-allow"),m=$("n-msg");b.classList.add("busy");m.className="msg";m.textContent="Choose Yes on the Windows prompt…";
  api("/api/bridge/network/allow",{}).then(function(r){b.classList.remove("busy");if(r.firewall==="open"){m.className="msg ok";m.textContent="Done. The Bridge restarts for a moment…"}else m.textContent=r.error||"That didn't work. Try again."}).catch(function(e){b.classList.remove("busy");m.textContent=e.message})};

/* ---- extras ---- */
function loadExtras(){$("o-boot").checked=!!st.startWithWindows;$("o-boot").closest(".opt").hidden=st.startWithWindows===null;$("o-app").checked=!!st.openAppOnStart;$("o-sb").value=st.simbriefUser||"";
  api("/api/addons").then(function(list){$("addons").innerHTML=list.map(function(a){return '<div class="addon glass soft'+(a.up?" up":"")+'"><b>'+esc(a.name)+'</b><span class="st">'+(a.up?"Found, shows in Glidepath":"Not running now")+'</span></div>'}).join("")||'<div class="addon glass soft"><span class="st">None found</span></div>'}).catch(function(){$("addons").innerHTML=""})}
$("o-boot").onchange=function(){api("/api/bridge/options",{startWithWindows:this.checked}).then(function(r){st.startWithWindows=r.startWithWindows;$("o-boot").checked=!!r.startWithWindows})};
$("o-app").onchange=function(){api("/api/bridge/options",{openAppOnStart:this.checked})};
$("o-sb").onchange=function(){api("/api/bridge/options",{simbriefUser:this.value.trim()}).catch(function(e){alert(e.message)})};
$("finish").onclick=function(){api("/api/bridge/options",{setupDone:true,simbriefUser:$("o-sb").value.trim()}).catch(function(){}).then(function(){st.setupDone=true;go("p-overview");paintHome()})};

/* ---- app ---- */
function dot(c){return '<span class="dot '+c+'"></span>'}
function netName(n){var w=n&&n.adapters[0];return w?(w.kind==="wifi"&&n.ssid?n.ssid:(w.kind==="wifi"?"Wi-Fi":w.kind==="ethernet"?"Ethernet":w.name)):"Offline"}
function ago(t){var s=Math.max(0,Math.round((Date.now()-t)/1000));return s<60?"just now":(s<3600?Math.round(s/60)+" min":Math.floor(s/3600)+" h "+Math.round(s%3600/60)+" min")+" ago"}
function dur(s){return s<60?s+" s":s<3600?Math.round(s/60)+" min":Math.floor(s/3600)+" h "+Math.round(s%3600/60)+" min"}
function paintHome(){if(!st)return;var s=st.sim,c=st.cloud,ok=s.state==="connected";
  var orb=$("orb");orb.className="orb"+(ok&&c.online?" ok":ok||c.online?"":" idle");
  $("s-k").textContent=ok&&c.online?"Ready":"Status";
  $("s-h").textContent=ok&&s.flying?"Tracking your flight":ok?"Connected to "+(s.name||"the sim"):s.state==="searching"?"Waiting for the sim":"Sim not connected";
  $("s-p").textContent=ok?(s.aircraft?s.aircraft+". ":"")+(st.devices>0?(st.devices===1?"1 device":st.devices+" devices")+" getting live data.":"Waiting for your iPad."):"Start Microsoft Flight Simulator and load a flight. The Bridge connects by itself.";
  $("o-chip").innerHTML=dot(ok?"ok":"warn")+esc(ok?(s.name||"Simulator").replace("Microsoft Flight Simulator","MSFS"):"Waiting for the sim");
  $("t-acct").innerHTML=(c.signedIn?(c.online?dot("ok"):dot("warn")):dot("bad"))+esc(c.signedIn?(c.name||c.email):"Not signed in");$("t-acct2").textContent=c.signedIn?(c.online?c.email:(c.error||"Connecting…")):"Sign in from Settings";
  $("t-dev").textContent=st.devices===0?"None yet":st.devices===1?"1 connected":st.devices+" connected";$("t-dev2").textContent=st.devices?"Live now":"iPad, phone or laptop";
  if(net){$("t-net").innerHTML=dot(net.adapters.length?"ok":"warn")+esc(netName(net));$("t-net2").textContent=net.firewall==="closed"?"Through your account":(net.adapters[0]?net.adapters[0].address:"")}
  $("h-email2").textContent=c.email||"your account";$("d-email").textContent=c.email||"your account";$("o-tip").hidden=st.devices>0;
  $("nb-dev").textContent=st.devices?String(st.devices):"";
  $("sb-sim").innerHTML=dot(ok?"ok":"warn")+"<b>"+esc(ok?"Sim connected":"Sim not connected")+"</b>";$("sb-dev").textContent=st.devices===1?"1 device":st.devices+" devices";
  document.querySelector(".brand small").textContent=APP.indexOf(view)>=0?(c.email||"Not signed in"):"Setup";}
function setRo(id,val,unit,sub,frac){var r=$(id);var n=r.querySelector(".n");var html=val==null?"—":esc(val)+(unit?'<span class="u">'+unit+"</span>":"");if(n.innerHTML!==html){n.innerHTML=html}r.querySelector(".s").textContent=sub||"";r.classList.toggle("dim",val==null);r.querySelector(".bar").style.width=(frac==null?0:Math.max(0,Math.min(1,frac))*100)+"%"}
function fmt(n){return Math.round(n).toLocaleString("en-US")}
function pad3(n){n=Math.round(((n%360)+360)%360)||360;return ("00"+n).slice(-3)}
var PH={PREFLIGHT:"Preflight",PARKED:"At the gate",PUSHBACK:"Pushback",TAXI_OUT:"Taxi out",TAKEOFF:"Take-off",TAKEOFF_ROLL:"Take-off",INITIAL_CLIMB:"Climb",CLIMB:"Climb",CRUISE:"Cruise",DESCENT:"Descent",APPROACH:"Approach",FINAL:"Final",LANDING:"Landing",ROLLOUT:"Landing",TAXI_IN:"Taxi in",ARRIVED:"Arrived",SHUTDOWN:"Arrived"};
function phName(p){return PH[p]||String(p).toLowerCase().replace(/_/g," ").replace(/^./,function(c){return c.toUpperCase()})}
var liveT=null;
function live(){clearTimeout(liveT);if(view!=="p-overview")return;api("/api/bridge/live").then(function(L){var f=L.frame;
  $("sb-fps").textContent=L.fps?Math.round(L.fps)+" updates/s":"";$("sb-up").textContent="Running "+dur(L.uptimeSec);
  if(f){setRo("r-alt",fmt(f.altFt),"ft",f.onGround?"On the ground":fmt(f.aglFt)+" ft above ground",f.altFt/41000);
    setRo("r-gs",fmt(f.gsKt),"kt",f.mach>.4?"Mach "+f.mach.toFixed(2):"",f.gsKt/520);
    setRo("r-ias",fmt(f.iasKt),"kt","Indicated",f.iasKt/340);
    setRo("r-vs",(f.vsFpm>0?"+":"")+fmt(Math.round(f.vsFpm/10)*10),"fpm",Math.abs(f.vsFpm)<150?"Level":f.vsFpm>0?"Climbing":"Descending",Math.abs(f.vsFpm)/3000);
    setRo("r-hdg",pad3(f.hdg),"°","Magnetic",f.hdg/360);
    setRo("r-wind",f.windKt<1?"Calm":pad3(f.windDir)+"/"+Math.round(f.windKt),f.windKt<1?"":"kt",Math.round(f.oatC)+" °C outside",f.windKt/60)}
  else ["r-alt","r-gs","r-ias","r-vs","r-hdg","r-wind"].forEach(function(id){setRo(id,null,"",id==="r-alt"?(L.sim==="connected"?"Load a flight":"No sim yet"):"",0)});
  var fl=L.flight,r="";if(fl&&(fl.dep||fl.arr))r='<div class="route">'+esc(fl.dep||"····")+"<i></i>"+esc(fl.arr||"····")+'</div>';
  if(fl&&f)r+='<div class="phase" style="text-align:right">'+esc(phName(fl.phase))+"</div>";$("o-route").innerHTML=r;
}).catch(function(){}).then(function(){liveT=setTimeout(live,1000)})}
function devIcon(d){return /iPhone|phone/i.test(d||"")?I_PHONE:/PC|Mac|Chromebook|Windows/i.test(d||"")?I_LAPTOP:I_IPAD}
function pdLoad(){if(view!=="p-devices")return;api("/api/bridge/devices").then(function(list){var real=list.filter(function(d){return d.route!=="pc"});
  $("d-chip").textContent=real.length===1?"1 connected":real.length+" connected";
  $("d-list").innerHTML=list.length?list.map(function(d){var route=d.route==="pc"?"On this PC":d.route==="wifi"?"Same Wi-Fi, direct":"Through your account";
    return '<div class="rowi glass soft"><div class="ic">'+devIcon(d.device)+'</div><div class="grow"><b>'+esc(d.device||"Glidepath")+(d.role==="fo"?" · First Officer":"")+'</b><span class="small">'+route+'</span></div><span class="chip">'+dot("ok")+"Connected "+ago(d.since)+"</span></div>"}).join(""):'<div class="empty glass soft"><div class="ic">'+I_IPAD+'</div><b>No devices yet</b><p class="small">Open Glidepath on your iPad and sign in as '+esc(st&&st.cloud.email||"your account")+". It appears here.</p></div>"
}).catch(function(){}).then(function(){if(view==="p-devices")setTimeout(pdLoad,2500)})}
function pnScan(){$("pn-list").innerHTML='<div class="empty glass soft">Scanning…</div>';$("pn-ask").classList.remove("on");
  api("/api/bridge/network").then(function(n){net=n;var h="";
    n.adapters.forEach(function(a){h+=item("good on",a.kind==="wifi"?ICW:ICP,a.kind==="wifi"&&n.ssid?"Wi-Fi · "+n.ssid:a.kind==="wifi"?"Wi-Fi":a.kind==="ethernet"?"Ethernet":a.name,"This PC is "+a.address)});
    if(!n.adapters.length)h+=item("need on",ICW,"No network found","Connect this PC to Wi-Fi or a cable.");
    if(n.devices!=null&&n.adapters.length)h+=item("on",ICD,n.devices===1?"1 other device nearby":n.devices+" other devices nearby","On the same network as this PC");
    h+=n.firewall==="open"?item("good on",ICS,"Fast same-Wi-Fi link is on","Devices on your Wi-Fi can also connect straight to this PC"):n.firewall==="closed"?item("on",ICS,"Fast same-Wi-Fi link is off (optional)","Everything works through your account. Turn this on for smoother live data at home."):"";
    h+=item(st&&st.cloud.online?"good on":"need on",ICC,st&&st.cloud.online?"Linked to your account":"Not linked to your account",st&&st.cloud.online?"Your iPad can find this PC from anywhere":"Sign in from Settings");
    $("pn-list").innerHTML=h;if(n.firewall==="closed")$("pn-ask").classList.add("on");paintHome()}).catch(function(){$("pn-list").innerHTML='<div class="empty glass soft">Couldn\\'t read this PC\\'s networks.</div>'})}
$("pn-rescan").onclick=pnScan;
$("pn-allow").onclick=function(){var b=$("pn-allow"),m=$("pn-msg");b.classList.add("busy");m.className="msg";m.textContent="Choose Yes on the Windows prompt…";
  api("/api/bridge/network/allow",{}).then(function(r){b.classList.remove("busy");if(r.firewall==="open"){m.className="msg ok";m.textContent=r.restarting?"Done. The Bridge restarts for a moment…":"Done.";if(!r.restarting)setTimeout(pnScan,700)}else m.textContent=r.error||"That didn't work. Try again."}).catch(function(e){b.classList.remove("busy");m.textContent=e.message})};
function paLoad(){$("pa-list").innerHTML='<div class="empty glass soft">Checking…</div>';api("/api/addons").then(function(list){
  $("pa-list").innerHTML=list.length?list.map(function(a){return '<div class="rowi glass soft"><div class="ic">'+ICZ+'</div><div class="grow"><b>'+esc(a.name)+'</b><span class="small">'+(a.up?"Running. Shows in Glidepath on your devices":"Not running on this PC right now")+'</span></div><span class="chip">'+dot(a.up?"ok":"")+(a.up?"Found":"Not running")+"</span></div>"}).join(""):'<div class="empty glass soft">No add-ons found.</div>'}).catch(function(){$("pa-list").innerHTML='<div class="empty glass soft">Couldn\\'t check add-ons.</div>'})}
$("pa-rescan").onclick=paLoad;
function pfLoad(){api("/api/fms").then(function(j){var L=j.live||{};
  var row=function(name,on,off,btn){return '<div class="rowi glass soft"><div class="ic">'+ICZ+'</div><div class="grow"><b>'+name+'</b><span class="small">'+(on?"Reading the MCDU":off)+'</span></div>'+(btn||'<span class="chip">'+dot(on?"ok":"")+(on?"Connected":"Not running")+"</span>")+"</div>"};
  $("pf-list").innerHTML=row("Fenix A320",L.fenix,"Reads it while the Fenix A320 is loaded.")+row("FlyByWire A32NX",L.fbw,"Reads it through FlyByWire SimBridge while it's running.")+row("PMDG 737 / 777",L.pmdg,"PMDG shares its CDU once this is on. Then restart the sim.",L.pmdg?null:'<button class="btn" id="pf-pmdg">Turn on</button>');
  $("pf-text").textContent=j.text?(j.procs.source+": "+j.text):"Nothing read yet. Open the DEPARTURE or ARRIVAL page as you set up the flight.";
  var b=$("pf-pmdg");if(b)b.onclick=function(){$("pf-msg").textContent="";api("/api/fms/pmdg",{}).then(function(r){$("pf-msg").textContent=r.restart?"Done. Restart Microsoft Flight Simulator, then load the PMDG.":"Already on. Load the PMDG 737 or 777 and open the CDU."}).catch(function(e){$("pf-msg").textContent=e.message})};
}).catch(function(){})}
function plLoad(){if(view!=="p-activity")return;api("/api/bridge/activity").then(function(lines){var el=$("pl-log"),stick=el.scrollTop+el.clientHeight>=el.scrollHeight-30;
  el.innerHTML=lines.length?lines.map(function(l){var m=/^(\\S+)\\s+(\\w+)\\s+(?:\\[[^\\]]+\\]\\s+)?(.*)$/.exec(l);var cls=/WARN/i.test(l)?" w":/ERROR/i.test(l)?" e":"";return '<div class="l'+cls+'">'+(m?'<span class="t">'+esc(m[1].replace(/^.*T/,"").slice(0,8))+"</span> "+esc(m[3]):esc(l))+"</div>"}).join(""):"Nothing yet.";
  if(stick)el.scrollTop=el.scrollHeight}).catch(function(){}).then(function(){if(view==="p-activity")setTimeout(plLoad,3000)})}
$("pl-copy").onclick=function(){var t=$("pl-log").innerText;(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){$("pl-copy").textContent="Copied";setTimeout(function(){$("pl-copy").textContent="Copy"},1500)}).catch(function(){})};
function paintSettings(){if(!st)return;var c=st.cloud;$("ps-who").textContent=c.signedIn?(c.name?c.name+" · "+c.email:c.email):"Not signed in";$("ps-av").textContent=(c.name||c.email||"G").trim().charAt(0).toUpperCase();
  $("ps-link").innerHTML=c.signedIn?(c.online?dot("ok")+"Linked. Your devices can find this PC.":dot("warn")+esc(c.error||"Linking…")):dot("bad")+"Sign in so your iPad can find this PC.";
  $("ps-out").textContent=c.signedIn?"Sign out":"Sign in";
  $("ps-boot-row").hidden=st.startWithWindows===null;$("ps-boot").checked=!!st.startWithWindows;$("ps-app").checked=!!st.openAppOnStart;if(document.activeElement!==$("ps-sb"))$("ps-sb").value=st.simbriefUser||""}
$("ps-out").onclick=function(){if(!st.cloud.signedIn){go("account");return}if(!confirm("Sign this PC out? Your devices won't find it until you sign in again."))return;api("/api/cloud/logout",{}).then(refresh).then(paintSettings)};
$("ps-boot").onchange=function(){api("/api/bridge/options",{startWithWindows:this.checked}).then(function(r){st.startWithWindows=r.startWithWindows;paintSettings()})};
$("ps-app").onchange=function(){api("/api/bridge/options",{openAppOnStart:this.checked})};
$("ps-sb").onchange=function(){api("/api/bridge/options",{simbriefUser:this.value.trim()}).catch(function(e){alert(e.message)})};
$("ps-setup").onclick=function(){go("account")};
var upd=null,updT=null;
function puPaint(u){upd=u;var b=$("pu-btn"),s=$("pu-s"),pg=$("pu-prog");pg.hidden=!(u.state==="downloading"||u.state==="verifying");pg.querySelector("i").style.width=Math.round((u.progress||0)*100)+"%";
  var latest=u.latest||u.available||null;
  s.textContent=u.state==="available"?"Version "+(latest||"new")+" is ready to install.":u.state==="downloading"?"Downloading… "+Math.round((u.progress||0)*100)+"%":u.state==="verifying"?"Checking the download…":u.state==="installing"?(u.message||"Installing. The Bridge restarts by itself."):u.state==="error"?(u.message||"Couldn't check for updates."):u.state==="checking"?"Checking…":u.state==="current"?"You're up to date."+(u.checkedAt?" Checked "+ago(u.checkedAt)+".":""):"Not checked yet.";
  b.textContent=u.state==="available"?(u.canInstall?"Install update":"Download"):"Check now";b.disabled=["downloading","verifying","installing","checking"].indexOf(u.state)>=0;
  $("nb-upd").textContent=u.state==="available"?"1":"";
  clearTimeout(updT);if(["downloading","verifying","checking"].indexOf(u.state)>=0)updT=setTimeout(puLoad,800)}
function puLoad(){api("/api/update").then(puPaint).catch(function(){$("pu-s").textContent="Updates aren't available in this copy.";$("pu-btn").disabled=true})}
$("pu-btn").onclick=function(){if(upd&&upd.state==="available"&&!upd.canInstall){window.open("https://glidepath-ad9.pages.dev/#download","_blank");return}if(upd&&upd.state==="available"){if(!confirm("Install the update now? The Bridge restarts by itself in a few seconds."))return;api("/api/update/install",{}).then(puPaint)}else api("/api/update/check",{}).then(puPaint).catch(function(){})};
$("h-open").onclick=function(){api("/api/bridge/open-app",{}).catch(function(){location.href="/app/"})};
$("h-quit").onclick=function(){if(!confirm("Quit Glidepath Bridge? Your devices disconnect until you open it again."))return;api("/api/bridge/quit",{}).catch(function(){});document.body.innerHTML='<div style="display:grid;place-items:center;height:100%;color:#9FB4D8;font:16px Segoe UI,sans-serif">Glidepath Bridge has stopped. You can close this window.</div>'};

function refresh(){return api("/api/bridge/state").then(function(s){st=s;paintAccount();if(APP.indexOf(view)>=0)paintHome();if(view==="p-settings")paintSettings();return s})}
refresh().then(function(s){go(s.cloud.signedIn?"home":"welcome");paintHome();api("/api/bridge/network").then(function(n){net=n;paintHome()}).catch(function(){});api("/api/update").then(puPaint).catch(function(){})}).catch(function(){document.body.innerHTML='<p style="padding:40px;color:#ccc;font-family:sans-serif">The Bridge isn\\'t answering. Close this window and open Glidepath Bridge again.</p>'});
setInterval(function(){refresh().catch(function(){})},2500);
setInterval(function(){if(APP.indexOf(view)>=0)api("/api/bridge/network").then(function(n){net=n;paintHome()}).catch(function(){})},30000);
setInterval(function(){api("/api/update").then(function(u){if(view!=="p-settings")$("nb-upd").textContent=u.state==="available"?"1":"";else puPaint(u)}).catch(function(){})},600000);
})();
</script></body></html>`;
}
