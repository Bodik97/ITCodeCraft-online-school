-- Події сайту. Персональних даних тут немає: ні імен, ні телефонів, ні email, ні IP.
CREATE TABLE IF NOT EXISTS events (
	id INTEGER PRIMARY KEY,
	ts INTEGER NOT NULL, -- час на сервері, мс
	day TEXT NOT NULL, -- YYYY-MM-DD за Києвом
	sid TEXT NOT NULL, -- випадковий номер візиту, живе лише у вкладці
	name TEXT NOT NULL,
	path TEXT NOT NULL,
	section TEXT NOT NULL DEFAULT '',
	label TEXT NOT NULL DEFAULT '',
	source TEXT NOT NULL DEFAULT '',
	medium TEXT NOT NULL DEFAULT '',
	campaign TEXT NOT NULL DEFAULT '',
	landing TEXT NOT NULL DEFAULT '',
	device TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS events_day_name ON events (day, name);
