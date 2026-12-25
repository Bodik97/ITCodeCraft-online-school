#!/usr/bin/env node
// Перевірка доступності (WCAG 2.2 AA) сторінки в реальному браузері.
// node .claude/skills/accessibility-audit/scripts/a11y-check.mjs --url http://localhost:4321/ --out <тека> [--tabs 60]
// Що робить: структурні перевірки DOM (landmarks, мова, форми, ARIA, id, tabindex, медіа),
// прохід клавіатурою Tab з перевіркою видимого фокуса, модалка (фокус-пастка, Escape, повернення фокуса),
// reflow при 320px (еквівалент зуму 400%), prefers-reduced-motion, і axe-core — якщо пакет знайдено локально.
// Зовнішні POST блокуються — реальні заявки не відправляються.
import { mkdirSync, writeFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { launch, settle, parseArgs } from "../../_shared/browser.mjs";

const args = parseArgs(process.argv.slice(2));
const url = args.url || "http://localhost:4321/";
const out = args.out || join(process.cwd(), ".a11y");
const maxTabs = Number(args.tabs || 60);
mkdirSync(out, { recursive: true });

const issues = [];
const add = (level, area, msg, detail) => {
  issues.push({ level, area, msg, detail });
  console.log(`  ${level === "P1" ? "✗" : "•"} [${level}] ${area}: ${msg}${detail ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ""}`);
};

function findAxe() {
  const c = [join(process.cwd(), "node_modules", "axe-core", "axe.min.js")];
  const npx = join(homedir(), ".npm", "_npx");
  if (existsSync(npx)) for (const d of readdirSync(npx)) c.push(join(npx, d, "node_modules", "axe-core", "axe.min.js"));
  return c.find(existsSync);
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await ctx.newPage();
  const origin = new URL(url).origin;
  await page.route("**/*", (route) => {
    const r = route.request();
    if (r.method() !== "GET" && !r.url().startsWith(origin)) return route.fulfill({ status: 200, body: "{}" });
    return route.continue();
  });
  await page.goto(url, { waitUntil: "networkidle" }).catch(() => page.goto(url));
  await settle(page);
  return { ctx, page };
}

// ── 1. Структура DOM ─────────────────────────────────────────────
function domChecks() {
  const r = {};
  const vis = (el) => {
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return s.display !== "none" && s.visibility !== "hidden" && (b.width > 0 || b.height > 0);
  };
  const desc = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
  r.lang = document.documentElement.lang;
  r.title = document.title;
  r.main = document.querySelectorAll("main, [role=main]").length;
  r.header = document.querySelectorAll("header, [role=banner]").length;
  r.footer = document.querySelectorAll("footer, [role=contentinfo]").length;
  r.nav = [...document.querySelectorAll("nav, [role=navigation]")].map((n) => n.getAttribute("aria-label") || n.getAttribute("aria-labelledby") || "");
  r.skipLink = [...document.querySelectorAll("a[href^='#']")].slice(0, 3).some((a) => /перейти|контент|skip/i.test(a.textContent));
  r.h1 = [...document.querySelectorAll("h1")].filter(vis).length;

  const ids = {};
  document.querySelectorAll("[id]").forEach((e) => (ids[e.id] = (ids[e.id] || 0) + 1));
  r.dupIds = Object.entries(ids).filter(([, n]) => n > 1).map(([id, n]) => `${id}×${n}`);

  r.brokenAria = [];
  document.querySelectorAll("[aria-labelledby],[aria-describedby],[aria-controls]").forEach((el) => {
    for (const a of ["aria-labelledby", "aria-describedby", "aria-controls"]) {
      const v = el.getAttribute(a);
      if (!v) continue;
      if (a === "aria-controls" && el.getAttribute("aria-expanded") === "false") continue; // попап рендериться при відкритті — допустимо
      v.split(/\s+/).forEach((id) => !document.getElementById(id) && r.brokenAria.push(`${desc(el)} ${a}="${id}"`));
    }
  });

  r.posTabindex = [...document.querySelectorAll("[tabindex]")].filter((e) => +e.getAttribute("tabindex") > 0).map(desc);
  r.ariaHiddenFocusable = [...document.querySelectorAll("[aria-hidden=true]")]
    .flatMap((h) => [...h.querySelectorAll("a[href],button,input,select,textarea,[tabindex]:not([tabindex='-1'])")])
    .filter((e) => vis(e) && !e.disabled && !e.closest("[inert]"))
    .map(desc);

  r.clickableNonInteractive = [...document.querySelectorAll("div[onclick],span[onclick],[data-modal-open]:not(button):not(a)")]
    .filter((e) => !e.getAttribute("role") || e.tabIndex < 0)
    .map(desc);

  // Поля форм без доступної назви
  r.unlabeled = [...document.querySelectorAll("input:not([type=hidden]),select,textarea")]
    // видимі поля або поля в (поки закритих) модалках; honeypot (aria-hidden / tabindex=-1) пропускаємо
    .filter((el) => el.tabIndex >= 0 && !el.closest("[aria-hidden=true]"))
    .filter((el) => el.offsetParent !== null || el.closest("dialog,[role=dialog],[data-modal]"))
    .filter((el) => {
      if (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title) return false;
      if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
      if (el.closest("label")) return false;
      return true;
    })
    .map((el) => `${desc(el)}${el.placeholder ? ` (лише placeholder «${el.placeholder}»)` : ""}`);
  r.requiredNoAria = [...document.querySelectorAll("input[required],select[required],textarea[required]")].length;
  r.autocompleteMissing = [...document.querySelectorAll("input[type=tel],input[type=email],input[name*=name i]")]
    .filter((e) => !e.getAttribute("autocomplete") && e.tabIndex >= 0)
    .map(desc);

  // Медіа
  r.videos = [...document.querySelectorAll("video")].map((v) => ({
    el: desc(v),
    autoplay: v.autoplay,
    muted: v.muted,
    controls: v.controls,
    decorative: v.getAttribute("aria-hidden") === "true",
  }));
  r.iframesNoTitle = [...document.querySelectorAll("iframe")].filter((f) => !f.title).map((f) => f.src.slice(0, 80));
  r.svgNoName = [...document.querySelectorAll("a svg, button svg")]
    .map((s) => s.closest("a,button"))
    .filter((b) => b && !b.textContent.trim() && !b.getAttribute("aria-label") && !b.getAttribute("aria-labelledby") && !b.title)
    .map(desc);

  // Мова фрагментів англійською в укр. тексті не перевіряємо автоматично — ручна перевірка.
  // Посилання з однаковим текстом, але різними адресами
  const links = {};
  document.querySelectorAll("a[href]").forEach((a) => {
    const t = (a.getAttribute("aria-label") || a.textContent).trim().toLowerCase();
    if (!t) return;
    (links[t] ||= new Set()).add(a.getAttribute("href"));
  });
  r.ambiguousLinks = Object.entries(links).filter(([t, s]) => s.size > 1 && /детальніше|більше|тут|читати/.test(t)).map(([t]) => t);
  r.newTabNoWarning = [...document.querySelectorAll("a[target=_blank]")]
    .filter((a) => !/нов(ій|у) вкладц|new tab/i.test((a.getAttribute("aria-label") || "") + a.textContent + (a.title || "")))
    .length;
  return r;
}

// ── 2. Клавіатура ────────────────────────────────────────────────
async function keyboardWalk(page) {
  await page.evaluate(() => (document.activeElement?.blur(), window.scrollTo(0, 0)));
  const stops = [];
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el.tagName === "IFRAME") return null; // фокус усередині iframe ззовні не стилізується
      const cs = getComputedStyle(el);
      const b = el.getBoundingClientRect();
      const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
      const ring = cs.boxShadow && cs.boxShadow !== "none";
      return {
        el: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}`,
        name: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "").trim().slice(0, 40),
        visibleFocus: outline || ring,
        offscreen: b.width === 0 || b.height === 0 || b.bottom < 0 || b.right < 0 || b.left > innerWidth,
        inHidden: !!el.closest("[aria-hidden=true],[inert]") || cs.visibility === "hidden",
        obscured: (() => {
          const x = b.left + b.width / 2, y = b.top + b.height / 2;
          if (y < 0 || y > innerHeight) return false;
          const top = document.elementFromPoint(x, y);
          return !!top && !el.contains(top) && !top.contains(el) && getComputedStyle(top).position === "fixed";
        })(),
      };
    });
    if (!s) continue;
    stops.push(s);
  }
  return stops;
}

// Діалог вважається відкритим, якщо він видимий: не в aria-hidden/inert, не display:none/visibility:hidden, сумарна opacity > 0.05
const OPEN_DIALOG_JS = `(() => {
  const isShown = (e) => {
    if (e.closest("[aria-hidden=true],[inert]")) return false;
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) return false;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05) return false;
    }
    return true;
  };
  return [...document.querySelectorAll("dialog[open],[role=dialog],[aria-modal=true]")].find(isShown) || null;
})()`;

// ── 3. Модалка ───────────────────────────────────────────────────
async function modalCheck(page) {
  const trigger = page.locator("[data-modal-open]:visible").first();
  if (!(await trigger.count())) return { skipped: true };
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  const state = await page.evaluate((js) => {
    const d = eval(js);
    if (!d) return { opened: false };
    return {
      opened: true,
      role: d.tagName === "DIALOG" || d.getAttribute("role") === "dialog",
      ariaModal: d.tagName === "DIALOG" || d.getAttribute("aria-modal") === "true",
      named: !!(d.getAttribute("aria-labelledby") || d.getAttribute("aria-label")),
      focusInside: d.contains(document.activeElement),
    };
  }, OPEN_DIALOG_JS);
  if (!state.opened) return state;
  let escaped = false;
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate((js) => {
      const d = eval(js);
      return !d || d.contains(document.activeElement);
    }, OPEN_DIALOG_JS);
    if (!inside) { escaped = true; break; }
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  const after = await page.evaluate((js) => ({
    closed: !eval(js),
    focusBack: !!document.activeElement?.matches("[data-modal-open]"),
  }), OPEN_DIALOG_JS);
  return { ...state, trapped: !escaped, ...after };
}

// ── Прогін ───────────────────────────────────────────────────────
const browser = await launch();
const report = { url, issues };
try {
  console.log(`\n▶ ${url}\n— Структура`);
  const { ctx, page } = await newPage(browser);
  const d = await page.evaluate(domChecks);
  report.dom = d;
  if (d.lang !== "uk") add("P1", "мова", `html lang="${d.lang}"`);
  if (!d.title) add("P1", "сторінка", "порожній <title>");
  if (d.main !== 1) add("P2", "landmarks", `<main>: ${d.main}`);
  if (!d.header) add("P3", "landmarks", "немає <header>");
  if (!d.footer) add("P3", "landmarks", "немає <footer>");
  if (d.nav.length > 1 && d.nav.some((n) => !n)) add("P3", "landmarks", "кілька <nav> без aria-label", d.nav);
  if (!d.skipLink) add("P2", "клавіатура", "немає skip-link «Перейти до головного контенту» (WCAG 2.4.1)");
  if (d.h1 !== 1) add("P2", "заголовки", `видимих H1: ${d.h1}`);
  if (d.dupIds.length) add("P2", "ARIA", "дубльовані id", d.dupIds);
  if (d.brokenAria.length) add("P1", "ARIA", "посилання на неіснуючі id", d.brokenAria);
  if (d.posTabindex.length) add("P2", "клавіатура", "tabindex > 0 ламає порядок фокуса", d.posTabindex);
  if (d.ariaHiddenFocusable.length) add("P1", "ARIA", "фокусовані елементи всередині aria-hidden", d.ariaHiddenFocusable);
  if (d.clickableNonInteractive.length) add("P1", "клавіатура", "клікабельні div/span без ролі/фокуса", d.clickableNonInteractive);
  if (d.unlabeled.length) add("P1", "форми", "поля без <label>/aria-label", d.unlabeled);
  if (d.autocompleteMissing.length) add("P3", "форми", "немає autocomplete (WCAG 1.3.5)", d.autocompleteMissing);
  d.videos.filter((v) => v.autoplay && !v.decorative && !v.controls).forEach((v) => add("P2", "медіа", "автовідео без controls і не позначене декоративним (WCAG 2.2.2)", v));
  if (d.iframesNoTitle.length) add("P2", "медіа", "iframe без title", d.iframesNoTitle);
  if (d.svgNoName.length) add("P1", "назви", "іконкові кнопки/посилання без назви", d.svgNoName);
  if (d.ambiguousLinks.length) add("P3", "посилання", "однаковий неінформативний текст веде на різні адреси", d.ambiguousLinks);
  if (d.newTabNoWarning) add("P3", "посилання", `${d.newTabNoWarning} посилань у нову вкладку без попередження`);

  const axePath = findAxe();
  if (axePath) {
    console.log("— axe-core");
    await page.addScriptTag({ content: readFileSync(axePath, "utf8") });
    const ax = await page.evaluate(async () => {
      // eslint-disable-next-line no-undef
      const r = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")) , count: v.nodes.length }));
    });
    report.axe = ax;
    ax.forEach((v) => add(v.impact === "critical" || v.impact === "serious" ? "P1" : "P2", `axe:${v.id}`, `${v.help} (${v.count})`, v.nodes));
  } else {
    report.axe = null;
    console.log("— axe-core не знайдено (npm i -D axe-core або npx -y axe-core) — пропущено");
  }

  console.log("— Клавіатура (Tab)");
  const stops = await keyboardWalk(page);
  report.tabStops = stops;
  const noFocus = stops.filter((s) => !s.visibleFocus && !s.offscreen);
  const hidden = stops.filter((s) => s.offscreen || s.inHidden);
  const obscured = stops.filter((s) => s.obscured);
  console.log(`  ${stops.length} зупинок фокуса`);
  if (!stops.length) add("P1", "клавіатура", "Tab не переміщує фокус");
  if (noFocus.length) add("P1", "фокус", `невидимий фокус (WCAG 2.4.7) на ${noFocus.length} елементах`, noFocus.slice(0, 8).map((s) => `${s.el} «${s.name}»`));
  if (hidden.length) add("P2", "фокус", `фокус потрапляє в приховані/закриті елементи: ${hidden.length}`, hidden.slice(0, 8).map((s) => `${s.el} «${s.name}»`));
  if (obscured.length) add("P2", "фокус", `фокусований елемент перекритий fixed-елементом (WCAG 2.4.11): ${obscured.length}`, obscured.slice(0, 5).map((s) => s.el));

  console.log("— Модалка");
  await page.evaluate(() => window.scrollTo(0, 0));
  const m = await modalCheck(page);
  report.modal = m;
  if (m.skipped) console.log("  немає [data-modal-open] — пропущено");
  else if (!m.opened) add("P1", "модалка", "не відкривається з клавіатури (Enter)");
  else {
    if (!m.role || !m.ariaModal) add("P2", "модалка", "немає role=dialog/aria-modal");
    if (!m.named) add("P2", "модалка", "діалог без aria-labelledby/aria-label");
    if (!m.focusInside) add("P1", "модалка", "фокус не переходить у модалку при відкритті");
    if (!m.trapped) add("P1", "модалка", "фокус тікає з модалки по Tab");
    if (!m.closed) add("P1", "модалка", "Escape не закриває");
    if (m.closed && !m.focusBack) add("P2", "модалка", "фокус не повертається на кнопку-тригер");
  }
  await ctx.close();

  console.log("— Reflow 320px (зум 400%)");
  {
    const { ctx, page } = await newPage(browser, { viewport: { width: 320, height: 640 } });
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    report.reflow320 = ov;
    if (ov > 1) add("P1", "reflow", `горизонтальна прокрутка ${ov}px при 320px (WCAG 1.4.10)`);
    // Text spacing (WCAG 1.4.12)
    const clipped = await page.evaluate(() => {
      const st = document.createElement("style");
      st.textContent = "*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}";
      document.head.appendChild(st);
      // обрізання міряємо по рядках тексту (Range), а не scrollHeight — той враховує декоративні transform-шари
      const textOverflow = (e) => {
        const box = e.getBoundingClientRect();
        const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          if (!n.textContent.trim()) continue;
          const r = document.createRange(); r.selectNodeContents(n);
          for (const rc of r.getClientRects()) if (rc.bottom > box.bottom + 2 || rc.right > box.right + 2 || rc.top < box.top - 2) return true;
        }
        return false;
      };
      return [...document.querySelectorAll("h1,h2,h3,p,a,button,label")]
        .filter((e) => e.getBoundingClientRect().width > 2)
        .filter((e) => { const s = getComputedStyle(e); return /hidden|clip/.test(s.overflow + s.overflowX + s.overflowY) && textOverflow(e); })
        .slice(0, 8).map((e) => e.tagName.toLowerCase() + ": " + e.textContent.trim().slice(0, 30));
    });
    if (clipped.length) add("P2", "text-spacing", "текст обрізається при збільшених інтервалах (WCAG 1.4.12)", clipped);
    await ctx.close();
  }

  console.log("— prefers-reduced-motion");
  {
    const { ctx, page } = await newPage(browser, { reducedMotion: "reduce" });
    const rm = await page.evaluate(async () => {
      const anim = document.getAnimations().filter((a) => a.playState === "running" && (a.effect?.getTiming().iterations === Infinity));
      // доводимо кожен reveal-блок до екрана і чекаємо — контент має стати видимим (з reduce — бажано одразу)
      const reveals = [...document.querySelectorAll("[class*=reveal]")];
      for (const e of reveals) { e.scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 120)); }
      await new Promise((r) => setTimeout(r, 900));
      const hiddenReveal = reveals.filter((e) => +getComputedStyle(e).opacity < 0.1).length;
      const autoplay = [...document.querySelectorAll("video[autoplay]")].filter((v) => !v.paused).length;
      return { infinite: anim.length, hiddenReveal, autoplay };
    });
    report.reducedMotion = rm;
    if (rm.infinite) add("P2", "рух", `${rm.infinite} нескінченних анімацій при reduce (WCAG 2.3.3)`);
    if (rm.hiddenReveal) add("P1", "рух", `${rm.hiddenReveal} reveal-блоків невидимі при reduce`);
    if (rm.autoplay) add("P3", "рух", `${rm.autoplay} відео грають при reduce`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

writeFileSync(join(out, "a11y.json"), JSON.stringify(report, null, 2));
const p1 = issues.filter((i) => i.level === "P1").length;
console.log(`\nПідсумок: P1=${p1} P2=${issues.filter((i) => i.level === "P2").length} P3=${issues.filter((i) => i.level === "P3").length} · звіт ${join(out, "a11y.json")}`);
process.exit(p1 ? 1 : 0);
