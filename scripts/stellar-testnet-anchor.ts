#!/usr/bin/env tsx
/**
 * Stellar Testnet Anchor for sLv Discovery Reverse Alerts (Stellar Hacks: Full Orbit).
 *
 * - Uses Node's built-in Ed25519 crypto and minimal Stellar XDR encoding (zero SDK bloat).
 * - Generates or loads a dedicated Stellar Testnet keypair stored strictly outside the repo
 *   (default: /home/box/wallets/stellar-testnet-anchor.txt, chmod 600).
 * - Funds the account on Stellar Testnet via Friendbot when not yet funded.
 * - Submits 3 verifiable ManageData + MemoText transactions to Stellar Horizon Testnet.
 * - Confirms every transaction via Horizon GET /transactions/<hash> and writes the public
 *   verification artifact (zero secrets) to content/proofs/stellar-testnet-alerts.json.
 *
 * Usage:
 *   npx tsx scripts/stellar-testnet-anchor.ts
 *   STELLAR_KEY_FILE=/path/to/testnet-key.txt npx tsx scripts/stellar-testnet-anchor.ts
 */

import {
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  sign as cryptoSign,
  type KeyObject,
} from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const HORIZON_URL = "https://horizon-testnet.stellar.org";
const FRIENDBOT_URL = "https://friendbot.stellar.org";
const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
const NETWORK_ID = createHash("sha256").update(NETWORK_PASSPHRASE, "utf8").digest();

const DEFAULT_KEY_FILE = process.env.STELLAR_KEY_FILE || "/home/box/wallets/stellar-testnet-anchor.txt";
const PROOF_OUT_PATH = path.join(process.cwd(), "content/proofs/stellar-testnet-alerts.json");
const RWA_PATH = path.join(process.cwd(), "data/rwa-snapshot.json");

// ---- StrKey (RFC 4648 Base32 + CRC16-XMODEM) ----

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function crc16xmodem(buf: Buffer): number {
  let crc = 0x0000;
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of str.toUpperCase()) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function strKeyEncode(versionByte: number, payload: Buffer): string {
  const versioned = Buffer.concat([Buffer.from([versionByte]), payload]);
  const checksum = Buffer.alloc(2);
  checksum.writeUInt16LE(crc16xmodem(versioned), 0);
  return base32Encode(Buffer.concat([versioned, checksum]));
}

function strKeyDecode(expectedVersion: number, encoded: string): Buffer {
  const raw = base32Decode(encoded);
  if (raw.length !== 35) throw new Error("Invalid StrKey length");
  if (raw[0] !== expectedVersion) throw new Error("Unexpected StrKey version byte");
  const versioned = raw.subarray(0, 33);
  const expectedCrc = raw.readUInt16LE(33);
  if (crc16xmodem(versioned) !== expectedCrc) throw new Error("Invalid StrKey checksum");
  return raw.subarray(1, 33);
}

const VERSION_ED25519_PUBLIC_KEY = 6 << 3; // 0x30 -> 'G'
const VERSION_ED25519_SECRET_SEED = 18 << 3; // 0x90 -> 'S'

// PKCS#8 prefix for raw 32-byte Ed25519 seed
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

interface StellarKeypair {
  publicKey: string;
  rawPublicKey: Buffer;
  privateKey: KeyObject;
}

function keypairFromSeed(rawSeed: Buffer): StellarKeypair {
  const pkcs8 = Buffer.concat([ED25519_PKCS8_PREFIX, rawSeed]);
  const privateKey = createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" });
  // Derive public key via JWK export (returns base64url 'x' = 32-byte raw pubkey)
  const jwk = privateKey.export({ format: "jwk" }) as { x?: string };
  if (!jwk.x) throw new Error("Failed to derive Ed25519 public key");
  const rawPublicKey = Buffer.from(jwk.x, "base64url");
  const publicKey = strKeyEncode(VERSION_ED25519_PUBLIC_KEY, rawPublicKey);
  return { publicKey, rawPublicKey, privateKey };
}

function loadOrCreateTestnetKeypair(keyFile: string): StellarKeypair {
  if (existsSync(keyFile)) {
    const content = readFileSync(keyFile, "utf8");
    const secretLine = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith("STELLAR_TESTNET_SECRET="));
    if (secretLine) {
      const secret = secretLine.slice("STELLAR_TESTNET_SECRET=".length).trim();
      const rawSeed = strKeyDecode(VERSION_ED25519_SECRET_SEED, secret);
      return keypairFromSeed(rawSeed);
    }
  }

  const { privateKey } = generateKeyPairSync("ed25519");
  const jwk = privateKey.export({ format: "jwk" }) as { d?: string; x?: string };
  if (!jwk.d || !jwk.x) throw new Error("Failed to generate Ed25519 keypair");
  const rawSeed = Buffer.from(jwk.d, "base64url");
  const rawPublicKey = Buffer.from(jwk.x, "base64url");
  const publicKey = strKeyEncode(VERSION_ED25519_PUBLIC_KEY, rawPublicKey);
  const secretSeed = strKeyEncode(VERSION_ED25519_SECRET_SEED, rawSeed);

  mkdirSync(path.dirname(keyFile), { recursive: true });
  const fileBody = [
    "# Dedicated Stellar Testnet anchor keypair for sLv Discovery Reverse Alerts",
    "# TESTNET ONLY - NEVER COMMIT TO GIT",
    `STELLAR_TESTNET_PUBLIC=${publicKey}`,
    `STELLAR_TESTNET_SECRET=${secretSeed}`,
    `CREATED_AT=${new Date().toISOString()}`,
    "",
  ].join("\n");
  writeFileSync(keyFile, fileBody, { mode: 0o600 });
  chmodSync(keyFile, 0o600);

  return { publicKey, rawPublicKey, privateKey };
}

// ---- Minimal Stellar V1 Transaction XDR ----

function xdrUint32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0, 0);
  return b;
}

function xdrInt64(n: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigInt64BE(n, 0);
  return b;
}

function xdrOpaque(data: Buffer): Buffer {
  const padLen = (4 - (data.length % 4)) % 4;
  return Buffer.concat([xdrUint32(data.length), data, Buffer.alloc(padLen)]);
}

function xdrString(text: string): Buffer {
  return xdrOpaque(Buffer.from(text, "utf8"));
}

interface ManageDataEntry {
  key: string;
  value: string;
}

function encodeManageDataOp(entry: ManageDataEntry): Buffer {
  const keyBytes = Buffer.from(entry.key, "utf8");
  const valBytes = Buffer.from(entry.value, "utf8");
  if (keyBytes.length > 64) throw new Error(`ManageData key exceeds 64 bytes: ${entry.key}`);
  if (valBytes.length > 64) throw new Error(`ManageData value exceeds 64 bytes: ${entry.key}`);

  return Buffer.concat([
    xdrUint32(0), // sourceAccount: optional MuxedAccount = absent
    xdrUint32(10), // OperationType.MANAGE_DATA = 10
    xdrOpaque(keyBytes), // dataName: string64
    xdrUint32(1), // dataValue: optional DataValue = present
    xdrOpaque(valBytes), // DataValue: opaque<64>
  ]);
}

function buildSignedTransactionXdr(params: {
  keypair: StellarKeypair;
  sequence: bigint;
  memoText: string;
  entries: ManageDataEntry[];
  feePerOp?: number;
}): { envelopeBase64: string; txHashHex: string } {
  const memoBytes = Buffer.from(params.memoText, "utf8");
  if (memoBytes.length > 28) {
    throw new Error(`Memo text exceeds 28 bytes (${memoBytes.length}): ${params.memoText}`);
  }

  const fee = (params.feePerOp ?? 200) * params.entries.length;
  const txXdr = Buffer.concat([
    xdrUint32(0), // MuxedAccount: KEY_TYPE_ED25519
    params.keypair.rawPublicKey,
    xdrUint32(fee),
    xdrInt64(params.sequence),
    xdrUint32(0), // Preconditions: PRECOND_NONE
    xdrUint32(1), // Memo: MEMO_TEXT
    xdrString(params.memoText),
    xdrUint32(params.entries.length),
    ...params.entries.map(encodeManageDataOp),
    xdrUint32(0), // TransactionExt: v0
  ]);

  const payloadToHash = Buffer.concat([
    NETWORK_ID,
    xdrUint32(2), // ENVELOPE_TYPE_TX = 2
    txXdr,
  ]);
  const txHash = createHash("sha256").update(payloadToHash).digest();
  const signature = cryptoSign(null, txHash, params.keypair.privateKey);
  const hint = params.keypair.rawPublicKey.subarray(28, 32);

  const envelopeXdr = Buffer.concat([
    xdrUint32(2), // ENVELOPE_TYPE_TX = 2
    txXdr,
    xdrUint32(1), // 1 DecoratedSignature
    hint,
    xdrOpaque(signature),
  ]);

  return {
    envelopeBase64: envelopeXdr.toString("base64"),
    txHashHex: txHash.toString("hex"),
  };
}

// ---- Horizon Helpers ----

async function ensureFundedOnTestnet(publicKey: string): Promise<{ fundedNow: boolean; sequence: bigint }> {
  const check = await fetch(`${HORIZON_URL}/accounts/${publicKey}`);
  if (check.ok) {
    const data = (await check.json()) as { sequence: string };
    return { fundedNow: false, sequence: BigInt(data.sequence) };
  }
  if (check.status !== 404) {
    throw new Error(`Unexpected Horizon account check status: ${check.status}`);
  }

  const fb = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`);
  if (!fb.ok) {
    const body = await fb.text();
    throw new Error(`Friendbot funding failed (${fb.status}): ${body.slice(0, 300)}`);
  }

  const after = await fetch(`${HORIZON_URL}/accounts/${publicKey}`);
  if (!after.ok) {
    throw new Error(`Horizon account lookup after Friendbot failed: ${after.status}`);
  }
  const data = (await after.json()) as { sequence: string };
  return { fundedNow: true, sequence: BigInt(data.sequence) };
}

interface SubmittedTx {
  label: string;
  hash: string;
  ledger: number;
  createdAt: string;
  memo: string;
  successful: boolean;
  manageData: ManageDataEntry[];
  horizonUrl: string;
  explorerUrl: string;
}

async function submitAndVerifyTx(params: {
  label: string;
  keypair: StellarKeypair;
  sequence: bigint;
  memoText: string;
  entries: ManageDataEntry[];
}): Promise<SubmittedTx> {
  const { envelopeBase64, txHashHex } = buildSignedTransactionXdr({
    keypair: params.keypair,
    sequence: params.sequence,
    memoText: params.memoText,
    entries: params.entries,
  });

  const body = new URLSearchParams({ tx: envelopeBase64 });
  const res = await fetch(`${HORIZON_URL}/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Horizon submit failed for ${params.label} (${res.status}): ${errText.slice(0, 600)}`);
  }

  // Independently verify via Horizon GET /transactions/<hash>
  const verifyRes = await fetch(`${HORIZON_URL}/transactions/${txHashHex}`);
  if (!verifyRes.ok) {
    throw new Error(`Horizon verification failed for ${txHashHex}: HTTP ${verifyRes.status}`);
  }
  const verified = (await verifyRes.json()) as {
    hash: string;
    ledger: number;
    created_at: string;
    memo?: string;
    successful: boolean;
  };

  if (!verified.successful) {
    throw new Error(`Transaction ${txHashHex} was not successful on Stellar Testnet`);
  }

  return {
    label: params.label,
    hash: verified.hash,
    ledger: verified.ledger,
    createdAt: verified.created_at,
    memo: verified.memo ?? params.memoText,
    successful: verified.successful,
    manageData: params.entries,
    horizonUrl: `${HORIZON_URL}/transactions/${verified.hash}`,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${verified.hash}`,
  };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return (
    "{" +
    keys
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`)
      .join(",") +
    "}"
  );
}

async function main() {
  const rwaRaw = JSON.parse(readFileSync(RWA_PATH, "utf8")) as {
    fetchedAt?: string;
    protocols?: Array<{
      name: string;
      slug: string;
      tvl: number | null;
      chains?: Record<string, number>;
    }>;
  };
  const protocols = rwaRaw.protocols ?? [];
  const globalRwaTvlUsd = Math.round(
    protocols.reduce((sum, p) => sum + (typeof p.tvl === "number" ? p.tvl : 0), 0),
  );
  const stellarIssuers = protocols
    .map((p) => {
      const tvl = Object.entries(p.chains ?? {})
        .filter(([k]) => k.toLowerCase().includes("stellar"))
        .reduce((sum, [, v]) => sum + Number(v || 0), 0);
      return { name: p.name, slug: p.slug, stellarTvlUsd: Math.round(tvl) };
    })
    .filter((r) => r.stellarTvlUsd > 0)
    .sort((a, b) => b.stellarTvlUsd - a.stellarTvlUsd);

  const stellarTotalTvlUsd = stellarIssuers.reduce((sum, r) => sum + r.stellarTvlUsd, 0);

  const rwaSnapshotCanonical = canonicalJson({
    fetchedAt: rwaRaw.fetchedAt ?? null,
    globalRwaTvlUsd,
    protocolCount: protocols.length,
    stellarTotalTvlUsd,
    stellarIssuers,
  });
  const rwaSnapshotSha256 = createHash("sha256").update(rwaSnapshotCanonical, "utf8").digest("hex");

  const { buildReverseAlerts } = await import("../lib/reverse-alerts");
  const alerts = buildReverseAlerts({});
  const alertsFeedCanonical = canonicalJson(
    alerts.map((a) => ({
      id: a.id,
      track: a.track,
      headline: a.headline,
      tickers: a.tickers,
      metrics: a.metrics,
      asOfIso: a.asOfIso,
    })),
  );
  const alertsFeedSha256 = createHash("sha256").update(alertsFeedCanonical, "utf8").digest("hex");

  const dateTag = "2026-12-19";
  const keypair = loadOrCreateTestnetKeypair(DEFAULT_KEY_FILE);
  console.log(`Stellar Testnet account: ${keypair.publicKey}`);

  const { fundedNow, sequence } = await ensureFundedOnTestnet(keypair.publicKey);
  console.log(fundedNow ? "Account funded via Stellar Testnet Friendbot." : "Account already funded on Stellar Testnet.");

  let nextSeq = sequence + 1n;
  const transactions: SubmittedTx[] = [];

  // Transaction 1: Stellar RWA Snapshot Hash + TVL readings
  const tx1 = await submitAndVerifyTx({
    label: "Stellar RWA Snapshot Anchor",
    keypair,
    sequence: nextSeq,
    memoText: `SLV-ALERTS:${dateTag}:${rwaSnapshotSha256.slice(0, 6)}`,
    entries: [
      { key: "slv_rwa_snapshot_sha256", value: rwaSnapshotSha256 },
      { key: "slv_stellar_rwa_tvl_usd", value: String(stellarTotalTvlUsd) },
      { key: "slv_global_rwa_tvl_usd", value: String(globalRwaTvlUsd) },
    ],
  });
  transactions.push(tx1);
  console.log(`[1/3] Confirmed ${tx1.label}: ${tx1.hash} (ledger ${tx1.ledger})`);
  nextSeq += 1n;

  // Transaction 2: Reverse Alerts Feed Digest Anchor
  const tx2 = await submitAndVerifyTx({
    label: "Reverse Alerts Feed Anchor",
    keypair,
    sequence: nextSeq,
    memoText: `SLV-FEED:${dateTag}:${alertsFeedSha256.slice(0, 8)}`,
    entries: [
      { key: "slv_alerts_feed_sha256", value: alertsFeedSha256 },
      { key: "slv_alerts_count", value: String(alerts.length) },
      { key: "slv_alerts_url", value: "https://slvdiscovery.com/alerts" },
    ],
  });
  transactions.push(tx2);
  console.log(`[2/3] Confirmed ${tx2.label}: ${tx2.hash} (ledger ${tx2.ledger})`);
  nextSeq += 1n;

  // Transaction 3: Stellar Private Credit Issuer Breakdown Attestation
  const issuerEntries: ManageDataEntry[] = stellarIssuers.slice(0, 3).map((issuer, idx) => ({
    key: `slv_stellar_issuer_${idx + 1}`,
    value: `${issuer.name}:${issuer.stellarTvlUsd}`.slice(0, 64),
  }));
  const tx3 = await submitAndVerifyTx({
    label: "Stellar RWA Issuer Attestation",
    keypair,
    sequence: nextSeq,
    memoText: `SLV-ISSUERS:${dateTag}`,
    entries: issuerEntries,
  });
  transactions.push(tx3);
  console.log(`[3/3] Confirmed ${tx3.label}: ${tx3.hash} (ledger ${tx3.ledger})`);

  const proofArtifact = {
    network: "Stellar Testnet",
    networkPassphrase: NETWORK_PASSPHRASE,
    horizonUrl: HORIZON_URL,
    account: keypair.publicKey,
    accountHorizonUrl: `${HORIZON_URL}/accounts/${keypair.publicKey}`,
    accountExplorerUrl: `https://stellar.expert/explorer/testnet/account/${keypair.publicKey}`,
    anchoredAt: new Date().toISOString(),
    snapshotDate: dateTag,
    rwaSnapshotSha256,
    alertsFeedSha256,
    stellarRwaTvlUsd: stellarTotalTvlUsd,
    globalRwaTvlUsd,
    stellarIssuers,
    transactions,
  };

  mkdirSync(path.dirname(PROOF_OUT_PATH), { recursive: true });
  writeFileSync(PROOF_OUT_PATH, JSON.stringify(proofArtifact, null, 2) + "\n", "utf8");
  console.log(`Saved public Stellar Testnet proof to ${PROOF_OUT_PATH}`);
}

main().catch((err) => {
  console.error("Stellar Testnet anchor failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
