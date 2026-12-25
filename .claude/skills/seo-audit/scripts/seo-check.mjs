#!/usr/bin/env node
// Статична SEO-перевірка зібраного сайту (dist/) без браузера.
// Використання: node .claude/skills/seo-audit/scripts/seo-check.mjs [--dist dist] [--out <тека>]
// Перевіряє кожну dist/**/index.html: title, description, canonical, robots, lang, H1, OG/Twitter,
// JSON-LD, alt у картинках, внутрішні посилання, а також sitemap і robots.txt.
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith("--")) acc.push([a.slice(2), arr[i + 1]?.startsWith("--") ? true : arr[i + 1] ?? true]);
    return acc;
  }, []),
);
const DIST = args.dist || "dist";
const SITE = "https://itcodecraft.tech";
if (!existsSync(DIST)) {
  console.error(`Немає ${DIST}/ — спершу npm run build`);
  process.exit(2);
}

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "_astro" ? [] : walk(p);
    return f === "index.html" ? [p] : [];
  });
}

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, "is"))?.[2];
const metaBy = (html, key, val) => {
  for (const t of html.match(/<meta\b[^>]*>/gi) || []) if (attr(t, key)?.toLowerCase() === val) return attr(t, "content");
  return undefined;
};
const text = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const decode = (s) => s?.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const pages = walk(DIST).map((file) => {
  const html = readFileSync(file, "utf8");
  const route = "/" + relative(DIST, file).replace(/index\.html$/, "");
  const issues = [];
  const add = (level, msg) => issues.push({ level, msg });

  const title = decode(text(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || ""));
  const desc = decode(metaBy(html, "name", "description") || "");
  const canonicalTag = (html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i) || [])[0];
  const canonical = canonicalTag && attr(canonicalTag, "href");
  const robots = metaBy(html, "name", "robots") || "";
  const lang = attr(html.match(/<html\b[^>]*>/i)?.[0] || "", "lang");
  const h1s = (html.match(/<h1\b[\s\S]*?<\/h1>/gi) || []).map(text);
  const headings = [...html.matchAll(/<h([1-6])\b/gi)].map((m) => +m[1]);
  const og = Object.fromEntries(["og:title", "og:description", "og:image", "og:url", "og:type", "og:locale"].map((k) => [k, metaBy(html, "property", k)]));
  const tw = metaBy(html, "name", "twitter:card");
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter((t) => attr(t, "alt") === undefined).map((t) => attr(t, "src"));
  const noSize = imgs.filter((t) => !attr(t, "width") || !attr(t, "height")).length;
  const jsonLd = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => {
    try {
      const j = JSON.parse(m[1]);
      return { ok: true, type: [].concat(j).map((x) => x["@type"]).join(",") };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
  const links = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => m[0]);
  const internal = links.map((t) => attr(t, "href")).filter((h) => h && h.startsWith("/") && !h.startsWith("//"));
  const blankNoRel = links.filter((t) => attr(t, "target") === "_blank" && !/noopener|noreferrer/.test(attr(t, "rel") || "")).length;
  const emptyLinks = links.filter((t) => attr(t, "href") === "#" ).length;

  if (!title) add("P1", "немає <title>");
  else if (title.length > 60) add("P2", `title ${title.length} симв. (> 60)`);
  else if (title.length < 30) add("P3", `title короткий (${title.length})`);
  if (!desc) add("P1", "немає meta description");
  else if (desc.length > 160) add("P2", `description ${desc.length} симв. (> 160)`);
  else if (desc.length < 110) add("P3", `description короткий (${desc.length})`);
  if (!canonical) add("P1", "немає canonical");
  else {
    if (!canonical.startsWith(SITE)) add("P1", `canonical не на ${SITE}: ${canonical}`);
    const expected = SITE + route;
    if (canonical !== expected) add("P2", `canonical ${canonical} ≠ очікуваного ${expected}`);
  }
  if (/noindex/i.test(robots)) add("P1", `robots: ${robots}`);
  if (lang !== "uk") add("P2", `html lang="${lang}"`);
  if (h1s.length !== 1) add("P1", `H1: ${h1s.length} шт.`);
  for (let i = 1; i < headings.length; i++) if (headings[i] - headings[i - 1] > 1) { add("P3", `пропуск рівня заголовків h${headings[i - 1]}→h${headings[i]}`); break; }
  for (const [k, v] of Object.entries(og)) if (!v) add(k === "og:image" || k === "og:title" ? "P2" : "P3", `немає ${k}`);
  if (og["og:url"] && canonical && og["og:url"] !== canonical) add("P3", "og:url ≠ canonical");
  if (!tw) add("P3", "немає twitter:card");
  if (!jsonLd.length) add("P2", "немає JSON-LD");
  jsonLd.filter((j) => !j.ok).forEach((j) => add("P1", `JSON-LD не парситься: ${j.error}`));
  if (noAlt.length) add("P2", `${noAlt.length} <img> без alt: ${noAlt.slice(0, 5).join(", ")}`);
  if (noSize) add("P3", `${noSize} <img> без width/height (ризик CLS)`);
  if (blankNoRel) add("P3", `${blankNoRel} target=_blank без rel=noopener`);
  if (emptyLinks) add("P3", `${emptyLinks} посилань href="#"`);

  return { route, title, titleLen: title.length, desc, descLen: desc.length, canonical, h1: h1s, jsonLd, internal: [...new Set(internal)], issues };
});

// Внутрішні посилання ведуть на існуючі сторінки/файли
const routes = new Set(pages.map((p) => p.route));
for (const p of pages) {
  for (const href of p.internal) {
    const path = href.split(/[?#]/)[0];
    if (!path) continue;
    const norm = path.endsWith("/") ? path : path + "/";
    if (!routes.has(norm) && !existsSync(join(DIST, path))) p.issues.push({ level: "P1", msg: `бите внутрішнє посилання ${href}` });
  }
}

// Дублі title/description
const dup = (key) => {
  const m = {};
  pages.forEach((p) => p[key] && (m[p[key]] ||= []).push(p.route));
  return Object.values(m).filter((r) => r.length > 1);
};
const global = [];
dup("title").forEach((r) => global.push({ level: "P2", msg: `однаковий title: ${r.join(", ")}` }));
dup("desc").forEach((r) => global.push({ level: "P2", msg: `однаковий description: ${r.join(", ")}` }));

// sitemap + robots
const robotsTxt = existsSync(join(DIST, "robots.txt")) ? readFileSync(join(DIST, "robots.txt"), "utf8") : "";
if (!robotsTxt) global.push({ level: "P1", msg: "немає robots.txt" });
else {
  if (/Disallow:\s*\/\s*$/m.test(robotsTxt)) global.push({ level: "P1", msg: "robots.txt забороняє весь сайт" });
  if (!/Sitemap:/i.test(robotsTxt)) global.push({ level: "P2", msg: "robots.txt без Sitemap:" });
}
const smFiles = readdirSync(DIST).filter((f) => /^sitemap-\d+\.xml$/.test(f));
const smUrls = smFiles.flatMap((f) => [...readFileSync(join(DIST, f), "utf8").matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]));
if (!smFiles.length) global.push({ level: "P1", msg: "немає sitemap" });
for (const p of pages) if (!smUrls.includes(SITE + p.route)) global.push({ level: "P2", msg: `${p.route} відсутня в sitemap` });
for (const u of smUrls) if (!routes.has(u.replace(SITE, ""))) global.push({ level: "P2", msg: `sitemap містить неіснуючу ${u}` });

// Вивід
const order = { P1: 0, P2: 1, P3: 2 };
let fails = 0;
for (const p of pages) {
  console.log(`\n${p.route}  title(${p.titleLen}) desc(${p.descLen})  H1: ${p.h1.join(" | ") || "—"}  LD: ${p.jsonLd.map((j) => j.type || "ERR").join(",") || "—"}`);
  if (!p.issues.length) console.log("  ✓ без зауважень");
  for (const i of p.issues.sort((a, b) => order[a.level] - order[b.level])) {
    if (i.level === "P1") fails++;
    console.log(`  ${i.level === "P1" ? "✗" : "•"} [${i.level}] ${i.msg}`);
  }
}
console.log(`\nСайт: ${smUrls.length} URL у sitemap`);
for (const i of global.sort((a, b) => order[a.level] - order[b.level])) {
  if (i.level === "P1") fails++;
  console.log(`  ${i.level === "P1" ? "✗" : "•"} [${i.level}] ${i.msg}`);
}
if (args.out && args.out !== true) {
  mkdirSync(args.out, { recursive: true });
  writeFileSync(join(args.out, "seo.json"), JSON.stringify({ pages, global, sitemap: smUrls }, null, 2));
  console.log(`\nЗвіт: ${join(args.out, "seo.json")}`);
}
process.exit(fails ? 1 : 0);
