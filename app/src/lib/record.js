// The event record as a formatted Excel workbook: a logo band, title, clean header row, print-ready pages.
// One workbook, four sheets: Standings, Jury scores, Audience ballots, Host log. Used for this session and for archives.
// exceljs is loaded only when someone clicks download.

import { ROUND } from '../ui.jsx';

const NAVY = 'FF03314F', GOLD = 'FFC9965E', GOLD_DARK = 'FF8A5D2B', INK = 'FF1F2A33', MUTED = 'FF5B6B78';
const ZEBRA = 'FFF7F4EE', WINNER = 'FFF3DFB5', LINE = 'FFDDD5C6';
const FONT = 'Calibri';
// logo files with their width/height ratio, in the order they appear on the event credits (a third entry would be written under its mark)
const LOGOS = [['brand/iiph.png', 1.71], ['brand/phgtbi.png', 2.45], ['brand/sghi.svg', 1.25], ['brand/nsphi.png', 1.89]];
const LOGO_H = 54; // px

// All logos (PNG and SVG) drawn side by side onto one canvas: Excel gets a single PNG strip, so nothing can overlap.
// A logo that fails to load is skipped; it never blocks the download.
async function logoStrip() {
  const S = 3, gap = 26 * S, h = LOGO_H * S; // drawn at 3x for sharp printing
  await document.fonts.load(`800 ${12 * S}px "Alegreya Sans"`).catch(() => {}); // the lockup font, as on the screens
  const imgs = (await Promise.all(LOGOS.map(([src, aspect, name]) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ img, name, w: Math.round(h * aspect) });
    img.onerror = () => resolve(null);
    img.src = src;
  })))).filter(Boolean);
  if (!imgs.length) return null;
  const width = imgs.reduce((n, l) => n + l.w, 0) + gap * (imgs.length - 1);
  const c = Object.assign(document.createElement('canvas'), { width, height: h });
  const g = c.getContext('2d');
  let x = 0;
  for (const l of imgs) {
    if (!l.name) { g.drawImage(l.img, x, 0, l.w, h); x += l.w + gap; continue; }
    // mark and name as one lockup: the mark shrinks to leave room for the name under it
    const mh = h * 0.72, mw = l.w * 0.72;
    g.drawImage(l.img, x + (l.w - mw) / 2, 0, mw, mh);
    g.font = `800 ${10 * S}px "Alegreya Sans", sans-serif`; g.fillStyle = '#03314f'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.letterSpacing = `${1.2 * S}px`;
    g.fillText(l.name, x + l.w / 2, h);
    x += l.w + gap;
  }
  return { base64: c.toDataURL('image/png'), w: width / S, h: LOGO_H };
}

// Excel stores dates without a time zone: shift so the sheet shows the laptop's local time.
const local = (iso) => { if (!iso) return null; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000); };
const human = (a) => { const s = String(a).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
const stamp = () => new Date().toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Lays out one sheet. cols: [{ header, key, width, fmt, align, wrap }].
function sheet(wb, logos, ev, { name, heading, note, cols, rows, highlight }) {
  const ws = wb.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 6, showGridLines: false }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 }, printTitlesRow: '6:6' },
    headerFooter: { oddFooter: `&L&8${(ev.title || '').replace(/&/g, '&&')}, ${heading}&R&8Page &P of &N` },
  });
  ws.columns = cols.map((c) => ({ key: c.key, width: c.width }));
  const n = cols.length;
  const band = (r, h) => { ws.getRow(r).height = h; ws.mergeCells(r, 1, r, n); return ws.getCell(r, 1); };

  // row 1: the logo strip
  band(1, 50);
  if (logos) ws.addImage(wb.addImage({ base64: logos.base64, extension: 'png' }), { tl: { col: 0.1, row: 0.1 }, ext: { width: logos.w, height: logos.h } });
  // rows 2 to 5: event title, subtitle, what this sheet is (gold rule under it), an optional note
  Object.assign(band(2, 30), { value: ev.title || 'Pitch Poll', font: { name: FONT, size: 20, bold: true, color: { argb: NAVY } }, alignment: { vertical: 'bottom' } });
  Object.assign(band(3, 18), { value: `${ev.subtitle || ''} · ${ROUND}`, font: { name: FONT, size: 12, italic: true, color: { argb: GOLD_DARK } } });
  Object.assign(band(4, 24), {
    value: { richText: [{ text: heading, font: { name: FONT, size: 13, bold: true, color: { argb: INK } } },
      { text: `      Record generated ${stamp()}`, font: { name: FONT, size: 10, color: { argb: MUTED } } }] },
    alignment: { vertical: 'bottom' }, border: { bottom: { style: 'medium', color: { argb: GOLD } } } });
  Object.assign(band(5, note ? 30 : 8), { value: note || '', font: { name: FONT, size: 10, italic: true, color: { argb: MUTED } }, alignment: { vertical: 'middle', wrapText: true } });

  // row 6: column headings
  const head = ws.getRow(6);
  head.height = 30;
  cols.forEach((c, i) => Object.assign(head.getCell(i + 1), {
    value: c.header, font: { name: FONT, size: 11, bold: true, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } },
    alignment: { vertical: 'middle', horizontal: c.align || 'left', wrapText: true, indent: c.align ? 0 : 1 } }));

  rows.forEach((r, i) => {
    const row = ws.addRow(r);
    row.height = 20;
    const top = highlight?.(r);
    for (let ci = 1; ci <= n; ci++) {
      const c = cols[ci - 1], cell = row.getCell(ci);
      cell.font = { name: FONT, size: 11, color: { argb: INK }, bold: !!top };
      cell.alignment = { vertical: 'middle', horizontal: c.align || 'left', indent: c.align ? 0 : 1, wrapText: !!c.wrap };
      cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      if (c.fmt) cell.numFmt = c.fmt;
      const fill = top ? WINNER : i % 2 ? ZEBRA : null;
      if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    }
  });
  if (!rows.length) Object.assign(band(7, 22), { value: 'Nothing recorded yet.', font: { name: FONT, size: 11, italic: true, color: { argb: MUTED } } });
  else ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: n } };
}

/**
 * Builds and triggers a browser download of a formatted Excel (`.xlsx`) event record using `exceljs`.
 * Lazy-loads `exceljs`, composites the partner logo header strip, and omits audience columns and the
 * `Audience ballots` sheet when `rec.event.jury_weight === 100` (producing 3 sheets instead of 4).
 *
 * @param {Object} rec - Event record payload.
 * @param {Object} [rec.event] - Event metadata (`title`, `subtitle`, `jury_weight`, `criteria`).
 * @param {Array<{ name: string, revealed: boolean, votes: number, avg_score?: number, audience_pct?: number, jury_pct?: number, jurors_scored?: number, final?: number }>} rec.teams - Team rows (archive callers must map `t.team` to `t.name`).
 * @param {Array<{ team: string, device: string, score?: number, vote?: string, at: string }>} rec.audience - Anonymized audience ballots.
 * @param {Array<{ team: string, juror: string, scores: Array<{ name: string, score: number }>, total: number, max_total: number, at: string }>} rec.jury - Judge scorecards.
 * @param {Array<{ at: string, action: string, detail: string }>} rec.log - Host audit log entries.
 * @param {string} fileLabel - Suffix appended to the slugified event title in `<slug>-<fileLabel>.xlsx`.
 * @returns {Promise<void>} Resolves once the `.xlsx` download has been triggered.
 */
export async function downloadRecord(rec, fileLabel) {
  const [{ default: ExcelJS }, logos] = await Promise.all([import('exceljs'), logoStrip()]);
  const ev = rec.event || {};
  const w = ev.jury_weight ?? 75;
  const juryOnly = w === 100; // round 2: no audience columns or ballots sheet
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Pitch Poll';
  wb.title = `${ev.title || 'Pitch Poll'} record`;

  // Standings: revealed teams ranked (highest final, a tie goes to the higher jury score), then the rest
  const shown = rec.teams.filter((t) => t.revealed).sort((a, b) => b.final - a.final || b.jury_pct - a.jury_pct);
  const rest = rec.teams.filter((t) => !t.revealed);
  sheet(wb, logos, ev, {
    name: 'Standings', heading: 'Final standings',
    note: juryOnly
      ? `Final score = Jury score. Jury = each judge's total as a % of the maximum, averaged. A tie goes to the higher jury score.`
      : `Final score = Jury × ${w}% + Audience × ${100 - w}%. Audience = average phone score (0 to 10) × 10. Jury = each judge's total as a % of the maximum, averaged. A tie goes to the higher jury score.`,
    cols: [
      { header: 'Rank', key: 'rank', width: 8, align: 'center' },
      { header: 'Team', key: 'team', width: 30 },
      ...(juryOnly ? [] : [
        { header: 'Audience votes', key: 'votes', width: 14, align: 'center' },
        { header: 'Average score (0 to 10)', key: 'avg', width: 20, align: 'center', fmt: '0.00' },
        { header: 'Audience (out of 100)', key: 'aud', width: 19, align: 'center', fmt: '0.0' },
      ]),
      { header: 'Jury (out of 100)', key: 'jury', width: 16, align: 'center', fmt: '0.0' },
      { header: 'Judges scored', key: 'judges', width: 14, align: 'center' },
      { header: 'Final score', key: 'final', width: 14, align: 'center', fmt: '0.00' },
    ],
    rows: [
      ...shown.map((t, i) => ({ rank: i + 1, team: t.name, votes: t.votes, avg: +t.avg_score, aud: +t.audience_pct, jury: +t.jury_pct, judges: t.jurors_scored, final: +t.final })),
      ...rest.map((t) => ({ rank: '', team: t.name, votes: t.votes, final: 'Not revealed' })),
    ],
    highlight: (r) => r.rank === 1,
  });

  // Jury scores: one column per criterion, named with its maximum
  const crit = ev.criteria || [];
  sheet(wb, logos, ev, {
    name: 'Jury scores', heading: 'Jury scores, judge by judge',
    cols: [
      { header: 'Team', key: 'team', width: 26 },
      { header: 'Judge', key: 'judge', width: 22 },
      ...crit.map((c, i) => ({ header: `${c.name} (out of ${c.max})`, key: 'c' + i, width: Math.max(14, Math.min(26, c.name.length + 12)), align: 'center' })),
      { header: 'Total', key: 'total', width: 10, align: 'center' },
      { header: 'Maximum', key: 'max', width: 10, align: 'center' },
      { header: 'Submitted at', key: 'at', width: 21, align: 'center', fmt: 'dd mmm yyyy, hh:mm:ss' },
    ],
    rows: rec.jury.map((j) => ({ team: j.team, judge: j.juror, total: +j.total, max: +j.max_total, at: local(j.at),
      ...Object.fromEntries(crit.map((c, i) => ['c' + i, (j.scores.find((x) => x.name === c.name) || {}).score ?? ''])) })),
  });

  // Audience ballots: one row per phone vote. Phones are anonymous codes.
  if (!juryOnly) sheet(wb, logos, ev, {
    name: 'Audience ballots', heading: 'Audience ballots',
    note: 'One row per phone. Each phone is shown as an anonymous code, so no one can be identified.',
    cols: [
      { header: 'Team', key: 'team', width: 30 },
      { header: 'Phone code', key: 'device', width: 16, align: 'center' },
      { header: 'Score (0 to 10)', key: 'score', width: 14, align: 'center' },
      { header: 'Voted at', key: 'at', width: 22, align: 'center', fmt: 'dd mmm yyyy, hh:mm:ss' },
    ],
    rows: rec.audience.map((v) => ({ team: v.team, device: v.device, score: v.score ?? v.vote, at: local(v.at) })), // older archives: Invest/Pass votes
  });

  sheet(wb, logos, ev, {
    name: 'Host log', heading: 'Host action log',
    note: 'Every action the host took, in order. Votes can never be edited or deleted.',
    cols: [
      { header: 'Time', key: 'at', width: 22, align: 'center', fmt: 'dd mmm yyyy, hh:mm:ss' },
      { header: 'Action', key: 'action', width: 24 },
      { header: 'Detail', key: 'detail', width: 70, wrap: true },
    ],
    rows: [...rec.log].sort((a, b) => new Date(a.at) - new Date(b.at)).map((l) => ({ at: local(l.at), action: human(l.action), detail: l.detail })),
  });

  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const slug = (ev.title || 'pitch-poll').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${slug}-${fileLabel}.xlsx` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
