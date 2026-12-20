import { currentAccess } from "@/lib/session";
import { getDb } from "@/lib/db";
import {
  applyFeedbackAction,
  buildReverseAlerts,
  defaultAlertProfile,
  rankReverseAlerts,
  sanitizeProfile,
  VALID_TRACKS,
  type AlertDepth,
  type AlertFeedbackAction,
  type AlertProfile,
  type AlertTrack,
} from "@/lib/reverse-alerts";
import {
  readAlertProfile,
  readLiveAlertContext,
  recordAlertEvent,
  saveAlertProfile,
} from "@/lib/reverse-alerts-store";
import { getStellarTestnetProof } from "@/lib/stellar-testnet-proof";

export const dynamic = "force-dynamic";

function parseProfileFromQuery(url: URL, fallback: AlertProfile): AlertProfile {
  const tracksParam = url.searchParams.get("tracks");
  const tickersParam = url.searchParams.get("tickers");
  const depthParam = url.searchParams.get("depth");
  if (!tracksParam && !tickersParam && !depthParam) return fallback;

  const tracks = tracksParam
    ? tracksParam
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is AlertTrack => VALID_TRACKS.has(s as AlertTrack))
    : fallback.tracks;
  const tickers = tickersParam
    ? tickersParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : fallback.tickers;
  const depth: AlertDepth = depthParam === "deep" ? "deep" : depthParam === "concise" ? "concise" : fallback.depth;

  return sanitizeProfile({ ...fallback, tracks, tickers, depth });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const [access, live] = await Promise.all([
    currentAccess().catch(() => ({ userId: null, isPro: false, signedIn: false })),
    readLiveAlertContext(),
  ]);

  let profile = defaultAlertProfile();
  let persistence: "d1" | "local" = "local";

  if (access.userId) {
    try {
      const db = await getDb();
      profile = await readAlertProfile(db, access.userId);
      persistence = "d1";
    } catch {
      persistence = "local";
    }
  }

  const effectiveProfile = parseProfileFromQuery(url, profile);
  const rawAlerts = buildReverseAlerts(live);
  const alerts = rankReverseAlerts(rawAlerts, effectiveProfile);
  const stellarTestnetProof = getStellarTestnetProof();

  return Response.json(
    {
      generatedAt: new Date().toISOString(),
      persistence,
      signedIn: Boolean(access.userId),
      profile: effectiveProfile,
      total: alerts.length,
      stellar_testnet_proof: stellarTestnetProof,
      alerts,
    },
    {
      headers: {
        "Cache-Control": access.userId ? "private, no-store" : "public, max-age=60",
      },
    },
  );
}

type PostBody = {
  profile?: Partial<AlertProfile>;
  action?: AlertFeedbackAction;
};

export async function POST(request: Request) {
  let body: PostBody;
  try {
    body = (await request.json()) as PostBody;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const [access, live] = await Promise.all([
    currentAccess().catch(() => ({ userId: null, isPro: false, signedIn: false })),
    readLiveAlertContext(),
  ]);

  let current = sanitizeProfile(body.profile);
  let persistence: "d1" | "local" = "local";

  if (access.userId) {
    try {
      const db = await getDb();
      const stored = await readAlertProfile(db, access.userId);
      current = body.profile ? sanitizeProfile({ ...stored, ...body.profile }) : stored;
      if (body.action) {
        current = applyFeedbackAction(current, body.action);
        await recordAlertEvent(db, access.userId, body.action);
      } else {
        current = { ...current, updatedAt: new Date().toISOString() };
      }
      current = await saveAlertProfile(db, access.userId, current);
      persistence = "d1";
    } catch {
      if (body.action) current = applyFeedbackAction(current, body.action);
      persistence = "local";
    }
  } else if (body.action) {
    current = applyFeedbackAction(current, body.action);
  }

  const alerts = rankReverseAlerts(buildReverseAlerts(live), current);
  const stellarTestnetProof = getStellarTestnetProof();

  return Response.json(
    {
      generatedAt: new Date().toISOString(),
      persistence,
      signedIn: Boolean(access.userId),
      profile: current,
      total: alerts.length,
      stellar_testnet_proof: stellarTestnetProof,
      alerts,
    },
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
