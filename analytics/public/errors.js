import { $, api, date, drawBadges, el, say } from "/common.js";

const FORMS = { lead: "Заявка на урок", review: "Відгук" };
const STATUSES = { new: "новий", published: "був на сайті", rejected: "відхилений" };

function formCard(r) {
	const error = el("p", { class: "error", role: "alert" });
	const done = Boolean(r.done_at);
	const button = el("button", {
		type: "button",
		class: done ? "btn" : "btn primary",
		text: done ? "Повернути в роботу" : "Опрацьовано",
	});
	button.addEventListener("click", async () => {
		button.disabled = true;
		error.textContent = "";
		try {
			await api(`/api/forms/${r.id}`, { method: "POST", body: JSON.stringify({ done: !done }) });
			await load();
			say(done ? "Запис знову чекає на опрацювання." : "Позначено як опрацьоване.");
			$("#forms-title").focus();
		} catch (error_) {
			error.textContent = error_.message;
			button.disabled = false;
		}
	});
	return el(
		"article",
		{ class: done ? "card review done" : "card review" },
		el(
			"div",
			{ class: "review-top" },
			el(
				"div",
				{},
				el("h3", { text: r.name || "Без імені" }),
				el("p", { class: "muted", text: [FORMS[r.form], r.course].filter(Boolean).join(" · ") }),
			),
			el("p", { class: "muted", text: `${date(r.created_at)}, ${r.path}` }),
		),
		el(
			"div",
			{ class: "check" },
			r.phone ? el("a", { href: `tel:${r.phone}`, text: r.phone }) : null,
			r.email ? el("a", { href: `mailto:${r.email}`, text: r.email }) : null,
		),
		r.details ? el("p", { class: "text", text: r.details }) : null,
		r.reason ? el("p", { class: "muted", text: `Причина: ${r.reason}` }) : null,
		error,
		el("div", { class: "actions" }, button),
		done
			? el("p", { class: "muted", text: `Опрацьовано: ${date(r.done_at)}, ${r.done_by}` })
			: null,
	);
}

function table(target, heads, rows, empty) {
	if (!rows.length) {
		$(target).replaceChildren(el("p", { class: "empty", text: empty }));
		return;
	}
	$(target).replaceChildren(
		el(
			"table",
			{ class: "log" },
			el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", { scope: "col", text: h })))),
			el("tbody", {}, ...rows.map((row) => el("tr", {}, ...row.map((text) => el("td", { text }))))),
		),
	);
}

async function load() {
	const { forms, errors, deletions } = await api("/api/logs");
	void drawBadges();
	$("#forms").replaceChildren(
		...(forms.length
			? forms.map(formCard)
			: [el("p", { class: "empty", text: "Усі форми надсилаються без збоїв" })]),
	);
	table(
		"#errors",
		["Помилка", "Сторінка", "Браузер", "Разів", "Востаннє"],
		errors.map((e) => [
			[e.message, e.source].filter(Boolean).join(" — "),
			e.path,
			e.browsers.replaceAll(/,(?! )/g, "; "),
			e.hits,
			date(e.last_at),
		]),
		"Помилок не зафіксовано",
	);
	table(
		"#deletions",
		["Відгук", "Залишено", "Стан", "Видалено", "Хто видалив"],
		deletions.map((d) => [
			`№${d.review_id}, ${d.course}, ${d.rating} з 5`,
			date(d.review_created_at),
			STATUSES[d.status],
			date(d.deleted_at),
			d.deleted_by || "невідомо",
		]),
		"Відгуків ще не видаляли",
	);
}

$("#forms-title").tabIndex = -1;
try {
	await load();
} catch (error) {
	say(error.message, true);
}
