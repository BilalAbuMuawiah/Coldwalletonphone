import qrcode from "qrcode-generator";
import jsQR from "jsqr";

const MAX = 300;
export function toFrames(text) {
  if (text.length <= MAX) return [text];
  const id = Math.random().toString(36).slice(2, 6);
  const n = Math.ceil(text.length / MAX);
  return Array.from({ length: n }, (_, i) => `CW1|${id}|${i + 1}|${n}|${text.slice(i * MAX, (i + 1) * MAX)}`);
}
function svg(text) {
  const qr = qrcode(0, "L");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
const timers = new WeakMap();
export function clearFrames(el) {
  clearInterval(timers.get(el));
  el.innerHTML = "";
}
export function showFrames(el, text) {
  clearInterval(timers.get(el));
  const f = toFrames(text);
  let i = 0;
  const draw = () => {
    el.innerHTML = svg(f[i]) + (f.length > 1 ? `<div class="fr">QR ${i + 1}/${f.length} (arahkan kamera sampai semua frame terbaca)</div>` : "");
    i = (i + 1) % f.length;
  };
  try { draw(); } catch { el.textContent = "Data terlalu besar untuk QR, pakai tombol Salin."; return; }
  if (f.length > 1) timers.set(el, setInterval(draw, 800));
}

let stream = null, raf = 0;
export function stopScan(video) {
  cancelAnimationFrame(raf);
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  if (video) video.srcObject = null;
}
export async function startScan(video, onText, onProgress) {
  stopScan(video);
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
  video.srcObject = stream;
  await video.play();
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const parts = {};
  let sid = null;
  const tick = () => {
    if (!stream) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const s = Math.min(1, 640 / video.videoWidth);
      c.width = Math.round(video.videoWidth * s);
      c.height = Math.round(video.videoHeight * s);
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const img = ctx.getImageData(0, 0, c.width, c.height);
      const r = jsQR(img.data, c.width, c.height, { inversionAttempts: "dontInvert" });
      if (r && r.data) {
        const m = /^CW1\|(\w+)\|(\d+)\|(\d+)\|([\s\S]*)$/.exec(r.data);
        if (!m) { stopScan(video); onText(r.data); return; }
        const [, id, i, n, chunk] = m;
        if (sid !== id) { sid = id; for (const k in parts) delete parts[k]; }
        parts[i] = chunk;
        const got = Object.keys(parts).length;
        onProgress && onProgress(got, +n);
        if (got === +n) {
          let t = "";
          for (let k = 1; k <= +n; k++) t += parts[k];
          stopScan(video);
          onText(t);
          return;
        }
      }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
