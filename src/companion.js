import { Transaction, Interface, parseEther, parseUnits, formatEther, formatUnits, isAddress, getAddress } from "ethers";
import { showFrames, clearFrames, startScan, stopScan } from "./qrio.js";

const $ = (id) => document.getElementById(id);
const ERC20 = new Interface([
  "function transfer(address,uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function name() view returns (string)",
]);

const BASE = {
  56: { n: "BNB Smart Chain", s: "BNB", x: "https://bscscan.com", legacy: true, rpc: ["https://bsc-dataseed.binance.org", "https://bsc-dataseed1.defibit.io", "https://bsc-rpc.publicnode.com"] },
  1: { n: "Ethereum", s: "ETH", x: "https://etherscan.io", rpc: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"] },
  137: { n: "Polygon", s: "POL", x: "https://polygonscan.com", rpc: ["https://polygon-bor-rpc.publicnode.com", "https://polygon-rpc.com"] },
  42161: { n: "Arbitrum One", s: "ETH", x: "https://arbiscan.io", rpc: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"] },
  10: { n: "Optimism", s: "ETH", x: "https://optimistic.etherscan.io", rpc: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com"] },
  8453: { n: "Base", s: "ETH", x: "https://basescan.org", rpc: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"] },
  43114: { n: "Avalanche C-Chain", s: "AVAX", x: "https://snowtrace.io", rpc: ["https://api.avax.network/ext/bc/C/rpc", "https://avalanche-c-chain-rpc.publicnode.com"] },
  204: { n: "opBNB", s: "BNB", x: "https://opbnb.bscscan.com", rpc: ["https://opbnb-mainnet-rpc.bnbchain.org", "https://opbnb-rpc.publicnode.com"] },
  97: { n: "BSC Testnet", s: "tBNB", x: "https://testnet.bscscan.com", legacy: true, rpc: ["https://data-seed-prebsc-1-s1.bnbchain.org:8545", "https://bsc-testnet-rpc.publicnode.com"] },
  11155111: { n: "Sepolia", s: "ETH", x: "https://sepolia.etherscan.io", rpc: ["https://ethereum-sepolia-rpc.publicnode.com", "https://rpc.sepolia.org"] },
};

// ---- penyimpanan ringan (hanya data publik: alamat, jaringan custom)
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let custom = store.get("cw.chains", {});
const chains = () => ({ ...BASE, ...custom });
const rpcOv = store.get("cw.rpcov", {});
const cur = () => chains()[$("chain").value];
const curId = () => BigInt($("chain").value);
const symOf = () => cur().s;

let built = null;
let netTok = 0;

function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.className = "toast"), 3600);
}
async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Tersalin"); } catch { toast("Gagal menyalin", true); } }
const hex = (n) => "0x" + n.toString(16);
const gw = (x) => Number(formatUnits(x, "gwei")).toLocaleString("id-ID", { maximumFractionDigits: 2 });
const nat = (x, d = 6) => { const [a, b = ""] = formatEther(x).split("."); const f = b.slice(0, d).replace(/0+$/, ""); return f ? a + "." + f : a; };
function row(k, v, cls) {
  const r = document.createElement("div"); r.className = "kv";
  const a = document.createElement("span"), b = document.createElement("span");
  a.textContent = k; b.textContent = v; if (cls) b.className = cls;
  r.append(a, b); return r;
}
function warnBox(msg, cls = "warn") { const d = document.createElement("div"); d.className = cls; d.textContent = msg; return d; }
const cleanAddr = (t) => { const m = /0x[a-fA-F0-9]{40}/.exec(t || ""); return m ? m[0] : ""; };
const okUrl = (u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } };

// ---- RPC dengan failover
async function rpcOn(chain, id, method, params) {
  const urls = [rpcOv[id], ...chain.rpc].filter(Boolean);
  let last;
  for (const url of urls) {
    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), 9000);
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ac.signal });
      clearTimeout(to);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.error) { const e = new Error(j.error.message || "RPC error"); e.logical = true; throw e; }
      return j.result;
    } catch (e) {
      clearTimeout(to);
      if (e.logical) throw e;
      last = e;
    }
  }
  throw new Error("Semua RPC gagal dihubungi" + (last ? " (" + (last.message || last) + ")" : "") + ". Isi RPC sendiri di bagian Jaringan.");
}
const rpc = (method, params) => rpcOn(cur(), $("chain").value, method, params);

// ---- Langkah (mobile/tablet)
function setStep(n) {
  $("col1").hidden = n !== 1; $("col2").hidden = n !== 2;
  document.querySelectorAll("[data-step]").forEach((b) => b.classList.toggle("act", +b.dataset.step === n));
  if (!matchMedia("(min-width:960px)").matches) window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => setStep(+b.dataset.step)));

// ---- Jaringan
function fillChains() {
  const s = $("chain"); const keep = s.value;
  s.replaceChildren();
  for (const [id, c] of Object.entries(chains())) { const o = document.createElement("option"); o.value = id; o.textContent = `${c.n} (${id})`; s.append(o); }
  s.value = chains()[keep] ? keep : store.get("cw.chain", "56");
  if (!chains()[s.value]) s.value = "56";
}
async function onChain() {
  store.set("cw.chain", $("chain").value);
  $("rpcOverride").value = rpcOv[$("chain").value] || "";
  $("amtLabel").textContent = $("asset").value === "token" ? "Jumlah token" : `Jumlah (${symOf()})`;
  built = null; clearOut();
  const tok = ++netTok;
  const pill = $("netpill"); pill.className = "pill"; pill.querySelector("b").textContent = "Menghubungkan…";
  $("chainInfo").textContent = "";
  try {
    const rc = BigInt(await rpc("eth_chainId", []));
    if (tok !== netTok) return;
    if (rc !== curId()) throw new Error(`RPC ini jaringan ${rc}, bukan ${curId()}`);
    const [bn, gp] = await Promise.all([rpc("eth_blockNumber", []), rpc("eth_gasPrice", [])]);
    if (tok !== netTok) return;
    pill.className = "pill off"; pill.querySelector("b").textContent = "Terhubung";
    $("chainInfo").textContent = `Blok #${BigInt(bn).toLocaleString("id-ID")} · gas ${gw(BigInt(gp))} gwei · koin utama ${symOf()}`;
    refreshBal();
  } catch (e) {
    if (tok !== netTok) return;
    pill.className = "pill on"; pill.querySelector("b").textContent = "RPC bermasalah";
    $("chainInfo").textContent = e.message;
  }
}
$("chain").onchange = onChain;
$("rpcOverride").onchange = () => {
  const v = $("rpcOverride").value.trim(), id = $("chain").value;
  if (v && !okUrl(v)) return toast("RPC harus diawali https://", true);
  if (v) rpcOv[id] = v; else delete rpcOv[id];
  store.set("cw.rpcov", rpcOv); onChain();
};
$("btnAddChain").onclick = () => {
  const id = $("cId").value.trim(), n = $("cName").value.trim(), r = $("cRpc").value.trim(), s = $("cSym").value.trim() || "ETH", x = $("cExp").value.trim().replace(/\/$/, "");
  if (!/^\d+$/.test(id) || !n || !okUrl(r)) return toast("Isi nama, chain ID, dan RPC (https://)", true);
  if (x && !okUrl(x)) return toast("Explorer harus diawali https://", true);
  if (BASE[id]) return toast("Jaringan ini sudah ada di daftar", true);
  custom[id] = { n, s, x, rpc: [r] };
  store.set("cw.chains", custom);
  fillChains(); $("chain").value = id; ["cName", "cId", "cRpc", "cSym", "cExp"].forEach((k) => ($(k).value = ""));
  toast("Jaringan disimpan"); onChain();
};

// ---- Pengirim, saldo, token
async function refreshBal() {
  const a = $("from").value.trim();
  const b = $("bal");
  if (!isAddress(a)) { b.textContent = ""; return; }
  store.set("cw.from", a);
  try {
    const v = BigInt(await rpc("eth_getBalance", [a, "latest"]));
    b.replaceChildren(document.createTextNode("Saldo: "), Object.assign(document.createElement("b"), { textContent: `${nat(v)} ${symOf()}` }));
    b.dataset.wei = v.toString();
  } catch { b.textContent = ""; }
}
$("from").onchange = refreshBal;
$("btnPasteFrom").onclick = async () => {
  try { const a = cleanAddr(await navigator.clipboard.readText()); if (!a) return toast("Clipboard tidak berisi alamat", true); $("from").value = a; refreshBal(); }
  catch { toast("Tidak bisa membaca clipboard, tempel manual", true); }
};

let tokenMeta = null;
async function loadToken() {
  const a = $("token").value.trim(); tokenMeta = null;
  const el = $("tokenInfo"); el.textContent = "";
  if (!isAddress(a)) return;
  el.textContent = "Membaca token…";
  try {
    const call = async (fn, args = []) => ERC20.decodeFunctionResult(fn, await rpc("eth_call", [{ to: a, data: ERC20.encodeFunctionData(fn, args) }, "latest"]))[0];
    const [decimals, symbol] = await Promise.all([call("decimals"), call("symbol")]);
    let bal = null; const f = $("from").value.trim();
    if (isAddress(f)) bal = await call("balanceOf", [f]);
    tokenMeta = { address: getAddress(a.toLowerCase()), decimals: Number(decimals), symbol, balance: bal };
    el.replaceChildren(document.createTextNode(`${symbol} · ${decimals} desimal`), ...(bal !== null ? [document.createTextNode(" · saldo "), Object.assign(document.createElement("b"), { textContent: `${formatUnits(bal, decimals)} ${symbol}` })] : []));
  } catch { el.textContent = "Bukan kontrak token ERC-20 di jaringan ini."; }
}
$("token").onchange = loadToken;

// ---- Jenis transaksi
function onAsset() {
  const m = $("asset").value;
  $("tokenBox").hidden = m !== "token"; $("callBox").hidden = m !== "call";
  $("toLabel").textContent = m === "call" ? "Alamat kontrak" : "Alamat penerima";
  $("amtLabel").textContent = m === "token" ? "Jumlah token" : m === "call" ? `Kirim ${symOf()} bersama panggilan (opsional)` : `Jumlah (${symOf()})`;
  $("btnMax").hidden = m === "call";
  if (m === "token") loadToken();
}
$("asset").onchange = onAsset;

async function getFees() {
  const mode = $("feeMode").value, ov = $("feeO").value.trim();
  const ch = cur();
  let useLegacy = mode === "legacy" || (mode === "auto" && ch.legacy);
  if (!useLegacy) {
    const block = await rpc("eth_getBlockByNumber", ["latest", false]);
    if (!block || !block.baseFeePerGas) { if (mode === "1559") throw new Error("Jaringan ini tidak mendukung EIP-1559"); useLegacy = true; }
    else {
      let prio; try { prio = BigInt(await rpc("eth_maxPriorityFeePerGas", [])); } catch { prio = 1_000_000_000n; }
      const max = ov ? parseUnits(ov, "gwei") : BigInt(block.baseFeePerGas) * 2n + prio;
      return { max, prio: prio > max ? max : prio, legacy: false };
    }
  }
  const gp = ov ? parseUnits(ov, "gwei") : BigInt(await rpc("eth_gasPrice", []));
  return { max: gp, legacy: true };
}

$("btnMax").onclick = async () => {
  try {
    const m = $("asset").value;
    if (m === "token") {
      if (!tokenMeta) return toast("Isi alamat token dulu", true);
      if (tokenMeta.balance === null) return toast("Isi alamat pengirim dulu", true);
      $("amount").value = formatUnits(tokenMeta.balance, tokenMeta.decimals);
    } else {
      const wei = BigInt($("bal").dataset.wei || "0");
      if (!wei) return toast("Isi alamat pengirim dulu", true);
      const f = await getFees();
      const v = wei - 21000n * f.max;
      $("amount").value = v > 0n ? formatEther(v) : "0";
    }
  } catch (e) { toast(e.message, true); }
};

// ---- Buat transaksi
function clearOut() { $("outBox").hidden = true; $("outEmpty").hidden = false; clearFrames($("unsQr")); $("res").hidden = true; $("chk").hidden = true; }

$("btnBuild").onclick = async () => {
  const btn = $("btnBuild"); btn.disabled = true; btn.textContent = "Menyiapkan…";
  try {
    const ch = cur(), chainId = curId();
    const from = $("from").value.trim(), toIn = $("to").value.trim(), mode = $("asset").value;
    if (!isAddress(from)) throw new Error("Alamat pengirim tidak valid");
    if (!isAddress(toIn)) throw new Error(mode === "call" ? "Alamat kontrak tidak valid" : "Alamat penerima tidak valid");
    const rc = BigInt(await rpc("eth_chainId", []));
    if (rc !== chainId) throw new Error(`RPC ini jaringan ${rc}, bukan ${chainId}. Ganti RPC.`);
    const fromA = getAddress(from.toLowerCase()), toA = getAddress(toIn.toLowerCase());
    const amt = $("amount").value.trim().replace(",", ".");
    let target = toA, value = 0n, data = "0x";
    const rows = [["Jaringan", `${ch.n} (${chainId})`], ["Dari", fromA]];
    let tokenAmt = null;
    if (mode === "native") {
      if (!amt || Number(amt) <= 0) throw new Error("Isi jumlah yang dikirim");
      value = parseEther(amt);
      rows.push(["Ke", toA], ["Kirim", `${nat(value, 8)} ${ch.s}`, "big"]);
    } else if (mode === "token") {
      await loadToken();
      if (!tokenMeta) throw new Error("Alamat token tidak valid atau bukan ERC-20 di jaringan ini");
      if (!amt || Number(amt) <= 0) throw new Error("Isi jumlah token");
      tokenAmt = parseUnits(amt, tokenMeta.decimals);
      if (tokenMeta.balance !== null && tokenAmt > tokenMeta.balance) throw new Error("Saldo token tidak cukup");
      target = tokenMeta.address;
      data = ERC20.encodeFunctionData("transfer", [toA, tokenAmt]);
      rows.push(["Token", `${tokenMeta.symbol} (${tokenMeta.address})`], ["Ke", toA], ["Kirim", `${formatUnits(tokenAmt, tokenMeta.decimals)} ${tokenMeta.symbol}`, "big"]);
    } else {
      data = $("calldata").value.trim();
      if (!/^0x([0-9a-fA-F]{2})*$/.test(data) || data === "0x") throw new Error("Data harus hex genap diawali 0x");
      value = amt && Number(amt) > 0 ? parseEther(amt) : 0n;
      rows.push(["Kontrak", toA], ["Kirim", `${nat(value, 8)} ${ch.s}`, "big"], ["Data", data, "code"]);
    }
    const nonceO = $("nonceO").value.trim(), gasO = $("gasO").value.trim();
    const nonce = nonceO ? BigInt(nonceO) : BigInt(await rpc("eth_getTransactionCount", [fromA, "pending"]));
    let gas;
    if (gasO) gas = BigInt(gasO);
    else {
      gas = BigInt(await rpc("eth_estimateGas", [{ from: fromA, to: target, value: hex(value), data }]));
      if (data !== "0x") gas = (gas * 12n) / 10n;
    }
    const f = await getFees();
    const o = { from: fromA, chainId: hex(chainId), nonce: hex(nonce), to: target, value: hex(value), data, gasLimit: hex(gas) };
    if (f.legacy) o.gasPrice = hex(f.max); else { o.maxFeePerGas = hex(f.max); o.maxPriorityFeePerGas = hex(f.prio); }
    const feeMax = gas * f.max;
    const bal = BigInt(await rpc("eth_getBalance", [fromA, "latest"]));
    const warns = [];
    if (bal < value + feeMax) warns.push(`Saldo ${ch.s} mungkin tidak cukup (butuh sekitar ${nat(value + feeMax, 6)} ${ch.s}, ada ${nat(bal, 6)}).`);
    rows.push(["Biaya maks", `${nat(feeMax, 8)} ${ch.s} (${gw(f.max)} gwei × ${gas})`], ["Nonce", String(nonce)]);
    built = { o, from: fromA };
    const text = JSON.stringify(o);
    const sum = $("sum"); sum.replaceChildren(...rows.map((r) => row(...r)), ...warns.map((w) => warnBox(w)));
    $("unsOut").textContent = text;
    showFrames($("unsQr"), text);
    $("outEmpty").hidden = true; $("outBox").hidden = false;
    $("res").hidden = true; $("chk").hidden = true;
    setStep(2);
  } catch (e) { toast(e.shortMessage || e.message, true); }
  btn.disabled = false; btn.textContent = "Buat transaksi";
};
$("btnCopyUns").onclick = () => copy($("unsOut").textContent);

// ---- Pemindai (modal)
async function scan(title, onText) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast("Browser/perangkat ini tidak punya kamera. Tempel manual saja.", true);
  $("scanTitle").textContent = title; $("scanProg").textContent = "Arahkan kamera ke QR"; $("scanModal").hidden = false;
  try { await startScan($("vid"), (t) => { stopM(); onText(t); }, (g, n) => ($("scanProg").textContent = `Memindai ${g}/${n}`)); }
  catch { stopM(); toast("Kamera tidak bisa dibuka. Izinkan akses kamera di browser.", true); }
}
function stopM() { stopScan($("vid")); $("scanModal").hidden = true; }
$("btnStop").onclick = stopM;
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("scanModal").hidden) stopM(); });
$("btnScanFrom").onclick = () => scan("Scan QR alamat cold wallet", (t) => { const a = cleanAddr(t); if (!a) return toast("QR itu bukan alamat", true); $("from").value = a; refreshBal(); });
if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("btnScanFrom").hidden = true; $("btnScanSig").textContent = "Kamera tidak tersedia, tempel manual di bawah"; $("btnScanSig").disabled = true; }

// ---- Terima hasil tanda tangan + broadcast
let pendingRaw = null, pendingTx = null, pollTok = 0;
function check(text) {
  $("res").hidden = true;
  let t;
  try { text = text.trim(); t = Transaction.from(text); if (!t.signature) throw new Error("x"); }
  catch { $("chk").hidden = true; return toast("Itu bukan transaksi bertanda tangan yang valid", true); }
  pendingRaw = text; pendingTx = t;
  const ch = chains()[String(t.chainId)], sym = ch ? ch.s : "native";
  const b = $("chkBody"); b.replaceChildren(
    row("Jaringan", ch ? `${ch.n} (${t.chainId})` : `chain ID ${t.chainId}`),
    row("Dari", t.from), row("Ke", t.to || "(deploy kontrak)"),
    row("Kirim", `${nat(t.value, 8)} ${sym}`, "big"), row("Nonce", String(t.nonce)));
  const w = $("chkWarn"); w.replaceChildren();
  if (!ch) w.append(warnBox("Jaringan ini tidak ada di daftar. Tambahkan dulu lewat Jaringan, RPC dan jaringan custom."));
  if (built) {
    const o = built.o;
    const same = t.from.toLowerCase() === built.from.toLowerCase() && BigInt(o.nonce) === BigInt(t.nonce) && (o.to || "").toLowerCase() === (t.to || "").toLowerCase() && BigInt(o.value) === t.value && o.data.toLowerCase() === t.data.toLowerCase() && BigInt(o.chainId) === t.chainId;
    w.append(same ? warnBox("Cocok dengan transaksi yang kamu buat di langkah 1.", "ok") : warnBox("TIDAK cocok dengan transaksi yang kamu buat di langkah 1. Periksa baik-baik sebelum mengirim.", "bad"));
  }
  $("chk").hidden = false;
  $("chk").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
$("btnCheck").onclick = () => check($("rawIn").value);
$("btnScanSig").onclick = () => scan("Scan QR hasil tanda tangan", (t) => { $("rawIn").value = t; check(t); });

$("btnSend").onclick = async () => {
  if (!pendingRaw) return;
  const btn = $("btnSend"); btn.disabled = true; btn.textContent = "Mengirim…";
  try {
    const ch = chains()[String(pendingTx.chainId)];
    if (!ch) throw new Error("Jaringan transaksi ini belum ada di daftar");
    const id = String(pendingTx.chainId);
    const rc = BigInt(await rpcOn(ch, id, "eth_chainId", []));
    if (rc !== pendingTx.chainId) throw new Error(`RPC jaringan ${rc}, transaksi untuk ${pendingTx.chainId}`);
    const h = await rpcOn(ch, id, "eth_sendRawTransaction", [pendingRaw]);
    showResult(ch, id, h);
  } catch (e) { toast(e.shortMessage || e.message, true); }
  btn.disabled = false; btn.textContent = "Kirim ke jaringan";
};

function showResult(ch, id, hash) {
  const box = $("res"); box.hidden = false; box.replaceChildren();
  const badge = document.createElement("span"); badge.className = "badge wait"; badge.textContent = "Menunggu konfirmasi…";
  const hs = document.createElement("div"); hs.className = "mono"; hs.textContent = hash;
  const cp = document.createElement("button"); cp.className = "sec full"; cp.textContent = "Salin hash"; cp.onclick = () => copy(hash);
  box.append(warnBox("Transaksi terkirim ke jaringan.", "ok"), document.createElement("br"), badge, hs, cp);
  if (ch.x && okUrl(ch.x)) {
    const p = document.createElement("p"); p.className = "links";
    const a = document.createElement("a"); a.href = `${ch.x}/tx/${hash}`; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Lihat di explorer";
    p.append(a); box.append(p);
  }
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  const tok = ++pollTok; const t0 = Date.now();
  const poll = async () => {
    if (tok !== pollTok) return;
    try {
      const r = await rpcOn(ch, id, "eth_getTransactionReceipt", [hash]);
      if (r) {
        const okk = r.status === "0x1";
        badge.className = "badge " + (okk ? "good" : "fail");
        badge.textContent = okk ? `Berhasil · blok #${BigInt(r.blockNumber).toLocaleString("id-ID")}` : `Gagal (reverted) · blok #${BigInt(r.blockNumber).toLocaleString("id-ID")}`;
        refreshBal(); return;
      }
    } catch {}
    if (Date.now() - t0 > 180000) { badge.textContent = "Belum terkonfirmasi, cek di explorer"; return; }
    setTimeout(poll, 3000);
  };
  setTimeout(poll, 3000);
}

// ---- Init
fillChains();
const savedFrom = store.get("cw.from", ""); if (isAddress(savedFrom)) $("from").value = savedFrom;
$("col2").hidden = true;
matchMedia("(min-width:960px)").addEventListener?.("change", (e) => { if (!e.matches) setStep($("col2").hidden ? 1 : 2); });
onAsset(); onChain();
