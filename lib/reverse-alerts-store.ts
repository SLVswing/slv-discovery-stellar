import { getDb, type AppDatabase } from "@/lib/db";
import {
  defaultAlertProfile,
  sanitizeProfile,
  type AlertFeedbackAction,
  type AlertProfile,
  type LiveFlowContext,
} from "@/lib/reverse-alerts";

type ProfileRow = {
  tracks_json: string;
  tickers_json: string;
  depth: string;
  track_weights_json: string;
  done_ids_json: string;
  interactions: number;
  updated_at: string;
};

function safeJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function readAlertProfile(db: AppDatabase, userId: string): Promise<AlertProfile> {
  try {
    const row = await db.get<ProfileRow>(
      "SELECT tracks_json, tickers_json, depth, track_weights_json, done_ids_json, interactions, updated_at FROM reverse_alert_profiles WHERE user_id = ?",
      [userId],
    );
    if (!row) return defaultAlertProfile();
    return sanitizeProfile({
      tracks: safeJson(row.tracks_json, []),
      tickers: safeJson(row.tickers_json, []),
      depth: row.depth === "deep" ? "deep" : "concise",
      trackWeights: safeJson(row.track_weights_json, {}),
      doneIds: safeJson(row.done_ids_json, []),
      interactions: Number(row.interactions || 0),
      updatedAt: row.updated_at || null,
    });
  } catch {
    return defaultAlertProfile();
  }
}

export async function saveAlertProfile(
  db: AppDatabase,
  userId: string,
  profile: AlertProfile,
): Promise<AlertProfile> {
  const clean = sanitizeProfile(profile);
  const stamp = clean.updatedAt || new Date().toISOString();
  await db.run(
    `INSERT INTO reverse_alert_profiles (
      user_id, tracks_json, tickers_json, depth, track_weights_json, done_ids_json, interactions, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      tracks_json = excluded.tracks_json,
      tickers_json = excluded.tickers_json,
      depth = excluded.depth,
      track_weights_json = excluded.track_weights_json,
      done_ids_json = excluded.done_ids_json,
      interactions = excluded.interactions,
      updated_at = excluded.updated_at`,
    [
      userId,
      JSON.stringify(clean.tracks),
      JSON.stringify(clean.tickers),
      clean.depth,
      JSON.stringify(clean.trackWeights),
      JSON.stringify(clean.doneIds),
      clean.interactions,
      stamp,
    ],
  );
  return { ...clean, updatedAt: stamp };
}

export async function recordAlertEvent(
  db: AppDatabase,
  userId: string,
  action: AlertFeedbackAction,
): Promise<void> {
  if (action.type === "reset") return;
  try {
    const id = crypto.randomUUID();
    await db.run(
      "INSERT INTO reverse_alert_events (id, user_id, alert_id, track, action, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [id, userId, action.alertId, action.track, action.type, new Date().toISOString()],
    );
  } catch {
    // Non-fatal telemetry write.
  }
}

/** Reads lightweight live flow and catalog metadata from D1 without ever parsing catalog.json. */
export async function readLiveAlertContext(): Promise<LiveFlowContext> {
  const ctx: LiveFlowContext = {};
  try {
    const db = await getDb();
    const [bridgeRow, hlRow, metaRow] = await Promise.all([
      db.get<{ body: string; updated_at: string }>("SELECT body, updated_at FROM flow_snapshot WHERE id = 1").catch(() => undefined),
      db.get<{ body: string; updated_at: string }>("SELECT body, updated_at FROM flow_snapshot WHERE id = 2").catch(() => undefined),
      db.get<{ project_count: number }>("SELECT project_count FROM projects_catalog_meta WHERE id = 'latest'").catch(() => undefined),
    ]);

    if (metaRow && typeof metaRow.project_count === "number" && metaRow.project_count > 0) {
      ctx.catalogCount = metaRow.project_count;
    }

    if (bridgeRow?.body) {
      const snap = safeJson<{ updatedAt?: number; arcs?: { from?: string; to?: string; usd?: number }[] }>(bridgeRow.body, {});
      if (Array.isArray(snap.arcs) && snap.arcs.length > 0) {
        ctx.bridgeRouteCount = snap.arcs.length;
        const sorted = [...snap.arcs].sort((a, b) => Number(b.usd || 0) - Number(a.usd || 0));
        if (sorted[0]?.from && sorted[0]?.to) {
          ctx.bridgeTopRoute = `${sorted[0].from} -> ${sorted[0].to}`;
        }
      }
      if (bridgeRow.updated_at) {
        ctx.bridgeUpdatedAt = bridgeRow.updated_at;
      }
    }

    if (hlRow?.body) {
      const hl = safeJson<{ coins?: { coin?: string; symbol?: string; openInterestUsd?: number }[] }>(hlRow.body, {});
      if (Array.isArray(hl.coins) && hl.coins.length > 0) {
        const names = hl.coins
          .slice(0, 4)
          .map((c) => c.coin || c.symbol)
          .filter(Boolean)
          .map((s) => "$" + String(s).replace(/^\$/, "").toUpperCase());
        if (names.length > 0) {
          ctx.hlTopTicker = names.join(", ");
          ctx.hlSummary = `Live Hyperliquid derivatives telemetry is tracking active open interest and skew across ${names.join(", ")}.`;
        }
      }
      if (hlRow.updated_at) {
        ctx.hlUpdatedAt = hlRow.updated_at;
      }
    }
  } catch {
    // Static snapshot fallbacks handle offline / test runs cleanly.
  }
  return ctx;
}
