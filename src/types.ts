export type Role = 'admin' | 'student' | 'staff';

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

export type PaymentPurpose = 'rent' | 'advance' | 'damage' | 'refund' | 'reservation';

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
  | '4300' // Room Reservation Fees - Non-Refundable (Revenue)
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
    | 'reservation_fee'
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
  honoursNickname?: string;
  cohortNames?: CohortNamesConfig;
  bibleTranslation?: string;
  greetingFrequency?: GreetingFrequency;
  welcomeCampaignEnabled?: boolean;
  semesterWelcomeDays?: number;
  disabledGreetingIds?: string[];
  cohortTagMode?: 'auto' | 'always' | 'off';
  planTimeframes?: PaymentPlanTimeframesConfig;
  awardsEnabled?: boolean;
  awardsTitle?: string;
  awardsWelcomeMessage?: string;
  awardsDeadline?: string;
  winnersPublished?: boolean;
  serviceReviewsEnabled?: boolean;
  serviceReviewsTitle?: string;
  semesterStatus?: 'active' | 'holiday';
  holidayActivatedAt?: string;
  reservationGraceDays?: number;
  reservationFeeAmount?: number;
  holidayNotice?: string;
  rentalAdjustmentNotice?: string;
  academicYearLabel?: string;
  semesterNumberInYear?: 1 | 2;
  referralRewardText?: string;
  referralPriorityEnabled?: boolean;
  showcaseContactWa?: string;
  visitorCurfewTime?: string;
  visitorMaxDurationHours?: number;
  securityModeEnabled?: boolean;
  backupReminderDays?: number;
  lastBackupDate?: string;
}

export interface FullPlanTimeframe {
  dueDaysAfterStart: number;
  graceDays: number;
}

export interface TwicePlanTimeframe {
  firstDueDaysAfterStart: number;
  secondDueMonthsAfterStart: number;
  graceDays: number;
}

export interface MonthlyPlanTimeframe {
  /** 0 = anniversary day of semester start / allocation; 1..28 = fixed day of each month */
  dueDayOfMonth: number;
  graceDays: number;
}

export interface PaymentPlanTimeframesConfig {
  full: FullPlanTimeframe;
  twice: TwicePlanTimeframe;
  monthly: MonthlyPlanTimeframe;
  strict: MonthlyPlanTimeframe;
  special: FullPlanTimeframe;
  /** How many days between repeated late payment notifications while overdue */
  repeatReminderDays: number;
}

export interface CohortNamesConfig {
  y1?: string;
  y2?: string;
  y3?: string;
  y4?: string;
  y5?: string;
  pgDiploma?: string;
  masters?: string;
  phd?: string;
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

export interface AccommodationHistoryEntry {
  id: string;
  semId: number;
  semName: string;
  roomId: string;
  roomName: string;
  plan: RentalPlan;
  rentalRate: number;
  startDate: string;
  endDate?: string;
  departureDate?: string;
  clearanceStatus: 'Cleared' | 'Outstanding Balance' | 'Active';
  note?: string;
}

export interface RegistrationApprovalEntry {
  at: string;
  by: string;
  action: 'Submitted' | 'Info requested' | 'Approved' | 'Rejected' | 'Activated' | 'Reactivated';
  note?: string;
}

export interface Resident {
  id: string;
  ownerUid?: string;
  un: string; // TNC-0001
  name: string;
  preferredName?: string;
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
  carryCredit?: number; // Carried forward overpayment / advance credit from previous semester
  notice?: string; // Departure notice date
  leave?: string; // Intended departure date
  leaving?: boolean;
  former?: boolean;
  departureDate?: string;
  clearanceStatus?: 'Cleared' | 'Outstanding Balance';
  stayHistory?: AccommodationHistoryEntry[];
  suspended?: boolean;
  suspendReason?: string;
  ren?: { st: string; at: string };
  pin: string; // Hashed password
  must?: boolean; // Must change temporary password
  tmpExp?: string;
  activated?: boolean; // False while waiting for resident to complete first activation link/token
  actTokenHash?: string; // Hash of one-time activation code issued upon admin approval
  actExp?: string; // YYYY-MM-DD activation expiry
  terms?: { v: number; at: string };
  // Profile / Academic
  cat?: 'Student' | 'Non-student resident';
  inst?: string;
  prog?: string;
  lvl?: string;
  stg?: string;
  academicYear?: 1 | 2 | 3 | 4 | 5;
  academicYearUpdatedAt?: string;
  yearConfirmationPending?: boolean;
  yearRolloverFromYear?: 1 | 2 | 3 | 4;
  yearRolloverToYear?: 2 | 3 | 4 | 5;
  yearConfirmationStatus?: 'pending' | 'confirmed' | 'repeating';
  reservationFeePaidSemId?: number;
  reservationFeeAmount?: number;
  reservationFeePaidAt?: string;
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
  referralCode?: string;
  referredByCode?: string;
  referredBySid?: string;
  referredCount?: number;
  referralAdmittedCount?: number;
  referralPriorityBadge?: boolean;
  referralRewardNote?: string;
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
  referralCode?: string;
  referredBySid?: string;
  referredByName?: string;
  roomPref?: 'Single' | 'Shared' | 'Monthly' | 'Waitlist';
  moveInTerm?: string;
  source?: 'admin' | 'showcase';
}

export interface RegistrationRequest {
  id: string;
  ownerUid?: string;
  name: string;
  preferredName?: string;
  email: string;
  wa: string;
  dob?: string;
  address?: string;
  cat: 'Student' | 'Non-student resident';
  inst?: string;
  prog?: string;
  lvl?: string;
  stg?: string;
  academicYear?: 1 | 2 | 3 | 4 | 5;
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
  emailVerified?: boolean;
  waVerified?: boolean;
  date: string;
  st: 'Awaiting approval' | 'Approved' | 'Rejected' | 'Info requested';
  reason?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  history?: RegistrationApprovalEntry[];
  referralCode?: string;
  referredBySid?: string;
  referredByName?: string;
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
  academicYearLabel?: string;
  semesterNumberInYear?: 1 | 2;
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
  greetings?: GreetingMessage[];
  inventoryTemplates?: RoomInventoryTemplate[];
  inventoryInspections?: InventoryInspection[];
  assets?: HostelAsset[];
  consumables?: ConsumableItem[];
  stockMovements?: StockMovement[];
  maintenanceTasks?: MaintenanceTask[];
  notifications?: AppNotification[];
  portalMessages?: PortalMessage[];
  noticeboardPosts?: NoticeboardPost[];
  hostelEvents?: HostelEvent[];
  plannerItems?: PlannerItem[];
  security?: AdminSecurityConfig;
  awardCategories?: AwardCategory[];
  awardNominees?: AwardNominee[];
  awardVotes?: AwardVote[];
  awardWinners?: AwardWinner[];
  serviceReviews?: ServiceReview[];
  slides?: BannerSlide[];
  showcase?: PublicShowcaseSnapshot;
  publicSlides?: ShowcaseSlide[];
  publicBookings?: PublicBookingInquiry[];
  staffAccounts?: StaffAccount[];
  visitorPasses?: VisitorPass[];
}

export interface BannerSlide {
  id: string;
  title?: string;
  subtitle?: string;
  badge?: string;
  image: string; // Compressed JPEG/WebP data URL or https:// URL
  ctaLabel?: string;
  ctaTab?: string;
  active: boolean;
  order: number;
  updatedAt: string;
}

export type GreetingPeriod = 'any' | 'morning' | 'afternoon' | 'evening';
export type GreetingFrequency = 'every_login' | 'once_per_day' | 'off';
export type GreetingLanguage =
  | 'English'
  | 'Chichewa'
  | 'Chitumbuka'
  | 'Yao'
  | 'Multilingual';
export type GreetingCategory =
  | 'Daily'
  | 'Chichewa'
  | 'Chitumbuka'
  | 'Yao'
  | 'Academic Motivation'
  | 'Student Community'
  | 'Welcome'
  | 'Holiday'
  | 'Exam Encouragement'
  | 'Semester Opening'
  | 'Semester Closing'
  | 'Inspirational'
  | 'Bible Verse'
  | 'Quotation'
  | 'Semester Campaign'
  | 'Staff';

export interface GreetingMessage {
  id: string;
  text: string;
  category: GreetingCategory;
  language: GreetingLanguage;
  period: GreetingPeriod;
  academicYear?: 1 | 2 | 3 | 4 | 5;
  targetGroup?: 'all' | 'undergraduate' | 'postgraduate' | 'staff';
  attribution?: string;
  enabled: boolean;
  isCampaign?: boolean;
  scheduledStart?: string;
  scheduledEnd?: string;
  custom?: boolean;
}

export type InventoryItemCondition =
  | 'New'
  | 'Good'
  | 'Fair'
  | 'Damaged'
  | 'Needs Replacement';

export interface RoomInventoryItem {
  id: string;
  name: string;
  description?: string;
  expectedQty: number;
  condition: InventoryItemCondition;
  mandatory: boolean;
  active: boolean;
  photo?: string;
}

export interface RoomInventoryTemplate {
  id: string;
  roomId: string; // 'default' or specific room ID
  name: string;
  items: RoomInventoryItem[];
  updatedAt: string;
}

export type InspectionDeclaration =
  | 'Unchecked'
  | 'Present and satisfactory'
  | 'Present but damaged'
  | 'Missing'
  | 'Not applicable';

export type DiscrepancyAction =
  | 'Pending review'
  | 'Accepted discrepancy'
  | 'Clarification requested'
  | 'Physical inspection arranged'
  | 'Item replaced'
  | 'Maintenance created'
  | 'Template corrected'
  | 'Ignored with reason'
  | 'Referred to damage approval';

export interface InspectionDecisionEntry {
  at: string;
  by: string;
  action: string;
  note?: string;
}

export interface InspectionItemRecord {
  itemId: string;
  itemName: string;
  expectedQty: number;
  expectedCondition: InventoryItemCondition;
  declaration: InspectionDeclaration;
  comment?: string;
  photo?: string;
  discrepancyFlagged?: boolean;
  reviewAction?: DiscrepancyAction;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  decisionHistory?: InspectionDecisionEntry[];
}

export interface InventoryInspection {
  id: string;
  type: 'check_in' | 'check_out';
  sid: string;
  ownerUid?: string;
  ownerEmail?: string;
  roomId: string;
  semId: number;
  templateId?: string;
  residentConfirmed: boolean;
  submittedAt: string;
  status: 'Submitted' | 'Under Review' | 'Resolved';
  items: InspectionItemRecord[];
  summaryNote?: string;
  inspectionMode?: 'resident_checkin' | 'checkout_request' | 'staff_inspection';
  checkoutIntent?: 'reserve_next_semester' | 'leaving_permanently';
  checkoutDate?: string;
  inspectedBy?: string;
  inspectedAt?: string;
  inspectionOutcome?: 'Cleared' | 'Cleared with notes' | 'Issues found' | 'Damage referred';
  staffNote?: string;
  reservationDecision?: 'reserved' | 'leaving' | 'pending';
}

export type HostelAssetStatus =
  | 'Active'
  | 'In Repair'
  | 'Transferred'
  | 'Missing'
  | 'Disposed';

export interface AssetHistoryEntry {
  at: string;
  by: string;
  event: string;
  note?: string;
}

export interface HostelAsset {
  id: string;
  assetNo: string;
  name: string;
  category: string;
  qty: number;
  purchaseDate: string;
  purchasePrice: number;
  supplier?: string;
  serialNo?: string;
  warranty?: string;
  location: string;
  condition: InventoryItemCondition;
  status: HostelAssetStatus;
  photo?: string;
  receiptNote?: string;
  history?: AssetHistoryEntry[];
}

export interface ConsumableItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  openingStock: number;
  currentStock: number;
  reorderThreshold: number;
  updatedAt: string;
}

export type StockMovementType = 'Purchase' | 'Received' | 'Issued' | 'Adjustment';

export interface StockMovement {
  id: string;
  consumableId: string;
  itemName: string;
  date: string;
  type: StockMovementType;
  qtyDelta: number;
  balanceAfter: number;
  note: string;
  recordedBy: string;
}

export type MaintenanceStatus = 'Open' | 'In Progress' | 'Completed' | 'Deferred';
export type MaintenancePriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface MaintenanceTask {
  id: string;
  title: string;
  category: string;
  roomId?: string;
  sid?: string;
  ownerUid?: string;
  ownerEmail?: string;
  reportedBy: 'admin' | 'resident';
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  description: string;
  resolutionNote?: string;
  wearAndTear?: boolean;
  inspectionId?: string;
  createdAt: string;
  updatedAt: string;
}

export type AuthMethod = 'local' | 'google';

export interface AuthSession {
  role: Role;
  id?: string;
  staffId?: string;
  permissions?: StaffPermission[];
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

export type NotificationCategory =
  | 'Registration'
  | 'Payment'
  | 'Inventory'
  | 'Maintenance'
  | 'Damage'
  | 'Stock'
  | 'Rent Reminder'
  | 'Planner'
  | 'Calendar'
  | 'Birthday'
  | 'Awards'
  | 'Announcement'
  | 'Message'
  | 'Account'
  | 'Security'
  | 'System';

export interface AppNotification {
  id: string;
  recipientRole: 'admin' | 'resident';
  sid?: string;
  ownerUid?: string;
  ownerEmail?: string;
  title: string;
  body: string;
  category: NotificationCategory;
  linkTab?: string;
  read: boolean;
  createdAt: string;
  dedupeKey: string;
}

export type PortalMessageTopic =
  | 'Direct Message'
  | 'Hostel Update'
  | 'Announcement'
  | 'Payments & Billing'
  | 'Room & Facilities'
  | 'Stay & Leave'
  | 'General';

export interface PortalMessage {
  id: string;
  threadId: string;
  senderRole: 'admin' | 'resident';
  senderName: string;
  senderSid?: string;
  senderUid?: string;
  recipientRole: 'admin' | 'resident' | 'all_residents';
  sid?: string;
  ownerUid?: string;
  ownerEmail?: string;
  kind: 'message' | 'update' | 'announcement';
  topic?: PortalMessageTopic;
  subject: string;
  body: string;
  readByAdmin: boolean;
  readByResident: boolean;
  createdAt: string;
}

export interface NotificationDeviceRecord {
  id: string;
  label: string;
  platform: string;
  permission: string;
  updatedAt: string;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  browserNotificationsEnabled: boolean;
  rentReminders: boolean;
  plannerReminders: boolean;
  inventoryAlerts: boolean;
  maintenanceAlerts: boolean;
  stockAlerts: boolean;
  devices: NotificationDeviceRecord[];
}

export type HostelEventCategory =
  | 'Semester Opening'
  | 'Semester Closing'
  | 'Hostel Meeting'
  | 'Cleaning Schedule'
  | 'Maintenance'
  | 'Celebration'
  | 'Announcement'
  | 'Academic Calendar'
  | 'Examination Date'
  | 'Other';

export interface HostelEvent {
  id: string;
  title: string;
  category: HostelEventCategory;
  date: string; // YYYY-MM-DD
  endDate?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  description?: string;
  academicYear?: 1 | 2 | 3 | 4 | 5;
  createdBy: string;
  updatedAt: string;
}

export type PlannerItemKind =
  | 'Note'
  | 'To-Do'
  | 'Assignment'
  | 'Exam'
  | 'Study Schedule'
  | 'Personal Reminder';

export type PlannerRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface PlannerItem {
  id: string;
  ownerUid: string;
  ownerEmail?: string;
  sid: string;
  kind: PlannerItemKind;
  title: string;
  details?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  recurring: PlannerRecurrence;
  completed: boolean;
  reminderEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AwardCardDesignStyle = 'crystal' | 'velvet' | 'executive' | 'custom';
export type CustomTemplateLayout = 'left' | 'center' | 'right';

export interface AwardCategory {
  id: string;
  title: string;
  description: string;
  icon?: string;
  active: boolean;
  order?: number;
  cardDesign?: AwardCardDesignStyle;
  customTemplateBg?: string;
  customTemplateLayout?: CustomTemplateLayout;
}

export interface AwardNominee {
  id: string; // resident ID
  name: string;
  preferredName?: string;
  un: string;
  roomName?: string;
  photo?: string;
  semestersStayed: number;
  qualified: boolean;
  active: boolean;
  updatedAt: string;
}

export interface AwardWinner {
  id: string;
  categoryId: string;
  categoryTitle: string;
  categoryIcon?: string;
  nomineeSid: string;
  nomineeName: string;
  nomineeRoom?: string;
  nomineePhoto?: string;
  voteCount: number;
  votePercent: number;
  totalCategoryVotes: number;
  congratsMessage: string;
  prizeMessage?: string;
  semesterLabel?: string;
  publishedAt: string;
  publishedBy: string;
}

export interface AwardVote {
  id: string;
  categoryId: string;
  voterSid: string;
  voterUid?: string;
  voterEmail?: string;
  voterName?: string;
  nomineeSid: string;
  nomineeName: string;
  nomineeRoom?: string;
  reason?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ServiceReviewRatings {
  wifi: number; // 1-5
  cleanliness: number; // 1-5
  security: number; // 1-5
  powerWater: number; // 1-5
  studyEnvironment: number; // 1-5
  managementSupport: number; // 1-5
  facilities: number; // 1-5
  community: number; // 1-5
}

export interface ServiceReview {
  id: string;
  sid: string;
  ownerUid?: string;
  ownerEmail?: string;
  residentName: string;
  roomName?: string;
  academicYear?: number;
  semesterLabel?: string;
  ratings: ServiceReviewRatings;
  overallScore: number;
  highlightText?: string;
  improvementSuggestions: string;
  wouldRecommend: 'Definitely' | 'Probably' | 'Not sure' | 'No';
  isAnonymous: boolean;
  adminStatus?: 'New' | 'Under Review' | 'Planned' | 'Implemented';
  adminNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SponsorStatementReceipt {
  rc: string;
  date: string;
  type: PaymentPurpose;
  periodLabel: string;
  amt: number;
  method: string;
  ref?: string;
  by: string;
  allocations?: PaymentAllocation[];
  reversed?: boolean;
  reversedDate?: string;
}

export interface SponsorStatementScheduleItem {
  date: string;
  period: string;
  label: string;
  amount: number;
}

export interface SponsorStatementDamageItem {
  date: string;
  item: string;
  amount: number;
  status: string;
}

export interface SponsorStatementFinancials {
  agreedRental: number;
  totalCharged: number;
  dueToDate: number;
  rentPaid: number;
  advanceUnallocated: number;
  totalReceived: number;
  outstandingBalance: number;
  creditBalance: number;
  overdueAmount: number;
  damageCharged: number;
  damagePaid: number;
  damageOutstanding: number;
  reservationFeePaid: number;
}

export interface SponsorStatementSnapshot {
  id: string; // Cryptographic URL-safe share token (st_...)
  sid: string;
  ownerUid?: string;
  hostelName: string;
  hostelSlogan: string;
  hostelLocation: string;
  currency: string;
  semesterLabel: string;
  semesterStart: string;
  semesterEnd: string;
  receiptFooter?: string;
  paymentInstructions?: string;
  residentName: string;
  residentCode: string;
  roomName: string;
  planLabel: string;
  status: 'Paid up' | 'Credit' | 'Part paid' | 'Defaulter' | 'Former';
  since: string;
  stayPeriodNote?: string;
  financials: SponsorStatementFinancials;
  schedule: SponsorStatementScheduleItem[];
  receipts: SponsorStatementReceipt[];
  damages: SponsorStatementDamageItem[];
  showDamages: boolean;
  showPaymentInstructions: boolean;
  noteToSponsor?: string;
  generatedBy: 'resident' | 'admin';
  generatedAt: string;
  expiresAt: string;
  expiresAtMs: number;
  revoked: boolean;
  updatedAt: string;
}

export type NoticeboardCategory =
  | 'Study Group'
  | 'Rideshare'
  | 'For Sale'
  | 'Lost & Found';

export type NoticeboardModerationStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Hidden';

export interface NoticeboardPost {
  id: string;
  category: NoticeboardCategory;
  lostFoundKind?: 'Lost' | 'Found';
  title: string;
  body: string;
  authorRole: 'resident' | 'admin';
  authorName: string;
  authorSid?: string;
  authorRoom?: string;
  ownerUid?: string;
  price?: number;
  currency?: string;
  eventDate?: string;
  eventTime?: string;
  location?: string;
  contactNote?: string;
  contactPhone?: string;
  photo?: string;
  status: NoticeboardModerationStatus;
  resolved?: boolean;
  pinned?: boolean;
  moderationNote?: string;
  moderatedBy?: string;
  moderatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShowcaseServiceItem {
  id: string;
  title: string;
  description: string;
  detail?: string;
  featured?: boolean;
}

export interface ShowcaseHighlight {
  id: string;
  quote: string;
  authorLabel: string;
  overallScore: number;
  semesterLabel?: string;
}

export type ShowcaseRatingMetricKey =
  | 'wifi'
  | 'security'
  | 'studyEnvironment'
  | 'cleanliness'
  | 'powerWater'
  | 'managementSupport'
  | 'facilities'
  | 'community';

export interface ShowcaseReviewSummary {
  count: number;
  overallAvg: number;
  recommendPercent: number;
  wifi: number;
  cleanliness: number;
  security: number;
  powerWater: number;
  studyEnvironment: number;
  managementSupport: number;
  facilities: number;
  community: number;
}

export interface ShowcaseSlide {
  id: string;
  image: string; // Compressed JPEG/WebP data URL or https:// URL
  title?: string;
  subtitle?: string;
  tag?: string;
  active: boolean;
  order: number;
  updatedAt: string;
}

export interface PublicShowcaseSnapshot {
  id: 'main';
  name: string;
  shortName: string;
  location: string;
  slogan: string;
  headline: string;
  subheadline: string;
  semesterLabel: string;
  currency: string;
  rateSingle: number;
  rateShared: number;
  rateMonthly: number;
  totalRooms: number;
  openBeds: number;
  contactWa?: string;
  referralEnabled: boolean;
  referralRewardText?: string;
  referralPriorityEnabled?: boolean;
  services: ShowcaseServiceItem[];
  reviewSummary: ShowcaseReviewSummary;
  highlights: ShowcaseHighlight[];
  hiddenReviewIds?: string[];
  hiddenDefaultSlideIds?: string[];
  showReviewsSection?: boolean;
  hiddenRatingMetrics?: ShowcaseRatingMetricKey[];
  excludedReviewIds?: string[];
  updatedAt: string;
}

export interface PublicBookingInquiry {
  id: string;
  name: string;
  phone: string;
  email?: string;
  cat: 'Student' | 'Non-student resident';
  roomPref: 'Single' | 'Shared' | 'Monthly' | 'Waitlist';
  moveInTerm?: string;
  notes?: string;
  referralCode?: string;
  source: 'showcase';
  date: string;
  st: 'New' | 'Under Review' | 'Approved' | 'Rejected' | 'Admitted';
  createdAt: string;
}

export type StaffPermission =
  | 'gate_scanner'
  | 'noticeboard'
  | 'inventory_maintenance'
  | 'rooms_directory'
  | 'calendar';

export type StaffRolePreset =
  | 'Security Guard'
  | 'Caretaker'
  | 'Maintenance'
  | 'Front Desk'
  | 'Custom';

export interface StaffAccount {
  id: string;
  name: string;
  roleLabel: StaffRolePreset;
  username: string;
  passwordHash: string;
  phone?: string;
  email?: string;
  ownerUid?: string;
  permissions: StaffPermission[];
  active: boolean;
  mustChangePassword?: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type VisitorPassCategory =
  | 'Male Visitor'
  | 'Female Visitor'
  | 'Family / Parent'
  | 'Delivery'
  | 'Service / Technician'
  | 'Other';

export type VisitorPassStatus =
  | 'Active'
  | 'Checked In'
  | 'Used'
  | 'Revoked'
  | 'Expired';

export interface VisitorPass {
  id: string; // e.g. vp_7K4M92
  code: string; // e.g. VP-7K4M92
  sid: string;
  ownerUid?: string;
  ownerEmail?: string;
  hostName: string;
  hostCode?: string;
  hostRoom?: string;
  visitorName: string;
  visitorCategory: VisitorPassCategory;
  visitorRelationship?: string;
  visitorPhone?: string;
  purpose?: string;
  validDate: string; // YYYY-MM-DD
  validFrom?: string; // HH:mm
  validUntil?: string; // HH:mm
  status: VisitorPassStatus;
  checkInAt?: string;
  checkInByStaffId?: string;
  checkInByName?: string;
  checkOutAt?: string;
  checkOutByStaffId?: string;
  checkOutByName?: string;
  gateNote?: string;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
}
