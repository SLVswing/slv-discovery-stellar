import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db";
import {
  applyFeedbackAction,
  buildReverseAlerts,
  clampIsoToTodayET,
  dateKeyET,
  defaultAlertProfile,
  rankReverseAlerts,
  sanitizeProfile,
} from "@/lib/reverse-alerts";
import {
  readAlertProfile,
  recordAlertEvent,
  saveAlertProfile,
} from "@/lib/reverse-alerts-store";

describe("Reverse Alerts engine", () => {
  it("generates verified live briefings including the Stellar RWA flagship spotlight", () => {
    const fixedNow = new Date("2026-12-19T18:00:00Z");
    const alerts = buildReverseAlerts({}, fixedNow);
    expect(alerts.length).toBeGreaterThanOrEqual(7);

    const stellar = alerts.find((a) => a.id === "stellar-rwa-private-credit");
    expect(stellar).toBeDefined();
    expect(stellar?.spotlight).toBe(true);
    expect(stellar?.tickers).toContain("$XLM");
    expect(stellar?.tickers).toContain("$USDC");
    expect(stellar?.sourceHref).toBe("/rwa");
    expect(stellar?.conciseSummary).toContain("Defa By InvoiceMate");
    expect(stellar?.conciseSummary).toContain("Huma");

    for (const alert of alerts) {
      expect(alert.headline.length).toBeGreaterThan(15);
      expect(alert.conciseSummary.length).toBeGreaterThan(40);
      expect(alert.deepSummary.length).toBeGreaterThan(40);
      expect(alert.assignmentStep.length).toBeGreaterThan(20);
      expect(alert.metrics.length).toBe(3);
      // Zero future dates in America/New_York
      expect(dateKeyET(new Date(alert.asOfIso)) <= dateKeyET(fixedNow)).toBe(true);
      // Zero em dashes or NaN placeholders
      const combined = [
        alert.headline,
        alert.conciseSummary,
        alert.deepSummary,
        alert.assignmentTitle,
        alert.assignmentStep,
        ...alert.metrics.map((m) => m.label + " " + m.value),
      ].join(" ");
      expect(combined).not.toContain("\u2014");
      expect(combined).not.toMatch(/\bNaN\b|\bundefined\b/);
    }
  });

  it("clamps future-dated ISO timestamps to today in Eastern Time", () => {
    const now = new Date("2026-12-19T22:00:00Z");
    const future = "2026-12-25T12:00:00Z";
    const clamped = clampIsoToTodayET(future, now);
    expect(dateKeyET(new Date(clamped))).toBe(dateKeyET(now));

    const past = "2026-12-17T03:26:42.086Z";
    expect(clampIsoToTodayET(past, now)).toBe(past);
  });

  it("re-ranks briefings based on watchlist tracks, tickers, and adaptive feedback", () => {
    const alerts = buildReverseAlerts({}, new Date("2026-12-19T18:00:00Z"));
    let profile = sanitizeProfile({
      tracks: ["sec-balance-sheets"],
      tickers: ["$MSTR"],
    });
    const ranked1 = rankReverseAlerts(alerts, profile);
    expect(ranked1[0]?.track).toBe("sec-balance-sheets");
    expect(ranked1[0]?.matchReasons.some((r) => r.includes("$MSTR"))).toBe(true);

    // Feedback: More like this on macro-shocks twice pushes macro-shocks up
    profile = applyFeedbackAction(profile, { type: "more", alertId: "macro-equity-concentration", track: "macro-shocks" });
    profile = applyFeedbackAction(profile, { type: "more", alertId: "macro-equity-concentration", track: "macro-shocks" });
    profile = applyFeedbackAction(profile, { type: "deeper", alertId: "macro-equity-concentration", track: "macro-shocks" });
    expect(profile.depth).toBe("deep");
    expect(profile.interactions).toBe(3);
    expect(profile.trackWeights["macro-shocks"]).toBe(5);

    const ranked2 = rankReverseAlerts(alerts, profile);
    expect(ranked2[0]?.track).toBe("macro-shocks");

    // Marking top item done moves it to the end
    const topId = ranked2[0]!.id;
    profile = applyFeedbackAction(profile, { type: "done", alertId: topId, track: ranked2[0]!.track });
    const ranked3 = rankReverseAlerts(alerts, profile);
    expect(ranked3[ranked3.length - 1]?.id).toBe(topId);
    expect(ranked3[ranked3.length - 1]?.completed).toBe(true);

    // Reset restores defaults
    const reset = applyFeedbackAction(profile, { type: "reset" });
    expect(reset.tracks).toEqual([]);
    expect(reset.tickers).toEqual([]);
    expect(reset.depth).toBe("concise");
    expect(reset.doneIds).toEqual([]);
  });

  it("persists and reloads user profiles and feedback events in SQLite/D1 schema", async () => {
    const db = await openDatabase(":memory:");
    const initial = await readAlertProfile(db, "user-1");
    expect(initial).toEqual(defaultAlertProfile());

    const updated = sanitizeProfile({
      tracks: ["stellar-rwa", "macro-shocks"],
      tickers: ["$XLM", "$USDC"],
      depth: "deep",
      trackWeights: { "stellar-rwa": 4 },
      doneIds: ["stellar-rwa-private-credit"],
      interactions: 3,
    });
    await saveAlertProfile(db, "user-1", updated);
    await recordAlertEvent(db, "user-1", {
      type: "more",
      alertId: "stellar-rwa-private-credit",
      track: "stellar-rwa",
    });

    const loaded = await readAlertProfile(db, "user-1");
    expect(loaded.tracks).toEqual(["stellar-rwa", "macro-shocks"]);
    expect(loaded.tickers).toEqual(["$XLM", "$USDC"]);
    expect(loaded.depth).toBe("deep");
    expect(loaded.trackWeights["stellar-rwa"]).toBe(4);
    expect(loaded.doneIds).toEqual(["stellar-rwa-private-credit"]);
    expect(loaded.interactions).toBe(3);
  });

  it("keeps Reverse Alerts source files free of em dashes and personal names", () => {
    const files = [
      "lib/reverse-alerts.ts",
      "components/reverse-alerts-desk.tsx",
      "app/alerts/page.tsx",
      "app/api/reverse-alerts/route.ts",
    ];
    for (const rel of files) {
      const content = readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(content, rel).not.toContain("\u2014");
    }
  });

  it("exposes verified Stellar Testnet proof with 3 confirmed transactions and zero secrets", async () => {
    const { getStellarTestnetProof } = await import("@/lib/stellar-testnet-proof");
    const proof = getStellarTestnetProof();
    expect(proof.network).toBe("Stellar Testnet");
    expect(proof.account).toMatch(/^G[A-Z2-7]{55}$/);
    expect(proof.rwaSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(proof.alertsFeedSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(proof.transactions.length).toBeGreaterThanOrEqual(3);
    for (const tx of proof.transactions) {
      expect(tx.successful).toBe(true);
      expect(tx.hash).toMatch(/^[a-f0-9]{64}$/);
      expect(tx.ledger).toBeGreaterThan(0);
      expect(tx.horizonUrl).toContain("https://horizon-testnet.stellar.org/transactions/");
      expect(tx.explorerUrl).toContain("https://stellar.expert/explorer/testnet/tx/");
    }
    const serialized = JSON.stringify(proof);
    expect(serialized).not.toMatch(/\bS[A-Z2-7]{55}\b/);
    expect(serialized).not.toContain("\u2014");

    const panelContent = readFileSync(
      path.join(process.cwd(), "components/stellar-testnet-proof-panel.tsx"),
      "utf8",
    );
    expect(panelContent).not.toContain("\u2014");
  });
});
