import rawProof from "@/content/proofs/stellar-testnet-alerts.json";

export type StellarManageDataEntry = {
  key: string;
  value: string;
};

export type StellarTestnetTransaction = {
  label: string;
  hash: string;
  ledger: number;
  createdAt: string;
  memo: string;
  successful: boolean;
  manageData: StellarManageDataEntry[];
  horizonUrl: string;
  explorerUrl: string;
};

export type StellarTestnetProof = {
  network: string;
  networkPassphrase: string;
  horizonUrl: string;
  account: string;
  accountHorizonUrl: string;
  accountExplorerUrl: string;
  anchoredAt: string;
  snapshotDate: string;
  rwaSnapshotSha256: string;
  alertsFeedSha256: string;
  stellarRwaTvlUsd: number;
  globalRwaTvlUsd: number;
  stellarIssuers: {
    name: string;
    slug: string;
    stellarTvlUsd: number;
  }[];
  transactions: StellarTestnetTransaction[];
};

export function getStellarTestnetProof(): StellarTestnetProof {
  return rawProof as StellarTestnetProof;
}
