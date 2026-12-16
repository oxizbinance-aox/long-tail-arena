// LONG TAIL ARENA — live board adapter (15 Dec 2026, ahead of 16–18 Dec plan).
// Source: GeckoTerminal public API (CoinGecko onchain data, no key) —
// Solana trending pools, the same discovery surface the Long Tail CoinGecko
// pipeline uses. Score mirrors that pipeline's weights on the signals this
// endpoint carries (liquidity, volume momentum, price momentum, buy
// pressure); maturity/holders need the keyed API, so their weight is
// redistributed proportionally. Falls back to SEED_TOKENS on any failure —
// the board is always labelled LIVE or DEMO in the UI, never silently fake.
import { SEED_TOKENS } from "./logic.js";

export const FEED_URL =
  "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1";

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const logScale = (v, lo, hi) =>
  clamp01((Math.log10(Math.max(v, 1)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// Long Tail weights (liquidity .22 / volume .20 / price .16 / buy .14),
// renormalised over the 0.72 of weight this endpoint can supply.
export function scorePool(a) {
  const liq = num(a.reserve_in_usd);
  const vol24 = num(a.volume_usd?.h24);
  const chg24 = num(a.price_change_percentage?.h24);
  const buys = num(a.transactions?.h24?.buys);
  const sells = num(a.transactions?.h24?.sells);

  const liquidity = logScale(liq, 5_000, 2_000_000);
  const ratio = liq > 0 ? vol24 / liq : 0;
  const volume = ratio <= 0 ? 0 : ratio < 0.5 ? clamp01(ratio / 0.5) : clamp01(1 - (ratio - 0.5) / 4);
  // Price momentum with blow-off penalty past +150%/24h.
  const price = chg24 <= 150
    ? clamp01(0.5 + chg24 / 200)
    : clamp01(1.25 - (chg24 - 150) / 300);
  const buy = buys + sells > 0 ? buys / (buys + sells) : 0.5;

  const total = (0.22 * liquidity + 0.20 * volume + 0.16 * price + 0.14 * buy) / 0.72;
  return Math.round(clamp01(total) * 100);
}

// Map one trending-pool payload to a board token; null if unusable.
export function mapPool(p) {
  const a = p?.attributes ?? {};
  const symbol = String(a.name ?? "").split(" / ")[0].trim();
  const price = num(a.base_token_price_usd);
  if (!symbol || price <= 0) return null;
  const chg1h = Math.abs(num(a.price_change_percentage?.h1));
  return {
    symbol,
    name: `trending pool · 24h ${num(a.price_change_percentage?.h24) >= 0 ? "+" : ""}${num(a.price_change_percentage?.h24).toFixed(0)}%`,
    price,
    score: scorePool(a),
    // Per-second vol from the pool's own 1h move, bounded to the game's band.
    vol: Math.min(0.055, Math.max(0.015, chg1h / 100 / 6 + 0.015)),
  };
}

export function boardFromPools(data, limit = 8) {
  const seen = new Set();
  const board = [];
  for (const p of Array.isArray(data?.data) ? data.data : []) {
    const tok = mapPool(p);
    if (!tok || seen.has(tok.symbol)) continue;
    seen.add(tok.symbol);
    board.push(tok);
    if (board.length >= limit) break;
  }
  return board;
}

// Returns { tokens, live } — live=false means the demo seed board.
export async function loadBoard(fetchFn = fetch) {
  try {
    const res = await fetchFn(FEED_URL, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`feed ${res.status}`);
    const board = boardFromPools(await res.json());
    if (board.length < 4) throw new Error("feed board too small");
    return { tokens: board, live: true };
  } catch {
    return { tokens: SEED_TOKENS, live: false };
  }
}
