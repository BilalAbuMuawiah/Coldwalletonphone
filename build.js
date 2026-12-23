const esbuild = require("esbuild");
const fs = require("fs");
const css = fs.readFileSync("src/style.css", "utf8");
const site = fs.readFileSync("src/site.css", "utf8");
function build(entry, tpl, out, extra = "") {
  const r = esbuild.buildSync({
    entryPoints: [entry], bundle: true, minify: true, format: "iife",
    platform: "browser", target: "es2020", write: false, define: { global: "globalThis" },
  });
  const js = r.outputFiles[0].text.replace(/<\/script>/g, "<\\/script>");
  const html = fs.readFileSync(tpl, "utf8").replace("/*CSS*/", () => css + extra).replace("/*BUNDLE*/", () => js);
  fs.mkdirSync(require("path").dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(out, (html.length / 1024).toFixed(0) + " KB");
}
build("src/app.js", "src/template.html", "www/index.html");
build("src/companion.js", "src/companion.html", "docs/index.html", site);
