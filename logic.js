// LONG TAIL ARENA — pure game logic (shared by browser + tests, no deps)
export const ROUND_SECONDS = 90;
export const START_CREDITS = 10000;
export const TRADE_SIZE = 1000; // credits per tap

// Seed board: trending long-tail tokens w/ Long Tail score (0-100).
// Live mode replaces prices from the Long Tail CoinGecko feed adapter.
export const SEED_TOKENS = [
  { symbol: "WIF", name: "dogwifhat", price: 2.41, score: 82, vol: 0.021 },
  { symbol: "BONK", name: "Bonk", price: 0.000031, score: 76, vol: 0.028 },
  { symbol: "POPCAT", name: "Popcat", price: 0.92, score: 71, vol: 0.034 },
  { symbol: "MEW", name: "cat in a dogs world", price: 0.0084, score: 64, vol: 0.03 },
  { symbol: "BOME", name: "Book of Meme", price: 0.011, score: 58, vol: 0.041 },
  { symbol: "SLERF", name: "Slerf", price: 0.24, score: 47, vol: 0.052 },
  { symbol: "MYRO", name: "Myro", price: 0.16, score: 52, vol: 0.038 },
  { symbol: "PONKE", name: "Ponke", price: 0.38, score: 44, vol: 0.046 },
];

// Deterministic RNG (mulberry32) — shock seed comes from MagicBlock VRF on-chain;
// locally the same seed reproduces the same round (provably-fair preview).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newRound(seed = 1, board = SEED_TOKENS) {
  const rand = rng(seed);
  return {
    seed, t: ROUND_SECONDS, credits: START_CREDITS, combo: 0, bestCombo: 0,
    shockAt: 30 + Math.floor(rand() * 30), // second (counting down) of shock
    shockSymbol: board[Math.floor(rand() * board.length)].symbol,
    shockDir: rand() > 0.5 ? 1 : -1, shocked: false,
    tokens: board.map((x) => ({ ...x, open: x.price, hist: [x.price] })),
    positions: {}, trades: 0, realized: 0, done: false, _rand: rand,
  };
}

export function tick(state) {
  if (state.done) return state;
  state.t -= 1;
  for (const tok of state.tokens) {
    const drift = (tok.score - 55) / 100 * 0.004; // high Long Tail score = upward drift
    let shock = 0;
    if (!state.shocked && state.t === state.shockAt && tok.symbol === state.shockSymbol) {
      shock = state.vrfShockPct ?? state.shockDir * (0.18 + state._rand() * 0.22);
      state.shocked = true; state.shockPct = shock;
    }
    const noise = (state._rand() - 0.5) * 2 * tok.vol;
    tok.price = Math.max(tok.price * (1 + drift + noise + shock), tok.open * 0.01);
    tok.hist.push(tok.price); if (tok.hist.length > 90) tok.hist.shift();
  }
  if (state.t <= 0) { state.done = true; }
  return state;
}

export function buy(state, symbol) {
  const tok = state.tokens.find((x) => x.symbol === symbol);
  if (!tok || state.done || state.credits < TRADE_SIZE) return false;
  const qty = TRADE_SIZE / tok.price;
  const pos = state.positions[symbol] || { qty: 0, cost: 0 };
  pos.qty += qty; pos.cost += TRADE_SIZE;
  state.positions[symbol] = pos;
  state.credits -= TRADE_SIZE; state.trades += 1;
  return true;
}

export function sell(state, symbol) {
  const tok = state.tokens.find((x) => x.symbol === symbol);
  const pos = state.positions[symbol];
  if (!tok || !pos || pos.qty <= 0 || state.done) return false;
  const proceeds = pos.qty * tok.price;
  const pnl = proceeds - pos.cost;
  state.credits += proceeds; state.realized += pnl; state.trades += 1;
  if (pnl > 0) { state.combo += 1; state.bestCombo = Math.max(state.bestCombo, state.combo); }
  else state.combo = 0;
  delete state.positions[symbol];
  return true;
}

export function netWorth(state) {
  let v = state.credits;
  for (const [sym, pos] of Object.entries(state.positions)) {
    const tok = state.tokens.find((x) => x.symbol === sym);
    if (tok) v += pos.qty * tok.price;
  }
  return v;
}

export function finalScore(state) {
  const pnl = netWorth(state) - START_CREDITS;
  return Math.round(pnl + state.bestCombo * 25);
}
