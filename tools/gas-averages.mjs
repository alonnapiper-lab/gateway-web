// Makes data/gas-averages.json: the newest official average price for
// regular gas in Washington (EIA, weekly) and Vancouver (Statistics Canada,
// monthly). Gateway shows these as a starting guess when nobody has reported
// a station price yet. If a source can't be read, its old value is kept.
//
//   node tools/gas-averages.mjs data/gas-averages.json
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EIA_WA =
  'https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=EMM_EPMR_PTE_SWA_DPG&f=W';
const STATCAN_ZIP = 'https://www150.statcan.gc.ca/n1/tbl/csv/18100001-eng.zip';
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

/** Newest week from EIA's history page: rows like "2026-Dec | 12/07 | 4.15 | 12/14 | 4.10". */
export function parseEia(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');
  const tokens = text.split(/\s+/).filter(Boolean);
  let year = null;
  let month = null;
  let last = null;
  for (let i = 0; i < tokens.length; i++) {
    const ym = /^(\d{4})-([A-Z][a-z]{2})$/.exec(tokens[i]);
    if (ym && MONTHS[ym[2]]) {
      year = Number(ym[1]);
      month = MONTHS[ym[2]];
      continue;
    }
    const md = /^(\d{2})\/(\d{2})$/.exec(tokens[i]);
    if (md && year && /^\d+\.\d+$/.test(tokens[i + 1] ?? '')) {
      const m = Number(md[1]);
      // A week can end in the next month (or January of the next year).
      const y = m < month ? year + 1 : year;
      const date = `${y}-${md[1]}-${md[2]}`;
      const price = Number(tokens[i + 1]);
      if (price > 1 && price < 15 && (!last || date > last.date)) last = { date, price };
    }
  }
  return last;
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** Newest month for Vancouver, regular unleaded at self-service stations, in dollars a litre. */
export function parseStatcan(csv) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  const head = splitCsvLine(lines[0]).map((h) => h.trim());
  const col = (name) => head.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const iDate = col('REF_DATE');
  const iGeo = col('GEO');
  const iFuel = col('Type of fuel');
  const iVal = col('VALUE');
  if ([iDate, iGeo, iFuel, iVal].some((i) => i < 0)) return null;
  let last = null;
  for (const line of lines.slice(1)) {
    if (!line.includes('Vancouver')) continue;
    const r = splitCsvLine(line);
    const fuel = (r[iFuel] ?? '').toLowerCase();
    if (!r[iGeo].startsWith('Vancouver')) continue;
    if (!fuel.includes('regular unleaded') || !fuel.includes('self')) continue;
    const cents = Number(r[iVal]);
    if (!r[iVal] || !(cents > 50 && cents < 400)) continue;
    if (!last || r[iDate] > last.date) last = { date: r[iDate], price: Math.round(cents * 10) / 1000 };
  }
  return last;
}

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Gateway gas averages (GitHub Actions)' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

async function main() {
  const out = process.argv[2] ?? 'data/gas-averages.json';
  let data = {};
  try { data = JSON.parse(await readFile(out, 'utf8')); } catch { /* first run */ }
  let changed = false;

  try {
    const wa = parseEia(await (await get(EIA_WA)).text());
    if (!wa) throw new Error('no weeks found on the EIA page');
    data.wa = {
      price: wa.price, unit: 'usdPerGallon', date: wa.date, period: 'week',
      place: 'Washington', source: 'U.S. Energy Information Administration',
    };
    changed = true;
    console.log('WA', wa);
  } catch (e) {
    console.log('WA kept as before:', e.message);
  }

  try {
    const dir = await mkdtemp(join(tmpdir(), 'statcan-'));
    const zip = join(dir, 't.zip');
    await writeFile(zip, Buffer.from(await (await get(STATCAN_ZIP)).arrayBuffer()));
    execFileSync('unzip', ['-q', '-o', zip, '18100001.csv', '-d', dir]);
    const bc = parseStatcan(await readFile(join(dir, '18100001.csv'), 'utf8'));
    if (!bc) throw new Error('no Vancouver rows found');
    data.bc = {
      price: bc.price, unit: 'cadPerLitre', date: bc.date, period: 'month',
      place: 'Vancouver', source: 'Statistics Canada',
    };
    changed = true;
    console.log('BC', bc);
  } catch (e) {
    console.log('BC kept as before:', e.message);
  }

  if (changed) data.checked = new Date().toISOString();
  await writeFile(out, JSON.stringify(data, null, 1) + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
