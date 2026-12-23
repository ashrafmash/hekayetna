#!/usr/bin/env bash
# حكايتنا — تشغيل محلي سريع (ماك أو لينكس)
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then
  node server.js
elif command -v python3 >/dev/null 2>&1; then
  echo "Starting with Python on http://localhost:8080"
  python3 -m http.server 8080 --bind 0.0.0.0
else
  echo "Neither Node.js nor Python 3 was found."
  echo "Open index.html directly in your browser, or install Node.js."
fi
