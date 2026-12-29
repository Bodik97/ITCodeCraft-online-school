-- Відгуки клієнтів із форми /reviews/. Тут є персональні дані: ім'я й телефон.
-- Телефон потрібен лише менеджеру, щоб перевірити клієнта; на сайт він не віддається.
CREATE TABLE IF NOT EXISTS reviews (
	id INTEGER PRIMARY KEY,
	created_at INTEGER NOT NULL, -- мс; тоді ж дано згоду на публікацію (без неї відгук не приймається)
	name TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT '', -- підпис, напр. «мама Артема, 9 років»
	phone TEXT NOT NULL,
	course TEXT NOT NULL,
	rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
	text TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'published', 'rejected')),
	pages TEXT NOT NULL DEFAULT '', -- де показувати: «,home,roblox,»
	reviewed_at INTEGER,
	reviewed_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS reviews_status ON reviews (status, created_at);
