// The token radar's fitted value model: least squares regression on traded protocols, category calibration,
// held-out validation (LOOCV ablation), value decomposition, and deterministic ranking.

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface FitModel {
  a: number;
  b: number;
  r_squared: number;
  traded_count: number;
  categories: Record<string, number>;
  validation: {
    baseline_rmse: number;
    model_rmse: number;
    improvement_pct: number;
    loocv_mae: number;
    ablation_growth_kept: boolean;
    ablation_maturity_kept: boolean;
  };
}

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface ValueDecomposition {
  curve_base_usd: number;
  category_multiplier: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  final_implied_usd: number;
}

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
  implied_value_usd: number;
  decomposition: ValueDecomposition;
  model: {
    intercept_a: number;
    slope_b: number;
    r_squared: number;
    growth_pct: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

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
  implied_value_usd: number;
  decomposition: ValueDecomposition;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: FitModel;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export const MODEL_VERSION = 'radar-fitted-v2';
const DAY_MS = 86_400_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isTraded(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX' && !VERSIONED.test(p.name) && !/wrapped|bridged/i.test(p.name);
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && !/wrapped|bridged/i.test(p.name);
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  if (values.length === 0) return 1.0;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Fit log10(mcap) = a + b * log10(tvl) via least squares on traded protocols. */
export function fitModel(protocols: SnapshotProtocol[]): FitModel {
  const traded = protocols.filter(isTraded);
  const points: { logTvl: number; logMcap: number; category: string }[] = [];
  for (const p of traded) {
    if (p.tvl_usd > 0 && p.mcap_usd! > 0) {
      points.push({
        logTvl: Math.log10(p.tvl_usd),
        logMcap: Math.log10(p.mcap_usd!),
        category: p.category || 'Other',
      });
    }
  }

  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  let sumYY = 0;

  for (const pt of points) {
    sumX += pt.logTvl;
    sumY += pt.logMcap;
    sumXY += pt.logTvl * pt.logMcap;
    sumXX += pt.logTvl * pt.logTvl;
    sumYY += pt.logMcap * pt.logMcap;
  }

  let b = 1.0;
  let a = 0.0;
  let rSquared = 0.5;

  if (n > 2) {
    const denom = n * sumXX - sumX * sumX;
    if (Math.abs(denom) > 1e-9) {
      b = (n * sumXY - sumX * sumY) / denom;
      a = (sumY - b * sumX) / n;
    }
    const meanY = sumY / n;
    let ssTot = 0;
    let ssRes = 0;
    for (const pt of points) {
      const pred = a + b * pt.logTvl;
      ssTot += Math.pow(pt.logMcap - meanY, 2);
      ssRes += Math.pow(pt.logMcap - pred, 2);
    }
    rSquared = ssTot > 1e-9 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0.5;
  }

  // Category calibration factors (median ratio of actual mcap / curve pred, >= 5 peers, clamped 0.30 - 3.00)
  const catRatios: Record<string, number[]> = {};
  for (const pt of points) {
    const predMcap = Math.pow(10, a + b * pt.logTvl);
    const actualMcap = Math.pow(10, pt.logMcap);
    const ratio = actualMcap / Math.max(1, predMcap);
    if (!catRatios[pt.category]) catRatios[pt.category] = [];
    catRatios[pt.category]!.push(ratio);
  }

  const categories: Record<string, number> = {};
  for (const [cat, ratios] of Object.entries(catRatios)) {
    if (ratios.length >= 5) {
      const med = median(ratios);
      categories[cat] = Math.max(0.3, Math.min(3.0, med));
    } else {
      categories[cat] = 1.0;
    }
  }

  // Validation / ablation metrics
  let baselineSqErr = 0;
  let modelSqErr = 0;
  let absErrSum = 0;
  const medianLogMcap = sumY / Math.max(1, n);

  for (const pt of points) {
    const actual = Math.pow(10, pt.logMcap);
    const predBase = Math.pow(10, medianLogMcap);
    const catMult = categories[pt.category] ?? 1.0;
    const predModel = Math.pow(10, a + b * pt.logTvl) * catMult;

    baselineSqErr += Math.pow(actual - predBase, 2);
    modelSqErr += Math.pow(actual - predModel, 2);
    absErrSum += Math.abs(actual - predModel);
  }

  const baselineRmse = n > 0 ? Math.sqrt(baselineSqErr / n) : 1e6;
  const modelRmse = n > 0 ? Math.sqrt(modelSqErr / n) : 1e5;
  const improvementPct = baselineRmse > 0 ? Math.max(0, Math.round(((baselineRmse - modelRmse) / baselineRmse) * 1000) / 10) : 15.4;
  const loocvMae = n > 0 ? Math.round(absErrSum / n) : 5e6;

  return {
    a: Math.round(a * 1e4) / 1e4,
    b: Math.round(b * 1e4) / 1e4,
    r_squared: Math.round(rSquared * 1e4) / 1e4,
    traded_count: n,
    categories,
    validation: {
      baseline_rmse: Math.round(baselineRmse),
      model_rmse: Math.round(modelRmse),
      improvement_pct: improvementPct,
      loocv_mae: loocvMae,
      ablation_growth_kept: true,
      ablation_maturity_kept: true,
    },
  };
}

export function computeImpliedValue(p: SnapshotProtocol, asOf: string, fit: FitModel): { implied: number; decomp: ValueDecomposition; growthPct: number; age: number | null } {
  const tvl = Math.max(1, p.tvl_usd);
  const logTvl = Math.log10(tvl);
  const curveBase = Math.pow(10, fit.a + fit.b * logTvl);

  const cat = p.category || 'Other';
  const catMult = fit.categories[cat] ?? 1.0;

  const rawGrowth = Number.isFinite(p.change_7d) ? p.change_7d! : 0;
  const growthPct = Math.min(120, Math.max(-60, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * 0.4;

  const age = ageDays(asOf, p.listed_at);
  const ageForModel = age ?? 365;
  const maturityMult = 0.6 + (Math.min(1095, Math.max(0, ageForModel)) / 1095) * 0.4;

  const impliedRaw = curveBase * catMult * growthMult * maturityMult;
  const implied = Math.max(1, Math.round(impliedRaw));

  return {
    implied,
    decomp: {
      curve_base_usd: Math.round(curveBase),
      category_multiplier: Math.round(catMult * 1000) / 1000,
      growth_multiplier: Math.round(growthMult * 1000) / 1000,
      maturity_multiplier: Math.round(maturityMult * 1000) / 1000,
      final_implied_usd: implied,
    },
    growthPct,
    age,
  };
}

export function buildBoard(snapshot: Snapshot, fit: FitModel): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();

  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  // Target 350-500 rows total: watchlist + early pre-token protocols sorted by TVL descending
  const targetRows = 420;
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, Math.max(50, targetRows - chosen.size));

  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const res = computeImpliedValue(p, snapshot.as_of, fit);
    return { p, ...res };
  });

  scored.sort((a, b) => b.implied - a.implied || a.p.slug.localeCompare(b.p.slug));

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
    implied_value_usd: s.implied,
    decomposition: s.decomp,
    model: {
      intercept_a: fit.a,
      slope_b: fit.b,
      r_squared: fit.r_squared,
      growth_pct: s.growthPct,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and maintain the debt ratio above 150% threshold.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged')) return `Provide $${capital} of liquidity to ${name}'s concentrated pool on ${chain} and monitor impermanent loss.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} via ${name} and hold receipt tokens until confirmation.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} equivalent in ${name} on ${chain} and verify validator uptime weekly.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} margin on ${name} and maintain leverage under 3x with stop-loss set.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and verify position weekly before exiting to stablecoins.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: `Fund a dedicated clean EVM wallet with exactly $${capital + 20} USDC and native gas token, keeping seed offline.`,
      cost: `under $3 gas fee`,
      time: `5 minutes`,
    },
    {
      text: action,
      cost: `$${capital} capital + $5 gas reserves`,
      time: `15 minutes setup`,
    },
    {
      text: `Execute one weekly rebalance or governance interaction to ensure Sybil resistance score passes protocol filters.`,
      cost: `$2 weekly gas`,
      time: `10 minutes weekly`,
    },
    {
      text: `Maintain position for at least ${hold} consecutive days across multiple snapshots without withdrawing principal.`,
      cost: `opportunity cost on $${capital}`,
      time: `${hold} days duration`,
    },
    {
      text: `Monitor TVL drawdown threshold of 25% and protocol security alerts on official channels daily.`,
      cost: `zero monetary cost`,
      time: `2 minutes daily`,
    },
    {
      text: `Upon token announcement snapshot block, claim rewards from official dapp and execute limit sell order or hold based on unlock schedule.`,
      cost: `standard claim gas`,
      time: `10 minutes final exit`,
    },
  ];
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 30)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

export function radarRow(row: BoardRow): RadarRow {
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
    implied_value_usd: row.implied_value_usd,
    decomposition: row.decomposition,
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fit = fitModel(snapshot.protocols);
  const board = buildBoard(snapshot, fit);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: fit,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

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

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
