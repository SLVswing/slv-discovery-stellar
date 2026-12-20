import rwaSnapshot from "@/data/rwa-snapshot.json";
import macroSnapshot from "@/data/macro-snapshot.json";
import balanceSheetsSnapshot from "@/data/balance-sheets.json";
import marketMoodSnapshot from "@/data/market-mood.json";
import hackathonsSnapshot from "@/data/hackathons.json";

export type AlertTrack =
  | "stellar-rwa"
  | "macro-shocks"
  | "sec-balance-sheets"
  | "flows-rotation"
  | "solana-long-tail";

export type AlertDepth = "concise" | "deep";

export type AlertFeedbackAction =
  | { type: "more"; alertId: string; track: AlertTrack }
  | { type: "deeper"; alertId: string; track: AlertTrack }
  | { type: "concise"; alertId: string; track: AlertTrack }
  | { type: "done"; alertId: string; track: AlertTrack }
  | { type: "undo_done"; alertId: string; track: AlertTrack }
  | { type: "reset" };

export type AlertProfile = {
  tracks: AlertTrack[];
  tickers: string[];
  depth: AlertDepth;
  trackWeights: Partial<Record<AlertTrack, number>>;
  doneIds: string[];
  interactions: number;
  updatedAt: string | null;
};

export type AlertMetric = {
  label: string;
  value: string;
};

export type ReverseAlert = {
  id: string;
  track: AlertTrack;
  trackLabel: string;
  spotlight?: boolean;
  priorityBase: number;
  headline: string;
  tickers: string[];
  metrics: AlertMetric[];
  conciseSummary: string;
  deepSummary: string;
  assignmentTitle: string;
  assignmentStep: string;
  sourceLabel: string;
  sourceHref: string;
  sourceCta: string;
  asOfIso: string;
  asOfLabel: string;
};

export type RankedReverseAlert = ReverseAlert & {
  relevanceScore: number;
  matchReasons: string[];
  completed: boolean;
};

export type LiveFlowContext = {
  bridgeRouteCount?: number;
  bridgeTopRoute?: string;
  bridgeUpdatedAt?: string;
  hlTopTicker?: string;
  hlSummary?: string;
  hlUpdatedAt?: string;
  rotSummary?: string;
  catalogCount?: number;
};

export const ALERT_TRACKS: readonly {
  id: AlertTrack;
  label: string;
  shortLabel: string;
  blurb: string;
}[] = [
  {
    id: "stellar-rwa",
    label: "Stellar RWAs",
    shortLabel: "Stellar RWAs",
    blurb: "Private credit and real-world asset liquidity tracked on Stellar.",
  },
  {
    id: "macro-shocks",
    label: "Macro Shocks",
    shortLabel: "Macro",
    blurb: "Rates, household equity concentration, net liquidity, and market mood.",
  },
  {
    id: "sec-balance-sheets",
    label: "SEC Balance Sheets",
    shortLabel: "SEC Filings",
    blurb: "Public company and ETF crypto holdings verified from EDGAR XBRL filings.",
  },
  {
    id: "flows-rotation",
    label: "Hyperliquid & Cross-Chain Flows",
    shortLabel: "Flows",
    blurb: "Bridge liquidity routes, USDC rotation, and derivatives positioning.",
  },
  {
    id: "solana-long-tail",
    label: "Solana Long Tail & Builders",
    shortLabel: "Long Tail",
    blurb: "High-velocity developer activity and hackathon ecosystems.",
  },
];

export const WATCHLIST_TICKERS = [
  "$XLM",
  "$USDC",
  "$SOL",
  "$BTC",
  "$ETH",
  "$HYPE",
  "$MSTR",
  "$HOOD",
] as const;

export const VALID_TRACKS = new Set<AlertTrack>(ALERT_TRACKS.map((t) => t.id));

export function defaultAlertProfile(): AlertProfile {
  return {
    tracks: [],
    tickers: [],
    depth: "concise",
    trackWeights: {},
    doneIds: [],
    interactions: 0,
    updatedAt: null,
  };
}

export function sanitizeProfile(input: Partial<AlertProfile> | null | undefined): AlertProfile {
  const base = defaultAlertProfile();
  if (!input || typeof input !== "object") return base;
  const tracks = Array.isArray(input.tracks)
    ? Array.from(new Set(input.tracks.filter((t): t is AlertTrack => VALID_TRACKS.has(t as AlertTrack))))
    : [];
  const tickers = Array.isArray(input.tickers)
    ? Array.from(
        new Set(
          input.tickers
            .map((t) => String(t).trim().toUpperCase())
            .map((t) => (t.startsWith("$") ? t : "$" + t))
            .filter((t) => /^\$[A-Z0-9]{2,10}$/.test(t)),
        ),
      )
    : [];
  const depth: AlertDepth = input.depth === "deep" ? "deep" : "concise";
  const trackWeights: Partial<Record<AlertTrack, number>> = {};
  if (input.trackWeights && typeof input.trackWeights === "object") {
    for (const [k, v] of Object.entries(input.trackWeights)) {
      if (VALID_TRACKS.has(k as AlertTrack) && typeof v === "number" && Number.isFinite(v)) {
        trackWeights[k as AlertTrack] = Math.max(-10, Math.min(30, Math.round(v)));
      }
    }
  }
  const doneIds = Array.isArray(input.doneIds)
    ? Array.from(new Set(input.doneIds.map((id) => String(id).trim()).filter(Boolean))).slice(0, 100)
    : [];
  const interactions =
    typeof input.interactions === "number" && Number.isFinite(input.interactions) && input.interactions >= 0
      ? Math.min(10000, Math.floor(input.interactions))
      : 0;
  const updatedAt = typeof input.updatedAt === "string" && input.updatedAt.trim() ? input.updatedAt : null;
  return { tracks, tickers, depth, trackWeights, doneIds, interactions, updatedAt };
}

/** Returns YYYY-MM-DD in America/New_York for a given instant. */
export function dateKeyET(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/** Clamps any ISO timestamp so no briefing ever shows a date ahead of today in Eastern Time. */
export function clampIsoToTodayET(iso: string | null | undefined, now: Date = new Date()): string {
  const fallback = now.toISOString();
  if (!iso || typeof iso !== "string") return fallback;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return fallback;
  if (dateKeyET(parsed) > dateKeyET(now)) return fallback;
  return parsed.toISOString();
}

export function formatEtStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Updated recently";
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d) + " ET"
  );
}

function fmtUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "0.0%";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

type RwaProto = {
  name: string;
  slug: string;
  group: string;
  tags: string[];
  tvl: number | null;
  change1d: number | null;
  change7d: number | null;
  chains: Record<string, number | undefined>;
  x: string | null;
};

type BalanceHolder = {
  cik: string;
  name: string;
  tickers: string[];
  type: string;
  periodEnd: string;
  value: number;
  prevValue: number | null;
  change: number | null;
};

export function buildReverseAlerts(
  live: LiveFlowContext = {},
  now: Date = new Date(),
): ReverseAlert[] {
  const alerts: ReverseAlert[] = [];

  // 1. Stellar RWA Flagship Spotlight (real data from data/rwa-snapshot.json)
  const rwaProtocols = (rwaSnapshot.protocols ?? []) as unknown as RwaProto[];
  const rwaIso = clampIsoToTodayET(rwaSnapshot.fetchedAt, now);
  const totalRwaTvl = rwaProtocols.reduce((sum, p) => sum + (typeof p.tvl === "number" ? p.tvl : 0), 0);
  const stellarRows = rwaProtocols
    .map((p) => {
      const stellarTvl = Object.entries(p.chains ?? {})
        .filter(([k]) => k.toLowerCase().includes("stellar"))
        .reduce((sum, [, v]) => sum + Number(v || 0), 0);
      return { proto: p, stellarTvl };
    })
    .filter((row) => row.stellarTvl > 0)
    .sort((a, b) => b.stellarTvl - a.stellarTvl);

  const stellarTotalTvl = stellarRows.reduce((sum, r) => sum + r.stellarTvl, 0);
  const stellarLeader = stellarRows[0];
  const humaRow = stellarRows.find((r) => r.proto.slug === "huma") ?? stellarRows[1];
  const stellarShareOfGlobal = totalRwaTvl > 0 ? (stellarTotalTvl / totalRwaTvl) * 100 : 0;

  alerts.push({
    id: "stellar-rwa-private-credit",
    track: "stellar-rwa",
    trackLabel: "Stellar RWAs",
    spotlight: true,
    priorityBase: 100,
    headline: `Stellar holds ${fmtUsd(stellarTotalTvl)} in tracked private credit RWA TVL across ${stellarRows.length} protocols`,
    tickers: ["$XLM", "$USDC"],
    metrics: [
      { label: "Stellar RWA TVL", value: fmtUsd(stellarTotalTvl) },
      { label: "Top Stellar Issuer", value: stellarLeader ? `${stellarLeader.proto.name} (${fmtUsd(stellarLeader.stellarTvl)})` : "N/A" },
      { label: "Global RWA Share", value: `${stellarShareOfGlobal.toFixed(2)}%` },
    ],
    conciseSummary: `Tracked real-world asset liquidity on Stellar stands at ${fmtUsd(stellarTotalTvl)} across ${stellarRows.length} private credit issuers: ${stellarRows.map((r) => `${r.proto.name} (${fmtUsd(r.stellarTvl)})`).join(", ")}. Unlike Ethereum and Solana, where Treasury bill wrappers dominate, Stellar's verified DeFiLlama RWA footprint is concentrated in invoice and payment-backed private credit.`,
    deepSummary: `Across ${rwaProtocols.length} RWA protocols totaling ${fmtUsd(totalRwaTvl)}, Stellar accounts for ${stellarShareOfGlobal.toFixed(2)}% of published TVL, led by ${stellarLeader ? `${stellarLeader.proto.name} at ${fmtUsd(stellarLeader.stellarTvl)} (${fmtPct(stellarLeader.proto.change7d)} over 7 days)` : "private credit pools"}${humaRow ? ` and ${humaRow.proto.name}, which deploys ${fmtUsd(humaRow.stellarTvl)} on Stellar out of ${fmtUsd(humaRow.proto.tvl ?? 0)} multi-chain (${fmtPct(humaRow.proto.change7d)} over 7 days)` : ""}. Watching whether Huma and invoice-finance issuers expand Stellar settlement share against Solana is the cleanest leading indicator for institutional $XLM and $USDC velocity.`,
    assignmentTitle: "Verify Stellar private credit concentration",
    assignmentStep: "Open the Tokenized Stocks & RWA page, filter for Private Credit, and compare Stellar's share of Huma and Defa By InvoiceMate against their Solana and Starknet pools.",
    sourceLabel: "DeFiLlama RWA snapshot",
    sourceHref: "/rwa",
    sourceCta: "Inspect Stellar RWAs on /rwa",
    asOfIso: rwaIso,
    asOfLabel: formatEtStamp(rwaIso),
  });

  // 2. Global RWA Rotation vs Stellar Benchmark
  const sortedRwa = [...rwaProtocols]
    .filter((p) => typeof p.tvl === "number" && p.tvl > 0)
    .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));
  const topTreasuryMover = sortedRwa.find((p) => p.group === "treasuries" && typeof p.change7d === "number") ?? sortedRwa[1];
  const largestDrop = [...sortedRwa]
    .filter((p) => (p.tvl ?? 0) >= 50_000_000 && typeof p.change7d === "number")
    .sort((a, b) => (a.change7d ?? 0) - (b.change7d ?? 0))[0];

  alerts.push({
    id: "stellar-rwa-global-benchmark",
    track: "stellar-rwa",
    trackLabel: "Stellar RWAs",
    priorityBase: 86,
    headline: `Onchain RWA TVL sits at ${fmtUsd(totalRwaTvl)} as Treasury wrappers gain and fixed-income pools diverge`,
    tickers: ["$XLM", "$USDC", "$ETH", "$SOL"],
    metrics: [
      { label: "Total Tracked RWA", value: fmtUsd(totalRwaTvl) },
      { label: "Protocols Listed", value: String(rwaProtocols.length) },
      {
        label: topTreasuryMover ? topTreasuryMover.name : "Top Treasury",
        value: topTreasuryMover ? `${fmtUsd(topTreasuryMover.tvl ?? 0)} (${fmtPct(topTreasuryMover.change7d)} 7d)` : "N/A",
      },
    ],
    conciseSummary: `DeFiLlama lists ${rwaProtocols.length} RWA protocols with ${fmtUsd(totalRwaTvl)} in published TVL. ${topTreasuryMover ? `${topTreasuryMover.name} holds ${fmtUsd(topTreasuryMover.tvl ?? 0)} (${fmtPct(topTreasuryMover.change7d)} over 7 days)` : "Treasury wrappers lead inflows"}${largestDrop ? `, while ${largestDrop.name} dropped ${fmtPct(largestDrop.change7d)} over the same week to ${fmtUsd(largestDrop.tvl ?? 0)}` : ""}.`,
    deepSummary: `Capital inside tokenized real-world assets is rotating sharply between short-duration Treasury wrappers and higher-yield fixed-income structures. With ${topTreasuryMover ? `${topTreasuryMover.name} up ${fmtPct(topTreasuryMover.change7d)} 7d` : "Treasury funds adding deposits"}${largestDrop ? ` and ${largestDrop.name} down ${fmtPct(largestDrop.change7d)} 7d` : ""}, cross-chain settlement rails like Stellar ($XLM) and Solana ($SOL) compete directly for sticky $USDC collateral rather than speculative DeFi yield.`,
    assignmentTitle: "Compare Treasury inflows against private credit",
    assignmentStep: "Review the chain-share bars on /rwa and check whether the 7-day gain in Treasury wrappers is pulling $USDC liquidity away from multi-chain private credit pools.",
    sourceLabel: "DeFiLlama RWA snapshot",
    sourceHref: "/rwa",
    sourceCta: "Open /rwa chain breakdown",
    asOfIso: rwaIso,
    asOfLabel: formatEtStamp(rwaIso),
  });

  // 3. Macro Fragility: Household Equity Share + Rates + Net Liquidity (data/macro-snapshot.json)
  const macroIso = clampIsoToTodayET(macroSnapshot.fetchedAt, now);
  const eqShare = macroSnapshot.gauges?.householdEquityShare;
  const rates = macroSnapshot.gauges?.rates;
  const netLiq = macroSnapshot.gauges?.netLiquidity?.latest;
  const margin = macroSnapshot.gauges?.marginDebt?.latest;
  const dgs10 = rates?.dgs10?.pct ?? 0;
  const dgs2 = rates?.dgs2?.pct ?? 0;
  const spreadBps = Math.round((dgs10 - dgs2) * 100);
  const eqPct = eqShare?.latest?.pct ?? 0;
  const eqRecord = eqShare?.recordHigh?.pct ?? 0;
  const netLiqUsd = (netLiq?.netLiquidityMillions ?? 0) * 1_000_000;
  const marginUsd = (margin?.debit ?? 0) * 1_000_000;

  alerts.push({
    id: "macro-equity-concentration",
    track: "macro-shocks",
    trackLabel: "Macro Shocks",
    priorityBase: 94,
    headline: `Household equity exposure sits at ${eqPct.toFixed(2)}% of total assets with 10-year yields at ${dgs10.toFixed(2)}%`,
    tickers: ["$BTC", "$ETH", "$SOL", "$XLM"],
    metrics: [
      { label: "Household Equities", value: `${eqPct.toFixed(2)}% (${eqShare?.latest?.quarter ?? "latest"})` },
      { label: "10Y / 2Y Treasury", value: `${dgs10.toFixed(2)}% / ${dgs2.toFixed(2)}% (+${spreadBps} bps)` },
      { label: "Fed Net Liquidity", value: fmtUsd(netLiqUsd) },
    ],
    conciseSummary: `U.S. household corporate equity holdings represent ${eqPct.toFixed(2)}% of total assets, just below the ${eqRecord.toFixed(2)}% record set in ${eqShare?.recordHigh?.quarter ?? "2026-Q2"} and well above the 2000 (26.73%) and 2021 (28.74%) peaks. At the same time, the 10-year Treasury yields ${dgs10.toFixed(2)}% and FINRA margin debt stands at ${fmtUsd(marginUsd)}.`,
    deepSummary: `High household equity concentration leaves risk assets sensitive to rate pressure and forced deleveraging. Fed net liquidity (WALCL minus TGA and RRP) sits at ${fmtUsd(netLiqUsd)} as of ${netLiq?.date ?? "the latest FRED print"}, while FINRA margin debit balances hold at ${fmtUsd(marginUsd)} (${margin?.month ?? "latest"}). Historically, tightening liquidity alongside elevated equity allocation hits high-beta crypto assets ($BTC, $ETH, $SOL) before broad equity indices reprice.`,
    assignmentTitle: "Audit rate and liquidity sensitivities",
    assignmentStep: "Open /macro and inspect the historical sensitivity matrix for Household Equity Share and Fed Net Liquidity to check which crypto benchmarks lead drawdowns.",
    sourceLabel: "FRED, FINRA, U.S. Treasury TIC",
    sourceHref: "/macro",
    sourceCta: "Inspect gauges on /macro",
    asOfIso: macroIso,
    asOfLabel: formatEtStamp(macroIso),
  });

  // 4. Market Mood & Extreme Fear Divergence (data/market-mood.json)
  const moodIso = clampIsoToTodayET(marketMoodSnapshot.updatedAt, now);
  const moodScore = marketMoodSnapshot.score ?? 0;
  const moodLabel = marketMoodSnapshot.label ?? "Neutral";
  const fgValue = marketMoodSnapshot.fearGreed?.value ?? 0;
  const fgLabel = marketMoodSnapshot.fearGreed?.classification ?? "Neutral";

  alerts.push({
    id: "macro-market-mood-extreme-fear",
    track: "macro-shocks",
    trackLabel: "Macro Shocks",
    priorityBase: 88,
    headline: `Composite Market Mood prints ${moodScore}/100 (${moodLabel}) while Crypto Fear & Greed hits ${fgValue} (${fgLabel})`,
    tickers: ["$BTC", "$ETH", "$SOL"],
    metrics: [
      { label: "Market Mood", value: `${moodScore}/100 (${moodLabel})` },
      { label: "Fear & Greed", value: `${fgValue} (${fgLabel})` },
      { label: "As Of", value: marketMoodSnapshot.asOf ?? "Latest" },
    ],
    conciseSummary: `Our five-part Market Mood composite reads ${moodScore}/100 (${moodLabel}) as of ${marketMoodSnapshot.asOf}, whereas crypto-specific sentiment has dropped to ${fgValue} (${fgLabel}). That gap signals acute crypto positioning stress even before traditional credit spreads widen aggressively.`,
    deepSummary: `Extreme Fear readings under 15 often cluster near local washouts, but only when macro liquidity stops contracting. Cross-checking the five underlying Market Mood pillars (rates, credit, volatility, stablecoin supply, and crypto sentiment) separates genuine capitulation from early-stage risk-off repricing across $BTC, $ETH, and $SOL.`,
    assignmentTitle: "Separate crypto panic from macro stress",
    assignmentStep: "Open /mood and check which of the five underlying indicators are dragging the composite below 40 versus which ones remain stable.",
    sourceLabel: "FRED, Alternative.me, DefiLlama",
    sourceHref: "/mood",
    sourceCta: "Check 5 mood components on /mood",
    asOfIso: moodIso,
    asOfLabel: formatEtStamp(moodIso),
  });

  // 5. SEC Balance Sheets: Top Corporate & ETF Holders (data/balance-sheets.json)
  const bsIso = clampIsoToTodayET(balanceSheetsSnapshot.updatedAt, now);
  const holders = (balanceSheetsSnapshot.holders ?? []) as BalanceHolder[];
  const topHolders = [...holders].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const topCorporate = topHolders.find((h) => h.type === "Operating company or treasury") ?? topHolders[0];
  const topEtf = topHolders.find((h) => h.type === "Fund or ETF") ?? topHolders[1];
  const totalSecUsd = holders.reduce((sum, h) => sum + (typeof h.value === "number" ? h.value : 0), 0);
  const etfTotalUsd = holders
    .filter((h) => h.type === "Fund or ETF")
    .reduce((sum, h) => sum + (typeof h.value === "number" ? h.value : 0), 0);
  const corpTotalUsd = holders
    .filter((h) => h.type === "Operating company or treasury" || h.type === "Miner")
    .reduce((sum, h) => sum + (typeof h.value === "number" ? h.value : 0), 0);

  alerts.push({
    id: "sec-treasury-leaders",
    track: "sec-balance-sheets",
    trackLabel: "SEC Balance Sheets",
    priorityBase: 91,
    headline: `${holders.length} SEC filers report ${fmtUsd(totalSecUsd)} in crypto assets on public balance sheets`,
    tickers: ["$BTC", "$ETH", "$MSTR", "$HOOD"],
    metrics: [
      { label: "Total SEC Crypto", value: fmtUsd(totalSecUsd) },
      { label: "Top Corporate", value: topCorporate ? `${topCorporate.name} (${fmtUsd(topCorporate.value)})` : "N/A" },
      { label: "Top ETF", value: topEtf ? `${topEtf.name} (${fmtUsd(topEtf.value)})` : "N/A" },
    ],
    conciseSummary: `SEC EDGAR XBRL filings across ${holders.length} public entities show ${fmtUsd(totalSecUsd)} in reported crypto holdings. ${topCorporate ? `${topCorporate.name} leads corporate treasuries at ${fmtUsd(topCorporate.value)}` : "Corporate treasuries lead operating exposure"}, while ${topEtf ? `${topEtf.name} holds ${fmtUsd(topEtf.value)}` : "spot ETFs hold institutional inflows"}.`,
    deepSummary: `Breaking down the ${holders.length} EDGAR filers shows ${fmtUsd(etfTotalUsd)} held inside ETFs and funds for shareholders versus ${fmtUsd(corpTotalUsd)} held directly on operating company and miner balance sheets. Separating pass-through ETF vehicles from leveraged corporate treasuries ($MSTR) and broker custody ($HOOD) prevents double-counting balance-sheet risk.`,
    assignmentTitle: "Verify fair-value changes on top 10-Q filers",
    assignmentStep: "Open /balance-sheets, filter to Company treasuries, and click through one SEC EDGAR filing link to separate fair-value markups from newly acquired coins.",
    sourceLabel: "SEC EDGAR XBRL",
    sourceHref: "/balance-sheets",
    sourceCta: "Inspect EDGAR table on /balance-sheets",
    asOfIso: bsIso,
    asOfLabel: formatEtStamp(bsIso),
  });

  // 6. SEC Balance Sheets: Largest Quarter-over-Quarter Movers
  const qoqMovers = holders
    .filter((h) => h.type === "Operating company or treasury" && typeof h.prevValue === "number" && h.prevValue > 0 && h.value >= 100_000_000)
    .map((h) => ({
      holder: h,
      qoqPct: ((h.value - (h.prevValue ?? 0)) / (h.prevValue ?? 1)) * 100,
    }))
    .sort((a, b) => b.qoqPct - a.qoqPct);
  const biggestMover = qoqMovers[0];

  if (biggestMover) {
    alerts.push({
      id: "sec-qoq-treasury-surge",
      track: "sec-balance-sheets",
      trackLabel: "SEC Balance Sheets",
      priorityBase: 82,
      headline: `${biggestMover.holder.name} posted ${fmtPct(biggestMover.qoqPct)} quarter-over-quarter crypto growth to ${fmtUsd(biggestMover.holder.value)}`,
      tickers: ["$BTC", "$ETH", "$MSTR"],
      metrics: [
        { label: "Reported Crypto", value: fmtUsd(biggestMover.holder.value) },
        { label: "Prior Quarter", value: fmtUsd(biggestMover.holder.prevValue ?? 0) },
        { label: "QoQ Change", value: fmtPct(biggestMover.qoqPct) },
      ],
      conciseSummary: `Among operating companies holding at least $100M in crypto, ${biggestMover.holder.name} recorded the sharpest quarter-over-quarter expansion at ${fmtPct(biggestMover.qoqPct)}, rising from ${fmtUsd(biggestMover.holder.prevValue ?? 0)} to ${fmtUsd(biggestMover.holder.value)} for period ended ${biggestMover.holder.periodEnd}.`,
      deepSummary: `Rapid balance-sheet expansion in operating companies signals fresh corporate treasury allocations beyond the headline ETFs. Because fair-value accounting reflects both spot price moves and net accumulation, checking the underlying Form 10-Q footnotes confirms whether the balance grew through direct purchases or financing.`,
      assignmentTitle: "Check the underlying Form 10-Q footnote",
      assignmentStep: `Search for ${biggestMover.holder.name} on /balance-sheets and open its direct SEC EDGAR filing link to verify how the ${fmtUsd(biggestMover.holder.value)} position was funded.`,
      sourceLabel: "SEC EDGAR XBRL",
      sourceHref: "/balance-sheets",
      sourceCta: "Verify mover on /balance-sheets",
      asOfIso: bsIso,
      asOfLabel: formatEtStamp(bsIso),
    });
  }

  // 7. Hyperliquid & Cross-Chain Flows (live D1 snapshot when available, clean verified fallback otherwise)
  const flowIso = clampIsoToTodayET(live.bridgeUpdatedAt || live.hlUpdatedAt || rwaIso, now);
  const hasLiveBridge = typeof live.bridgeRouteCount === "number" && live.bridgeRouteCount > 0;
  alerts.push({
    id: "flows-hyperliquid-and-bridges",
    track: "flows-rotation",
    trackLabel: "Hyperliquid & Cross-Chain Flows",
    priorityBase: 89,
    headline: hasLiveBridge
      ? `Live money map tracks ${live.bridgeRouteCount} active cross-chain routes alongside Hyperliquid positioning`
      : "Live cross-chain bridge routes, 7-chain $USDC rotation, and Hyperliquid perp positioning",
    tickers: ["$HYPE", "$USDC", "$SOL", "$ETH", "$BTC"],
    metrics: [
      { label: "Bridge Routes", value: hasLiveBridge ? `${live.bridgeRouteCount} active` : "Live D1 feed" },
      { label: "Top Route", value: live.bridgeTopRoute || "Multi-chain USDC" },
      { label: "Hyperliquid Focus", value: live.hlTopTicker || "$BTC / $ETH / $SOL / $HYPE" },
    ],
    conciseSummary: live.hlSummary
      ? `${live.hlSummary} Cross-chain bridge telemetry and 7-chain native-to-$USDC swaps update continuously on the Money Maps desk.`
      : "Cross-chain bridge flows, native-to-$USDC swap pressure across seven major chains, and Hyperliquid long/short positioning update continuously on the live Money Maps desk.",
    deepSummary: live.rotSummary
      ? `${live.rotSummary} Pairing derivatives skew on Hyperliquid ($HYPE, $BTC, $ETH, $SOL) with spot $USDC rotation shows whether traders are hedging risk or rotating fresh collateral onto execution chains.`
      : "When spot sentiment sits in Extreme Fear, watching whether capital bridges into $USDC on Solana, Base, and Arbitrum or opens directional leverage on Hyperliquid ($HYPE) reveals real positioning faster than social commentary.",
    assignmentTitle: "Cross-check $USDC rotation against Hyperliquid skew",
    assignmentStep: "Open /flows, inspect the 7-chain native-to-$USDC rotation panel, and compare it against Hyperliquid long/short positioning by ticker.",
    sourceLabel: "sLv Discovery live flow snapshots",
    sourceHref: "/flows",
    sourceCta: "Open live money maps on /flows",
    asOfIso: flowIso,
    asOfLabel: formatEtStamp(flowIso),
  });

  // 8. Solana Long Tail & Builder Velocity (data/hackathons.json + D1 catalog meta)
  const hackList = (hackathonsSnapshot.hackathons ?? []) as {
    id: string;
    name: string;
    prize: string;
    deadlineLabel: string;
    chain: string;
  }[];
  const longTail = hackList.find((h) => h.id === "long-tail");
  const hackIso = clampIsoToTodayET(hackathonsSnapshot.researchedAt, now);
  const catalogTotal = live.catalogCount && live.catalogCount > 0 ? live.catalogCount : 3492;

  alerts.push({
    id: "long-tail-builder-velocity",
    track: "solana-long-tail",
    trackLabel: "Solana Long Tail & Builders",
    priorityBase: 84,
    headline: `${catalogTotal.toLocaleString("en-US")} indexed builder repos and ${hackList.length} tracked hackathons highlight pre-token shipping velocity`,
    tickers: ["$SOL", "$USDC", "$XLM"],
    metrics: [
      { label: "Indexed Projects", value: catalogTotal.toLocaleString("en-US") },
      { label: "Featured Track", value: longTail ? longTail.name : "Solana Long Tail" },
      { label: "Prize Pool", value: longTail ? longTail.prize : "$125,000+" },
    ],
    conciseSummary: `Our discovery index tracks ${catalogTotal.toLocaleString("en-US")} repositories across Solana and major ecosystems alongside ${hackList.length} active or recently closed hackathons. ${longTail ? `${longTail.name} (${longTail.prize}) has results scheduled for Dec 22, 2026.` : "Builder activity remains concentrated in AI agents and onchain data tools."}`,
    deepSummary: `Commit velocity and hackathon submissions consistently surface infrastructure projects weeks before token launches or exchange listings. Filtering by verified GitHub activity, chain deployment, and public X handles isolates teams shipping working code during risk-off market windows.`,
    assignmentTitle: "Screen active pre-token repositories",
    assignmentStep: "Open /discover or /hackathons/long-tail, sort by highest commit velocity, and shortlist two pre-token projects with live demos and verified X handles.",
    sourceLabel: "GitHub commit index & Hackathon directory",
    sourceHref: "/discover",
    sourceCta: "Screen builders on /discover",
    asOfIso: hackIso,
    asOfLabel: formatEtStamp(hackIso),
  });

  return alerts;
}

export function applyFeedbackAction(
  current: AlertProfile,
  action: AlertFeedbackAction,
  now: Date = new Date(),
): AlertProfile {
  if (action.type === "reset") {
    return {
      ...defaultAlertProfile(),
      updatedAt: now.toISOString(),
    };
  }
  const next: AlertProfile = {
    ...current,
    tracks: [...current.tracks],
    tickers: [...current.tickers],
    trackWeights: { ...current.trackWeights },
    doneIds: [...current.doneIds],
    interactions: current.interactions + 1,
    updatedAt: now.toISOString(),
  };

  if (action.type === "more") {
    next.trackWeights[action.track] = Math.min(30, (next.trackWeights[action.track] ?? 0) + 2);
    if (!next.tracks.includes(action.track)) {
      next.tracks.push(action.track);
    }
  } else if (action.type === "deeper") {
    next.depth = "deep";
    next.trackWeights[action.track] = Math.min(30, (next.trackWeights[action.track] ?? 0) + 1);
  } else if (action.type === "concise") {
    next.depth = "concise";
  } else if (action.type === "done") {
    if (!next.doneIds.includes(action.alertId)) {
      next.doneIds.push(action.alertId);
    }
  } else if (action.type === "undo_done") {
    next.doneIds = next.doneIds.filter((id) => id !== action.alertId);
  }
  return next;
}

export function rankReverseAlerts(
  alerts: ReverseAlert[],
  profile: AlertProfile,
): RankedReverseAlert[] {
  const trackSet = new Set(profile.tracks);
  const tickerSet = new Set(profile.tickers.map((t) => t.toUpperCase()));
  const doneSet = new Set(profile.doneIds);

  return alerts
    .map((alert) => {
      let score = alert.priorityBase;
      const reasons: string[] = [];

      if (alert.spotlight) {
        score += 6;
        reasons.push("Stellar Hacks spotlight");
      }
      if (trackSet.has(alert.track)) {
        score += 22;
        reasons.push(`Matches ${alert.trackLabel} watchlist`);
      }
      const matchedTickers = alert.tickers.filter((t) => tickerSet.has(t.toUpperCase()));
      if (matchedTickers.length > 0) {
        score += matchedTickers.length * 14;
        reasons.push(`Tracks ${matchedTickers.join(", ")}`);
      }
      const learnedWeight = profile.trackWeights[alert.track] ?? 0;
      if (learnedWeight !== 0) {
        score += learnedWeight * 5;
        if (learnedWeight > 0) {
          reasons.push(`Boosted by your feedback (+${learnedWeight})`);
        }
      }

      const completed = doneSet.has(alert.id);
      if (completed) {
        score -= 60;
      }

      return {
        ...alert,
        relevanceScore: score,
        matchReasons: reasons,
        completed,
      };
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
      return b.priorityBase - a.priorityBase;
    });
}
