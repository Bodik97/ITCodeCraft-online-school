/* Спільне для сторінок адмінки. Дані вставляються лише як текст, без HTML. */
export const $ = (s) => document.querySelector(s);
export const el = (tag, props = {}, ...kids) => {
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

export const date = (ms) =>
	new Date(ms).toLocaleString("uk-UA", {
		day: "numeric",
		month: "long",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});

export function say(text, isError = false) {
	$("#message").replaceChildren(
		...(text ? [el("div", { class: isError ? "banner warn" : "banner", text })] : []),
	);
}

export async function api(path, options = {}) {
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
			404: "Цей запис уже видалено. Оновіть сторінку.",
			503: "Захист входу (Cloudflare Access) не налаштований, тому дані закриті.",
		}[res.status] || "Не вдалося виконати дію. Спробуйте ще раз за хвилину.",
	);
}

/** Числа в меню: нові відгуки й необроблені збої форм. Якщо не вдалося дізнатися — без чисел. */
export async function drawBadges() {
	const counts = await api("/api/counts").catch(() => null);
	for (const [id, n] of [
		["#new-reviews", counts?.reviews],
		["#new-forms", counts?.forms],
	]) {
		const badge = $(id);
		badge.hidden = !n;
		badge.textContent = n ?? "";
		badge.setAttribute("aria-label", `нових: ${n ?? 0}`);
	}
}
