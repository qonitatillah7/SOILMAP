import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync("/tmp/soilmap.sqlite");
db.exec("PRAGMA journal_mode=WAL;");

db.exec(`
CREATE TABLE IF NOT EXISTS measurements (
  client_id TEXT PRIMARY KEY,
  plot_id TEXT,
  lat REAL,
  lng REAL,
  depth_cm REAL,
  resistance_kpa REAL,
  moisture_pct REAL,
  source TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  plot_name TEXT,
  texture TEXT,
  crop TEXT,
  priority TEXT,
  target_depth_cm REAL,
  avg_resistance REAL,
  moisture_advice TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS interventions (
  id TEXT PRIMARY KEY,
  zone TEXT,
  before_kpa REAL,
  after_kpa REAL,
  depth_cm REAL,
  notes TEXT,
  date TEXT
);
`);

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;

  try {
    if (req.method === "GET") {
      const measurements = db.prepare("SELECT * FROM measurements ORDER BY created_at DESC").all();
      const plans = db.prepare("SELECT * FROM plans ORDER BY created_at DESC").all();
      const interventions = db.prepare("SELECT * FROM interventions ORDER BY date DESC").all();
      return res.status(200).json({ ok: true, measurements, plans, interventions });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});

      if (path.endsWith("/api/measurements")) {
        db.prepare(`
          INSERT INTO measurements (client_id, plot_id, lat, lng, depth_cm, resistance_kpa, moisture_pct, source, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(client_id) DO NOTHING
        `).run(
          body.clientId || body.id,
          body.plotId,
          body.lat,
          body.lng,
          body.depthCm,
          body.resistanceKpa,
          body.moisturePct,
          body.source,
          body.createdAt || new Date().toISOString()
        );
        return res.status(200).json({ ok: true });
      }

      if (path.endsWith("/api/sync")) {
        const items = Array.isArray(body.measurements) ? body.measurements : [];
        const insert = db.prepare(`
          INSERT INTO measurements (client_id, plot_id, lat, lng, depth_cm, resistance_kpa, moisture_pct, source, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(client_id) DO NOTHING
        `);
        for (const m of items) {
          insert.run(
            m.clientId || m.id,
            m.plotId,
            m.lat,
            m.lng,
            m.depthCm,
            m.resistanceKpa,
            m.moisturePct,
            m.source,
            m.createdAt || new Date().toISOString()
          );
        }
        return res.status(200).json({ ok: true, syncedCount: items.length });
      }

      if (path.endsWith("/api/recovery/plans")) {
        db.prepare(`
          INSERT INTO plans (id, plot_name, texture, crop, priority, target_depth_cm, avg_resistance, moisture_advice, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO NOTHING
        `).run(
          body.id,
          body.plotName,
          body.texture,
          body.crop,
          body.priority,
          body.targetDepthCm,
          body.avgResistance,
          body.moistureAdvice,
          body.createdAt
        );
        return res.status(200).json({ ok: true });
      }

      if (path.endsWith("/api/recovery/interventions")) {
        db.prepare(`
          INSERT INTO interventions (id, zone, before_kpa, after_kpa, depth_cm, notes, date)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO NOTHING
        `).run(
          body.id,
          body.zone,
          body.beforeKpa,
          body.afterKpa,
          body.depthCm,
          body.notes,
          body.date
        );
        return res.status(200).json({ ok: true });
      }

      return res.status(404).json({ ok: false, error: "Endpoint tidak ditemukan" });
    }

    return res.status(405).json({ ok: false, error: "Metode tidak diizinkan" });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
