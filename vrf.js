// MagicBlock VRF wiring (client side).
// On-chain: program `request_shock` CPIs the VRF program with callback
// `callback_shock`; the oracle fulfills with proof-verified randomness and
// the callback stores seed/shock_token/shock_dir/shock_bps in Player state.
// This module mirrors that derivation exactly so the client round and the
// on-chain state agree byte-for-byte (provably fair, reproducible).

export const PROGRAM_ID = "4bZEwWFau5MUC8K1VMMixdpVb1StsAMRxDuFdBbPK3tn";
export const VRF_QUEUE_DEVNET = "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh"; // DEFAULT_QUEUE
export const VRF_QUEUE_EPHEMERAL = "5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc"; // DEFAULT_EPHEMERAL_QUEUE
export const ER_VALIDATOR_ASIA = "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57";
export const DEVNET_RPC = "https://api.devnet.solana.com";
export const ER_RPC = "https://devnet.magicblock.app";

// randomness: Uint8Array(32) from VRF callback. Same math as lib.rs.
export function shockFromRandomness(randomness, tokenCount = 8) {
  if (!randomness || randomness.length < 12) throw new Error("randomness too short");
  const seed = Number(
    BigInt(randomness[0]) | (BigInt(randomness[1]) << 8n) |
    (BigInt(randomness[2]) << 16n) | (BigInt(randomness[3]) << 24n),
  ) >>> 0;
  const shockToken = randomness[8] % tokenCount;
  const shockDir = randomness[9] % 2 === 0 ? 1 : -1;
  const shockBps = 1800 + ((randomness[10] | (randomness[11] << 8)) % 2201);
  return { seed, shockToken, shockDir, shockBps, shockPct: (shockDir * shockBps) / 10000 };
}

// Apply a VRF shock to a logic.js round state (overrides local seed draw).
export function applyVrfShock(state, randomness) {
  const s = shockFromRandomness(randomness, state.tokens.length);
  state.seed = s.seed;
  state.shockSymbol = state.tokens[s.shockToken].symbol;
  state.shockDir = s.shockDir;
  state.vrfShockPct = s.shockPct;
  state.vrfDone = true;
  return s;
}
