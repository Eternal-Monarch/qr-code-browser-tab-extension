const $ = (id) => document.getElementById(id);
const isLink = (t) => /^https?:\/\//i.test(t);
const pad = (n) => String(n).padStart(2, "0");

// dd/mm/yyyy hh:mm:ss
function stamp(d = new Date()) {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ` +
         `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// Fast path first: a small copy of the screenshot. Larger and zoomed passes run only if it fails.
async function decodeAll(img) {
  if ("BarcodeDetector" in window) {
    try {
      const codes = await new BarcodeDetector({ formats: ["qr_code"] }).detect(img);
      if (codes.length) return [...new Set(codes.map((c) => c.rawValue))];
    } catch {}
  }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const read = (x, y, w, h, max) => {
    const scale = Math.min(max / Math.max(w, h), 2);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data.data, data.width, data.height)?.data;
  };
  const W = img.width, H = img.height;
  let text = read(0, 0, W, H, 1000) || read(0, 0, W, H, 2000);
  for (let row = 0; row < 3 && !text; row++) {
    for (let col = 0; col < 3 && !text; col++) {
      text = read((col * W) / 4, (row * H) / 4, W / 2, H / 2, 1200);
    }
  }
  return text ? [text] : [];
}

const OPTIONS = {
  ip: ["Look up IP addresses (online)", true],
  autoScan: ["Scan as soon as I open", true],
  autoOpen: ["Open links automatically", true],
  background: ["Open in a background tab", false],
  save: ["Save scans to history", true],
  unique: ["Keep only one copy of each code", false],
  copy: ["Copy result to clipboard", false],
  beep: ["Beep when a code is found", false],
  dark: ["Dark theme", false],
};
const settings = {};

function kind(t) {
  if (isLink(t)) return "Link";
  if (/^WIFI:/i.test(t)) return "Wi-Fi";
  if (/^mailto:/i.test(t)) return "Email";
  if (/^tel:/i.test(t)) return "Phone";
  if (/^BEGIN:VCARD/i.test(t)) return "Contact";
  return "Text";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className || "";
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, onClick) {
  const b = el("button", "", label);
  b.onclick = () => onClick(b);
  return b;
}

const open = (url) => chrome.tabs.create({ url, active: !settings.background });

const FIELDS = [
  ["site", "Website"], ["title", "Page title"], ["source", "Scanned from"], ["siteIp", "Website IP"],
  ["linkSite", "QR link website"], ["linkIp", "QR link IP"], ["myIp", "Your public IP"],
];

const hostOf = (url) => (/^https?:/i.test(url) && URL.canParse(url) ? new URL(url).hostname : "");

async function getJson(url) {
  try {
    return await (await fetch(url, { signal: AbortSignal.timeout(1500) })).json();
  } catch {
    return null;
  }
}

async function ipOf(host) {
  if (!host) return "";
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return host;
  const dns = await getJson(`https://dns.google/resolve?type=A&name=${encodeURIComponent(host)}`);
  return dns?.Answer?.filter((r) => r.type === 1).map((r) => r.data).join(", ") || "Not found";
}

async function addIps(items) {
  const [mine, siteIp] = await Promise.all([getJson("https://api.ipify.org?format=json"), ipOf(items[0].site)]);
  $("ip").textContent = mine?.ip || "Not found";
  await Promise.all(items.map(async (i) => {
    Object.assign(i, { siteIp, myIp: mine?.ip || "Not found", linkIp: await ipOf(i.linkSite) });
  }));
}

function card(item, onDelete) {
  const box = el("div", "card");
  const meta = el("div", "meta");
  meta.append(el("b", "", kind(item.text)), el("span", "", item.time));
  const acts = el("div", "acts");
  acts.append(button("Copy", async (b) => {
    await navigator.clipboard.writeText(item.text);
    b.textContent = "Copied";
  }));
  if (isLink(item.text)) acts.append(button("Open", () => open(item.text)));
  const pass = item.text.match(/^WIFI:.*?P:((?:\\.|[^;])*)/i);
  if (pass) acts.append(button("Copy password", () => navigator.clipboard.writeText(pass[1].replace(/\\(.)/g, "$1"))));
  if (onDelete) acts.append(button("Delete", onDelete));
  const info = el("div", "info");
  for (const [key, label] of FIELDS) {
    if (!item[key]) continue;
    const row = el("div");
    row.append(el("b", "", label + ": "), item[key]);
    info.append(row);
  }
  box.append(meta, el("div", "", item.text), info, acts);
  return box;
}

async function getScans() {
  const { scans = [] } = await chrome.storage.local.get("scans");
  return scans;
}

async function render() {
  const q = $("search").value.toLowerCase();
  const scans = await getScans();
  $("total").textContent = scans.length;
  $("today").textContent = scans.filter((s) => s.time.startsWith(stamp().slice(0, 10))).length;
  const shown = scans.map((s, i) => [s, i]).filter(([s]) => `${Object.values(s).join(" ")} ${kind(s.text)}`.toLowerCase().includes(q));
  $("list").replaceChildren(...shown.map(([s, i]) => card(s, async () => {
    scans.splice(i, 1);
    await chrome.storage.local.set({ scans });
    render();
  })));
  if (!shown.length) $("list").textContent = q ? "No matching scans." : "Nothing saved yet. Scan a code to start.";
}

function beep() {
  const audio = new AudioContext();
  const osc = audio.createOscillator();
  osc.connect(audio.destination);
  osc.frequency.value = 880;
  osc.start();
  osc.stop(audio.currentTime + 0.12);
}

async function scan(source) {
  $("status").textContent = "Scanning…";
  $("results").replaceChildren();
  try {
    let page = { source: "Image file" };
    if (!source) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      page = { source: tab.url || "", title: tab.title || "", site: hostOf(tab.url || "") };
    }
    const img = new Image();
    img.src = source || (await chrome.tabs.captureVisibleTab({ format: "jpeg", quality: 92 }));
    await img.decode();
    await new Promise((done) => setTimeout(done)); // let the popup paint first
    const items = (await decodeAll(img)).map((text) => ({ text, time: stamp(), ...page, linkSite: hostOf(text) }));
    $("when").textContent = stamp().slice(11);
    if (!items.length) {
      $("status").textContent = "No QR code found. Show the whole code, zoom in if it is small, and scan again.";
      return;
    }
    $("results").replaceChildren(...items.map((i) => card(i))); // show at once, IPs follow
    if (settings.ip) {
      $("status").textContent = "Code found. Looking up IP addresses…";
      await addIps(items);
    }
    if (settings.save) {
      let old = await getScans();
      if (settings.unique) old = old.filter((s) => !items.some((n) => n.text === s.text));
      await chrome.storage.local.set({ scans: [...items, ...old] });
      await render();
    }
    $("status").textContent = `${items.length} code${items.length > 1 ? "s" : ""} found${settings.save ? " and saved" : ""}`;
    $("results").replaceChildren(...items.map((i) => card(i)));
    if (settings.beep) beep();
    if (settings.copy) await navigator.clipboard.writeText(items.map((i) => i.text).join("\n")).catch(() => {});
    // Only a single link opens by itself; with several codes you choose.
    if (settings.autoOpen && items.length === 1 && isLink(items[0].text)) open(items[0].text);
  } catch (e) {
    $("status").textContent = "Cannot scan this. Chrome blocks its own pages and the Web Store. (" + e.message + ")";
  }
}

document.querySelectorAll("nav button").forEach((b, i) => {
  b.onclick = () => {
    document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("on", x === b));
    $("glider").style.transform = `translateX(${i * 100}%)`;
    document.querySelectorAll("section").forEach((s) => (s.hidden = s.id !== b.dataset.tab));
  };
});

$("rescan").onclick = () => scan();
$("pick").onclick = () => $("file").click();
$("file").onchange = () => {
  const file = $("file").files[0];
  if (file) scan(URL.createObjectURL(file));
  $("file").value = "";
};
$("search").oninput = render;

$("export").onclick = async () => {
  // A leading apostrophe stops spreadsheet apps running scanned text as a formula.
  const cell = (v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const head = ["Date and time", "Type", "Content", ...FIELDS.map((f) => f[1])];
  const rows = (await getScans()).map((s) => [s.time, kind(s.text), s.text, ...FIELDS.map(([k]) => s[k] || "")]);
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const a = el("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = "qr-scans.csv";
  a.click();
};

$("clear").onclick = async () => {
  const b = $("clear");
  if (b.textContent === "Clear all") {
    b.textContent = "Click again to delete";
    return;
  }
  await chrome.storage.local.remove("scans");
  b.textContent = "Clear all";
  render();
};

async function start() {
  const stored = (await chrome.storage.local.get("settings")).settings || {};
  for (const [key, [label, initial]] of Object.entries(OPTIONS)) {
    settings[key] = stored[key] ?? initial;
    const row = el("label", "card sw", label);
    const input = el("input");
    input.type = "checkbox";
    input.checked = settings[key];
    input.onchange = () => {
      settings[key] = input.checked;
      document.body.classList.toggle("dark", settings.dark);
      chrome.storage.local.set({ settings });
    };
    row.append(input);
    $("settings").append(row);
  }
  document.body.classList.toggle("dark", settings.dark);
  if (settings.autoScan) await scan();
  render();
}
start();
