import { PLAN_LABELS, fmtMoney } from './constants';
import { getResidentFinancials, type ReportData } from './ledger';
import type { HostelState, Payment } from '../types';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a lightweight standards-compliant PDF 1.4 document client-side.
 */
function buildSimplePdf(lines: Array<[string, number, boolean]>): Blob {
  let y = 780;
  let content = '';
  for (const [text, size, bold] of lines) {
    const safe = String(text)
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/([\\()])/g, '\\$1');
    content += `BT /F${bold ? 2 : 1} ${size} Tf 54 ${y} Td (${safe}) Tj ET\n`;
    y -= size + 9;
    if (y < 48) break;
  }

  const objects: string[] = [];
  objects[1] = '<</Type/Catalog/Pages 2 0 R>>';
  objects[2] = '<</Type/Pages/Kids[3 0 R]/Count 1>>';
  objects[3] =
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>>>>>';
  objects[4] = `<</Length ${content.length}>>\nstream\n${content}endstream`;
  objects[5] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>';
  objects[6] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>';

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 1; i <= 6; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 7\n0000000000 65535 f \n`;
  for (let i = 1; i <= 6; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<</Size 7/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadReceiptPdf(state: HostelState, payment: Payment) {
  const s = state.students.find((x) => x.id === payment.sid);
  if (!s) return;
  const fin = getResidentFinancials(state, s);
  const room = state.rooms.find((r) => r.id === s.room);
  const cur = state.cfg.cur;
  const purpose =
    payment.type === 'damage'
      ? 'Damage Charge Payment'
      : payment.type === 'advance'
        ? 'Advance Rental Payment'
        : payment.type === 'reservation'
          ? 'Non-Refundable Room Reservation Fee'
          : payment.type === 'refund'
            ? 'Rental Refund Issued'
            : 'Accommodation Rental Payment';

  const lines: Array<[string, number, boolean]> = [
    [state.cfg.name, 20, true],
    [state.cfg.slogan, 10, false],
    ['', 8, false],
    ['OFFICIAL PAYMENT RECEIPT', 14, true],
    [`Receipt No: ${payment.rc}`, 11, true],
    [`Date Received: ${payment.date}`, 11, false],
    ['------------------------------------------------------------', 9, false],
    [`Resident: ${s.name} (${s.un})`, 11, false],
    [`Room: ${room ? room.name : 'Not assigned'} | Plan: ${PLAN_LABELS[s.plan]}`, 11, false],
    [`Purpose: ${purpose}`, 11, false],
    [`${s.plan === 'strict' ? 'Rental Month(s) Covered' : 'Rental Period Covered'}: ${payment.periodLabel || state.cfg.sem}`, 11, false],
    [`Payment Method: ${payment.method}`, 11, false],
    [`Transaction Reference: ${payment.ref || '-'}`, 11, false],
    ['', 6, false],
    [`AMOUNT RECEIVED: ${fmtMoney(payment.amt, cur)}`, 14, true],
    ['', 6, false],
    ...(payment.allocations && payment.allocations.length > 0
      ? ([
          ['Allocation Breakdown:', 10, true],
          ...payment.allocations.map((a): [string, number, boolean] => [
            `  - ${a.period}: ${fmtMoney(a.amount, cur)}`,
            10,
            false,
          ]),
          ['', 4, false],
        ] as Array<[string, number, boolean]>)
      : []),
    ...(payment.type === 'damage'
      ? ([
          [`Damage Balance Remaining: ${fmtMoney(fin.damageOutstanding, cur)}`, 11, false],
          [`Rental Balance (unaffected): ${fmtMoney(fin.outstandingBalance, cur)}`, 11, false],
        ] as Array<[string, number, boolean]>)
      : payment.type === 'reservation'
        ? ([
            ['Fee Status: Non-refundable room booking fee (not part of rental fees)', 10, true],
            [`Rental Balance (unaffected): ${fmtMoney(fin.outstandingBalance, cur)}`, 11, false],
          ] as Array<[string, number, boolean]>)
        : ([
            [`Rental Balance Remaining: ${fmtMoney(fin.outstandingBalance, cur)}`, 11, false],
            ...(fin.creditBalance > 0
              ? ([[`Advance / Credit Balance: ${fmtMoney(fin.creditBalance, cur)}`, 11, false]] as Array<[string, number, boolean]>)
              : []),
            ...(fin.damageOutstanding > 0
              ? ([[`Separate Damage Balance Owed: ${fmtMoney(fin.damageOutstanding, cur)}`, 11, false]] as Array<[string, number, boolean]>)
              : []),
          ] as Array<[string, number, boolean]>)),
    ['', 10, false],
    [`Recorded by: ${payment.by}`, 9, false],
    [state.cfg.receiptFooter || 'Thank you for staying with TENACITY Hostel.', 10, false],
  ];

  downloadBlob(buildSimplePdf(lines), `${payment.rc || 'receipt'}.pdf`);
}

export function downloadReportCsv(state: HostelState, r: ReportData) {
  const esc = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const lines: unknown[][] = [
    [`${state.cfg.name} — Financial Report`, `${r.startDate} to ${r.endDate}`],
    ['Expected Rental Income', r.expectedIncome],
    ['Actual Collections', r.actualCollections],
    ['Expenses Paid', r.expensesPaid],
    ['Net Cash Position', r.netCashPosition],
    ['Outstanding Rental Receivables Now', r.outstandingRentalsNow],
    ['Unallocated Advance Rentals', r.advanceRentalsNow],
    ['Refundable Security Deposits Held (Liability)', r.depositsHeldNow],
    ['Unpaid Damage Charges Now', r.damageOutstandingNow],
    ['Pending Payments Excluded', r.pendingTotalNow],
    [],
    ['Date', 'Description', 'Category', 'Income', 'Expense', 'Running Cash Balance'],
    ...r.rows.map((x) => [
      x.date,
      x.description,
      x.category,
      x.income || '',
      x.expense || '',
      x.runningCash,
    ]),
  ];
  const csv = lines.map((row) => row.map(esc).join(',')).join('\n');
  downloadBlob(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    `tncty-report-${r.startDate}-to-${r.endDate}.csv`
  );
}

/**
 * Generates a printable offline Owner Private Vault sheet (blank fill-in lines only — never stores passwords in code).
 */
export function downloadOwnerVaultPdf(
  hostelName: string,
  ownerEmail: string,
  dateStr: string,
  factorsActive: number
) {
  const lines: Array<[string, number, boolean]> = [
    [hostelName || 'TENACITY Hostel', 18, true],
    ['OWNER PRIVATE VAULT & QUICK RECOVERY CARD', 12, true],
    ['KEEP PRINTED COPY LOCKED OFFLINE - DO NOT SHARE OR UPLOAD', 9, true],
    ['------------------------------------------------------------------------', 8, false],
    [`Printed / Exported: ${dateStr}`, 10, false],
    [`Authorized Owner Email: ${ownerEmail}`, 10, false],
    [`Active Protection Level: ${factorsActive}-Way Verification`, 10, false],
    [`Local Storage Keys: tncty_hostel_v2 | tncty_hostel_bk_v2 | tncty_sec_lock_v1`, 9, false],
    ['', 6, false],
    ['FILL IN BY HAND AFTER PRINTING (NEVER TYPE INTO SOURCE CODE):', 9, true],
    ['', 4, false],
    ['Local Admin Password: __________________________________________________', 10, false],
    ['', 3, false],
    ['Factor 2 Authenticator Setup Key (Base32):', 10, true],
    ['________________________________________________________________________', 10, false],
    ['', 3, false],
    ['Factor 3 Master Security Passphrase:', 10, true],
    ['________________________________________________________________________', 10, false],
    ['', 4, false],
    ['One-Time Emergency Recovery Codes (8 single-use codes):', 10, true],
    ['1. ______________________    2. ______________________', 10, false],
    ['3. ______________________    4. ______________________', 10, false],
    ['5. ______________________    6. ______________________', 10, false],
    ['7. ______________________    8. ______________________', 10, false],
    ['', 4, false],
    ['Encrypted USB / Backup JSON Location:', 10, true],
    ['________________________________________________________________________', 10, false],
    ['', 4, false],
    ['Hosting / GitHub Account Hint:', 10, true],
    ['________________________________________________________________________', 10, false],
    ['', 6, false],
    ['QUICK RECOVERY REMINDERS:', 10, true],
    ['- Lost phone? Use one-time recovery code at Factor 2 screen.', 9, false],
    ['- Forgot local password? Sign in with Google (owner email) when online.', 9, false],
    ['- Servers down? Open installed offline PWA & export JSON weekly.', 9, false],
    ['- Keep Google 2-Step Verification turned ON for your owner Gmail.', 9, false],
  ];

  downloadBlob(buildSimplePdf(lines), `tncty-owner-vault-${dateStr}.pdf`);
}

