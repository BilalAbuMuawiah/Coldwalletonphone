import { Wallet, HDNodeWallet, Mnemonic, parseEther, parseUnits, isAddress, getAddress, formatEther } from "ethers";
import qrcode from "qrcode-generator";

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

function drawQR(el, text) {
  el.innerHTML = "";
  try {
    const qr = qrcode(0, "L");
    qr.addData(text);
    qr.make();
    el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch {
    el.textContent = "Data terlalu panjang untuk QR, pakai tombol Salin.";
  }
}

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
  $("addrQr").innerHTML = "";
  $("rawQr").innerHTML = "";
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

// ---- Tabs
document.querySelectorAll("[data-tab]").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("act", x === b));
    document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + b.dataset.tab));
  };
});

fillChains();
net();
