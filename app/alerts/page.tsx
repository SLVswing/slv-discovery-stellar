import { connection } from "next/server";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/meta";
import { currentAccess } from "@/lib/session";
import { getDb } from "@/lib/db";
import { buildReverseAlerts, defaultAlertProfile } from "@/lib/reverse-alerts";
import { readAlertProfile, readLiveAlertContext } from "@/lib/reverse-alerts-store";
import { getStellarTestnetProof } from "@/lib/stellar-testnet-proof";
import { ReverseAlertsDesk } from "@/components/reverse-alerts-desk";
import { StellarTestnetProofPanel } from "@/components/stellar-testnet-proof-panel";

export const metadata: Metadata = pageMeta(
  "Reverse Alerts: 30-second live market briefings and research assignments",
  "Verified 30-second briefings and one-step research assignments generated from live Stellar RWA, macro fragility, SEC balance-sheet, and cross-chain flow data.",
);

export default async function ReverseAlertsPage() {
  await connection();
  const [access, live] = await Promise.all([
    currentAccess().catch(() => ({ userId: null, isPro: false, signedIn: false })),
    readLiveAlertContext(),
  ]);

  let profile = defaultAlertProfile();
  if (access.userId) {
    try {
      const db = await getDb();
      profile = await readAlertProfile(db, access.userId);
    } catch {
      profile = defaultAlertProfile();
    }
  }

  const alerts = buildReverseAlerts(live);
  const stellarProof = getStellarTestnetProof();

  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 px-4 py-12">
      <div className="space-y-3">
        <p className="eyebrow">Reverse Alerts · Stellar Hacks: Full Orbit</p>
        <h1 className="font-heading text-4xl font-semibold tracking-tight md:text-5xl">
          Stop hunting across ten dashboards. Start with verified assignments.
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Reverse Alerts converts live Stellar RWA liquidity, Federal Reserve macro gauges, SEC EDGAR crypto balance sheets, and cross-chain money flows into 30-second plain-English briefings with one concrete verification step. Pin your tracks or tickers and rate any card to train the ranking loop immediately.
        </p>
      </div>

      <StellarTestnetProofPanel proof={stellarProof} />

      <ReverseAlertsDesk
        initialAlerts={alerts}
        initialProfile={profile}
        signedIn={Boolean(access.userId)}
      />
    </main>
  );
}
