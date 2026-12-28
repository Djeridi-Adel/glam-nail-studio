// Même contrat que store-d1.js, en mémoire : sert à l'aperçu et aux tests.
export function memoryStore({ services = [], hours = [] } = {}) {
  let n = 1000; let gallery = { items: null, version: 0 }; const bookings = [], blocks = [], fails = [];
  const hit = (l, b) => l.some(x => x.date === b.date && x.status !== 'cancelled' && x.start_min < b.end_min && x.end_min > b.start_min);
  const copy = l => l.map(x => ({ ...x }));
  return {
    services: async () => copy(services), saveServices: async l => { services = l.map(s => ({ ...s, id: s.id || ++n })); },
    hours: async () => copy(hours), saveHours: async l => { hours = copy(l); },
    between: async (a, b) => { const f = l => copy(l.filter(x => x.date >= a && x.date <= b && x.status !== 'cancelled')).sort((p, q) => p.start_min - q.start_min); return { bookings: f(bookings), blocks: f(blocks) }; },
    book: async b => { if (hit(bookings, b) || hit(blocks, b)) return null; const id = ++n; bookings.push({ ...b, id }); return id; },
    byToken: async t => bookings.find(b => b.token === t), byId: async i => bookings.find(b => b.id === i),
    cancel: async i => { const b = bookings.find(x => x.id === i); if (!b || b.status === 'cancelled') return false; b.status = 'cancelled'; return true; },
    setMail: async (i, m) => { const b = bookings.find(x => x.id === i); if (b) b.mail = m; },
    upcoming: async (e, d) => bookings.filter(b => b.email === e && b.date >= d && b.status === 'confirmed').length,
    addBlocks: async l => { for (const b of l) blocks.push({ ...b, id: ++n }); },
    removeBlock: async i => { const k = blocks.findIndex(b => b.id === i); if (k >= 0) blocks.splice(k, 1); },
    gallery: async () => structuredClone(gallery),
    saveGallery: async (items, v) => { if (v !== gallery.version) return false; gallery = { items: structuredClone(items), version: v + 1 }; return true; },
    failures: async (ip, t) => fails.filter(f => f.ip === ip && f.at > t).length, fail: async (ip, at) => { fails.push({ ip, at }); },
  };
}
