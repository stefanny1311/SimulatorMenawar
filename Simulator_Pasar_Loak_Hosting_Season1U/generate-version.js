/**
 * SIMULATOR PASAR LOAK — GENERATOR VERSI OTOMATIS (generate-version.js)
 * ---------------------------------------------------------------------
 * Dijalankan otomatis saat proses build Vercel (`npm run build`) untuk
 * menulis `version.json` berisi ID unik baru pada setiap deploy tanpa
 * perlu mengubah angka versi secara manual.
 */
const fs = require("fs");
const path = require("path");

const commitSha = (process.env.VERCEL_GIT_COMMIT_SHA || "").trim();
const deployId = (process.env.VERCEL_DEPLOYMENT_ID || "").trim();
const buildTime = String(Date.now());

const version = commitSha
  ? `${commitSha.slice(0, 10)}-${buildTime}`
  : deployId
  ? `${deployId}-${buildTime}`
  : `build-${buildTime}`;

const payload = {
  version,
  commit: commitSha ? commitSha.slice(0, 10) : null,
  builtAt: new Date(Number(buildTime)).toISOString(),
};

const outPath = path.join(__dirname, "version.json");
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(`[generate-version] version.json updated -> ${version}`);
