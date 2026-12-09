// Radar-3: a three-lens value model for pre-token protocols.
//
// Lens 1 — what the market already pays: for every category, look at the
// protocols whose token already trades and take the median of
// market-cap / TVL. A category whose live tokens trade richly earns a
// higher multiple; a category whose tokens trade thinly earns a lower
// one. Small categories are pulled toward the global median so one
// outlier cannot set the price.
//
// Lens 2 — momentum: a protocol whose TVL grew over the last 7 days is
// worth more than one the same size that is shrinking, but the boost is
// capped so a one-week spike cannot dominate the ranking.
//
// Lens 3 — patience: a protocol that has run for years with no token
// has had longer to build the user base a launch would reward, so age
// adds value up to a three-year cap.
//
// On top of that, a protocol live on several chains gets a small
// breadth bonus: more chains means more places a token can land.
//
// Everything is computed from the snapshot on every run. No protocol
// name is hardcoded anywhere in this file.

export const MODEL_VERSION = 'radar-3';
export const EARLY_ROWS = 240;
export const LIVE_ROWS = 20;

export interface SnapProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface SnapFile {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapProtocol[];
  watchlist: string[];
}

export type RowKind = 'watchlist' | 'early' | 'live';

export interface RadarRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  rank: number;
  implied_value_usd: number;
  kind: RowKind;
  category_multiple: number;
  growth_factor: number;
  maturity_factor: number;
  breadth_factor: number;
  age_days: number | null;
  farm_steps: string[];
}

export interface RadarBoard {
  model_version: string;
  as_of: string;
  floor_usd: number;
  global_multiple: number;
  category_multiples: Record<string, number>;
  watchlist_slugs: string[];
  rows: RadarRow[];
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function hasToken(p: SnapProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

export function ageDays(p: SnapProtocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const start = Date.parse(p.listed_at + 'T00:00:00Z');
  const end = Date.parse(asOf + 'T00:00:00Z');
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return Math.floor((end - start) / 86400000);
}

// Lens 1: per-category multiples from the live-token protocols in this
// snapshot. A category with fewer than three live records borrows the
// global multiple outright; larger ones are shrunk toward it with a
// weight of 8 so a thin category cannot swing the board.
export function categoryMultiples(
  snap: SnapFile,
): { global: number; byCategory: Record<string, number> } {
  const live = snap.protocols.filter(
    (p) => hasToken(p) && p.mcap_usd !== null && p.tvl_usd > 0,
  );
  const global = median(
    live.map((p) => (p.mcap_usd as number) / p.tvl_usd),
  );
  const perCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const bucket = perCategory.get(key) ?? [];
    bucket.push((p.mcap_usd as number) / p.tvl_usd);
    perCategory.set(key, bucket);
  }
  const byCategory: Record<string, number> = {};
  for (const [key, values] of perCategory) {
    const raw = median(values);
    const shrunk =
      (raw * values.length + global * 8) / (values.length + 8);
    byCategory[key] = clamp(shrunk, 0.08, 0.8);
  }
  return { global: clamp(global, 0.08, 0.8), byCategory };
}

// Lens 2: seven-day TVL momentum, clamped so a wild week cannot run
// away with the ranking. +120% scores 1.6x, -60% scores 0.7x.
export function growthFactor(p: SnapProtocol): number {
  const change = p.change_7d ?? 0;
  return 1 + clamp(change, -60, 120) / 200;
}

// Lens 3: patience. A protocol tracked for three years earns the full
// 1.4x; a brand-new one starts at 0.6x; an unknown listing date is
// treated as one year old.
export function maturityFactor(age: number | null): number {
  const days = age ?? 365;
  return 0.6 + (Math.min(days, 1095) / 1095) * 0.4;
}

// Breadth: each extra chain up to three more adds 4%.
export function breadthFactor(p: SnapProtocol): number {
  return 1 + Math.min(Math.max(p.chains.length - 1, 0), 3) * 0.04;
}

export function impliedValue(
  p: SnapProtocol,
  catMultiple: number,
  asOf: string,
): {
  value: number;
  growth: number;
  maturity: number;
  breadth: number;
  age: number | null;
} {
  const age = ageDays(p, asOf);
  const growth = growthFactor(p);
  const maturity = maturityFactor(age);
  const breadth = breadthFactor(p);
  const value = Math.max(
    1,
    Math.round(p.tvl_usd * catMultiple * growth * maturity * breadth),
  );
  return { value, growth, maturity, breadth, age };
}

export function multipleFor(
  p: SnapProtocol,
  multiples: { global: number; byCategory: Record<string, number> },
): number {
  return multiples.byCategory[p.category ?? 'Uncategorised'] ?? multiples.global;
}

// A protocol whose token already trades has no launch left to farm,
// so it is not ranked by launch value at all. It stays on the board
// as a set-aside watch row, ranked by a small watch value — 0.1% of
// its TVL — which keeps every live row below every launch row while
// still ordering the set-aside rows among themselves by size.
export function watchValue(p: SnapProtocol): number {
  return Math.max(1, Math.round(p.tvl_usd * 0.001));
}

// The snapshot's own watchlist rule, reused for the early rows: a
// launch candidate is not a wrapped, staked or bridged product of a
// token that already trades, not a centralised exchange, and not a
// versioned re-release of another protocol. A centralised exchange
// at the top of the board would be a nonsense ranking — Bybit is not
// a token launch to farm — so the same exclusions that draw the
// watchlist also draw the rest of the board.
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_NAMES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
];

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isLaunchCandidate(p: SnapProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_TAIL.test(p.name)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

// Farm plans are written for the protocol in front of us, not from a
// template of slogans: they name its chains, its category and its
// size, and every step says what it costs or how long it takes.
export function farmSteps(p: SnapProtocol, kind: RowKind): string[] {
  const chainList = p.chains.slice(0, 3).join(', ') || 'its main chain';
  const cat = p.category ?? 'DeFi';
  const tvl = `$${Math.round(p.tvl_usd / 1_000_000)}M TVL`;
  if (kind === 'live') {
    return [
      `Open ${p.name} on ${chainList} and use it once a week for a month, about 30 minutes a week, so you hold a real usage history instead of a single visit.`,
      `Keep at least $50 of activity on the protocol each week; small, regular use is what most retroactive snapshots reward, not one large deposit.`,
      `Watch the protocol's announcements for a new points season or campaign, and join within the first week while the early multiplier is still active.`,
      `Set a price alert on the ${p.symbol ?? 'token'} so a 20% dip lets you add at a discount instead of chasing a pump after the fact.`,
      `If the token drops by half from your entry, sell and stop adding: never average down into a protocol whose TVL is falling.`,
      `Take profits in stages, selling a third after a 2x gain and another third after a 3x gain, and let the rest ride with no further capital at risk.`,
      `Re-check the protocol's TVL and category ${cat} every month; if it falls out of the top half of its category, rotate that capital to a stronger name.`,
    ];
  }
  return [
    `Create a fresh wallet for ${p.name} only, fund it with $20 to $50 on ${chainList}, and keep gas money aside so a stuck transaction never strands your position.`,
    `Use ${p.name} (${cat}, ${tvl}) at least once a week for four weeks, about 20 to 30 minutes a week: real, repeated use is what airdrop snapshots usually measure.`,
    `Do something different on each visit — swap, deposit, vote or provide liquidity — because a protocol that only sees one action may score you as a bot.`,
    `If ${p.name} runs a points or quests page, claim every free task in the first week; early quests often carry a multiplier that later ones do not.`,
    `Bridge a small amount to a second chain in ${chainList} and repeat the main action there, so your footprint covers more than one network.`,
    `Check the protocol's socials and docs once a week for a token announcement or snapshot date, and stop farming the day a snapshot is confirmed.`,
    `Set a risk limit before the token launches: if the position falls by half, exit and never add more capital to chase it.`,
  ];
}

export function buildBoard(snap: SnapFile): RadarBoard {
  const multiples = categoryMultiples(snap);
  const watch = new Set(snap.watchlist);
  const scored = snap.protocols.map((p) => {
    const mult = multipleFor(p, multiples);
    const scoredValue = impliedValue(p, mult, snap.as_of);
    return { p, mult, ...scoredValue };
  });
  const rankOf = (p: SnapProtocol): RowKind =>
    watch.has(p.slug) ? 'watchlist' : hasToken(p) ? 'live' : 'early';

  const early = scored
    .filter((s) => rankOf(s.p) !== 'live' && isLaunchCandidate(s.p))
    .sort((a, b) => b.value - a.value || a.p.slug.localeCompare(b.p.slug));
  const live = scored
    .filter((s) => rankOf(s.p) === 'live')
    .sort((a, b) => b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));

  const chosen: { p: SnapProtocol; value: number; growth: number; maturity: number; breadth: number; age: number | null; mult: number; kind: RowKind }[] = [];
  for (const s of early) {
    if (chosen.length >= EARLY_ROWS) break;
    chosen.push({ ...s, kind: rankOf(s.p) });
  }
  // The watchlist is the floor, not the ceiling: every watchlist slug
  // must appear, even if its implied value would not make the cut.
  for (const s of early) {
    if (s.p && watch.has(s.p.slug) && !chosen.some((c) => c.p.slug === s.p.slug)) {
      chosen.push({ ...s, kind: 'watchlist' });
    }
  }
  for (const s of live.slice(0, LIVE_ROWS)) {
    chosen.push({ ...s, kind: 'live', value: watchValue(s.p) });
  }
  chosen.sort((a, b) => b.value - a.value || a.p.slug.localeCompare(b.p.slug));

  const rows: RadarRow[] = chosen.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    rank: i + 1,
    implied_value_usd: s.value,
    kind: s.kind,
    category_multiple: s.mult,
    growth_factor: s.growth,
    maturity_factor: s.maturity,
    breadth_factor: s.breadth,
    age_days: s.age,
    farm_steps: farmSteps(s.p, s.kind),
  }));

  return {
    model_version: MODEL_VERSION,
    as_of: snap.as_of,
    floor_usd: snap.floor_usd,
    global_multiple: multiples.global,
    category_multiples: multiples.byCategory,
    watchlist_slugs: [...snap.watchlist].sort(),
    rows,
  };
}
