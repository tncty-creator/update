import { CHART_OF_ACCOUNTS, today } from './constants';
import { getResidentFinancials, runReconciliation } from './ledger';
import type { HostelState } from '../types';

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheetTitles: string[];
  spreadsheetUrl: string;
}

export class GoogleApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const HOSTEL_SHEET_TABS = [
  'Summary',
  'Residents',
  'Payments',
  'Expenses',
  'Journal Ledger',
] as const;

async function googleFetch(url: string, token: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `Google API request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) msg = body.error.message;
    } catch {
      // Fallback to status message
    }
    throw new GoogleApiError(res.status, msg);
  }

  return res.json();
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  const safeId = encodeURIComponent(spreadsheetId);
  return `https://docs.google.com/spreadsheets/d/${safeId}/edit`;
}

/**
 * Lists Google Sheets files in the signed-in user's Google Drive.
 */
export async function listUserSpreadsheets(token: string): Promise<DriveSpreadsheetFile[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=25&fields=${fields}`;
  const data = (await googleFetch(url, token)) as { files?: DriveSpreadsheetFile[] };
  return data.files || [];
}

/**
 * Fetches spreadsheet metadata including actual tab names (never hardcodes Sheet1).
 */
export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const safeId = encodeURIComponent(spreadsheetId);
  const fields = encodeURIComponent(
    'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title'
  );
  const data = (await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=${fields}`,
    token
  )) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled spreadsheet',
    sheetTitles: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
    spreadsheetUrl: data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId),
  };
}

/**
 * Reads values from a spreadsheet range using a real tab title.
 */
export async function readSheetValues(
  token: string,
  spreadsheetId: string,
  sheetTitle: string,
  cellRange = 'A1:H20'
): Promise<string[][]> {
  const safeId = encodeURIComponent(spreadsheetId);
  const escapedTitle = sheetTitle.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTitle}'!${cellRange}`);
  const data = (await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`,
    token
  )) as { values?: string[][] };
  return data.values || [];
}

/**
 * Builds structured accounting tables from live hostel state.
 */
function buildHostelSheetData(state: HostelState): Record<(typeof HOSTEL_SHEET_TABS)[number], Array<Array<string | number>>> {
  const recon = runReconciliation(state);
  const cur = state.cfg.cur || 'MK';
  const roomName = (roomId: string) =>
    state.rooms.find((r) => r.id === roomId)?.name || 'Unassigned';
  const residentName = (sid: string) =>
    state.students.find((r) => r.id === sid)?.name || 'Unknown';

  const activeStudents = state.students.filter((s) => !s.former);
  const totalOutstanding = activeStudents.reduce(
    (acc, s) => acc + getResidentFinancials(state, s).outstandingBalance,
    0
  );
  const totalAdvance = activeStudents.reduce(
    (acc, s) => acc + getResidentFinancials(state, s).creditBalance,
    0
  );
  const totalDamageOwed = activeStudents.reduce(
    (acc, s) => acc + getResidentFinancials(state, s).damageOutstanding,
    0
  );
  const depositsHeld = state.stays
    .filter((st) => !st.out)
    .reduce((acc, st) => acc + (st.depo || 0), 0);
  const totalApprovedPayments = state.pays
    .filter((p) => !p.rev && p.type !== 'refund')
    .reduce((acc, p) => acc + p.amt, 0);
  const totalRefunds = state.pays
    .filter((p) => !p.rev && p.type === 'refund')
    .reduce((acc, p) => acc + p.amt, 0);
  const totalExpenses = state.exp
    .filter((e) => !e.rev)
    .reduce((acc, e) => acc + e.amt, 0);

  const summary: Array<Array<string | number>> = [
    [`${state.cfg.name} — Financial & Rental Summary`],
    ['Exported Date', today()],
    ['Current Semester', `${state.cfg.sem} (${state.cfg.start} to ${state.cfg.end})`],
    ['Currency', cur],
    [''],
    ['Metric', `Amount / Value (${cur})`],
    ['Active Residents', activeStudents.length],
    ['Total Rooms', state.rooms.length],
    ['Total Approved Payments (excl. refunds)', totalApprovedPayments],
    ['Total Refunds Issued', totalRefunds],
    ['Total Operating Expenses', totalExpenses],
    ['Outstanding Rental Receivables', totalOutstanding],
    ['Advance / Credit Balances Held', totalAdvance],
    ['Separate Damage Balances Owed', totalDamageOwed],
    ['Refundable Holiday Deposits Held (Liability)', depositsHeld],
    ['Pending Payments awaiting verification', state.pend.filter((p) => p.status === 'Pending').length],
    [''],
    ['Double-Entry Ledger Reconciliation', recon.balanced ? 'BALANCED' : 'DISCREPANCY'],
    ['Total Debits', recon.totalDebits],
    ['Total Credits', recon.totalCredits],
    ['Discrepancy', recon.discrepancy],
  ];

  const residents: Array<Array<string | number>> = [
    [
      'Username',
      'Full Name',
      'Phone',
      'Email',
      'Room',
      'Plan',
      `Rental Rate (${cur})`,
      `Total Charged (${cur})`,
      `Total Paid (${cur})`,
      `Rental Balance (${cur})`,
      `Advance Credit (${cur})`,
      `Damage Owed (${cur})`,
      'Status',
    ],
    ...state.students.map((s) => {
      const f = getResidentFinancials(state, s);
      return [
        s.un,
        s.name,
        s.phone || '',
        s.email || '',
        roomName(s.room),
        s.plan,
        s.rentalRate,
        f.totalCharged,
        f.totalReceived,
        f.outstandingBalance,
        f.creditBalance,
        f.damageOutstanding,
        f.status,
      ];
    }),
  ];

  const payments: Array<Array<string | number>> = [
    [
      'Receipt No',
      'Date',
      'Resident',
      'Type',
      'Period Covered',
      `Amount (${cur})`,
      'Method',
      'Reference',
      'Recorded By',
      'Status',
    ],
    ...state.pays.map((p) => [
      p.rc,
      p.date,
      residentName(p.sid),
      p.type,
      p.periodLabel,
      p.amt,
      p.method,
      p.ref || '',
      p.by,
      p.rev ? `Reversed (${p.rev.why})` : 'Approved',
    ]),
  ];

  const expenses: Array<Array<string | number>> = [
    [
      'Date',
      'Category',
      'Description',
      `Amount (${cur})`,
      'Method',
      'Reference',
      'Recorded By',
      'Status',
    ],
    ...state.exp.map((e) => [
      e.date,
      e.cat,
      e.desc,
      e.amt,
      e.method,
      e.ref || '',
      e.by,
      e.rev ? `Reversed (${e.rev.why})` : 'Posted',
    ]),
  ];

  const journalRows: Array<Array<string | number>> = [
    [
      'Entry No',
      'Date',
      'Account Code',
      'Account Name',
      `Debit (${cur})`,
      `Credit (${cur})`,
      'Description',
      'Source Type',
      'Posted By',
    ],
  ];
  for (const je of state.journal) {
    for (const line of je.lines) {
      const acct = CHART_OF_ACCOUNTS[line.accountCode];
      journalRows.push([
        je.entryNo,
        je.date,
        line.accountCode,
        acct ? acct.name : line.accountCode,
        line.debit,
        line.credit,
        line.note ? `${je.description} (${line.note})` : je.description,
        je.sourceType,
        je.postedBy,
      ]);
    }
  }

  return {
    Summary: summary,
    Residents: residents,
    Payments: payments,
    Expenses: expenses,
    'Journal Ledger': journalRows,
  };
}

/**
 * Creates a brand-new formatted TENACITY Hostel Google Sheet in the user's Drive
 * and populates all 5 reconciled accounting tabs.
 */
export async function createHostelSpreadsheet(
  token: string,
  state: HostelState
): Promise<SpreadsheetMetadata> {
  const title = `${state.cfg.name} — Rentals & Accounts (${today()})`;
  const created = (await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: HOSTEL_SHEET_TABS.map((name, idx) => ({
        properties: {
          title: name,
          index: idx,
          gridProperties: { frozenRowCount: name === 'Summary' ? 0 : 1 },
        },
      })),
    }),
  })) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
  };

  await writeHostelTabs(token, created.spreadsheetId, state);

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    sheetTitles: [...HOSTEL_SHEET_TABS],
    spreadsheetUrl: created.spreadsheetUrl || buildSpreadsheetUrl(created.spreadsheetId),
  };
}

/**
 * Ensures the 5 hostel tabs exist on an existing spreadsheet, clears old values in those tabs,
 * and writes the latest reconciled hostel data.
 * Callers MUST obtain explicit user confirmation before invoking this.
 */
export async function syncHostelSpreadsheet(
  token: string,
  spreadsheetId: string,
  state: HostelState
): Promise<SpreadsheetMetadata> {
  const meta = await getSpreadsheetMetadata(token, spreadsheetId);
  const existingSet = new Set(meta.sheetTitles);
  const missing = HOSTEL_SHEET_TABS.filter((t) => !existingSet.has(t));

  if (missing.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: title === 'Summary' ? 0 : 1 },
              },
            },
          })),
        }),
      }
    );
  }

  // Clear existing data in the 5 hostel tabs before rewriting
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: HOSTEL_SHEET_TABS.map((t) => `'${t}'!A:Z`),
      }),
    }
  );

  await writeHostelTabs(token, spreadsheetId, state);

  return {
    ...meta,
    sheetTitles: [...new Set([...meta.sheetTitles, ...HOSTEL_SHEET_TABS])],
  };
}

async function writeHostelTabs(
  token: string,
  spreadsheetId: string,
  state: HostelState
) {
  const tabData = buildHostelSheetData(state);
  const data = HOSTEL_SHEET_TABS.map((tab) => ({
    range: `'${tab}'!A1`,
    values: tabData[tab],
  }));

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );
}
