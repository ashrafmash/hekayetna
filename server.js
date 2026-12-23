/* =============================================================================
   حكايتنا — سيرفر محلي صغير (Node.js، من غير أي مكتبات)

   الاستخدام:  node server.js
   بيفتح اللعبة على البورت 8080 (أو PORT لو متغير البيئة متحدد)،
   وب يطبع عنوان الشبكة المحلية اللي تفتحه من الموبايل على نفس الواي فاي.
   ========================================================================== */

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  let filePath = path.join(ROOT, urlPath);

  // منع الخروج بره مجلد المشروع
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isDirectory()) filePath = path.join(filePath, "index.html");

    fs.readFile(filePath, (err2, data) => {
      if (err2) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("مش موجود: " + urlPath);
      }
      res.writeHead(200, {
        "Content-Type": TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(data);
    });
  });
});

function lanAddresses() {
  const out = [];
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((net) => {
      if (net.family === "IPv4" && !net.internal) out.push(net.address);
    });
  });
  return out;
}

server.listen(PORT, "0.0.0.0", () => {
  console.log("");
  console.log("  حكايتنا شغالة ✅");
  console.log("  على نفس الجهاز:  http://localhost:" + PORT);
  lanAddresses().forEach((ip) => {
    console.log("  من الموبايل:      http://" + ip + ":" + PORT);
  });
  console.log("");
  console.log("  الموبايل لازم يكون على نفس الواي فاي. للإيقاف: Ctrl + C");
  console.log("");
});
