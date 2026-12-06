// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// THE BOARD. A protocol is ranked when it is a launch candidate: it records no token in the snapshot
// (no market cap, no CoinGecko id, no symbol) and it is not a derivative of a token that already
// trades. The derivative test is the house watchlist's own rule, applied at every size instead of
// only above the $50M floor: no Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking or
// Restaked BTC category, no version-marker name (a pool of another protocol), no whole word
// wrapped, staked or staking in the name, no exchange's name at the front of it, and not a CEX
// (an exchange's own books are not a launch a reader can farm). The watchlist is a subset of the
// board by construction, so coverage never depends on a hand-kept list. Protocols whose token
// already trades are set aside as the live set: the market's own values, and the calibration set
// the implied-value model is fitted on.
//
// IMPLIED VALUE. A launch is worth what comparable tokens trade at, so the base multiple is not a
// constant: it is the median market-cap-to-TVL ratio of this snapshot's own live-token protocols in
// the protocol's TVL band, recomputed from the snapshot on every run and interpolated in log-TVL
// between band anchors, so it decays smoothly as size grows. Onto that base:
//
//   implied = tvl_usd x band_multiple x growthMult x maturityMult x breadthMult
//   growthMult   = 1 + clamp(change_7d, -50, 100) / 100 x 0.5     (a hot week is worth up to +50%)
//   maturityMult = 0.7 + 0.45 x min(age_days, 1460) / 1460       (four tokenless years earn +45%)
//   breadthMult  = 1 + 0.025 x min(chains - 1, 12)                (each extra chain, up to +30%)
//
// A missing change_7d counts as 0 and a missing listed_at as 365 days. No protocol name is ever
// special-cased: one function scores every row, and the dashboard recomputes each row from the
// same figures and the same band table.
//
// LAUNCH SCORE. Implied value says what a token might be worth; the launch score (0 to 100) says
// how strongly the record points to a launch worth farming: size on a log scale (35), years run
// with no token (20), seven-day momentum (15), a category prior (20: categories whose peers
// usually issue a transferable token score high, wrappers and vault-like categories low) and
// chain breadth (10). It orders nothing on the board (rank is implied value's), but the dashboard
// filters and badges by it: High 60+, Elevated 47+, Watch 32+, Early below.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One TVL band of the calibration: live-token protocols in it trade at `multiple` times TVL. */
export interface Band {
  min_tvl: number;
  max_tvl: number | null;
  multiple: number;
  samples: number;
  /** The band's anchor TVL (its geometric centre): the model interpolates between anchors. */
  anchor_tvl: number;
}

/** The model's constants and its fitted band table, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  breadth_per_chain: number;
  breadth_max_extra: number;
  unknown_age_days: number;
  bands: Band[];
}

export const MODEL_BASE: Omit<ModelConstants, 'bands'> = {
  growth_weight: 0.5,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.45,
  maturity_days: 1460,
  breadth_per_chain: 0.025,
  breadth_max_extra: 12,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** TVL band edges for the calibration, in dollars. */
const BAND_EDGES = [25_000_000, 100_000_000, 400_000_000, 1_500_000_000];

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  launch_score: number;
  tier: string;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  launch_score: number;
  tier: string;
  on_watchlist: boolean;
  implied_value_usd: number;
  base_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  score_parts: { size: number; age: number; momentum: number; category: number; breadth: number };
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  universe_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The calibration: for each TVL band, the median market-cap-to-TVL ratio of the snapshot's own
 * live-token protocols in that band. A band with fewer than five samples takes the overall median.
 * Multiples are clamped to [0.03, 0.75] so one thin band cannot price a launch at par or at zero.
 */
export function calibrate(protocols: SnapshotProtocol[]): Band[] {
  const ratios = protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({ tvl: p.tvl_usd, ratio: p.mcap_usd! / p.tvl_usd }));
  const overall = ratios.length > 0 ? median(ratios.map((r) => r.ratio)) : 0.2;
  const bands: Band[] = [];
  for (let i = 0; i <= BAND_EDGES.length; i++) {
    const min = i === 0 ? 0 : BAND_EDGES[i - 1]!;
    const max = i === BAND_EDGES.length ? null : BAND_EDGES[i]!;
    const inBand = ratios.filter((r) => r.tvl >= min && (max === null || r.tvl < max));
    const raw = inBand.length >= 5 ? median(inBand.map((r) => r.ratio)) : overall;
    const anchor = max === null ? min * 3 : Math.sqrt(Math.max(min, 5_000_000) * max);
    bands.push({ min_tvl: min, max_tvl: max, multiple: round4(Math.min(0.75, Math.max(0.03, raw))), samples: inBand.length, anchor_tvl: Math.round(anchor) });
  }
  return bands;
}

/**
 * The base multiple at one TVL: log-linear interpolation between the bands' anchors, so the
 * multiple decays smoothly with size instead of stepping at a band edge. Outside the anchors the
 * nearest band's multiple holds.
 */
export function multipleFor(bands: Band[], tvl: number): number {
  const x = Math.log10(Math.max(tvl, 1));
  for (let i = 0; i < bands.length; i++) {
    const a = bands[i]!;
    const ax = Math.log10(a.anchor_tvl);
    if (x <= ax) {
      if (i === 0) return a.multiple;
      const prev = bands[i - 1]!;
      const px = Math.log10(prev.anchor_tvl);
      const t = (x - px) / (ax - px);
      return round4(prev.multiple + (a.multiple - prev.multiple) * t);
    }
  }
  return bands[bands.length - 1]!.multiple;
}

/** The model's factors for one protocol, and the implied value they multiply to. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; baseMultiple: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(protocol.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_extra);
  const baseMultiple = multipleFor(model.bands, protocol.tvl_usd);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * baseMultiple * growthMult * maturityMult * breadthMult));
  return { implied, baseMultiple, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** Category priors for the launch score: how often a category's peers end up issuing a token. */
const CATEGORY_PRIOR: Record<string, number> = {
  Dexs: 19,
  Lending: 18,
  Derivatives: 17,
  CDP: 16,
  Chain: 16,
  Yield: 15,
  'Yield Aggregator': 14,
  'Prediction Market': 14,
  'Risk Curators': 13,
  'Onchain Capital Allocator': 13,
  'Uncollateralized Lending': 13,
  'Interest Rate Derivatives': 13,
  RWA: 12,
  'Liquidity Manager': 12,
  Farm: 12,
  'Leveraged Farming': 12,
  'Basis Trading': 11,
  'Staking Pool': 8,
  Restaking: 8,
  'Dual-Token Stablecoin': 9,
  CeDeFi: 6,
  'Stablecoin Wrapper': 6,
  'Anchor BTC': 5,
  'Decentralized BTC': 5,
};

/** The launch score's five parts and its total (0..100), from the protocol's own record alone. */
export function launchScore(p: SnapshotProtocol, age: number | null): { total: number; parts: { size: number; age: number; momentum: number; category: number; breadth: number } } {
  const lo = Math.log10(5_000_000);
  const hi = Math.log10(20_000_000_000);
  const size = 35 * Math.min(1, Math.max(0, (Math.log10(Math.max(p.tvl_usd, 1)) - lo) / (hi - lo)));
  const agePart = 20 * (Math.min(age ?? 365, 1500) / 1500);
  const momentum = 15 * ((Math.min(60, Math.max(-30, finite(p.change_7d, 0))) + 30) / 90);
  const category = CATEGORY_PRIOR[p.category ?? ''] ?? (p.category === null ? 9 : 10);
  const breadth = 10 * (Math.min(p.chains.length, 8) / 8);
  const parts = { size: round1(size), age: round1(agePart), momentum: round1(momentum), category, breadth: round1(breadth) };
  return { total: Math.round(parts.size + parts.age + parts.momentum + parts.category + parts.breadth), parts };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** The tier a launch score earns. */
export function tierOf(score: number): string {
  if (score >= 60) return 'High';
  if (score >= 47) return 'Elevated';
  if (score >= 32) return 'Watch';
  return 'Early';
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a product of a token that already trades, or an exchange's own books. */
const DERIVATIVE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whole words that mark a wrapped or staked product of another asset. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Names that begin with an exchange's name are that exchange's product, not a launch candidate. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is a launch candidate the board may rank: pre-token and not a derivative of a
 * token that already trades. This is the watchlist's rule without its size floor, so every
 * watchlist protocol qualifies and the board reaches below the floor on the same terms.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** The headline figures: how many watchlist slugs, how many rows, how many early and live. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants): BoardRow[] {
  const chosen = snapshot.protocols.filter(isRankable);
  const scored = chosen.map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    const score = launchScore(p, v.age);
    return { p, ...v, score };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    launch_score: s.score.total,
    tier: tierOf(s.score.total),
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.baseMultiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A rough gas figure for a chain, from what a simple deposit or swap costs there. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $10 of gas';
  if (chain === 'Bitcoin') return 'about $3 of gas in fees';
  if (chain === 'Tron') return 'about $2 of gas';
  return 'about $1 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 250;
  if (p.tvl_usd >= 500_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 25_000_000) return 75;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and leave the deposit earning.`;
  if (c.includes('dex')) return `Swap about $${Math.round(capital / 2)} of USDC for the pool's second asset on ${name}, then provide the full $${capital} as liquidity to its main ${chain} pool.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and trade one small position to completion.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in an open market on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the wallet.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} through ${name} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy to expiry.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${name} and use two of its native apps, so the wallet holds balances and history on the chain.`;
  if (c.includes('yield') || c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s main vault on ${chain} and keep the shares.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second qualifying action: the step that separates a farmer from a one-off depositor. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow about $${Math.round(capital / 3)} of USDC against the deposit, then repay it a week later, so the wallet shows both sides of ${name}'s market.`;
  if (c.includes('dex')) return `Make two further swaps of about $${Math.round(capital / 4)} each through ${name} on different days, so the wallet's volume is spread over time, not one visit.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Trade a second small position on ${name} in a different week and close it, so the account has completed trades in more than one period.`;
  if (c.includes('curator') || c.includes('allocator')) return `Add a second deposit of about $${Math.round(capital / 4)} to the same ${name} vault in a later week, so the position grows instead of sitting as a single visit.`;
  if (c.includes('chain')) return `Pay one fee in ${name}'s native asset and claim any faucet or quest reward the chain's own page offers to new wallets.`;
  return `Repeat the core action once with about $${Math.round(capital / 4)} more in a later week, so the wallet's activity spans more than one snapshot of ${name}.`;
}

/** How the position is unwound, by category: a farm plan that cannot be exited is a trap. */
function exitFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `To unwind: repay any open borrow first, then withdraw the full deposit from ${name} in one transaction.`;
  if (c.includes('dex')) return `To unwind: remove the liquidity from ${name}'s pool and swap the second asset back to USDC in the same session.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `To unwind: close every open position on ${name}, let the margin settle, then withdraw it.`;
  return `To unwind: withdraw the full position from ${name} back to the farming wallet, and keep the transaction hash in the farm log.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm ${p.name} with, and keep its seed phrase offline, never in a screenshot or a cloud note.`,
      cost: 'nothing to create, and never pay anyone to set one up',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: `about $${Math.round(capital / 4)} more capital at most and ${gas}`,
      time: '10 minutes',
    },
  ];
  if (p.chains.length > 1) {
    steps.push({
      text: `Repeat one small action on ${p.chains[1]} as well, so the wallet's ${p.name} activity is not confined to a single chain.`,
      cost: gasFor(p.chains[1]!),
      time: '10 minutes',
    });
  }
  steps.push(
    {
      text: `Make one qualifying action each week (a deposit, a swap, a borrow or a claim on ${p.name}) instead of doing everything in one day.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, so the activity is live in more than one weekly snapshot of the protocol.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Each week, open ${p.name}'s own points or rewards page from inside its app and claim only from the link it publishes there; a claim page that asks for a fee or a signature on an unknown contract is a fake.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes a week',
    },
    {
      text: `${exitFor(p)} Write the wallet, the dates and every transaction hash in a farm log as you go.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  );
  return steps.slice(0, 8);
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    launch_score: row.launch_score,
    tier: row.tier,
    on_watchlist: watchlist.has(row.slug),
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    score_parts: launchScore(
      { slug: row.slug, name: row.name, category: row.category, chains: row.chains, tvl_usd: row.tvl_usd, change_7d: row.change_7d, mcap_usd: row.mcap_usd, listed_at: row.listed_at, gecko_id: row.gecko_id, symbol: row.symbol },
      row.age_days,
    ).parts,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const model: ModelConstants = { ...MODEL_BASE, bands: calibrate(snapshot.protocols) };
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    universe_size: snapshot.protocols.length,
    rows: board.map((row) => radarRow(row, new Set(snapshot.watchlist))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, values, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows: the gate takes 100 to 4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!Number.isInteger(r.launch_score) || r.launch_score < 0 || r.launch_score > 100) return `${r.slug} has launch score ${r.launch_score}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
