CREATE TABLE services (id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL, name TEXT NOT NULL, minutes INTEGER NOT NULL, price_cents INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE hours (id INTEGER PRIMARY KEY, weekday INTEGER NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL);
CREATE TABLE blocks (id INTEGER PRIMARY KEY, date TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL, reason TEXT NOT NULL DEFAULT '');
CREATE TABLE bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, date TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL, label TEXT NOT NULL, price_cents INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, created_at TEXT NOT NULL, mail TEXT NOT NULL DEFAULT 'off');
CREATE INDEX bookings_date ON bookings (date, status);
CREATE INDEX bookings_email ON bookings (email, date);
CREATE INDEX blocks_date ON blocks (date);
CREATE TABLE login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL);
-- Prestations relevées sur la page actuelle du salon.
INSERT INTO services (category, name, minutes, price_cents, position) VALUES
 ('Mains','Pose complète gel ou couleur',120,4000,0),
 ('Mains','Pose capsule gel (French)',120,4500,1),
 ('Mains','Remplissage capsule (3 semaines)',90,4000,2),
 ('Mains','Gel sur ongle naturel',90,3500,3),
 ('Mains','Remplissage gel sur ongle naturel',90,3500,4),
 ('Mains','Semi-permanent renforcé',60,3000,5),
 ('Mains','Remplissage capsule french (3 semaines)',90,4500,6),
 ('Pieds','Gel pieds French avec rallongement',90,4000,7),
 ('Pieds','Gel pieds avec rallongement',40,3500,8),
 ('Pieds','Semi-permanent pieds',40,3000,9);
-- Du mardi au samedi, 10 h à 18 h sans pause. 18 h = fin de la dernière prestation.
INSERT INTO hours (weekday, start_min, end_min) VALUES (2,600,1080),(3,600,1080),(4,600,1080),(5,600,1080),(6,600,1080);
