"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import type { StellarTestnetProof } from "@/lib/stellar-testnet-proof";

type Props = {
  proof: StellarTestnetProof;
};

function shortHash(value: string, head = 8, tail = 6): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export function StellarTestnetProofPanel({ proof }: Props) {
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    status: "idle" | "ok" | "error";
    message: string;
  }>({ status: "idle", message: "" });

  const handleLiveVerify = async () => {
    setVerifying(true);
    setVerifyResult({ status: "idle", message: "" });
    try {
      const res = await fetch(proof.accountHorizonUrl, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        setVerifyResult({
          status: "error",
          message: `Horizon returned HTTP ${res.status}. Open the explorer links directly to inspect.`,
        });
        return;
      }
      const data = (await res.json()) as {
        id?: string;
        sequence?: string;
        data?: Record<string, string>;
      };
      const rwaB64 = data.data?.slv_rwa_snapshot_sha256;
      const feedB64 = data.data?.slv_alerts_feed_sha256;
      const rwaOnchain = rwaB64 ? atob(rwaB64) : "";
      const feedOnchain = feedB64 ? atob(feedB64) : "";
      const rwaMatch = rwaOnchain === proof.rwaSnapshotSha256;
      const feedMatch = feedOnchain === proof.alertsFeedSha256;

      if (rwaMatch && feedMatch) {
        setVerifyResult({
          status: "ok",
          message: `Live Horizon match confirmed for account ${shortHash(proof.account, 6, 6)}: both RWA snapshot and Reverse Alerts feed SHA-256 digests match onchain ManageData entries.`,
        });
      } else {
        setVerifyResult({
          status: "error",
          message: "Account loaded from Horizon, but onchain ManageData digests differed from the local proof artifact.",
        });
      }
    } catch {
      setVerifyResult({
        status: "error",
        message: "Browser request to Horizon Testnet did not complete. Use the Horizon JSON or Stellar Expert links directly.",
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section
      aria-label="Verified on Stellar Testnet"
      className="rounded-xl border border-teal/35 bg-card/80 p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal/40 bg-teal/10 px-3 py-1 text-xs font-medium text-teal">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Verified on {proof.network}
          </div>
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            Onchain Reverse Alerts and Stellar RWA Snapshot Attestations
          </h2>
          <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
            Canonical SHA-256 digests of the Stellar private credit RWA snapshot, Reverse Alerts briefing feed, and issuer breakdown are anchored on {proof.network} via ManageData operations and MEMO_TEXT transactions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLiveVerify}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-full border border-teal/50 bg-teal/10 px-3.5 py-1.5 text-xs font-medium text-teal transition-colors hover:bg-teal/20 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${verifying ? "animate-spin" : ""}`} aria-hidden="true" />
            {verifying ? "Checking Horizon..." : "Verify on Horizon"}
          </button>
          <a
            href={proof.accountExplorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/50 px-3.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-teal/50 hover:text-foreground"
          >
            Account on Stellar Expert
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
          <a
            href={proof.accountHorizonUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/50 px-3.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-teal/50 hover:text-foreground"
          >
            Horizon Account JSON
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </div>
      </div>

      {verifyResult.status !== "idle" && (
        <div
          className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
            verifyResult.status === "ok"
              ? "border-teal/40 bg-teal/10 text-teal"
              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
          }`}
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{verifyResult.message}</span>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border/60 bg-background/40 p-3">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Testnet Account</p>
          <p className="mt-1 font-mono text-xs text-foreground" title={proof.account}>
            {shortHash(proof.account, 10, 8)}
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-background/40 p-3">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">RWA Snapshot SHA-256</p>
          <p className="mt-1 font-mono text-xs text-foreground" title={proof.rwaSnapshotSha256}>
            {shortHash(proof.rwaSnapshotSha256, 12, 8)}
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-background/40 p-3">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Alerts Feed SHA-256</p>
          <p className="mt-1 font-mono text-xs text-foreground" title={proof.alertsFeedSha256}>
            {shortHash(proof.alertsFeedSha256, 12, 8)}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {proof.transactions.map((tx) => (
          <div
            key={tx.hash}
            className="flex flex-col justify-between rounded-lg border border-border/60 bg-background/40 p-3.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{tx.label}</span>
                <span className="rounded bg-teal/15 px-1.5 py-0.5 font-mono text-[10px] text-teal">
                  Ledger #{tx.ledger}
                </span>
              </div>
              <p className="font-mono text-[11px] text-muted-foreground" title={tx.memo}>
                Memo: {tx.memo}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground" title={tx.hash}>
                Tx: {shortHash(tx.hash, 10, 8)}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border/50 pt-2.5 text-[11px]">
              <a
                href={tx.explorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
              >
                Stellar Expert
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
              <a
                href={tx.horizonUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
              >
                Horizon JSON
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
