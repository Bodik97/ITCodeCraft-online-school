#!/usr/bin/env node
// Статичний аудит безпеки ITCodeCraft (без мережі, крім npm audit через реєстр).
// node .claude/skills/security-audit/scripts/security-check.mjs [--dist dist] [--out <тека>] [--no-audit]
// Перевіряє: секрети в git і в зібраному бандлі, небезпечні вставки HTML, target=_blank без rel,
// http://-ресурси, сторонні скрипти/домени, CSP/referrer meta, файли, що не мають потрапити в dist,
// і вразливості залежностей (npm audit --omit=dev).
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative, extname } from "node:path";
import { execSync } from "node:child_process";

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true; };
const DIST = opt("dist", "dist");
const OUT = opt("out", null);
const findings = [];
const add = (level, area, msg, where) => findings.push({ level, area, msg, where });

// Значення секретів ніколи не друкуємо повністю
const mask = (s) => (s.length <= 10 ? "***" : `${s.slice(0, 4)}…${s.slice(-3)} (${s.length} симв.)`);

function walk(dir, exts, skip = ["node_modules", ".git", "dist", ".astro"]) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    const st = statSync(p);
    if (st.isDirectory()) return skip.includes(f) ? [] : walk(p, exts, skip);
    return !exts || exts.includes(extname(f)) ? [p] : [];
  });
}

const SECRET_PATTERNS = [
  ["Telegram bot token", /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}\b/g],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ["AWS key", /\bAKIA[0-9A-Z]{16}\b/g],
  ["Generic secret assignment", /\b(?:secret|password|passwd|api[_-]?key|token)\s*[:=]\s*["'][^"'\s]{12,}["']/gi],
];

function scanSecrets(files, area) {
  for (const f of files) {
    let txt;
    try { txt = readFileSync(f, "utf8"); } catch { continue; }
    if (txt.length > 5_000_000) continue;
    for (const [name, re] of SECRET_PATTERNS) {
      for (const m of txt.matchAll(re)) {
        if (/example|placeholder|xxxx|your[_-]/i.test(m[0])) continue;
        add("P1", area, `${name}: ${mask(m[0])}`, relative(process.cwd(), f));
      }
    }
  }
}

// 1. git: що відстежується
let tracked = [];
try { tracked = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean); } catch {}
tracked.filter((f) => /(^|\/)\.env($|\.(?!example))|\.pem$|\.key$|credentials.*\.json$|settings\.local\.json$/.test(f))
  .forEach((f) => add("P1", "git", "у репозиторії файл із секретами", f));
scanSecrets(tracked.filter((f) => !/\.(png|jpe?g|webp|gif|ico|mp4|woff2?|lock)$|package-lock\.json$/.test(f) && existsSync(f)), "git");

// 2. Зібраний сайт
if (!existsSync(DIST)) add("P2", "dist", `немає ${DIST}/ — запусти npm run build (з тими ж env, що в CI), щоб перевірити бандл`);
else {
  const distFiles = walk(DIST, [".html", ".js", ".mjs", ".css", ".json", ".txt", ".xml", ".map"], []);
  scanSecrets(distFiles, "bundle");
  const js = distFiles.filter((f) => /\.m?js$/.test(f)).map((f) => [f, readFileSync(f, "utf8")]);
  for (const [f, t] of js) {
    if (/api\.telegram\.org\/bot/.test(t)) add("P1", "bundle", "клієнтський код звертається до Telegram Bot API напряму — токен бота публічний", relative(process.cwd(), f));
  }
  distFiles.filter((f) => f.endsWith(".map")).forEach((f) => add("P3", "bundle", "source map у проді", relative(process.cwd(), f)));
  walk(DIST, null, []).filter((f) => /\.(bak|orig|env|log|DS_Store)$|\/\.env/.test(f)).forEach((f) => add("P2", "dist", "службовий файл у публічній збірці", relative(process.cwd(), f)));

  const thirdParty = new Set();
  const noCsp = [], noRef = [];
  for (const f of distFiles.filter((x) => x.endsWith(".html") && !/google[0-9a-f]+\.html$/.test(x))) {
    const html = readFileSync(f, "utf8");
    const rel = relative(process.cwd(), f);
    if (!/http-equiv=["']Content-Security-Policy/i.test(html)) noCsp.push(rel);
    if (!/name=["']referrer["']/i.test(html)) noRef.push(rel);
    for (const m of html.matchAll(/<a\b[^>]*target=["']_blank["'][^>]*>/gi)) if (!/rel=["'][^"']*noopener/i.test(m[0])) add("P2", "links", "target=_blank без rel=noopener", `${rel}: ${m[0].slice(0, 120)}`);
    for (const m of html.matchAll(/\b(?:src|href|action)=["'](http:\/\/[^"']+)/gi)) if (!/w3\.org/.test(m[1])) add("P2", "mixed", `ресурс по http://: ${m[1]}`, rel);
    for (const m of html.matchAll(/<(?:script|iframe|link)\b[^>]*(?:src|href)=["'](https:\/\/[^/"']+)/gi)) thirdParty.add(m[1]);
    for (const m of html.matchAll(/<script\b[^>]*src=["']https:\/\/[^"']+["'][^>]*>/gi)) if (!/integrity=/.test(m[0]) && !/googletagmanager|google\.com|gstatic/.test(m[0])) add("P3", "sri", "сторонній скрипт без integrity", `${rel}: ${m[0].slice(0, 120)}`);
    for (const m of html.matchAll(/<form\b[^>]*action=["']([^"']+)/gi)) if (/^http:/.test(m[1])) add("P1", "forms", `форма відправляє по http: ${m[1]}`, rel);
  }
  if (noCsp.length) add("P2", "headers", "немає CSP (GitHub Pages не дає заголовків — лише <meta http-equiv>)", noCsp);
  if (noRef.length) add("P3", "headers", "немає <meta name=referrer> (рекомендовано strict-origin-when-cross-origin)", noRef);
  for (const [, t] of js) for (const m of t.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) thirdParty.add("https://" + m[1].toLowerCase());
  findings.push({ level: "info", area: "third-party", msg: "зовнішні домени (звір із CSP і політикою конфіденційності)", where: [...thirdParty].filter((d) => !/w3\.org|schema\.org|itcodecraft\.tech|reactjs\.org|react\.dev|github\.com\/(facebook|zloirock)/.test(d)).sort() });
}

// 3. Вихідний код: небезпечні вставки
const src = walk("src", [".astro", ".ts", ".tsx", ".js", ".mjs"]);
for (const f of src) {
  const lines = readFileSync(f, "utf8").split("\n");
  const rel = relative(process.cwd(), f);
  lines.forEach((l, i) => {
    const at = `${rel}:${i + 1}`;
    if (/dangerouslySetInnerHTML/.test(l)) add("P2", "xss", "dangerouslySetInnerHTML — джерело має бути лише статичний JSON із репозиторію", at);
    if (/set:html=\{/.test(l) && !/ld\+json|JSON\.stringify|jsonLd|JsonLd/.test(l)) add("P3", "xss", "set:html з не-JSON значенням — переконайся, що контент статичний", at);
    if (/\.innerHTML\s*=(?!\s*["'`]{2})/.test(l)) add("P3", "xss", "innerHTML з динамічним значенням — краще textContent/DOM API", at);
    if (/\beval\(|new Function\(/.test(l)) add("P1", "xss", "eval / new Function", at);
    if (/document\.write\(/.test(l)) add("P2", "xss", "document.write", at);
    if (/location(?:\.href)?\s*=\s*[^=]*(?:search|hash|params|get\()/i.test(l)) add("P2", "redirect", "редірект зі значення URL (open redirect?)", at);
    if (/console\.(log|info|debug)\([^)]*(phone|email|name|lead|payload|fields)/i.test(l)) add("P3", "privacy", "логування даних ліда в консоль", at);
    if (/import\.meta\.env\.PUBLIC_[A-Z_]*(TOKEN|SECRET|KEY|PASSWORD)/.test(l)) add("P1", "secrets", "секрет у PUBLIC_* змінній — потрапляє в клієнтський бандл", at);
  });
}

// 4. Захист форм від спаму
const forms = src.filter((f) => /\/form\/[^/]*Form\.tsx$/.test(f));
for (const f of forms) {
  const t = readFileSync(f, "utf8");
  if (!/honeypot/i.test(t)) add("P2", "spam", "форма без honeypot", relative(process.cwd(), f));
  if (!/isSubmitting|disabled=\{/.test(t)) add("P3", "spam", "кнопка не блокується під час відправки (дублі заявок)", relative(process.cwd(), f));
}

// 5. Залежності
if (!argv.includes("--no-audit")) {
  try {
    let raw;
    try { raw = execSync("npm audit --omit=dev --json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
    catch (e) { raw = e.stdout; }
    const v = JSON.parse(raw).vulnerabilities || {};
    const direct = Object.entries(v).filter(([, x]) => x.isDirect && ["critical", "high"].includes(x.severity));
    const counts = Object.values(v).reduce((a, x) => ((a[x.severity] = (a[x.severity] || 0) + 1), a), {});
    if (counts.critical || counts.high) add("P2", "deps", `npm audit (prod): ${JSON.stringify(counts)}; прямі critical/high: ${direct.map(([k, x]) => `${k}(${x.severity}${x.fixAvailable ? ", fix" : ""})`).join(", ")}`);
    else add("info", "deps", `npm audit (prod): ${JSON.stringify(counts)}`);
  } catch (e) {
    add("P3", "deps", `npm audit не виконано: ${String(e.message).slice(0, 120)}`);
  }
}

// 6. Невикористані залежності, що розширюють поверхню атаки
try {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const all = Object.keys({ ...pkg.dependencies });
  const code = [...src, ...walk("src", [".css"])].map((f) => readFileSync(f, "utf8")).join("\n") + readFileSync("astro.config.mjs", "utf8");
  const unused = all.filter((d) => !code.includes(`"${d}`) && !code.includes(`'${d}`));
  if (unused.length) add("P3", "deps", `схоже, не використовуються (перевір і видали): ${unused.join(", ")}`);
} catch {}

// Вивід
const order = { P1: 0, P2: 1, P3: 2, info: 3 };
findings.sort((a, b) => order[a.level] - order[b.level]);
for (const f of findings) {
  const where = Array.isArray(f.where) ? `\n      ${f.where.join("\n      ")}` : f.where ? ` — ${f.where}` : "";
  console.log(`${f.level === "P1" ? "✗" : f.level === "info" ? "ℹ" : "•"} [${f.level}] ${f.area}: ${f.msg}${where}`);
}
const c = (l) => findings.filter((f) => f.level === l).length;
console.log(`\nПідсумок: P1=${c("P1")} P2=${c("P2")} P3=${c("P3")}`);
if (OUT && OUT !== true) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "security.json"), JSON.stringify(findings, null, 2));
  console.log(`Звіт: ${join(OUT, "security.json")}`);
}
process.exit(c("P1") ? 1 : 0);
