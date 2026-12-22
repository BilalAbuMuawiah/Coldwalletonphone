import { Wallet, HDNodeWallet, Mnemonic, Transaction, parseEther, parseUnits, isAddress, getAddress, formatEther } from "ethers";
import { showFrames, clearFrames, startScan, stopScan } from "./qrio.js";

const $ = (id) => document.getElementById(id);
let wallet = null; // hanya di memori, tidak pernah disimpan

const CHAINS = {
  56: ["BNB Smart Chain", "BNB", "legacy"],
  1: ["Ethereum", "ETH", "1559"],
  137: ["Polygon", "POL", "1559"],
  42161: ["Arbitrum One", "ETH", "1559"],
  10: ["Optimism", "ETH", "1559"],
  8453: ["Base", "ETH", "1559"],
  43114: ["Avalanche C-Chain", "AVAX", "1559"],
  250: ["Fantom", "FTM", "1559"],
  25: ["Cronos", "CRO", "legacy"],
  204: ["opBNB", "BNB", "1559"],
  59144: ["Linea", "ETH", "1559"],
  324: ["zkSync Era", "ETH", "1559"],
  97: ["BSC Testnet", "tBNB", "legacy"],
  11155111: ["Sepolia", "ETH", "1559"],
};

function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.className = "toast"), 2600);
}

const drawQR = (el, text) => showFrames(el, text);

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Tersalin");
  } catch {
    toast("Gagal menyalin, salin manual", true);
  }
}

function setWallet(w, mnemonic) {
  wallet = w;
  $("addr").textContent = w.address;
  drawQR($("addrQr"), w.address);
  $("mnemonicOut").textContent = mnemonic || "(import private key: tidak ada mnemonic)";
  $("walletBox").hidden = false;
  $("signBox").hidden = false;
  $("walletBox").scrollIntoView({ behavior: "smooth" });
}

function derive(phrase, index) {
  const m = Mnemonic.fromPhrase(phrase.trim().toLowerCase().replace(/\s+/g, " "));
  return HDNodeWallet.fromMnemonic(m, `m/44'/60'/0'/0/${index}`);
}

// ---- Online indicator
function net() {
  const on = navigator.onLine;
  $("net").className = "net " + (on ? "on" : "off");
  $("net").textContent = on
    ? "Perangkat TERHUBUNG internet. Nyalakan mode pesawat sebelum membuat / membuka kunci."
    : "Offline. Aman untuk membuat dan menandatangani.";
}
addEventListener("online", net);
addEventListener("offline", net);

// ---- Create / import
$("btnNew").onclick = () => {
  const w = Wallet.createRandom(); // crypto.getRandomValues
  setWallet(w, w.mnemonic.phrase);
  $("backupWarn").hidden = false;
};
$("btnImport").onclick = () => {
  try {
    const idx = parseInt($("idx").value || "0", 10);
    const v = $("importIn").value.trim();
    if (!v) return toast("Isi mnemonic atau private key", true);
    if (/^(0x)?[0-9a-fA-F]{64}$/.test(v)) {
      setWallet(new Wallet(v.startsWith("0x") ? v : "0x" + v), null);
    } else {
      const w = derive(v, idx);
      setWallet(w, v.trim().toLowerCase().replace(/\s+/g, " "));
    }
    $("importIn").value = "";
    $("backupWarn").hidden = true;
  } catch (e) {
    toast("Mnemonic / key tidak valid", true);
  }
};
$("btnCopyAddr").onclick = () => wallet && copy(wallet.address);
$("btnRevealKey").onclick = () => {
  if (!wallet) return;
  const el = $("pkOut");
  el.textContent = el.textContent ? "" : wallet.privateKey;
};
$("btnLock").onclick = () => {
  wallet = null;
  ["mnemonicOut", "pkOut", "addr", "rawOut", "sigOut"].forEach((i) => ($(i).textContent = ""));
  stopScan($("vid"));
  [$("addrQr"), $("rawQr"), $("inQr")].forEach(clearFrames);
  ["scanBox", "review", "inBox", "rawBox"].forEach((i) => ($(i).hidden = true));
  ["txIn", "inOut", "rvBody", "rvWarn"].forEach((i) => ($(i).value = $(i).textContent = ""));
  pending = null;
  $("walletBox").hidden = true;
  $("signBox").hidden = true;
  toast("Wallet dikunci, kunci dihapus dari memori");
};

// ---- Sign tx
function fillChains() {
  const s = $("chain");
  for (const [id, [name]] of Object.entries(CHAINS)) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = `${name} (${id})`;
    s.appendChild(o);
  }
  const c = document.createElement("option");
  c.value = "custom";
  c.textContent = "Custom chain ID...";
  s.appendChild(c);
  s.value = "56";
  onChain();
}
function onChain() {
  const v = $("chain").value;
  $("customChain").hidden = v !== "custom";
  const info = CHAINS[v];
  $("sym").textContent = info ? info[1] : "native";
  $("feeMode").value = info ? info[2] : "1559";
  onFee();
}
function onFee() {
  const legacy = $("feeMode").value === "legacy";
  $("legacyF").hidden = !legacy;
  $("f1559").hidden = legacy;
}
$("chain").onchange = onChain;
$("feeMode").onchange = onFee;

$("btnSign").onclick = async () => {
  if (!wallet) return toast("Wallet belum dibuka", true);
  try {
    const chainId = $("chain").value === "custom" ? BigInt($("customChain").value) : BigInt($("chain").value);
    const to = $("to").value.trim();
    if (!isAddress(to)) throw new Error("Alamat tujuan tidak valid");
    const tx = {
      chainId,
      nonce: parseInt($("nonce").value, 10),
      to: getAddress(to.toLowerCase()),
      value: parseEther($("value").value || "0"),
      gasLimit: BigInt($("gasLimit").value || "21000"),
      data: $("data").value.trim() || "0x",
    };
    if (Number.isNaN(tx.nonce) || tx.nonce < 0) throw new Error("Nonce wajib diisi");
    if ($("feeMode").value === "legacy") {
      tx.type = 0;
      tx.gasPrice = parseUnits($("gasPrice").value || "0", "gwei");
    } else {
      tx.type = 2;
      tx.maxFeePerGas = parseUnits($("maxFee").value || "0", "gwei");
      tx.maxPriorityFeePerGas = parseUnits($("maxPrio").value || "0", "gwei");
    }
    const maxPerGas = tx.gasPrice ?? tx.maxFeePerGas;
    const fee = maxPerGas * tx.gasLimit;
    const sym = $("sym").textContent;
    const ok = confirm(
      `Tanda tangani transaksi ini?\n\nChain ID: ${chainId}\nKe: ${tx.to}\nKirim: ${formatEther(tx.value)} ${sym}\nBiaya maks: ${formatEther(fee)} ${sym}\nNonce: ${tx.nonce}\nData: ${tx.data === "0x" ? "-" : tx.data.slice(0, 66) + (tx.data.length > 66 ? "..." : "")}`
    );
    if (!ok) return;
    const raw = await wallet.signTransaction(tx);
    $("rawOut").textContent = raw;
    drawQR($("rawQr"), raw);
    $("rawBox").hidden = false;
    $("rawBox").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    toast(e.shortMessage || e.message || "Gagal menandatangani", true);
  }
};
$("btnCopyRaw").onclick = () => copy($("rawOut").textContent);

// ---- Sign message
$("btnSignMsg").onclick = async () => {
  if (!wallet) return toast("Wallet belum dibuka", true);
  const m = $("msg").value;
  if (!m) return toast("Isi pesan", true);
  $("sigOut").textContent = await wallet.signMessage(m);
};
$("btnCopySig").onclick = () => copy($("sigOut").textContent);


// ---- Transaksi masuk (scan / tempel)
let pending = null;

const big = (v, name) => {
  if (v === undefined || v === null || v === "") return undefined;
  try { return BigInt(v); } catch { throw new Error(`Field ${name} tidak valid`); }
};

function parseTx(text) {
  text = text.trim();
  if (!text) throw new Error("Transaksi kosong");
  let o, from = null;
  if (text[0] === "{") {
    let j;
    try { j = JSON.parse(text); } catch { throw new Error("JSON tidak valid"); }
    from = j.from || null;
    o = {
      chainId: big(j.chainId, "chainId"),
      nonce: big(j.nonce, "nonce"),
      to: j.to || null,
      value: big(j.value, "value") ?? 0n,
      data: j.data || j.input || "0x",
      gasLimit: big(j.gasLimit ?? j.gas, "gas"),
      gasPrice: big(j.gasPrice, "gasPrice"),
      maxFeePerGas: big(j.maxFeePerGas, "maxFeePerGas"),
      maxPriorityFeePerGas: big(j.maxPriorityFeePerGas, "maxPriorityFeePerGas"),
    };
  } else if (/^0x[0-9a-fA-F]+$/.test(text)) {
    let t;
    try { t = Transaction.from(text); } catch { throw new Error("Hex transaksi tidak bisa dibaca"); }
    if (t.signature) throw new Error("Transaksi ini sudah ditandatangani, bukan transaksi mentah");
    if (t.type !== 0 && t.type !== 2) throw new Error("Tipe transaksi belum didukung");
    o = {
      chainId: t.chainId, nonce: BigInt(t.nonce), to: t.to, value: t.value, data: t.data,
      gasLimit: t.gasLimit, gasPrice: t.type === 0 ? t.gasPrice : undefined,
      maxFeePerGas: t.maxFeePerGas ?? undefined, maxPriorityFeePerGas: t.maxPriorityFeePerGas ?? undefined,
    };
  } else {
    throw new Error("Format tidak dikenali (harus JSON atau hex 0x...)");
  }
  if (!o.chainId || o.chainId <= 0n) throw new Error("chainId wajib ada (perlindungan replay)");
  if (o.nonce === undefined) throw new Error("nonce wajib ada");
  if (!o.gasLimit) throw new Error("gas limit wajib ada");
  if (o.to && !isAddress(o.to)) throw new Error("Alamat tujuan tidak valid");
  const req = {
    chainId: o.chainId, nonce: Number(o.nonce), value: o.value, data: o.data, gasLimit: o.gasLimit,
  };
  if (o.to) req.to = getAddress(o.to.toLowerCase());
  if (o.maxFeePerGas !== undefined) {
    req.type = 2;
    req.maxFeePerGas = o.maxFeePerGas;
    req.maxPriorityFeePerGas = o.maxPriorityFeePerGas ?? 0n;
  } else if (o.gasPrice !== undefined) {
    req.type = 0;
    req.gasPrice = o.gasPrice;
  } else {
    throw new Error("Biaya gas wajib ada (gasPrice atau maxFeePerGas)");
  }
  return { req, from };
}

const SEL = {
  "0xa9059cbb": ["transfer", ["address", "uint"]],
  "0x095ea7b3": ["approve", ["address", "uint"]],
  "0x23b872dd": ["transferFrom", ["address", "address", "uint"]],
};
function decodeData(d) {
  if (!d || d === "0x") return null;
  const sel = d.slice(0, 10).toLowerCase();
  const def = SEL[sel];
  if (!def) return { sel };
  const words = d.slice(10).match(/.{64}/g) || [];
  if (words.length < def[1].length) return { sel };
  const args = def[1].map((t, i) => (t === "address" ? getAddress("0x" + words[i].slice(24)) : BigInt("0x" + words[i])));
  return { sel, name: def[0], args };
}

function row(k, v, cls) {
  const r = document.createElement("div");
  r.className = "kv";
  const a = document.createElement("span");
  const b = document.createElement("span");
  a.textContent = k;
  b.textContent = v;
  if (cls) b.className = cls;
  r.append(a, b);
  return r;
}

function readTx(text) {
  if (!wallet) return toast("Buka wallet dulu", true);
  $("inBox").hidden = true;
  let p;
  try { p = parseTx(text); } catch (e) { $("review").hidden = true; pending = null; return toast(e.message, true); }
  if (p.from && p.from.toLowerCase() !== wallet.address.toLowerCase()) {
    $("review").hidden = true;
    pending = null;
    return toast("Transaksi ini untuk alamat lain: " + p.from.slice(0, 10) + "...", true);
  }
  pending = p;
  const { req } = p;
  const ch = CHAINS[String(req.chainId)];
  const sym = ch ? ch[1] : "native";
  const warns = [];
  const body = $("rvBody");
  body.replaceChildren();
  body.append(row("Jaringan", ch ? `${ch[0]} (${req.chainId})` : `Tidak dikenal (chain ID ${req.chainId})`));
  if (!ch) warns.push("Chain ID tidak ada di daftar. Pastikan ini jaringan yang kamu maksud.");
  body.append(row("Dari", wallet.address));
  if (req.to) body.append(row("Ke", req.to));
  else { body.append(row("Ke", "(deploy kontrak baru)")); warns.push("Transaksi ini membuat kontrak baru."); }
  body.append(row("Kirim", `${formatEther(req.value)} ${sym}`, "big"));
  const dec = decodeData(req.data);
  if (dec) {
    if (dec.name) {
      body.append(row("Fungsi", dec.name));
      if (dec.name === "transfer") { body.append(row("Penerima", dec.args[0])); body.append(row("Jumlah", dec.args[1].toString() + " (satuan terkecil token)")); }
      if (dec.name === "approve") {
        body.append(row("Spender", dec.args[0]));
        const unl = dec.args[1] >= 2n ** 255n;
        body.append(row("Jumlah", unl ? "TAK TERBATAS" : dec.args[1].toString() + " (satuan terkecil token)", unl ? "big" : ""));
        warns.push(unl ? "Approve TAK TERBATAS: spender bisa menarik seluruh token ini kapan saja. Lanjut hanya jika kamu percaya penuh." : "Approve memberi spender izin menarik token kamu.");
      }
      if (dec.name === "transferFrom") { body.append(row("Dari token", dec.args[0])); body.append(row("Ke", dec.args[1])); body.append(row("Jumlah", dec.args[2].toString())); }
    } else {
      body.append(row("Fungsi", "Tidak dikenali (" + dec.sel + ")"));
      warns.push("Panggilan kontrak yang tidak bisa dibaca di sini. Tanda tangani hanya jika kamu percaya situs/dApp asalnya.");
    }
    body.append(row("Data", req.data, "code"));
  }
  const perGas = req.gasPrice ?? req.maxFeePerGas;
  body.append(row("Biaya maks", `${formatEther(perGas * req.gasLimit)} ${sym}`));
  body.append(row("Nonce", String(req.nonce)));
  body.append(row("Gas limit", req.gasLimit.toString()));
  const w = $("rvWarn");
  w.replaceChildren();
  warns.forEach((m) => { const d = document.createElement("div"); d.className = "warn"; d.textContent = m; w.append(d); });
  $("review").hidden = false;
  $("review").scrollIntoView({ behavior: "smooth" });
}

function hideScan() {
  stopScan($("vid"));
  $("scanBox").hidden = true;
  $("btnStopScan").hidden = true;
}
$("btnScan").onclick = async () => {
  if (!wallet) return toast("Buka wallet dulu", true);
  $("scanBox").hidden = false;
  $("btnStopScan").hidden = false;
  $("scanProg").textContent = "Arahkan kamera ke QR transaksi";
  try {
    await startScan(
      $("vid"),
      (t) => { hideScan(); $("txIn").value = t; readTx(t); },
      (g, n) => { $("scanProg").textContent = `Memindai ${g}/${n}`; }
    );
  } catch {
    hideScan();
    toast("Kamera tidak bisa dibuka. Izinkan akses kamera untuk app ini.", true);
  }
};
$("btnStopScan").onclick = hideScan;
$("btnRead").onclick = () => readTx($("txIn").value);
$("btnSignIn").onclick = async () => {
  if (!pending || !wallet) return;
  try {
    const raw = await wallet.signTransaction(pending.req);
    $("inOut").textContent = raw;
    showFrames($("inQr"), raw);
    $("inBox").hidden = false;
    $("inBox").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    toast(e.shortMessage || e.message || "Gagal menandatangani", true);
  }
};
$("btnCopyIn").onclick = () => copy($("inOut").textContent);

// ---- Tabs
document.querySelectorAll("[data-tab]").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("act", x === b));
    document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + b.dataset.tab));
    if (b.dataset.tab !== "in") hideScan();
  };
});

fillChains();
net();
