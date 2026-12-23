/* =============================================================================
   build-single.js — يبني نسخة HTML واحدة فيها كل حاجة (بدون أي ملفات تانية)

   الاستخدام:  node build-single.js
   الناتج:     dist/hekayetna-single.html

   النسخة دي بتفتح بدبل كليك من أي مكان (حتى من غير سيرفر)،
   وبتحط الخطوط والأيقونات والكود جوّاها. الـ service worker والـ manifest
   مش موجودين فيها، وشريط التثبيت بيتخفي.
   ========================================================================== */

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const OUT_DIR = path.join(ROOT, "dist");
const OUT = path.join(OUT_DIR, "hekayetna-single.html");

const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const dataUri = (p, mime) =>
  "data:" + mime + ";base64," + fs.readFileSync(path.join(ROOT, p)).toString("base64");

let html = read("index.html");
let css = read("styles.css");
const content = read("content.js");
const app = read("app.js");

/* الخطوط والأيقونات جوّه الملف */
css = css.replace(/url\("?(fonts\/[^")]+)"?\)/g, (m, p) => 'url("' + dataUri(p, "font/woff2") + '")');
html = html.replace(/<img src="icons\/[^"]+"/g, (m) => m.replace(/src="[^"]+"/, 'src="' + dataUri("icons/icon-192.png", "image/png") + '"'));
html = html.replace(/<link rel="icon"[^>]*>/, (m) => m.replace(/href="[^"]+"/, 'href="' + dataUri("icons/favicon-64.png", "image/png") + '"'));
html = html.replace(/<link rel="apple-touch-icon"[^>]*>/, "");
html = html.replace(/<link rel="manifest"[^>]*>/, "");

/* الستايل */
html = html.replace('<link rel="stylesheet" href="styles.css" />', () => "<style>\n" + css + "\n</style>");

/* السكربتات */
// مهم: بنستخدم دوال كـ replacer عشان $ و $$ في الكود ما يتفسروش كرموز استبدال
html = html.replace(
  '<script src="content.js"></script>',
  () => "<script>window.__STANDALONE__ = true;</script>\n<script>\n" + content + "\n</script>"
);
html = html.replace('<script src="app.js"></script>', () => "<script>\n" + app + "\n</script>");

const leftover = ['href="styles.css"', 'src="app.js"', 'src="content.js"', 'href="manifest.json"'].filter(
  (m) => html.indexOf(m) !== -1
);
if (leftover.length) {
  throw new Error("فيه مرجع لملف خارجي لسه موجود: " + leftover.join(", "));
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, html, "utf8");
console.log("تم:", OUT, (fs.statSync(OUT).size / 1024).toFixed(0) + " KB");
