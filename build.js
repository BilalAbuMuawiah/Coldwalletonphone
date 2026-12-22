const esbuild = require("esbuild");
const fs = require("fs");
const r = esbuild.buildSync({
  entryPoints: ["src/app.js"], bundle: true, minify: true, format: "iife",
  platform: "browser", target: "es2020", write: false,
  define: { global: "globalThis" },
});
const js = r.outputFiles[0].text.replace(/<\/script>/g, "<\\/script>");
const html = fs.readFileSync("src/template.html", "utf8").replace("/*BUNDLE*/", () => js);
fs.writeFileSync("www/index.html", html);
console.log("www/index.html", (html.length / 1024).toFixed(0) + " KB");
