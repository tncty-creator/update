export type Role = 'admin' | 'student';

export type ThemeMode = 'light' | 'dark';

export interface InterfaceThemePrefs {
  mode: ThemeMode;
  accent: string;
  secondary: string;
  sidebar: string;
  canvas: string;
  surface: string;
  presetId?: string;
}

export type RentalPlan = 'full' | 'twice' | 'monthly' | 'strict' | 'special';

export type PaymentPurpose = 'rent' | 'advance' | 'damage' | 'refund';

export type PaymentMethod = string;

export type AccountCode =
  | '1000' // Cash & Mobile Money (Asset)
  | '1100' // Rental Receivables (Asset)
  | '1200' // Damage Receivables (Asset)
  | '2000' // Advance Rental Payments (Liability)
  | '2100' // Refundable Security Deposits (Liability)
  | '4000' // Rental Income (Revenue)
  | '4100' // Damage Recovery Income (Revenue)
  | '4200' // Holiday & Short-Stay Income (Revenue)
  | '5000'; // Operating Expenses (Expense)

export interface AccountDef {
  code: AccountCode;
  name: string;
  type: 'Asset' | 'Liability' | 'Revenue' | 'Expense';
  normalBalance: 'debit' | 'credit';
  description: string;
}

export interface JournalLine {
  accountCode: AccountCode;
  debit: number;
  credit: number;
  residentId?: string;
  stayId?: string;
  note?: string;
}

export interface JournalEntry {
  id: string;
  entryNo: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO
  description: string;
  sourceType:
    | 'rental_charge'
    | 'rental_payment'
    | 'advance_payment'
    | 'advance_allocation'
    | 'damage_charge'
    | 'damage_payment'
    | 'refund'
    | 'expense'
    | 'stay_accommodation'
    | 'stay_deposit'
    | 'stay_deposit_refund'
    | 'stay_deposit_deduction'
    | 'reversal'
    | 'adjustment';
  sourceId: string;
  lines: JournalLine[];
  postedBy: string;
  reversalOf?: string;
  reversedBy?: string;
  reason?: string;
}

export interface CustomSettingItem {
  id: string;
  key: string;
  value: string;
}

export interface HostelConfig {
  name: string;
  shortName: string;
  slogan: string;
  location: string;
  cur: string;
  sem: string;
  start: string;
  end: string;
  sid: number;
  rS: number; // Single room semester rental rate
  rD: number; // Shared room semester rental rate per resident
  rM: number; // Standard monthly rental rate
  rateEffectiveDate: string;
  cc: string; // Country code (265 for Malawi)
  form: string; // Suggestion box Google Form URL
  terms: string;
  termsV: number;
  termsPublishedAt: string;
  lead: number; // Reminder lead days
  rc: number; // Receipt sequence counter
  un: number; // Username sequence counter
  je: number; // Journal entry sequence counter
  ah: string; // Hashed admin password
  lastDl?: string; // Last JSON backup download date
  paymentMethods: string[];
  expenseCategories: string[];
  paymentInstructions: string;
  receiptFooter: string;
  customSettings: CustomSettingItem[];
  adminName?: string;
  adminPhoto?: string;
  adminTheme?: InterfaceThemePrefs;
}

export interface RateHistoryItem {
  id: string;
  effectiveDate: string;
  sem: string;
  rS: number;
  rD: number;
  rM: number;
  changedBy: string;
  note?: string;
}

export interface Room {
  id: string;
  name: string;
  cap: number;
  type: 'Single' | 'Shared';
}

export interface Resident {
  id: string;
  ownerUid?: string;
  un: string; // TNC-0001
  name: string;
  phone: string;
  phone2?: string;
  email?: string;
  address?: string;
  dob?: string;
  pref?: 'WhatsApp' | 'Email';
  room: string;
  rentalRate: number; // Agreed semester rental, or monthly rate for strict monthly
  plan: RentalPlan;
  specialNote?: string;
  since: string; // Start / allocation date
  carry?: number; // Carried forward rental balance from previous semester
  carryDue?: string;
  notice?: string; // Departure notice date
  leave?: string; // Intended departure date
  leaving?: boolean;
  former?: boolean;
  suspended?: boolean;
  suspendReason?: string;
  ren?: { st: string; at: string };
  pin: string; // Hashed password
  must?: boolean; // Must change temporary password
  tmpExp?: string;
  terms?: { v: number; at: string };
  // Profile / Academic
  cat?: 'Student' | 'Non-student resident';
  inst?: string;
  prog?: string;
  lvl?: string;
  stg?: string;
  reg?: string;
  // Identity
  idt?: string;
  idn?: string;
  idimg?: string;
  idStatus?: 'Pending' | 'Verified' | 'Rejected' | 'Replacement requested';
  idReason?: string;
  // Sponsor
  sn?: string;
  srel?: string;
  sp1?: string;
  sp2?: string;
  se?: string;
  fund?: string;
  sorg?: string;
  // Next of Kin
  nn?: string;
  nrel?: string;
  np1?: string;
  np2?: string;
  ne?: string;
  consent?: 'Yes' | 'No';
  photo?: string;
  theme?: InterfaceThemePrefs;
  createdAt: string;
}

export interface PaymentAllocation {
  period: string; // e.g. "2027-01" or "Semester 1"
  amount: number;
}

export interface Payment {
  id: string;
  rc: string; // Unique receipt number TNCTY-00001
  sid: string; // Resident ID
  ownerUid?: string;
  ownerEmail?: string;
  sem: number;
  type: PaymentPurpose;
  date: string; // Transaction received date YYYY-MM-DD
  amt: number; // Always positive
  method: PaymentMethod;
  ref: string; // Transaction reference
  note: string;
  periodLabel: string; // Explicit rental period covered (e.g. "January 2027", "Jan–Mar 2027", "Semester 1")
  allocations?: PaymentAllocation[];
  journalId?: string;
  by: string; // "Administrator" or "Resident"
  rev?: { date: string; why: string; by: string; reversalJournalId?: string };
}

export interface PendingPayment {
  id: string;
  sid: string;
  ownerUid?: string;
  ownerEmail?: string;
  type: PaymentPurpose;
  date: string;
  amt: number;
  method: PaymentMethod;
  ref: string;
  note: string;
  periodLabel: string;
  allocations?: PaymentAllocation[];
  by: 'resident' | 'admin';
  status: 'Pending' | 'Rejected';
  rejectReason?: string;
  rejectedAt?: string;
  submittedAt: string;
}

export interface DamageCharge {
  id: string;
  sid: string;
  ownerUid?: string;
  ownerEmail?: string;
  date: string;
  desc: string;
  amt: number; // Always positive
  evidenceNote?: string;
  journalId?: string;
  recordedBy: string;
}

export interface Expense {
  id: string;
  date: string;
  cat: string;
  desc: string;
  amt: number;
  method: PaymentMethod;
  ref?: string;
  by: string;
  journalId?: string;
  rev?: { date: string; why: string; by: string };
}

export type StayType =
  | 'Holiday accommodation'
  | 'Supplementary exams'
  | 'Short stay';

export type StayCharging = 'Fixed' | 'Daily' | 'Weekly' | 'Monthly' | 'Negotiated';

export interface HolidayStay {
  id: string;
  ref: string; // HOL-001
  name: string;
  phone: string;
  idt: string;
  idn: string;
  stayType: StayType;
  charging: StayCharging;
  arr: string;
  dep: string;
  room: string;
  acc: number; // Accommodation rental received
  depo: number; // Refundable security deposit received
  wr?: string; // Waiver reason if deposit === 0
  method: PaymentMethod;
  out?: string; // Check-out date
  ded?: number; // Verified damage deduction
  dedWhy?: string;
  refunded?: number;
  inspectionNote?: string;
}

export interface ChangeRequest {
  id: string;
  sid: string;
  ownerUid?: string;
  ownerEmail?: string;
  sec: string;
  text: string;
  date: string;
  st: 'Open' | 'Done' | 'Declined';
  note?: string;
}

export interface ApplicationRecord {
  id: string;
  name: string;
  phone: string;
  email?: string;
  cat: 'Student' | 'Non-student resident';
  notes: string;
  date: string;
  st:
    | 'New'
    | 'Under Review'
    | 'Additional Information Required'
    | 'Approved'
    | 'Rejected'
    | 'Awaiting Admission'
    | 'Admitted';
  reason?: string;
}

export interface RegistrationRequest {
  id: string;
  ownerUid?: string;
  name: string;
  email: string;
  wa: string;
  dob?: string;
  address?: string;
  cat: 'Student' | 'Non-student resident';
  inst?: string;
  prog?: string;
  lvl?: string;
  stg?: string;
  reg?: string;
  idt?: string;
  idn?: string;
  idimg?: string;
  sn?: string;
  srel?: string;
  sp1?: string;
  sp2?: string;
  se?: string;
  fund?: string;
  sorg?: string;
  nn?: string;
  nrel?: string;
  np1?: string;
  np2?: string;
  ne?: string;
  consent?: 'Yes' | 'No';
  pref: 'WhatsApp' | 'Email';
  emailVerified: boolean;
  waVerified: boolean;
  date: string;
  st: 'Awaiting approval' | 'Approved' | 'Rejected' | 'Info requested';
  reason?: string;
}

export interface ReconciliationCheck {
  id: string;
  label: string;
  expected: number;
  actual: number;
  diff: number;
  ok: boolean;
  detail: string;
}

export interface ReconciliationRecord {
  id: string;
  date: string;
  periodLabel: string;
  totalDebits: number;
  totalCredits: number;
  discrepancy: number;
  status: 'Balanced' | 'Discrepancy Found';
  signedBy: string;
  notes: string;
}

export interface SemesterArchive {
  sid: number;
  name: string;
  start: string;
  end: string;
  closed: string;
}

export interface AuditLogEntry {
  t: string;
  m: string;
  actor: string;
  cat: 'Finance' | 'Resident' | 'Room' | 'Security' | 'System';
}

export interface AdminSecurityConfig {
  totpEnabled: boolean;
  totpSecret?: string; // Base32 TOTP secret (never shared with residents)
  lastTotpStep?: number; // Replay prevention marker
  factor3Enabled: boolean;
  factor3Hash?: string; // Salted PBKDF2-SHA-256 hash of owner security passphrase
  recoveryCodeHashes?: string[]; // Hashed single-use backup codes
  autoLockMinutes: number; // 0 = off, else 5 | 15 | 30
  updatedAt: string;
}

export interface HostelState {
  version: 2;
  cfg: HostelConfig;
  rateHistory: RateHistoryItem[];
  rooms: Room[];
  students: Resident[];
  pays: Payment[];
  pend: PendingPayment[];
  dmg: DamageCharge[];
  exp: Expense[];
  stays: HolidayStay[];
  journal: JournalEntry[];
  reconciliations: ReconciliationRecord[];
  req: ChangeRequest[];
  apps: ApplicationRecord[];
  regs: RegistrationRequest[];
  rem: string[];
  sems: SemesterArchive[];
  log: AuditLogEntry[];
  security?: AdminSecurityConfig;
}

export type AuthMethod = 'local' | 'google';

export interface AuthSession {
  role: Role;
  id?: string;
  damagePopupShown?: boolean;
  verifiedFactors?: number;
  authMethod?: AuthMethod;
}

export interface PersistedSession extends AuthSession {
  authMethod: AuthMethod;
  cloudUid?: string;
  cloudEmail?: string;
  lastActivityAt: number;
  createdAt: number;
}

export type CloudSyncStatus =
  | 'synced'
  | 'queued'
  | 'local_only'
  | 'conflict'
  | 'error';

export interface SyncConflict {
  id: string;
  path: string;
  docId: string;
  label: string;
  localData: Record<string, unknown> | null;
  remoteData: Record<string, unknown> | null;
  baselineData: Record<string, unknown> | null;
  detectedAt: string;
}

export interface SyncOutcome {
  localOk: boolean;
  cloudStatus: CloudSyncStatus;
  message: string;
  conflicts?: SyncConflict[];
}

