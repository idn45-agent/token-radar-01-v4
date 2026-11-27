// Token Radar v4 dashboard (no network, no framework).
// Reads window.TOKEN_RADAR from ../data.js. Row fields, in order:
// [rank, slug, name, category, chains, tvl, change_7d, listed_at, implied,
//  lo50, hi50, lo80, hi80, odds, odds_band, odds_n, confidence, catMult,
//  peers, sf, mom, mat, breadth, watchlist, farmCost, farmHours, farmCph,
//  breakeven, integrity]

const D = typeof window !== 'undefined' ? window.TOKEN_RADAR : null;

function fmtUsd(n) {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(n);
}
function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
function fmtPct(x, digits) { return (x * 100).toFixed(digits === undefined ? 1 : digits) + '%'; }

// --- farm plans: the same builder as lib/model.ts buildFarmPlan, ported
// line for line. The steps shown here must equal board.json's farm_steps.
const GAS_USD = {
  Ethereum: 3.5, Base: 0.08, Arbitrum: 0.15, Optimism: 0.12, Solana: 0.01,
  BSC: 0.15, Polygon: 0.05, Avalanche: 0.1, 'zkSync Era': 0.1, Linea: 0.08,
  Scroll: 0.1, Blast: 0.05, Mode: 0.05, Fraxtal: 0.05, Sui: 0.02, Aptos: 0.02,
};
const DEFAULT_GAS_USD = 0.3;
function gasOf(chain) { return GAS_USD[chain] !== undefined ? GAS_USD[chain] : DEFAULT_GAS_USD; }
function money(n) {
  if (n >= 1000) return '$' + Math.round(n).toLocaleString('en-US');
  return '$' + n.toFixed(2);
}
function capitalTier(tvl) {
  if (tvl < 100000000) return 500;
  if (tvl < 500000000) return 2000;
  return 5000;
}
function familyOf(category) {
  switch (category) {
    case 'Lending': return 'lending';
    case 'Dexs': return 'dex';
    case 'Yield': case 'Yield Aggregator': return 'yield';
    case 'RWA': return 'rwa';
    case 'Derivatives': case 'Options': case 'Perps': return 'derivatives';
    default: return 'default';
  }
}
function buildFarmSteps(row) {
  const chains = row[4] ? row[4].split('+') : [];
  const chain = chains[0] || 'Ethereum';
  const chain2 = chains[1] || chain;
  const capital = capitalTier(row[5]);
  const gas = gasOf(chain);
  const gas2 = gasOf(chain2);
  const fam = familyOf(row[3]);
  const name = row[2];
  const action = {
    lending: 'Supply ' + money(capital) + ' of stablecoins to ' + name + "'s lending market on " + chain,
    dex: 'Provide ' + money(capital) + ' of liquidity to ' + name + "'s largest pool on " + chain,
    yield: 'Deposit ' + money(capital) + " into " + name + "'s highest-TVL vault on " + chain,
    rwa: 'Buy ' + money(capital) + ' of ' + name + "'s tokenised asset on " + chain + ' and hold it in the vault',
    derivatives: 'Open a ' + money(capital) + ' hedged position on ' + name + ' on ' + chain,
    default: 'Deposit ' + money(capital) + " into " + name + "'s main product on " + chain,
  };
  const use = {
    lending: 'Borrow a small amount against the supply and repay it the same week, so the position shows real use',
    dex: 'Swap a small amount through the pool each week, keeping the position active across fee tiers',
    yield: 'Harvest the vault yield weekly and re-deposit it, so the position compounds on-chain',
    rwa: 'Claim any yield the asset pays weekly and keep the position whole for the full month',
    derivatives: 'Close and reopen the hedge weekly, keeping margin posted and funding paid on time',
    default: 'Use the product once a week with a real transaction, keeping the position active',
  };
  return [
    'Bridge ' + money(capital) + ' in USDC to ' + chain + ' (bridge fee about ' + money(1.5) + ', ~10 min). Keep ' + money(20) + ' of gas token aside so a stuck transaction never strands the position.',
    action[fam] + ' (~' + money(gas) + ' gas, ~15 min). Split the deposit in two transactions a day apart so a single failed transaction does not mark the whole position.',
    use[fam] + ' (~' + money(gas) + ' gas per week, ~10 min a week). Four weekly touches in a month cost about ' + money(gas * 4) + ' in gas and show sustained use, not a one-off deposit.',
    'Mirror a smaller ' + money(Math.round(capital / 4)) + ' position on ' + chain2 + ' (~' + money(gas2) + ' gas, ~15 min). A second chain costs little and proves the farm is not a single-chain airdrop hunt.',
    'Join ' + name + "'s governance or community channel and vote or comment once a week (~5 min a week, no gas). On-chain activity alone rarely earns the full allocation; a public record of participation helps.",
    'Record every transaction hash, position size and date in a sheet (~10 min a week). If a token launches, the claim form will ask for proof of use; a dated log is the proof.',
    'After four weeks, withdraw half the position and re-deposit it (~' + money(gas * 2) + ' gas, ~15 min). A withdrawal-and-return shows the position is managed, not parked and forgotten.',
    'Decide the exit before any token is announced: keep farming while the position earns more than ' + money(gas * 4) + ' a week in gas, stop when it does not. Never farm on borrowed money and never pay for a "guaranteed allocation" offer.',
  ];
}

// --- rendering (browser only)
if (typeof document !== 'undefined' && D) {
  const rows = D.rows;
  const live = D.live;
  const m = D.m;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const agg = rows.reduce((a, r) => a + r[8], 0);
  $('agg').textContent = fmtUsd(agg);
  $('meta').textContent = 'Snapshot: DefiLlama protocols, fetched ' + D.asOf + ' · floor $50,000,000 · ' + D.total + ' protocols';
  $('stats').innerHTML = [
    [D.total, 'protocols in snapshot'], [D.tokened, 'tokens already trade'],
    [D.pretoken, 'pre-token protocols'], [D.eligible, 'on the board'],
    [D.watchlist, 'on the watchlist'], [fmtUsd(agg), 'aggregate implied value'],
  ].map((s) => '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>').join('');
  $('method-fit').innerHTML = [
    'Calibration: ' + m.calibration_n + ' tokened protocols with a market cap (16 with a zero or negative recorded mcap were excluded — one, autofinance, records mcap −$1).',
    'Global median mcap/TVL ×' + m.global_median + '; ratios winsorised at the p95, ×' + m.winsor_p95 + '.',
    'Size curve: log-log least squares, slope ' + m.slope + ' vs a $100M anchor — big protocols are not priced like small ones.',
    'Momentum weight 0.85, floored 0.62×; maturity saturating curve; breadth +1.5% per extra chain, to 8.',
  ].map((s) => '<li>' + s + '</li>').join('');
  $('method-valid').innerHTML = [
    'Fold A (' + m.fold_a_n + ' peers): median |log error| ' + m.fold_a_median_abs_log_err + ' — fitted on B, scored on A.',
    'Fold B (' + m.fold_b_n + ' peers): median |log error| ' + m.fold_b_median_abs_log_err + ' — fitted on A, scored on B.',
    'Pooled median |log error| ' + m.pooled_median_abs_log_err + ' (about ×' + Math.exp(m.pooled_median_abs_log_err).toFixed(1) + ' on value).',
    'Conformal 80% interval ×' + Math.exp(m.conformal_q10).toFixed(2) + '–×' + Math.exp(m.conformal_q90).toFixed(2) + ', empirical coverage ' + fmtPct(m.conformal_coverage_80, 1) + '; 50% interval ×' + Math.exp(m.conformal_q25).toFixed(2) + '–×' + Math.exp(m.conformal_q75).toFixed(2) + '.',
    'The size curve earns its place: held-out median error falls from 1.55 (category multiple alone) to ' + m.pooled_median_abs_log_err + ' with it.',
  ].map((s) => '<li>' + s + '</li>').join('');
  $('method-odds').innerHTML = [
    'Overall ' + fmtPct(m.overall_token_share, 1) + ' of the snapshot already records a token.',
    'Oldest, mid-size bands are the most tokened: 3y+ at $50–250M is 89% tokened; under-1y under $50M is 28%.',
    'Thin categories are flagged per row: Risk Curators prices off a single peer (Api3, 2.97×), shrunk toward the global median.',
  ].map((s) => '<li>' + s + '</li>').join('');
  $('universe').innerHTML = D.universe.map((u) => '<div class="uni"><b>' + u.count + '</b> ' + esc(u.status) + '</div>').join('');

  const cats = [...new Set(rows.map((r) => r[3]).filter(Boolean))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map((c) => '<option>' + esc(c) + '</option>').join('');
  const chains = [...new Set(rows.flatMap((r) => (r[4] ? r[4].split('+') : [])))].sort();
  $('chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => '<option>' + esc(c) + '</option>').join('');

  let seg = 'all';
  function visibleRows() {
    const q = ($('q').value || '').toLowerCase();
    const cat = $('cat').value;
    const ch = $('chain').value;
    const mom = $('mom').value;
    const sort = $('sort').value;
    let list = rows.filter((r) => {
      if (seg === 'watchlist' && !r[23]) return false;
      if (seg === 'early' && r[5] >= 50000000) return false;
      if (q && (r[1] + ' ' + r[2] + ' ' + (r[3] || '')).toLowerCase().indexOf(q) === -1) return false;
      if (cat && r[3] !== cat) return false;
      if (ch && !(r[4] || '').split('+').includes(ch)) return false;
      if (mom === 'up' && !(r[6] !== null && r[6] > 0)) return false;
      if (mom === 'down' && !(r[6] !== null && r[6] < 0)) return false;
      if (mom === 'fast' && !(r[6] !== null && r[6] > 10)) return false;
      return true;
    });
    const key = { rank: (r) => r[0], tvl: (r) => -r[5], implied: (r) => -r[8], change: (r) => -(r[6] === null ? -1e9 : r[6]), odds: (r) => -r[13], conf: (r) => -r[16] }[sort];
    list = [...list].sort((a, b) => key(a) - key(b));
    return list;
  }
  function renderBoard() {
    const list = visibleRows();
    $('rows').innerHTML = list.map((r) => {
      const chg = r[6] === null ? '—' : (r[6] > 0 ? '+' : '') + r[6].toFixed(1) + '%';
      const cls = r[6] === null ? '' : r[6] > 0 ? 'up' : 'down';
      const chains = (r[4] || '').split('+');
      const chainTxt = chains.length > 2 ? chains[0] + ' +' + (chains.length - 1) : (r[4] || '—');
      return '<tr data-slug="' + esc(r[1]) + '"><td>' + r[0] + '</td><td>' + esc(r[2]) + (r[23] ? ' <span class="wl">★</span>' : '') + '</td><td>' + esc(r[3] || '—') + '</td><td>' + esc(chainTxt) + '</td><td class="num">' + fmtUsd(r[5]) + '</td><td class="num ' + cls + '">' + chg + '</td><td class="num"><b>' + fmtUsd(r[8]) + '</b></td><td class="num">' + fmtUsd(r[9]) + '–' + fmtUsd(r[10]) + '</td><td class="num">' + fmtPct(r[13], 0) + '</td><td class="num">' + r[16] + '</td></tr>';
    }).join('');
    $('count').textContent = list.length + ' of ' + rows.length + ' rows shown';
    document.querySelectorAll('#rows tr').forEach((tr) => tr.addEventListener('click', () => showDetail(tr.getAttribute('data-slug'))));
  }
  function showDetail(slug) {
    const r = rows.find((x) => x[1] === slug);
    if (!r) return;
    const steps = buildFarmSteps(r);
    const flags = r[28] ? r[28].split(' | ').filter(Boolean) : [];
    $('detail-body').innerHTML =
      '<h2>' + esc(r[2]) + ' <span class="wl">' + (r[23] ? '★ watchlist' : '') + '</span></h2>' +
      '<p>Rank #' + r[0] + ' · ' + esc(r[3] || 'Uncategorised') + ' · ' + esc(r[4] || '—') + ' · TVL ' + fmtUsd(r[5]) + ' · listed ' + (r[7] || 'unknown') + '</p>' +
      '<h3>Implied value ' + fmtUsd(r[8]) + '</h3>' +
      '<p>50% conformal range ' + fmtUsd(r[9]) + ' – ' + fmtUsd(r[10]) + ' · 80% range ' + fmtUsd(r[11]) + ' – ' + fmtUsd(r[12]) + ' · confidence ' + r[16] + '/100 · launch odds ' + fmtPct(r[13], 0) + ' (' + esc(r[14]) + ', n=' + r[15] + ').</p>' +
      '<div class="factors">' +
      '<div class="factor"><b>×' + r[17] + '</b><span>peer multiple (' + r[18] + ' peers)</span></div>' +
      '<div class="factor"><b>×' + r[19] + '</b><span>size factor</span></div>' +
      '<div class="factor"><b>×' + r[20] + '</b><span>momentum</span></div>' +
      '<div class="factor"><b>×' + r[21] + '</b><span>maturity</span></div>' +
      '<div class="factor"><b>×' + r[22] + '</b><span>breadth</span></div>' +
      '<div class="factor"><b>' + fmtUsd(r[5] * r[17] * r[19]) + '</b><span>base before momentum</span></div></div>' +
      (flags.length ? '<h3>Integrity strip</h3><ul class="flags">' + flags.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') +
      '<h3>Farm plan — 4 weeks, net per hour</h3>' +
      '<ol class="farm">' + steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
      '<p class="farm-sum">4-week cost ' + money(r[24]) + ' · ' + r[25] + ' hours · ' + money(r[26]) + '/hour · break-even airdrop value ' + fmtUsd(r[27]) + ' (if the farm earns 0.1% of supply — a scenario, not a promise). Gas is a Nov 2026 estimate; reprice before spending.</p>';
    $('detail').hidden = false;
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function renderLive() {
    $('rows').innerHTML = live.map((l, i) =>
      '<tr><td>' + (i + 1) + '</td><td>' + esc(l[1]) + '</td><td>' + esc(l[2] || '—') + '</td><td>—</td><td class="num">' + fmtUsd(l[3]) + '</td><td class="num">—</td><td class="num"><b>' + fmtUsd(l[4]) + '</b></td><td class="num">×' + l[5] + ' mcap/TVL</td><td class="num">—</td><td class="num">—</td></tr>'
    ).join('');
    $('count').textContent = live.length + ' tokened protocols by market cap — shown at the market’s own values, never ranked by implied value';
  }
  document.querySelectorAll('#segments button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#segments button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    seg = b.getAttribute('data-seg');
    if (seg === 'live') renderLive(); else renderBoard();
  }));
  ['q', 'cat', 'chain', 'mom', 'sort'].forEach((id) => $(id).addEventListener('input', () => { if (seg !== 'live') renderBoard(); }));
  $('detail-close').addEventListener('click', () => { $('detail').hidden = true; });
  renderBoard();
}
