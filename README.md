# sLv Discovery Reverse Alerts (Stellar Hacks: Full Orbit)

Verified 30-second market briefings and one-step research assignments with a Stellar private credit RWA spotlight, an adaptive learning loop, and onchain Stellar Testnet attestations.

## Live Deployment

- **Reverse Alerts App:** https://slvdiscovery.com/alerts
- **Read-Only & Adaptive JSON API:** https://slvdiscovery.com/api/reverse-alerts
- **Stellar & Global RWA Data Page:** https://slvdiscovery.com/rwa

## What It Does and Who It Is For

Active traders, onchain researchers, and institutional analysts waste hours switching between macro calendars, SEC filings, DeFiLlama tables, and derivatives dashboards. Reverse Alerts turns verified snapshots into eight 30-second plain-English briefings paired with one concrete verification assignment.

- **Stellar Private Credit RWA Spotlight:** Tracks **$6.89M** ($6,894,877) in verified Stellar private credit RWA TVL across three issuers: **Defa By InvoiceMate** ($4.01M), **Huma** ($2.73M), and **Untangled RWA** ($151.5K), benchmarked against **$2.22B** ($2,221,127,645) in global RWA TVL across 199 protocols.
- **Adaptive Learning Loop:** Visitors pin tracks and tickers (`$XLM`, `$USDC`, `$SOL`, `$BTC`, `$ETH`, `$HYPE`, `$MSTR`, `$HOOD`), toggle between **Concise (30s)** and **Deep Dive**, and click `More like this`, `Too basic · Go deeper`, `Mark done`, or `Reset` to re-rank the feed live. Preferences persist in Cloudflare D1 for signed-in users and `localStorage` for visitors.
- **Agent-Ready JSON Endpoint:** `GET /api/reverse-alerts` returns ranked briefings alongside the `stellar_testnet_proof` object with zero external network latency on render.

## Verified Stellar Testnet Proofs

Canonical SHA-256 digests of the Stellar RWA snapshot, the Reverse Alerts briefing feed, and the Stellar issuer breakdown are anchored on **Stellar Testnet** (`Test SDF Network ; September 2015`) using native Ed25519 signing, `ManageData` operations, and `MEMO_TEXT` memos.

- **Testnet Account:** `GBGPNNKVEM44JV23R5HZAEQK36NCC5GIFFSHGDYT4L5SF53DFE5T4XNL`
  - Stellar Expert: https://stellar.expert/explorer/testnet/account/GBGPNNKVEM44JV23R5HZAEQK36NCC5GIFFSHGDYT4L5SF53DFE5T4XNL
  - Horizon API: https://horizon-testnet.stellar.org/accounts/GBGPNNKVEM44JV23R5HZAEQK36NCC5GIFFSHGDYT4L5SF53DFE5T4XNL
- **RWA Snapshot SHA-256:** `3b7b82fb9d825fa831f1c9f14b1d01446b7b69cb81e79175c24698550fb75e92`
- **Alerts Feed SHA-256:** `3b0eae9a21c1c60b29a035f7cbfdaef36c2dc108370fa8cfd1df057d75c91558`

### Confirmed Stellar Testnet Transactions

| Attestation | Ledger | Memo | Transaction Hash | Explorer |
| --- | --- | --- | --- | --- |
| Stellar RWA Snapshot Anchor | `6343745` | `SLV-ALERTS:2026-12-19:3b7b82` | `f4affe38ad9f930dce513186e7930fe6f19e3212f4f9e235ad1e25370b1a97e0` | [Stellar Expert](https://stellar.expert/explorer/testnet/tx/f4affe38ad9f930dce513186e7930fe6f19e3212f4f9e235ad1e25370b1a97e0) / [Horizon](https://horizon-testnet.stellar.org/transactions/f4affe38ad9f930dce513186e7930fe6f19e3212f4f9e235ad1e25370b1a97e0) |
| Reverse Alerts Feed Anchor | `6343746` | `SLV-FEED:2026-12-19:3b0eae9a` | `93902aa80ea2a559702eeae125b9096c1f5d9fd165eebdb8bea2e3fad9067514` | [Stellar Expert](https://stellar.expert/explorer/testnet/tx/93902aa80ea2a559702eeae125b9096c1f5d9fd165eebdb8bea2e3fad9067514) / [Horizon](https://horizon-testnet.stellar.org/transactions/93902aa80ea2a559702eeae125b9096c1f5d9fd165eebdb8bea2e3fad9067514) |
| Stellar RWA Issuer Attestation | `6343747` | `SLV-ISSUERS:2026-12-19` | `240e9cc2e068d65d650cc3149224c7d5dc9d2892b0c9c5676b12f4259598833c` | [Stellar Expert](https://stellar.expert/explorer/testnet/tx/240e9cc2e068d65d650cc3149224c7d5dc9d2892b0c9c5676b12f4259598833c) / [Horizon](https://horizon-testnet.stellar.org/transactions/240e9cc2e068d65d650cc3149224c7d5dc9d2892b0c9c5676b12f4259598833c) |

### Independent Verification via curl

```bash
# Verify transaction 1 on Stellar Horizon Testnet
curl -s https://horizon-testnet.stellar.org/transactions/f4affe38ad9f930dce513186e7930fe6f19e3212f4f9e235ad1e25370b1a97e0 | jq '{hash, ledger, successful, memo}'

# Inspect live ManageData entries on the Testnet account
curl -s https://horizon-testnet.stellar.org/accounts/GBGPNNKVEM44JV23R5HZAEQK36NCC5GIFFSHGDYT4L5SF53DFE5T4XNL | jq '.data | map_values(@base64d)'
```

## Anchor a New Proof on Stellar Testnet Locally

The anchor script (`scripts/stellar-testnet-anchor.ts`) uses Node's built-in Ed25519 cryptography and a lightweight Stellar V1 Transaction XDR encoder with zero external Stellar SDK bloat.

```bash
# Requires Node.js 20+ (tested on Node 24)
npm install

# Generate a fresh local Stellar Testnet keypair (saved outside the repo),
# fund via Friendbot, submit 3 ManageData + MemoText transactions, and
# update content/proofs/stellar-testnet-alerts.json:
STELLAR_KEY_FILE=/tmp/my-stellar-testnet-key.txt npm run anchor:testnet
```

## Repository Structure

```
app/
  alerts/page.tsx                     # Next.js App Router page for /alerts
  api/reverse-alerts/route.ts         # GET/POST adaptive ranking + stellar_testnet_proof API
components/
  reverse-alerts-desk.tsx             # Interactive watchlist, depth toggle, and feedback loop UI
  stellar-testnet-proof-panel.tsx     # Onchain Stellar Testnet proof panel with live Horizon verification
content/
  proofs/stellar-testnet-alerts.json  # Public verifiable Stellar Testnet proof artifact
data/                                 # Public market snapshot inputs (RWA, macro, SEC, mood, hackathons)
lib/
  reverse-alerts.ts                   # Briefing builder, sanitizer, and adaptive ranking engine
  reverse-alerts-store.ts             # Cloudflare D1 profile/event persistence
  stellar-testnet-proof.ts            # Typed loader for the Stellar Testnet proof artifact
migrations/
  0013_reverse_alerts.sql             # Cloudflare D1 schema for profiles and feedback events
scripts/
  stellar-testnet-anchor.ts           # Zero-bloat Stellar Testnet Friendbot + XDR ManageData anchor
tests/
  reverse-alerts.test.ts              # Unit tests for ranking, persistence, and Stellar Testnet proof
```

## License

MIT License. See [LICENSE](./LICENSE).
