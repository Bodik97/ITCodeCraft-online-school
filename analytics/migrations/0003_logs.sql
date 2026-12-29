-- Заявки й відгуки, які не вдалося надіслати. Тут є персональні дані: контакти потрібні,
-- щоб менеджер зв'язався з людиною. Усі записи видаляються через 90 днів.
CREATE TABLE IF NOT EXISTS failed_forms (
	id INTEGER PRIMARY KEY,
	created_at INTEGER NOT NULL,
	form TEXT NOT NULL CHECK (form IN ('lead', 'review')),
	path TEXT NOT NULL,
	name TEXT NOT NULL,
	phone TEXT NOT NULL,
	email TEXT NOT NULL DEFAULT '',
	course TEXT NOT NULL DEFAULT '',
	details TEXT NOT NULL DEFAULT '', -- вік, пакет, запитання або текст відгуку
	reason TEXT NOT NULL DEFAULT '',
	done_at INTEGER,
	done_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS failed_forms_created ON failed_forms (created_at);

-- Помилки JavaScript на сторінках, без персональних даних. Однакові за день — один рядок.
CREATE TABLE IF NOT EXISTS js_errors (
	id INTEGER PRIMARY KEY,
	day TEXT NOT NULL,
	path TEXT NOT NULL,
	message TEXT NOT NULL,
	source TEXT NOT NULL DEFAULT '',
	browser TEXT NOT NULL DEFAULT '',
	hits INTEGER NOT NULL DEFAULT 1,
	last_at INTEGER NOT NULL,
	UNIQUE (day, path, message, source, browser)
);

-- Хто видалив відгук. Імені, телефону й тексту тут немає: видалене має бути справді видалене.
CREATE TABLE IF NOT EXISTS review_deletions (
	id INTEGER PRIMARY KEY,
	deleted_at INTEGER NOT NULL,
	deleted_by TEXT NOT NULL,
	review_id INTEGER NOT NULL,
	review_created_at INTEGER NOT NULL,
	course TEXT NOT NULL,
	rating INTEGER NOT NULL,
	status TEXT NOT NULL
);
