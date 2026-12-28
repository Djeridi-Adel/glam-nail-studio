-- Galerie gérée depuis l'espace pro. Table vide : le site affiche la liste de public/content.js.
CREATE TABLE gallery (id INTEGER PRIMARY KEY CHECK (id = 1), items TEXT NOT NULL, version INTEGER NOT NULL);
