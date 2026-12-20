"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
} from "lucide-react";
import {
  ALERT_TRACKS,
  WATCHLIST_TICKERS,
  applyFeedbackAction,
  defaultAlertProfile,
  rankReverseAlerts,
  sanitizeProfile,
  type AlertDepth,
  type AlertFeedbackAction,
  type AlertProfile,
  type AlertTrack,
  type ReverseAlert,
} from "@/lib/reverse-alerts";

const STORAGE_KEY = "slv_reverse_alerts_profile_v1";

type Props = {
  initialAlerts: ReverseAlert[];
  initialProfile: AlertProfile;
  signedIn: boolean;
};

export function ReverseAlertsDesk({ initialAlerts, initialProfile, signedIn }: Props) {
  const [profile, setProfile] = useState<AlertProfile>(() => sanitizeProfile(initialProfile));
  const [hydrated, setHydrated] = useState(signedIn);
  const [saving, setSaving] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(true);

  useEffect(() => {
    if (signedIn) {
      setHydrated(true);
      return;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = sanitizeProfile(JSON.parse(raw) as Partial<AlertProfile>);
        setProfile(parsed);
      }
    } catch {
      // Ignore storage read errors in private browsing modes.
    } finally {
      setHydrated(true);
    }
  }, [signedIn]);

  const persistLocal = (next: AlertProfile) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
  };

  const syncRemote = async (next: AlertProfile, action?: AlertFeedbackAction) => {
    if (!signedIn) return;
    setSaving(true);
    try {
      const res = await fetch("/api/reverse-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: next, action }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { profile?: AlertProfile };
        if (payload.profile) {
          setProfile(sanitizeProfile(payload.profile));
        }
      }
    } catch {
      // Keep optimistic state if network hiccups.
    } finally {
      setSaving(false);
    }
  };

  const updateProfile = (updater: (prev: AlertProfile) => AlertProfile, note?: string) => {
    const next = sanitizeProfile(updater(profile));
    next.updatedAt = new Date().toISOString();
    setProfile(next);
    if (note) setStatusNote(note);
    if (signedIn) {
      void syncRemote(next);
    } else {
      persistLocal(next);
    }
  };

  const handleAction = (action: AlertFeedbackAction) => {
    const next = applyFeedbackAction(profile, action);
    setProfile(next);
    if (action.type === "more") {
      const label = ALERT_TRACKS.find((t) => t.id === action.track)?.label ?? action.track;
      setStatusNote(`Boosted ${label} in your feed ranking.`);
    } else if (action.type === "deeper") {
      setStatusNote("Switched briefings to Deep Dive mode and boosted this track.");
    } else if (action.type === "concise") {
      setStatusNote("Switched briefings to 30-second Concise mode.");
    } else if (action.type === "done") {
      setStatusNote("Assignment marked complete and moved below active briefings.");
    } else if (action.type === "undo_done") {
      setStatusNote("Assignment restored to your active queue.");
    } else if (action.type === "reset") {
      setStatusNote("Watchlist and learned weights reset to defaults.");
    }

    if (signedIn) {
      void syncRemote(profile, action);
    } else {
      persistLocal(next);
    }
  };

  const toggleTrack = (track: AlertTrack) => {
    updateProfile(
      (prev) => ({
        ...prev,
        tracks: prev.tracks.includes(track)
          ? prev.tracks.filter((t) => t !== track)
          : [...prev.tracks, track],
        interactions: prev.interactions + 1,
      }),
      "Updated your topic watchlist and re-ranked assignments.",
    );
  };

  const toggleTicker = (ticker: string) => {
    updateProfile(
      (prev) => ({
        ...prev,
        tickers: prev.tickers.includes(ticker)
          ? prev.tickers.filter((t) => t !== ticker)
          : [...prev.tickers, ticker],
        interactions: prev.interactions + 1,
      }),
      `Updated ticker watchlist (${ticker}) and re-ranked assignments.`,
    );
  };

  const setDepth = (depth: AlertDepth) => {
    updateProfile(
      (prev) => ({ ...prev, depth, interactions: prev.interactions + 1 }),
      depth === "deep" ? "Deep Dive mode active across all briefings." : "30-second Concise mode active across all briefings.",
    );
  };

  const ranked = useMemo(() => rankReverseAlerts(initialAlerts, profile), [initialAlerts, profile]);
  const visible = useMemo(
    () => (showCompleted ? ranked : ranked.filter((a) => !a.completed)),
    [ranked, showCompleted],
  );
  const completedCount = ranked.filter((a) => a.completed).length;
  const stellarAlert = ranked.find((a) => a.id === "stellar-rwa-private-credit") ?? ranked[0];

  const topBoostedTracks = Object.entries(profile.trackWeights)
    .filter(([, weight]) => typeof weight === "number" && weight > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 2)
    .map(([track, weight]) => {
      const label = ALERT_TRACKS.find((t) => t.id === track)?.shortLabel ?? track;
      return `${label} (+${weight})`;
    });

  return (
    <div className="space-y-8">
      {/* Stellar Hacks: Full Orbit Flagship Spotlight */}
      {stellarAlert ? (
        <section
          aria-label="Stellar RWA Flagship Briefing"
          className="relative overflow-hidden rounded-3xl border border-teal/35 bg-gradient-to-br from-teal/12 via-card to-card p-6 md:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal/40 bg-teal/15 px-3 py-1 font-mono text-xs uppercase tracking-[0.08em] text-teal">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Stellar Hacks: Full Orbit Spotlight
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Verified {stellarAlert.asOfLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => toggleTrack("stellar-rwa")}
              className="rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium transition-colors hover:border-teal/60 hover:text-teal"
            >
              {profile.tracks.includes("stellar-rwa") ? "Pinned: Stellar RWAs" : "+ Pin Stellar RWAs"}
            </button>
          </div>
          <h2 className="mt-4 font-heading text-2xl font-semibold tracking-tight md:text-3xl">
            {stellarAlert.headline}
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
            {profile.depth === "deep" ? stellarAlert.deepSummary : stellarAlert.conciseSummary}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {stellarAlert.metrics.map((m) => (
              <div key={m.label} className="rounded-xl border border-border/70 bg-background/50 p-3.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted-foreground">{m.label}</p>
                <p className="mt-1 font-heading text-lg font-semibold">{m.value}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal/30 bg-background/60 p-4">
            <div className="space-y-1">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-teal">
                Flagship 1-Step Assignment: {stellarAlert.assignmentTitle}
              </p>
              <p className="text-sm text-foreground">{stellarAlert.assignmentStep}</p>
            </div>
            <Link
              href={stellarAlert.sourceHref}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-teal px-4 py-2 text-xs font-semibold text-black transition-opacity hover:opacity-90"
            >
              {stellarAlert.sourceCta}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      {/* Personalization & Adaptive Learning Controls */}
      <section aria-label="Watchlist and Learning Controls" className="rounded-3xl bg-card p-5 edge md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-teal" aria-hidden="true" />
            <h2 className="font-heading text-lg font-semibold">Personalize your Reverse Alerts</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">
              {signedIn ? (saving ? "Syncing to account..." : "Saved to your account") : "Saved in this browser"}
            </span>
            {!signedIn ? (
              <Link href="/login" className="text-teal underline underline-offset-4">
                Sign in to sync
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {/* Topics */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
              1. Pick tracks to prioritize
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALERT_TRACKS.map((track) => {
                const active = profile.tracks.includes(track.id);
                const weight = profile.trackWeights[track.id] ?? 0;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => toggleTrack(track.id)}
                    aria-pressed={active}
                    className={
                      active
                        ? "rounded-full border border-teal bg-teal/15 px-3.5 py-1.5 text-xs font-medium text-teal transition-colors"
                        : "rounded-full border border-border bg-background/40 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-teal/50 hover:text-foreground"
                    }
                  >
                    {track.label}
                    {weight > 0 ? <span className="ml-1.5 font-mono text-[11px]">+{weight}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tickers */}
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
              2. Pick tickers for your watchlist
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {WATCHLIST_TICKERS.map((ticker) => {
                const active = profile.tickers.includes(ticker);
                return (
                  <button
                    key={ticker}
                    type="button"
                    onClick={() => toggleTicker(ticker)}
                    aria-pressed={active}
                    className={
                      active
                        ? "rounded-lg border border-teal bg-teal/15 px-2.5 py-1 font-mono text-xs font-semibold text-teal transition-colors"
                        : "rounded-lg border border-border bg-background/40 px-2.5 py-1 font-mono text-xs text-muted-foreground transition-colors hover:border-teal/50 hover:text-foreground"
                    }
                  >
                    {ticker}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Depth & Learning Status */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                Depth:
              </span>
              <button
                type="button"
                onClick={() => setDepth("concise")}
                aria-pressed={profile.depth === "concise"}
                className={
                  profile.depth === "concise"
                    ? "rounded-full border border-teal bg-teal/15 px-3 py-1 text-xs font-medium text-teal"
                    : "rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
                }
              >
                Concise (30s)
              </button>
              <button
                type="button"
                onClick={() => setDepth("deep")}
                aria-pressed={profile.depth === "deep"}
                className={
                  profile.depth === "deep"
                    ? "rounded-full border border-teal bg-teal/15 px-3 py-1 text-xs font-medium text-teal"
                    : "rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
                }
              >
                Deep Dive
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono text-muted-foreground" data-learning-meter>
                {hydrated ? `${profile.interactions} interactions · ${completedCount}/${ranked.length} done` : "Loading preferences..."}
                {topBoostedTracks.length > 0 ? ` · Learned focus: ${topBoostedTracks.join(", ")}` : ""}
              </span>
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                {showCompleted ? "Hide done" : "Show done"}
              </button>
              <button
                type="button"
                onClick={() => handleAction({ type: "reset" })}
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>

          {statusNote ? (
            <p className="rounded-xl border border-teal/25 bg-teal/5 px-3 py-2 text-xs text-teal" role="status">
              {statusNote}
            </p>
          ) : null}
        </div>
      </section>

      {/* Ranked Briefings & Assignments List */}
      <section aria-label="Active Reverse Alerts" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Ranked for your desk</p>
            <h2 className="font-heading text-2xl font-semibold">
              {visible.length} live briefings &amp; research assignments
            </h2>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            Every signal links directly to verified on-site data
          </p>
        </div>

        <div className="grid gap-5">
          {visible.map((alert, idx) => (
            <article
              key={alert.id}
              data-alert-card={alert.id}
              className={
                alert.completed
                  ? "rounded-2xl border border-border/50 bg-card/50 p-5 opacity-75 transition-all md:p-6"
                  : "rounded-2xl bg-card p-5 edge transition-all md:p-6"
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">#{idx + 1}</span>
                  <span className="rounded-full border border-teal/35 bg-teal/10 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-teal">
                    {alert.trackLabel}
                  </span>
                  {alert.tickers.map((t) => (
                    <span
                      key={t}
                      className="rounded-md bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-foreground"
                    >
                      {t}
                    </span>
                  ))}
                  {alert.completed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal/15 px-2.5 py-0.5 font-mono text-[11px] text-teal">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      Done
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-xs text-muted-foreground">
                  {alert.sourceLabel} · {alert.asOfLabel}
                </span>
              </div>

              {alert.matchReasons.length > 0 ? (
                <p className="mt-2 font-mono text-[11px] text-teal">
                  Why ranked here: {alert.matchReasons.join(" · ")}
                </p>
              ) : null}

              <h3 className="mt-2.5 font-heading text-xl font-semibold tracking-tight">
                {alert.headline}
              </h3>

              <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                {alert.metrics.map((m) => (
                  <div key={m.label} className="rounded-xl bg-background/40 px-3 py-2.5 border border-border/60">
                    <p className="font-mono text-[11px] uppercase tracking-[0.05em] text-muted-foreground">
                      {m.label}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold">{m.value}</p>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                {profile.depth === "deep" ? alert.deepSummary : alert.conciseSummary}
              </p>

              {/* Concrete 1-Step Assignment */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal/25 bg-teal/5 p-3.5">
                <div className="space-y-0.5">
                  <p className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-teal">
                    <Compass className="size-3.5" aria-hidden="true" />
                    Assignment: {alert.assignmentTitle}
                  </p>
                  <p className="text-sm text-foreground">{alert.assignmentStep}</p>
                </div>
                <Link
                  href={alert.sourceHref}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-teal underline underline-offset-4 hover:opacity-80"
                >
                  {alert.sourceCta}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>

              {/* Adaptive Feedback Bar */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3.5">
                <button
                  type="button"
                  onClick={() => handleAction({ type: "more", alertId: alert.id, track: alert.track })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/40 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-teal/60 hover:text-teal"
                >
                  <ThumbsUp className="size-3" aria-hidden="true" />
                  More like this
                </button>
                {profile.depth === "concise" ? (
                  <button
                    type="button"
                    onClick={() => handleAction({ type: "deeper", alertId: alert.id, track: alert.track })}
                    className="rounded-full border border-border bg-background/40 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-teal/60 hover:text-teal"
                  >
                    Too basic · Go deeper
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAction({ type: "concise", alertId: alert.id, track: alert.track })}
                    className="rounded-full border border-border bg-background/40 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-teal/60 hover:text-teal"
                  >
                    Keep concise (30s)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    handleAction({
                      type: alert.completed ? "undo_done" : "done",
                      alertId: alert.id,
                      track: alert.track,
                    })
                  }
                  className={
                    alert.completed
                      ? "ml-auto inline-flex items-center gap-1.5 rounded-full border border-teal/50 bg-teal/15 px-3 py-1 text-xs font-medium text-teal"
                      : "ml-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-background/40 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-teal/60 hover:text-teal"
                  }
                >
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  {alert.completed ? "Completed (undo)" : "Mark done"}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
