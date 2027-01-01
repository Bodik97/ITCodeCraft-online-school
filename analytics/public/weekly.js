/* «Підсумок тижня» на сторінці аналітики. Текст від Claude вставляється лише як текст, без HTML. */
import { $, el } from "/common.js";

const ERRORS = {
	unauthorized: "Сесія завершилась. Оновіть сторінку, щоб увійти знову.",
	access_not_configured: "Захист входу (Cloudflare Access) не налаштований, тому дані закриті.",
	ai_not_configured: "Ключ Claude не додано. Додайте секрет ANTHROPIC_API_KEY у Cloudflare.",
	ai_key: "Claude не прийняв ключ. Перевірте ANTHROPIC_API_KEY.",
	ai_busy: "Забагато запитів до Claude. Спробуйте за кілька хвилин.",
	ai_failed:
		"Claude не зміг скласти підсумок. Спробуйте ще раз; якщо не допоможе, перевірте баланс у Claude Console.",
	no_data: "За останні 7 днів немає ні візитів, ні заявок, тому підсумовувати ще нічого.",
};
const TONES = { good: "Краще", bad: "Гірше", neutral: "До уваги" };

const day = (iso) =>
	new Date(`${iso}T00:00:00Z`).toLocaleDateString("uk-UA", {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
	});

const out = $("#weekly-out");
const button = $("#weekly-run");

function draw(d) {
	const notes = [
		d.demo ? "Демо-дані: цифри вигадані." : "",
		d.complete ? "" : "Попередній тиждень зібрано не повністю, тому порівняння ще неточне.",
	].filter(Boolean);
	out.replaceChildren(
		...notes.map((text) => el("p", { class: "banner warn", text })),
		el("p", { class: "weekly-head", text: d.headline }),
		el("h3", { text: "Що змінилося" }),
		el(
			"ul",
			{},
			...d.changes.map((c) =>
				el("li", {}, el("b", { class: `tone ${c.tone}`, text: TONES[c.tone] }), ` ${c.text}`),
			),
		),
		el("h3", { text: "Що перевірити" }),
		el(
			"ol",
			{},
			...d.checks.map((c) =>
				el("li", {}, el("b", { text: c.action }), el("span", { class: "muted", text: c.reason })),
			),
		),
		el("p", {
			class: "muted",
			text: `${day(d.from)} – ${day(d.to)} проти попередніх 7 днів. Написав Claude: причини — це припущення, звіряйте з цифрами нижче.`,
		}),
	);
}

async function run() {
	button.disabled = true;
	out.replaceChildren(
		el("p", { class: "muted", text: "Claude читає цифри. Зазвичай це до хвилини…" }),
	);
	try {
		const res = await fetch("/api/weekly", { method: "POST", credentials: "same-origin" });
		const data = await res.json().catch(() => ({}));
		if (res.ok && data.headline) {
			draw(data);
			button.textContent = "Скласти ще раз";
		} else {
			const text =
				ERRORS[data.error] || "Не вдалося скласти підсумок. Оновіть сторінку й спробуйте ще раз.";
			out.replaceChildren(el("p", { class: "error", text }));
		}
	} catch {
		out.replaceChildren(
			el("p", { class: "error", text: "Немає зв'язку. Перевірте інтернет і спробуйте ще раз." }),
		);
	} finally {
		button.disabled = false;
	}
}

button.addEventListener("click", run);
