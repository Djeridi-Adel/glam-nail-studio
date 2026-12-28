export function d1Store(db) {
  const all = async (sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;
  const run = (sql, ...a) => db.prepare(sql).bind(...a).run();
  return {
    services: () => all('SELECT * FROM services ORDER BY position'),
    saveServices: list => db.batch([db.prepare('DELETE FROM services'), ...list.map(s => db.prepare(
      'INSERT INTO services (id, category, name, minutes, price_cents, active, position) VALUES (?,?,?,?,?,?,?)')
      .bind(s.id, s.category, s.name, s.minutes, s.price_cents, s.active, s.position))]),
    hours: () => all('SELECT weekday, start_min, end_min FROM hours ORDER BY weekday, start_min'),
    saveHours: list => db.batch([db.prepare('DELETE FROM hours'), ...list.map(h => db.prepare(
      'INSERT INTO hours (weekday, start_min, end_min) VALUES (?,?,?)').bind(h.weekday, h.start_min, h.end_min))]),
    between: async (a, b) => ({
      bookings: await all("SELECT * FROM bookings WHERE date BETWEEN ? AND ? AND status = 'confirmed' ORDER BY date, start_min", a, b),
      blocks: await all('SELECT * FROM blocks WHERE date BETWEEN ? AND ? ORDER BY date, start_min', a, b),
    }),
    // Une seule instruction : deux clientes ne peuvent pas obtenir le même créneau.
    book: async b => (await all(`INSERT INTO bookings (uid, token, date, start_min, end_min, label, price_cents, name, email, phone, note, status, created_at, mail)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,'confirmed',?12,'off'
      WHERE NOT EXISTS (SELECT 1 FROM bookings WHERE date = ?3 AND status = 'confirmed' AND start_min < ?5 AND end_min > ?4)
        AND NOT EXISTS (SELECT 1 FROM blocks WHERE date = ?3 AND start_min < ?5 AND end_min > ?4) RETURNING id`,
      b.uid, b.token, b.date, b.start_min, b.end_min, b.label, b.price_cents, b.name, b.email, b.phone, b.note, b.created_at))[0]?.id,
    byToken: async t => (await all('SELECT * FROM bookings WHERE token = ?', t))[0],
    byId: async i => (await all('SELECT * FROM bookings WHERE id = ?', i))[0],
    cancel: async i => (await run("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'", i)).meta.changes > 0,
    setMail: (i, m) => run('UPDATE bookings SET mail = ? WHERE id = ?', m, i),
    upcoming: async (e, d) => (await all("SELECT COUNT(*) n FROM bookings WHERE email = ? AND date >= ? AND status = 'confirmed'", e, d))[0].n,
    addBlocks: list => db.batch(list.map(b => db.prepare('INSERT INTO blocks (date, start_min, end_min, reason) VALUES (?,?,?,?)').bind(b.date, b.start_min, b.end_min, b.reason))),
    removeBlock: i => run('DELETE FROM blocks WHERE id = ?', i),
    gallery: async () => { const g = (await all('SELECT items, version FROM gallery WHERE id = 1'))[0]; return g ? { items: JSON.parse(g.items), version: g.version } : { items: null, version: 0 }; },
    // Refuse d'écraser une liste modifiée entre-temps.
    saveGallery: async (items, v) => (await run(`INSERT INTO gallery (id, items, version) VALUES (1, ?1, ?2 + 1)
      ON CONFLICT (id) DO UPDATE SET items = excluded.items, version = excluded.version WHERE gallery.version = ?2`, JSON.stringify(items), v)).meta.changes > 0,
    failures: async (ip, since) => (await all('SELECT COUNT(*) n FROM login_failures WHERE ip = ? AND at > ?', ip, since))[0].n,
    fail: (ip, at) => db.batch([db.prepare('DELETE FROM login_failures WHERE at < ?').bind(at - 864e5), db.prepare('INSERT INTO login_failures (ip, at) VALUES (?,?)').bind(ip, at)]),
  };
}
