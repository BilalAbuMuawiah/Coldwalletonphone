import { Transaction, parseEther, formatEther, isAddress, getAddress } from "ethers";
import { showFrames, startScan, stopScan } from "./qrio.js";

const $ = (id) => document.getElementById(id);
const CHAINS = {
  56: ["BNB Smart Chain", "BNB", "https://bsc-dataseed.binance.org"],
  1: ["Ethereum", "ETH", "https://ethereum-rpc.publicnode.com"],
  137: ["Polygon", "POL", "https://polygon-bor-rpc.publicnode.com"],
  42161: ["Arbitrum One", "ETH", "https://arb1.arbitrum.io/rpc"],
  10: ["Optimism", "ETH", "https://mainnet.optimism.io"],
  8453: ["Base", "ETH", "https://mainnet.base.org"],
  43114: ["Avalanche C-Chain", "AVAX", "https://api.avax.network/ext/bc/C/rpc"],
  204: ["opBNB", "BNB", "https://opbnb-mainnet-rpc.bnbchain.org"],
  97: ["BSC Testnet", "tBNB", "https://data-seed-prebsc-1-s1.bnbchain.org:8545"],
  11155111: ["Sepolia", "ETH", "https://ethereum-sepolia-rpc.publicnode.com"],
};
let lastReq = null;

function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.className = "toast"), 3200);
}
async function rpc(url, method, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "RPC error");
  return j.result;
}
const hex = (n) => "0x" + n.toString(16);
async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Tersalin"); } catch { toast("Gagal menyalin", true); } }
function row(k, v, cls) {
  const r = document.createElement("div"); r.className = "kv";
  const a = document.createElement("span"), b = document.createElement("span");
  a.textContent = k; b.textContent = v; if (cls) b.className = cls;
  r.append(a, b); return r;
}

for (const [id, [n]] of Object.entries(CHAINS)) {
  const o = document.createElement("option"); o.value = id; o.textContent = `${n} (${id})`; $("chain").append(o);
}
function onChain() { const c = CHAINS[$("chain").value]; $("rpc").value = c[2]; $("sym").textContent = c[1]; }
$("chain").onchange = onChain; $("chain").value = "56"; onChain();

async function scanInto(onText) {
  $("scanBox").hidden = false; $("btnStop").hidden = false; $("scanProg").textContent = "Arahkan kamera ke QR";
  try {
    await startScan($("vid"), (t) => { stop(); onText(t); }, (g, n) => ($("scanProg").textContent = `Memindai ${g}/${n}`));
  } catch { stop(); toast("Kamera tidak bisa dibuka. Izinkan akses kamera.", true); }
}
function stop() { stopScan($("vid")); $("scanBox").hidden = true; $("btnStop").hidden = true; }
$("btnStop").onclick = stop;
$("btnScanFrom").onclick = () => scanInto((t) => { $("from").value = t.trim(); });

$("btnBuild").onclick = async () => {
  const btn = $("btnBuild"); btn.disabled = true;
  try {
    const chainId = BigInt($("chain").value), url = $("rpc").value.trim();
    const from = $("from").value.trim(), to = $("to").value.trim();
    if (!isAddress(from)) throw new Error("Alamat pengirim tidak valid");
    if (!isAddress(to)) throw new Error("Alamat tujuan tidak valid");
    const value = parseEther($("value").value || "0");
    const data = $("data").value.trim() || "0x";
    const rc = BigInt(await rpc(url, "eth_chainId", []));
    if (rc !== chainId) throw new Error(`RPC ini jaringan ${rc}, bukan ${chainId}. Ganti RPC.`);
    const fromA = getAddress(from.toLowerCase()), toA = getAddress(to.toLowerCase());
    const nonce = BigInt(await rpc(url, "eth_getTransactionCount", [fromA, "pending"]));
    let gas = BigInt(await rpc(url, "eth_estimateGas", [{ from: fromA, to: toA, value: hex(value), data }]));
    if (data !== "0x") gas = (gas * 12n) / 10n;
    const block = await rpc(url, "eth_getBlockByNumber", ["latest", false]);
    const o = { from: fromA, chainId: hex(chainId), nonce: hex(nonce), to: toA, value: hex(value), data, gasLimit: hex(gas) };
    if (block.baseFeePerGas && chainId !== 56n && chainId !== 97n) {
      let prio; try { prio = BigInt(await rpc(url, "eth_maxPriorityFeePerGas", [])); } catch { prio = 1_000_000_000n; }
      o.maxPriorityFeePerGas = hex(prio);
      o.maxFeePerGas = hex(BigInt(block.baseFeePerGas) * 2n + prio);
    } else {
      o.gasPrice = await rpc(url, "eth_gasPrice", []);
    }
    lastReq = o;
    const text = JSON.stringify(o);
    $("unsOut").textContent = text;
    showFrames($("unsQr"), text);
    $("unsBox").hidden = false;
    $("unsBox").scrollIntoView({ behavior: "smooth" });
  } catch (e) { toast(e.shortMessage || e.message, true); }
  btn.disabled = false;
};
$("btnCopyUns").onclick = () => copy($("unsOut").textContent);

let pendingRaw = null, pendingTx = null;
function check(text) {
  $("res").hidden = true;
  let t;
  try {
    text = text.trim();
    t = Transaction.from(text);
    if (!t.signature) throw new Error("x");
  } catch { $("chk").hidden = true; return toast("Itu bukan transaksi bertanda tangan yang valid", true); }
  pendingRaw = text; pendingTx = t;
  const ch = CHAINS[String(t.chainId)], sym = ch ? ch[1] : "native";
  const b = $("chkBody"); b.replaceChildren();
  b.append(row("Jaringan", ch ? `${ch[0]} (${t.chainId})` : `chain ID ${t.chainId}`));
  b.append(row("Dari", t.from)); b.append(row("Ke", t.to || "(deploy kontrak)"));
  b.append(row("Kirim", `${formatEther(t.value)} ${sym}`, "big")); b.append(row("Nonce", String(t.nonce)));
  const w = $("chkWarn"); w.replaceChildren();
  if (lastReq) {
    const same = BigInt(lastReq.nonce) === BigInt(t.nonce) && (lastReq.to || "").toLowerCase() === (t.to || "").toLowerCase() && BigInt(lastReq.value) === t.value && lastReq.data.toLowerCase() === t.data.toLowerCase() && BigInt(lastReq.chainId) === t.chainId;
    const d = document.createElement("div"); d.className = same ? "ok" : "warn";
    d.textContent = same ? "Cocok dengan transaksi yang kamu buat di langkah 1." : "TIDAK cocok dengan transaksi yang kamu buat di langkah 1. Periksa baik-baik sebelum mengirim.";
    w.append(d);
  }
  const c = $("chk"); c.hidden = false;
}
$("btnCheck").onclick = () => check($("rawIn").value);
$("btnScanSig").onclick = () => scanInto((t) => { $("rawIn").value = t; check(t); });
$("btnSend").onclick = async () => {
  if (!pendingRaw) return;
  const btn = $("btnSend"); btn.disabled = true;
  try {
    const url = $("rpc").value.trim();
    const rc = BigInt(await rpc(url, "eth_chainId", []));
    if (rc !== pendingTx.chainId) throw new Error(`RPC terpilih jaringan ${rc}, transaksi untuk ${pendingTx.chainId}. Ganti jaringan/RPC di langkah 1.`);
    const h = await rpc(url, "eth_sendRawTransaction", [pendingRaw]);
    $("res").textContent = "Terkirim. Hash: " + h; $("res").hidden = false;
  } catch (e) { toast(e.shortMessage || e.message, true); }
  btn.disabled = false;
};
