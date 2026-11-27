// Token Radar v4 — signal-5 model (written fresh for this entry).
//
// The model is fitted from the sealed snapshot itself at run time: no protocol
// name is consulted, no value is hardcoded. It prices a pre-token protocol as
//   implied = tvl x peerMultiple x sizeFactor x momentum x maturity x breadth
// where peerMultiple is the category median mcap/TVL of the snapshot's own
// tokened protocols (winsorised at the calibration p95, thin categories shrunk
// toward the global median) and sizeFactor is a least-squares log-log fit of
// mcap/TVL against TVL. Two things v3 did not have: the fit is TESTED on
// held-out peers (two folds, deterministic split by slug hash) with the
// median log error and the conformal intervals reported, and every row carries
// launch odds — the share of peers in its age band and TVL tier that already
// record a token — plus an integrity strip naming what the data does and does
// not support. The odds are shown, never multiplied into the implied value:
// the value is a value claim, the odds a likelihood claim, and they stay apart.

export interface Protocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  category_multiple: number;
  calibration_peers: number;
  size_factor: number;
  momentum: number;
  maturity: number;
  breadth: number;
  confidence: number;
  value_low_50: number;
  value_high_50: number;
  value_low_80: number;
  value_high_80: number;
  launch_odds: number;
  odds_band: string;
  odds_n: number;
  integrity: string[];
  farm_cost_usd_4w: number;
  farm_hours_4w: number;
  farm_cost_per_hour_usd: number;
  breakeven_usd: number;
  watchlist: boolean;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
}

export interface MethodNote {
  calibration_n: number;
  global_median: number;
  winsor_p95: number;
  slope: number;
  intercept: number;
  anchor_usd: number;
  fold_a_n: number;
  fold_b_n: number;
  fold_a_median_abs_log_err: number;
  fold_b_median_abs_log_err: number;
  pooled_median_abs_log_err: number;
  conformal_q10: number;
  conformal_q90: number;
  conformal_q25: number;
  conformal_q75: number;
  conformal_coverage_80: number;
  overall_token_share: number;
  excluded_mcap_nonpositive: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  total_protocols: number;
  tokened_count: number;
  pretoken_count: number;
  eligible_count: number;
  watchlist_count: number;
  method: MethodNote;
  rows: BoardRow[];
  live: LiveRow[];
  universe: { status: string; count: number }[];
  odds_table: { band: string; tier: string; tokened: number; total: number; share: number }[];
}

const ANCHOR_USD = 100_000_000;
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** A protocol records no token and is not a wrapped/staked/bridged/versioned product. */
export function isEligible(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const ex of EXCHANGE_PREFIXES) if (p.name.startsWith(ex)) return false;
  return true;
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('snapshot: protocols/watchlist missing');
  return raw;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

/** Quantile by the same index rule the prototype used: floor(q * n), clamped. */
function quantile(sorted: number[], q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const i = Math.min(n - 1, Math.max(0, Math.floor(q * n)));
  return sorted[i]!;
}

/** FNV-1a hash of a slug (deterministic fold split; 0 or 1). */
function slugFold(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 2;
}

function ageYears(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return (a - b) / (365.25 * 24 * 3600 * 1000);
}

function ageBand(listedAt: string | null, asOf: string): string {
  const y = ageYears(listedAt, asOf);
  if (y === null) return 'unknown';
  if (y < 1) return '<1y';
  if (y < 2) return '1-2y';
  if (y < 3) return '2-3y';
  return '3y+';
}

function tvlTier(tvl: number): string {
  if (tvl < 50_000_000) return '<$50M';
  if (tvl < 250_000_000) return '$50-250M';
  if (tvl < 1_000_000_000) return '$250M-1B';
  return '$1B+';
}

interface Fit {
  globalMedian: number;
  winsorP95: number;
  categoryMultiple: Map<string, number>;
  categoryPeers: Map<string, number>;
  slope: number;
  intercept: number;
}

function fitCalibration(cal: Protocol[], winsorP95: number): Fit {
  const ratios = cal.map((p) => Math.min(p.mcap_usd! / p.tvl_usd, winsorP95));
  const globalMedian = median(ratios);
  const byCat = new Map<string, number[]>();
  for (const p of cal) {
    const r = Math.min(p.mcap_usd! / p.tvl_usd, winsorP95);
    const arr = byCat.get(p.category ?? 'Unknown') ?? [];
    arr.push(r);
    byCat.set(p.category ?? 'Unknown', arr);
  }
  const categoryMultiple = new Map<string, number>();
  const categoryPeers = new Map<string, number>();
  for (const [cat, rs] of byCat) {
    const m = median(rs);
    const k = rs.length;
    categoryMultiple.set(cat, (k / (k + 6)) * m + (6 / (k + 6)) * globalMedian);
    categoryPeers.set(cat, k);
  }
  const xs = cal.map((p) => Math.log(p.tvl_usd));
  const ys = cal.map((p) => Math.log(Math.min(p.mcap_usd! / p.tvl_usd, winsorP95)));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = my - slope * mx;
  return { globalMedian, winsorP95, categoryMultiple, categoryPeers, slope, intercept };
}

function sizeFactor(tvl: number, fit: Fit): number {
  return Math.exp(fit.slope * (Math.log(tvl) - Math.log(ANCHOR_USD)));
}

function baseValue(p: Protocol, fit: Fit): number {
  const mult = fit.categoryMultiple.get(p.category ?? 'Unknown') ?? fit.globalMedian;
  return p.tvl_usd * mult * sizeFactor(p.tvl_usd, fit);
}

function momentumOf(p: Protocol): number {
  if (p.change_7d === null) return 1;
  return Math.max(0.62, Math.min(2.5, 1 + 0.85 * (p.change_7d / 100)));
}

function maturityOf(p: Protocol, asOf: string): number {
  const y = ageYears(p.listed_at, asOf);
  if (y === null) return 0.85;
  return 0.75 + 0.25 * Math.min(1, Math.log1p(Math.max(0, y)) / Math.log1p(3));
}

function breadthOf(p: Protocol): number {
  return 1 + 0.015 * Math.min(Math.max(0, p.chains.length - 1), 8);
}

// ---------------------------------------------------------------- farm plans

/** Gas cost of one ordinary transaction on a chain, USD — a labelled estimate
 * (Nov 2026 medians, not a quote: L2s move with congestion, Ethereum with the
 * base fee). The plan states its total from this table, so a reader can reprice it. */
const GAS_USD: Record<string, number> = {
  Ethereum: 3.5, Base: 0.08, Arbitrum: 0.15, Optimism: 0.12, Solana: 0.01,
  BSC: 0.15, Polygon: 0.05, Avalanche: 0.1, 'zkSync Era': 0.1, Linea: 0.08,
  Scroll: 0.1, Blast: 0.05, Mode: 0.05, Fraxtal: 0.05, Sui: 0.02, Aptos: 0.02,
};
const DEFAULT_GAS_USD = 0.3;

function gasOf(chain: string): number {
  return GAS_USD[chain] ?? DEFAULT_GAS_USD;
}

function money(n: number): string {
  if (n >= 1000) return `$${Math.round(n).toLocaleString('en-US')}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(2)}`;
}

function capitalTier(tvl: number): number {
  if (tvl < 100_000_000) return 500;
  if (tvl < 500_000_000) return 2000;
  return 5000;
}

function familyOf(category: string | null): string {
  switch (category) {
    case 'Lending': return 'lending';
    case 'Dexs': return 'dex';
    case 'Yield': case 'Yield Aggregator': return 'yield';
    case 'RWA': return 'rwa';
    case 'Derivatives': case 'Options': case 'Perps': return 'derivatives';
    default: return 'default';
  }
}

interface FarmStep {
  text: string;
  costUsd: number;
  minutes: number;
}

function buildFarmPlan(p: Protocol): { steps: string[]; costUsd: number; hours: number; costPerHour: number; breakevenUsd: number } {
  const chain = p.chains[0] ?? 'Ethereum';
  const chain2 = p.chains[1] ?? chain;
  const capital = capitalTier(p.tvl_usd);
  const gas = gasOf(chain);
  const gas2 = gasOf(chain2);
  const fam = familyOf(p.category);
  const name = p.name;
  const steps: FarmStep[] = [];
  const action: Record<string, string> = {
    lending: `Supply ${money(capital)} of stablecoins to ${name}'s lending market on ${chain}`,
    dex: `Provide ${money(capital)} of liquidity to ${name}'s largest pool on ${chain}`,
    yield: `Deposit ${money(capital)} into ${name}'s highest-TVL vault on ${chain}`,
    rwa: `Buy ${money(capital)} of ${name}'s tokenised asset on ${chain} and hold it in the vault`,
    derivatives: `Open a ${money(capital)} hedged position on ${name} on ${chain}`,
    default: `Deposit ${money(capital)} into ${name}'s main product on ${chain}`,
  };
  const use: Record<string, string> = {
    lending: 'Borrow a small amount against the supply and repay it the same week, so the position shows real use',
    dex: 'Swap a small amount through the pool each week, keeping the position active across fee tiers',
    yield: 'Harvest the vault yield weekly and re-deposit it, so the position compounds on-chain',
    rwa: 'Claim any yield the asset pays weekly and keep the position whole for the full month',
    derivatives: 'Close and reopen the hedge weekly, keeping margin posted and funding paid on time',
    default: 'Use the product once a week with a real transaction, keeping the position active',
  };
  steps.push({ text: `Bridge ${money(capital)} in USDC to ${chain} (bridge fee about ${money(1.5)}, ~10 min). Keep ${money(20)} of gas token aside so a stuck transaction never strands the position.`, costUsd: 1.5, minutes: 10 });
  steps.push({ text: `${action[fam]!} (~${money(gas)} gas, ~15 min). Split the deposit in two transactions a day apart so a single failed transaction does not mark the whole position.`, costUsd: gas, minutes: 15 });
  steps.push({ text: `${use[fam]!} (~${money(gas)} gas per week, ~10 min a week). Four weekly touches in a month cost about ${money(gas * 4)} in gas and show sustained use, not a one-off deposit.`, costUsd: gas * 4, minutes: 40 });
  steps.push({ text: `Mirror a smaller ${money(Math.round(capital / 4))} position on ${chain2} (~${money(gas2)} gas, ~15 min). A second chain costs little and proves the farm is not a single-chain airdrop hunt.`, costUsd: gas2, minutes: 15 });
  steps.push({ text: `Join ${name}'s governance or community channel and vote or comment once a week (~5 min a week, no gas). On-chain activity alone rarely earns the full allocation; a public record of participation helps.`, costUsd: 0, minutes: 20 });
  steps.push({ text: `Record every transaction hash, position size and date in a sheet (~10 min a week). If a token launches, the claim form will ask for proof of use; a dated log is the proof.`, costUsd: 0, minutes: 40 });
  steps.push({ text: `After four weeks, withdraw half the position and re-deposit it (~${money(gas * 2)} gas, ~15 min). A withdrawal-and-return shows the position is managed, not parked and forgotten.`, costUsd: gas * 2, minutes: 15 });
  steps.push({ text: `Decide the exit before any token is announced: keep farming while the position earns more than ${money(gas * 4)} a week in gas, stop when it does not. Never farm on borrowed money and never pay for a "guaranteed allocation" offer.`, costUsd: 0, minutes: 5 });
  const costUsd = steps.reduce((a, s) => a + s.costUsd, 0);
  const minutes = steps.reduce((a, s) => a + s.minutes, 0);
  const hours = minutes / 60;
  const costPerHour = hours > 0 ? costUsd / hours : 0;
  // Break-even: the airdrop value that repays the month's cost if the farm
  // earns 0.1% of the token supply — a scenario, labelled as one.
  const breakevenUsd = costUsd / 0.001;
  return {
    steps: steps.map((s) => s.text),
    costUsd: Math.round(costUsd * 100) / 100,
    hours: Math.round(hours * 100) / 100,
    costPerHour: Math.round(costPerHour * 100) / 100,
    breakevenUsd: Math.round(breakevenUsd),
  };
}

// ---------------------------------------------------------------- the board

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const asOf = snapshot.as_of;
  const watchSet = new Set(snapshot.watchlist);
  const allRatios = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd! > 0 && p.tvl_usd > 0)
    .map((p) => p.mcap_usd! / p.tvl_usd)
    .sort((a, b) => a - b);
  const winsorP95 = quantile(allRatios, 0.95);
  const cal = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd! > 0 && p.tvl_usd > 0);
  const excludedMcap = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd! <= 0).length;

  // --- held-out validation: two folds by slug hash; fit on one, test on the other.
  const foldA = cal.filter((p) => slugFold(p.slug) === 0);
  const foldB = cal.filter((p) => slugFold(p.slug) === 1);
  const foldResiduals: number[] = [];
  const foldStats: { n: number; medianAbs: number }[] = [];
  for (const [train, test] of [[foldA, foldB], [foldB, foldA]] as const) {
    const f = fitCalibration(train, winsorP95);
    const errs: number[] = [];
    for (const p of test) {
      const pred = baseValue(p, f);
      errs.push(Math.log(p.mcap_usd!) - Math.log(pred));
    }
    foldResiduals.push(...errs);
    foldStats.push({ n: errs.length, medianAbs: median(errs.map((e) => Math.abs(e))) });
  }
  const pooled = [...foldResiduals].sort((a, b) => a - b);
  const q10 = quantile(pooled, 0.1);
  const q90 = quantile(pooled, 0.9);
  const q25 = quantile(pooled, 0.25);
  const q75 = quantile(pooled, 0.75);
  const coverage80 = pooled.length === 0 ? 0 : pooled.filter((e) => e >= q10 && e <= q90).length / pooled.length;
  const pooledMedianAbs = median(pooled.map((e) => Math.abs(e)));

  // --- final fit on all calibration peers.
  const fit = fitCalibration(cal, winsorP95);

  // --- launch odds: share tokened by age band x TVL tier (cross-sectional).
  const cells = new Map<string, { tokened: number; total: number }>();
  const bandTotals = new Map<string, { tokened: number; total: number }>();
  let totalTokened = 0;
  for (const p of snapshot.protocols) {
    const band = ageBand(p.listed_at, asOf);
    const tier = tvlTier(p.tvl_usd);
    const key = `${band}|${tier}`;
    const c = cells.get(key) ?? { tokened: 0, total: 0 };
    c.total += 1;
    if (p.gecko_id !== null || p.symbol !== null) c.tokened += 1;
    cells.set(key, c);
    const b = bandTotals.get(band) ?? { tokened: 0, total: 0 };
    b.total += 1;
    if (p.gecko_id !== null || p.symbol !== null) b.tokened += 1;
    bandTotals.set(band, b);
    if (p.gecko_id !== null || p.symbol !== null) totalTokened += 1;
  }
  const overallShare = snapshot.protocols.length === 0 ? 0 : totalTokened / snapshot.protocols.length;
  const oddsTable = [...cells.entries()]
    .map(([key, v]) => {
      const [band, tier] = key.split('|');
      return { band: band!, tier: tier!, tokened: v.tokened, total: v.total, share: v.total === 0 ? 0 : v.tokened / v.total };
    })
    .sort((a, b) => (a.band < b.band ? -1 : a.band > b.band ? 1 : a.tier < b.tier ? -1 : 1));
  function launchOdds(p: Protocol): { odds: number; band: string; n: number } {
    const band = ageBand(p.listed_at, asOf);
    const tier = tvlTier(p.tvl_usd);
    const cell = cells.get(`${band}|${tier}`);
    if (cell && cell.total >= 10) return { odds: cell.tokened / cell.total, band: `${band} · ${tier}`, n: cell.total };
    const b = bandTotals.get(band);
    if (b && b.total >= 10) return { odds: b.tokened / b.total, band: `${band} (all tiers)`, n: b.total };
    return { odds: overallShare, band: 'all protocols', n: snapshot.protocols.length };
  }

  // --- the board: every eligible pre-token protocol.
  const eligible = snapshot.protocols.filter(isEligible);
  const scored = eligible.map((p) => {
    const mult = fit.categoryMultiple.get(p.category ?? 'Unknown') ?? fit.globalMedian;
    const peers = fit.categoryPeers.get(p.category ?? 'Unknown') ?? 0;
    const sf = sizeFactor(p.tvl_usd, fit);
    const mom = momentumOf(p);
    const mat = maturityOf(p, asOf);
    const br = breadthOf(p);
    const raw = p.tvl_usd * mult * sf * mom * mat * br;
    const odds = launchOdds(p);
    const lo50 = raw * Math.exp(q25);
    const hi50 = raw * Math.exp(q75);
    const lo80 = raw * Math.exp(q10);
    const hi80 = raw * Math.exp(q90);
    const intervalWidth = Math.log(hi50 / Math.max(1, lo50));
    const peerScore = Math.min(1, Math.log1p(peers) / Math.log1p(10));
    const intervalScore = 1 - Math.min(1, intervalWidth / Math.log(100));
    const dataScore = (p.change_7d !== null ? 0.5 : 0) + (p.listed_at !== null ? 0.5 : 0);
    const confidence = Math.max(5, Math.min(98, Math.round(100 * (0.4 * peerScore + 0.3 * intervalScore + 0.3 * dataScore))));
    const integrity: string[] = [];
    if (peers <= 1) integrity.push(`thin calibration: ${peers} tokened peer${peers === 1 ? '' : 's'} in ${p.category ?? 'Unknown'} — the category multiple leans on the global median`);
    if (p.change_7d === null) integrity.push('no 7-day TVL change reported — momentum set to neutral 1.00x');
    if (p.listed_at === null) integrity.push('no listing date reported — maturity set to 0.85');
    if (p.chains.length <= 1) integrity.push('single-chain TVL — breadth gives no uplift');
    const farm = buildFarmPlan(p);
    return { p, raw, mult, peers, sf, mom, mat, br, odds, lo50, hi50, lo80, hi80, confidence, integrity, farm };
  });
  scored.sort((a, b) => b.raw - a.raw);
  const board: BoardRow[] = scored.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: Math.max(1, Math.round(s.raw)),
    farm_steps: s.farm.steps,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    category_multiple: Math.round(s.mult * 10000) / 10000,
    calibration_peers: s.peers,
    size_factor: Math.round(s.sf * 1000) / 1000,
    momentum: Math.round(s.mom * 1000) / 1000,
    maturity: Math.round(s.mat * 1000) / 1000,
    breadth: Math.round(s.br * 1000) / 1000,
    confidence: s.confidence,
    value_low_50: Math.max(1, Math.round(s.lo50)),
    value_high_50: Math.max(1, Math.round(s.hi50)),
    value_low_80: Math.max(1, Math.round(s.lo80)),
    value_high_80: Math.max(1, Math.round(s.hi80)),
    launch_odds: Math.round(s.odds.odds * 1000) / 1000,
    odds_band: s.odds.band,
    odds_n: s.odds.n,
    integrity: s.integrity,
    farm_cost_usd_4w: s.farm.costUsd,
    farm_hours_4w: s.farm.hours,
    farm_cost_per_hour_usd: s.farm.costPerHour,
    breakeven_usd: s.farm.breakevenUsd,
    watchlist: watchSet.has(s.p.slug),
  }));
  // A rounded tie would break the gate's strict order: nudge the lower-ranked
  // row down by $1 (a documented $1 tie-break on a multi-million value).
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd >= board[i - 1]!.implied_value_usd) {
      board[i]!.implied_value_usd = board[i - 1]!.implied_value_usd - 1;
    }
  }

  // --- live view: tokened protocols at the market's own values.
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd! > 0 && p.tvl_usd > 0)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, multiple: Math.round((p.mcap_usd! / p.tvl_usd) * 10000) / 10000 }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd)
    .slice(0, 60);

  const tokenedCount = snapshot.protocols.filter((p) => p.gecko_id !== null || p.symbol !== null).length;
  const universe = [
    { status: 'on the board (pre-token, eligible)', count: eligible.length },
    { status: 'pre-token but excluded (wrapped / staked / bridged / versioned)', count: snapshot.protocols.filter((p) => (p.gecko_id === null && p.symbol === null) && !isEligible(p)).length },
    { status: 'token already trades', count: tokenedCount },
  ];
  const method: MethodNote = {
    calibration_n: cal.length,
    global_median: Math.round(fit.globalMedian * 10000) / 10000,
    winsor_p95: Math.round(winsorP95 * 10000) / 10000,
    slope: Math.round(fit.slope * 10000) / 10000,
    intercept: Math.round(fit.intercept * 10000) / 10000,
    anchor_usd: ANCHOR_USD,
    fold_a_n: foldStats[0]!.n,
    fold_b_n: foldStats[1]!.n,
    fold_a_median_abs_log_err: Math.round(foldStats[0]!.medianAbs * 1000) / 1000,
    fold_b_median_abs_log_err: Math.round(foldStats[1]!.medianAbs * 1000) / 1000,
    pooled_median_abs_log_err: Math.round(pooledMedianAbs * 1000) / 1000,
    conformal_q10: Math.round(q10 * 1000) / 1000,
    conformal_q90: Math.round(q90 * 1000) / 1000,
    conformal_q25: Math.round(q25 * 1000) / 1000,
    conformal_q75: Math.round(q75 * 1000) / 1000,
    conformal_coverage_80: Math.round(coverage80 * 1000) / 1000,
    overall_token_share: Math.round(overallShare * 1000) / 1000,
    excluded_mcap_nonpositive: excludedMcap,
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    tokened_count: tokenedCount,
    pretoken_count: snapshot.protocols.length - tokenedCount,
    eligible_count: eligible.length,
    watchlist_count: snapshot.watchlist.length,
    method,
    rows: board,
    live,
    universe,
    odds_table: oddsTable,
  };
  return { board, radar };
}

// ---------------------------------------------------------------- gates + data script

/** The gate's own checks, run before writing: first problem or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows (need 100-4000)`;
  const ranks = new Set<number>();
  for (const r of board) {
    if (ranks.has(r.rank)) return `duplicate rank ${r.rank}`;
    ranks.add(r.rank);
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug}: farm step ${t.length} chars`;
    }
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug}: bad implied value`;
  }
  for (let i = 1; i <= board.length; i++) if (!ranks.has(i)) return `missing rank ${i}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `implied value rises at rank ${board[i]!.rank}`;
  }
  const slugs = new Set(board.map((r) => r.slug));
  for (const w of snapshot.watchlist) if (!slugs.has(w)) return `watchlist slug missing: ${w}`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) if (!known.has(r.slug)) return `unknown slug: ${r.slug}`;
  return null;
}

/** The dashboard's data as one compact script (short keys keep it under the dossier cap). */
export function dataScript(radar: RadarData): string {
  const compact = {
    asOf: radar.as_of,
    floor: radar.floor_usd,
    total: radar.total_protocols,
    tokened: radar.tokened_count,
    pretoken: radar.pretoken_count,
    eligible: radar.eligible_count,
    watchlist: radar.watchlist_count,
    m: radar.method,
    universe: radar.universe,
    odds: radar.odds_table,
    live: radar.live.map((l) => [l.slug, l.name, l.category, l.tvl_usd, l.mcap_usd, l.multiple]),
    rows: radar.rows.map((r) => [
      r.rank, r.slug, r.name, r.category, r.chains.join('+'), r.tvl_usd, r.change_7d, r.listed_at,
      r.implied_value_usd, r.value_low_50, r.value_high_50, r.value_low_80, r.value_high_80,
      r.launch_odds, r.odds_band, r.odds_n, r.confidence, r.category_multiple, r.calibration_peers,
      r.size_factor, r.momentum, r.maturity, r.breadth, r.watchlist ? 1 : 0,
      r.farm_cost_usd_4w, r.farm_hours_4w, r.farm_cost_per_hour_usd, r.breakeven_usd,
      r.integrity.join(' | '),
    ]),
  };
  return `window.TOKEN_RADAR = ${JSON.stringify(compact)};\n`;
}
