/*
 * Glidepath Copilot, the toolbar panel inside MSFS. It only shows the Copilot page that the
 * Glidepath Bridge serves on this PC (http://localhost:4810/copilot): the conversation, cockpit
 * requests and the buttons all live in the Bridge, so this panel never needs updating. When the
 * Bridge isn't running it says so and keeps checking. Nothing loads while the panel is closed.
 */
var GP_BRIDGE = "http://localhost:4810";

class GlidepathCopilotPanel extends TemplateElement {
	constructor() {
		super(...arguments);
		this.open = false;
		this.timer = null;
	}
	connectedCallback() {
		super.connectedCallback();
		var self = this;
		this.ui = this.querySelector("ingame-ui");
		this.frame = document.getElementById("GpFrame");
		this.waiting = document.getElementById("GpWaiting");
		this.waitText = document.getElementById("GpWaitText");
		if (!this.ui) return;
		this.ui.addEventListener("panelActive", function () { self.open = true; self.connect(); });
		this.ui.addEventListener("panelInactive", function () {
			self.open = false;
			if (self.timer) { clearTimeout(self.timer); self.timer = null; }
			if (self.frame) self.frame.src = "";
		});
	}
	/* Is the Bridge running? Then show its Copilot page; if not, say so and try again in 5 s. */
	connect() {
		var self = this;
		if (!this.open) return;
		var x = new XMLHttpRequest();
		x.open("GET", GP_BRIDGE + "/healthz", true);
		x.timeout = 3000;
		x.onreadystatechange = function () {
			if (x.readyState !== 4 || !self.open) return;
			if (x.status === 200) {
				self.waiting.className = "hidden";
				self.frame.src = GP_BRIDGE + "/copilot?panel=1&t=" + Date.now();
			} else {
				self.frame.src = "";
				self.waiting.className = "";
				self.waitText.textContent = "Open Glidepath Bridge on this PC (it's free, from glidepath-ad9.pages.dev). This panel connects as soon as it's running.";
				self.timer = setTimeout(function () { self.connect(); }, 5000);
			}
		};
		x.send();
	}
}
window.customElements.define("ingamepanel-glidepath-copilot", GlidepathCopilotPanel);
checkAutoload();
