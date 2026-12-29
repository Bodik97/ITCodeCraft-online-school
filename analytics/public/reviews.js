"use strict";
/* Перевірка відгуків. Увесь вміст відгуків вставляється як текст, без HTML. */
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
	const n = document.createElement(tag);
	for (const [k, v] of Object.entries(props)) {
		if (k === "class") {
			n.className = v;
		} else if (k === "text") {
			n.textContent = v;
		} else {
			n.setAttribute(k, v);
		}
	}
	n.append(...kids.filter((c) => c !== null));
	return n;
};

const PAGES = {
	home: "Головна",
	roblox: "Roblox",
	minecraft: "Minecraft",
	scratch: "Scratch",
	fullstack: "Full-Stack",
};
const COURSE_PAGE = {
	Roblox: "roblox",
	Minecraft: "minecraft",
	Scratch: "scratch",
	"Full-Stack": "fullstack",
};
const STATUSES = {
	new: {
		tab: "Нові",
		hint: "Зателефонуйте за номером і переконайтеся, що відгук залишив наш клієнт. На сайті ці відгуки ще не видно.",
		empty: "Нових відгуків немає",
	},
	published: {
		tab: "На сайті",
		hint: "Ці відгуки бачать відвідувачі. Зміни з'являються на сайті протягом 5 хвилин.",
		empty: "Опублікованих відгуків ще немає",
	},
	rejected: {
		tab: "Відхилені",
		hint: "Видаляються назавжди через 90 днів після відхилення.",
		empty: "Відхилених відгуків немає",
	},
};

let status = "new";
let ctrl;

const date = (ms) =>
	new Date(ms).toLocaleString("uk-UA", {
		day: "numeric",
		month: "long",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});

function say(text, isError = false) {
	$("#message").replaceChildren(
		...(text ? [el("div", { class: isError ? "banner warn" : "banner", text })] : []),
	);
}

async function api(path, options = {}) {
	let res;
	try {
		res = await fetch(path, { credentials: "same-origin", ...options });
	} catch (error) {
		if (error.name === "AbortError") {
			throw error;
		}
		throw new Error("Немає зв'язку. Перевірте інтернет і спробуйте ще раз.", { cause: error });
	}
	if (res.ok && !res.redirected) {
		return res.json();
	}
	throw new Error(
		{
			401: "Сесія завершилась. Оновіть сторінку, щоб увійти знову.",
			404: "Цей відгук уже видалено. Оновіть сторінку.",
			503: "Захист входу (Cloudflare Access) не налаштований, тому дані закриті.",
		}[res.status] || "Не вдалося виконати дію. Спробуйте ще раз за хвилину.",
	);
}

function drawTabs(counts = {}) {
	$("#statuses").replaceChildren(
		...Object.entries(STATUSES).map(([key, s]) => {
			const count = counts[key] === undefined ? "" : ` (${counts[key]})`;
			const b = el("button", {
				type: "button",
				"data-status": key,
				"aria-pressed": String(key === status),
				text: s.tab + count,
			});
			b.addEventListener("click", () => {
				status = key;
				say("");
				void load();
				$(`[data-status="${key}"]`).focus();
			});
			return b;
		}),
	);
	const badge = $("#new-reviews");
	badge.hidden = !counts.new;
	badge.textContent = counts.new ?? "";
	badge.setAttribute("aria-label", `нових: ${counts.new ?? 0}`);
}

function card(r) {
	const error = el("p", { class: "error", role: "alert" });
	const buttons = [];
	const act = async (request, done) => {
		error.textContent = "";
		buttons.forEach((b) => (b.disabled = true));
		try {
			await api(`/api/reviews/${r.id}`, request);
			await load();
			say(done);
			// Картка зникла зі списку — повертаємо фокус клавіатури на вкладку
			$(`[data-status="${status}"]`).focus();
		} catch (error_) {
			error.textContent = error_.message;
		} finally {
			buttons.forEach((b) => (b.disabled = false));
		}
	};
	const decide = (body, done) => act({ method: "POST", body: JSON.stringify(body) }, done);
	const button = (text, kind, onClick) => {
		const b = el("button", { type: "button", class: `btn ${kind}`, text });
		b.addEventListener("click", () => onClick(b));
		buttons.push(b);
		return b;
	};

	// Нові: одразу пропонуємо головну й сторінку курсу
	const suggested = r.status === "published" ? r.pages : ["home", COURSE_PAGE[r.course]];
	const boxes = Object.entries(PAGES).map(([key, name]) => {
		const input = el("input", { type: "checkbox", value: key });
		input.checked = suggested.includes(key);
		return { input, label: el("label", {}, input, name) };
	});
	const publish = () => {
		const pages = boxes.filter((b) => b.input.checked).map((b) => b.input.value);
		if (!pages.length) {
			error.textContent = "Оберіть хоча б одну сторінку, де показати відгук.";
			boxes[0].input.focus();
			return;
		}
		void decide(
			{ status: "published", pages },
			`Відгук (${r.name}) буде на сайті за кілька хвилин.`,
		);
	};
	// Видалення незворотне: перше натискання лише просить підтвердити
	const remove = (b) => {
		if (b.dataset.sure) {
			void act({ method: "DELETE" }, "Відгук видалено назавжди.");
			return;
		}
		b.dataset.sure = "1";
		b.textContent = "Точно видалити назавжди?";
		b.addEventListener(
			"blur",
			() => {
				delete b.dataset.sure;
				b.textContent = "Видалити";
			},
			{ once: true },
		);
	};

	const actions = {
		new: () => [
			button("Опублікувати", "primary", publish),
			button("Відхилити", "", () => decide({ status: "rejected" }, "Відгук відхилено.")),
		],
		published: () => [
			button("Зберегти сторінки", "primary", publish),
			button("Зняти з сайту", "", () =>
				decide({ status: "new" }, "Відгук знято з сайту, він знову серед нових."),
			),
			button("Видалити", "danger", remove),
		],
		rejected: () => [
			button("Повернути до нових", "", () =>
				decide({ status: "new" }, "Відгук знову серед нових."),
			),
			button("Видалити", "danger", remove),
		],
	}[r.status]();

	return el(
		"article",
		{ class: "card review" },
		el(
			"div",
			{ class: "review-top" },
			el(
				"div",
				{},
				el("h2", { text: r.name }),
				el("p", { class: "muted", text: [r.role, r.course].filter(Boolean).join(" · ") }),
			),
			el(
				"div",
				{},
				el("div", {
					class: "stars",
					role: "img",
					"aria-label": `Оцінка ${r.rating} з 5`,
					text: "★".repeat(r.rating) + "☆".repeat(5 - r.rating),
				}),
				el("p", { class: "muted", text: date(r.created_at) }),
			),
		),
		el("p", { class: "text", text: r.text }),
		el(
			"div",
			{ class: "check" },
			el("span", { class: "muted", text: "Телефон для перевірки (на сайті не видно):" }),
			el("a", { href: `tel:${r.phone}`, text: r.phone }),
		),
		r.status === "rejected"
			? null
			: el(
					"fieldset",
					{ class: "where" },
					el("legend", { text: "Де показати" }),
					...boxes.map((b) => b.label),
				),
		error,
		el("div", { class: "actions" }, ...actions),
		r.reviewed_at
			? el("p", {
					class: "muted",
					text: `Останнє рішення: ${date(r.reviewed_at)}, ${r.reviewed_by || "невідомо"}`,
				})
			: null,
	);
}

async function load() {
	ctrl?.abort();
	ctrl = new AbortController();
	document.querySelectorAll("#statuses button").forEach((b) => {
		b.setAttribute("aria-pressed", String(b.dataset.status === status));
	});
	$("#hint").textContent = STATUSES[status].hint;
	try {
		const { items, counts } = await api(`/api/reviews?status=${status}`, { signal: ctrl.signal });
		const focused = document.activeElement?.dataset?.status;
		drawTabs(counts);
		if (focused) {
			$(`[data-status="${focused}"]`).focus();
		}
		$("#list").replaceChildren(
			...(items.length
				? items.map(card)
				: [el("p", { class: "empty", text: STATUSES[status].empty })]),
		);
	} catch (error) {
		if (error.name === "AbortError") {
			return;
		}
		$("#list").replaceChildren();
		say(error.message, true);
	}
}

drawTabs();
void load();
