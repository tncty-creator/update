import {
  DEFAULT_AWARD_CATEGORIES,
  DEFAULT_TERMS,
  addMonths,
  hashPw,
  monthLabel,
  today,
  uid,
} from './constants';
import { postJournal } from './ledger';
import { checkAndPushBirthdayNotifications } from './notifications';
import { buildDefaultRoomTemplate } from './inventory';
import { DEFAULT_PLAN_TIMEFRAMES } from './paymentTimeframes';
import { deriveAcademicYearLabelFromDate } from './semester';
import type { HostelState, Room } from '../types';

export const STORAGE_KEY = 'tncty_hostel_v2';
export const BACKUP_KEY = 'tncty_hostel_bk_v2';

export function seedEmptyState(): HostelState {
  const y = new Date().getFullYear();
  const rooms: Room[] = [
    ...Array.from({ length: 8 }, (_, i) => ({
      id: `room_${i + 1}`,
      name: `Room ${String(i + 1).padStart(2, '0')}`,
      cap: 1,
      type: 'Single' as const,
    })),
    { id: 'room_s1', name: 'Shared 01', cap: 2, type: 'Shared' },
    { id: 'room_s2', name: 'Shared 02', cap: 2, type: 'Shared' },
  ];

  return {
    version: 2,
    cfg: {
      name: 'TENACITY Hostel',
      shortName: 'TNCTY',
      slogan: 'A New Horizon in Premium Quality',
      location: 'Zomba, Malawi',
      cur: 'MK',
      sem: 'Semester 1',
      academicYearLabel: deriveAcademicYearLabelFromDate(`${y}-01-15`),
      semesterNumberInYear: 1,
      start: `${y}-01-15`,
      end: `${y}-05-31`,
      sid: 1,
      rS: 450000,
      rD: 300000,
      rM: 120000,
      rateEffectiveDate: today(),
      cc: '265',
      form: '',
      terms: DEFAULT_TERMS,
      termsV: 1,
      termsPublishedAt: today(),
      lead: 3,
      rc: 0,
      un: 0,
      je: 0,
      ah: '',
      paymentMethods: ['Airtel Money', 'TNM Mpamba', 'Bank transfer', 'Cash', 'Other'],
      expenseCategories: ['Security', 'Cleaning', 'Maintenance', 'Utilities', 'Supplies', 'Other'],
      paymentInstructions:
        'Include your full name and TNC username as the payment reference when paying via Airtel Money, TNM Mpamba, or bank transfer. Submit the transaction ID here for verification.',
      receiptFooter: 'Thank you for staying with TENACITY Hostel.',
      customSettings: [
        { id: 'cs_1', key: 'Caretaker contact', value: 'Add caretaker phone number in Settings' },
        { id: 'cs_2', key: 'Check-in hours', value: '08:00 – 18:00' },
      ],
      honoursNickname: 'GALANTA',
      cohortNames: {
        y1: 'FRESHMAN',
        y2: 'CONTIE',
        y3: 'ASSOCIATE',
        y4: 'AMBUYE FINALE',
        y5: 'GALANTA',
        pgDiploma: 'Postgraduate Diploma',
        masters: "Master's Degree",
        phd: 'Doctoral Degree (PhD)',
      },
      bibleTranslation: 'NIV',
      greetingFrequency: 'every_login',
      welcomeCampaignEnabled: true,
      semesterWelcomeDays: 14,
      disabledGreetingIds: [],
      cohortTagMode: 'auto',
      planTimeframes: { ...DEFAULT_PLAN_TIMEFRAMES },
      awardsEnabled: false,
      awardsTitle: 'TNCTY End-of-Year Awards & Honors',
      awardsWelcomeMessage:
        'Welcome to our annual awards and yearly service reviews here at TENACITY Hostel! Celebrate fellow residents who brightened hostel life this year and share your thoughts to help us keep campus living extraordinary.',
      serviceReviewsEnabled: false,
      serviceReviewsTitle: 'Yearly Hostel Service Review & Suggestions',
      semesterStatus: 'active',
      reservationGraceDays: 20,
      reservationFeeAmount: 20000,
      holidayNotice: '',
      rentalAdjustmentNotice: '',
      visitorCurfewTime: '21:00',
      visitorMaxDurationHours: 4,
      securityModeEnabled: false,
      backupReminderDays: 7,
    },
    rateHistory: [
      {
        id: uid(),
        effectiveDate: today(),
        sem: 'Semester 1',
        rS: 450000,
        rD: 300000,
        rM: 120000,
        changedBy: 'System default',
        note: 'Initial rental rates — update in Rooms & Rental Rates before admitting residents.',
      },
    ],
    rooms,
    students: [],
    pays: [],
    pend: [],
    dmg: [],
    exp: [],
    stays: [],
    journal: [],
    reconciliations: [],
    req: [],
    apps: [],
    regs: [],
    rem: [],
    sems: [],
    log: [],
    greetings: [],
    inventoryTemplates: [buildDefaultRoomTemplate(today())],
    inventoryInspections: [],
    assets: [],
    consumables: [],
    stockMovements: [],
    maintenanceTasks: [],
    notifications: [],
    portalMessages: [],
    noticeboardPosts: [],
    hostelEvents: [],
    plannerItems: [],
    awardCategories: DEFAULT_AWARD_CATEGORIES.map((c) => ({ ...c })),
    awardNominees: [],
    awardVotes: [],
    awardWinners: [],
    serviceReviews: [],
    slides: [],
  };
}

export function buildSampleState(preserveAdminHash?: string): HostelState {
  const s = seedEmptyState();
  const base = today();
  s.cfg.start = addMonths(base, -2);
  s.cfg.end = addMonths(base, 2);
  s.cfg.academicYearLabel = deriveAcademicYearLabelFromDate(s.cfg.start);
  s.cfg.semesterNumberInYear = 1;
  s.cfg.rS = 450000;
  s.cfg.rD = 300000;
  s.cfg.rM = 120000;
  s.cfg.ah = preserveAdminHash || hashPw('admin123');
  s.cfg.lastDl = base;

  const roster = [
    { name: 'Chikondi Banda', phone: '0991234567', email: 'chikondi@example.com', room: 'room_1', rate: 450000, plan: 'full' as const, inst: 'University of Malawi', prog: 'BSc Computer Science' },
    { name: 'Thoko Phiri', phone: '0882345678', email: 'thoko@example.com', room: 'room_2', rate: 450000, plan: 'twice' as const, inst: 'University of Malawi', prog: 'Bachelor of Laws' },
    { name: 'Yamikani Mwale', phone: '0998765432', email: 'yamikani@example.com', room: 'room_3', rate: 450000, plan: 'monthly' as const, inst: 'University of Malawi', prog: 'BCom Accounting' },
    { name: 'Mphatso Chirwa', phone: '0884567890', email: 'mphatso@example.com', room: 'room_s1', rate: 300000, plan: 'full' as const, inst: 'Domasi College', prog: 'BEd Sciences' },
    { name: 'Tiyamike Kamanga', phone: '0993456781', email: 'tiyamike@example.com', room: 'room_4', rate: 120000, plan: 'strict' as const, inst: 'University of Malawi', prog: 'Master of Arts' },
    { name: 'Limbani Mhango', phone: '0881122334', email: 'limbani@example.com', room: 'room_s1', rate: 300000, plan: 'twice' as const, inst: 'University of Malawi', prog: 'BA Economics' },
    { name: 'Chisomo Nyirenda', phone: '0995566778', email: 'chisomo@example.com', room: 'room_5', rate: 450000, plan: 'full' as const, inst: 'University of Malawi', prog: 'BSc Biology' },
    { name: 'Esther Kachingwe', phone: '0887788990', email: 'esther@example.com', room: 'room_s2', rate: 300000, plan: 'monthly' as const, inst: 'Domasi College', prog: 'BEd Humanities' },
  ];

  roster.forEach((r, idx) => {
    s.cfg.un += 1;
    const id = `s_${idx + 1}`;
    s.students.push({
      id,
      un: `TNC-${String(s.cfg.un).padStart(4, '0')}`,
      name: r.name,
      phone: r.phone,
      email: r.email,
      pref: 'WhatsApp',
      room: r.room,
      rentalRate: r.rate,
      plan: r.plan,
      since: s.cfg.start,
      pin: hashPw('1234'),
      must: false,
      terms: idx === 7 ? undefined : { v: s.cfg.termsV, at: new Date().toISOString() },
      cat: 'Student',
      inst: r.inst,
      prog: r.prog,
      lvl: r.plan === 'strict' ? "Master's Degree" : 'Undergraduate',
      stg: r.plan === 'strict' ? 'Research/Thesis Stage' : 'Year 2',
      reg: `UNIMA/2025/${100 + idx}`,
      idt: 'Student ID',
      idn: `STU-2025-${idx + 10}`,
      idStatus: 'Verified',
      sn: `${r.name.split(' ')[1]} Parent`,
      srel: 'Parent',
      sp1: '0999111222',
      fund: 'Parent',
      nn: `${r.name.split(' ')[1]} Guardian`,
      nrel: 'Sibling',
      np1: '0888222333',
      consent: 'Yes',
      createdAt: s.cfg.start,
    });
  });

  // Helper to record approved payment WITH balanced double-entry journal
  const recordPay = (
    sid: string,
    amt: number,
    date: string,
    type: 'rent' | 'advance' | 'damage',
    method: 'Airtel Money' | 'TNM Mpamba' | 'Bank transfer' | 'Cash',
    ref: string,
    periodLabel: string
  ) => {
    s.cfg.rc += 1;
    const rc = `TNCTY-${String(s.cfg.rc).padStart(5, '0')}`;
    const id = `p_${uid()}`;
    const creditAccount =
      type === 'damage' ? '1200' : type === 'advance' ? '2000' : '1100';
    const je = postJournal(s, {
      date,
      description: `${
        type === 'damage'
          ? 'Damage payment'
          : type === 'advance'
            ? 'Advance rental'
            : 'Rental payment'
      } ${rc}`,
      sourceType:
        type === 'damage'
          ? 'damage_payment'
          : type === 'advance'
            ? 'advance_payment'
            : 'rental_payment',
      sourceId: id,
      postedBy: 'Administrator',
      lines: [
        { accountCode: '1000', debit: amt, credit: 0, residentId: sid, note: ref },
        { accountCode: creditAccount, debit: 0, credit: amt, residentId: sid, note: periodLabel },
      ],
    });
    s.pays.push({
      id,
      rc,
      sid,
      sem: s.cfg.sid,
      type,
      date,
      amt,
      method,
      ref,
      note: `${method} · ${ref}`,
      periodLabel,
      journalId: je.id,
      by: 'Administrator',
    });
  };

  // Helper to record rental receivable
  const bookRentalCharge = (sid: string, amt: number, date: string, note: string) => {
    postJournal(s, {
      date,
      description: `Rental charge · ${note}`,
      sourceType: 'rental_charge',
      sourceId: sid,
      postedBy: 'Administrator',
      lines: [
        { accountCode: '1100', debit: amt, credit: 0, residentId: sid, note },
        { accountCode: '4000', debit: 0, credit: amt, residentId: sid, note },
      ],
    });
  };

  // Book rental charges matching schedule
  bookRentalCharge('s_1', 450000, s.cfg.start, 'Semester 1 rental');
  bookRentalCharge('s_2', 450000, s.cfg.start, 'Semester 1 rental');
  bookRentalCharge('s_3', 450000, s.cfg.start, 'Semester 1 rental');
  bookRentalCharge('s_4', 300000, s.cfg.start, 'Semester 1 rental');
  bookRentalCharge('s_5', 360000, s.cfg.start, 'Strictly monthly (3 months billed)');
  bookRentalCharge('s_6', 300000, s.cfg.start, 'Semester 1 rental');
  bookRentalCharge('s_7', 450000, s.cfg.start, 'Semester 1 rental');
  bookRentalCharge('s_8', 300000, s.cfg.start, 'Semester 1 rental');

  // Approved payments
  recordPay('s_1', 450000, s.cfg.start, 'rent', 'Bank transfer', 'BNK-10021', 'Semester 1');
  recordPay('s_2', 225000, s.cfg.start, 'rent', 'Airtel Money', 'AM-44120', 'Instalment 1 of 2');
  recordPay('s_3', 112500, s.cfg.start, 'rent', 'TNM Mpamba', 'MP-30091', monthLabel(s.cfg.start.slice(0, 7)));
  recordPay('s_4', 300000, s.cfg.start, 'rent', 'Cash', 'CSH-0011', 'Semester 1');
  recordPay('s_5', 240000, addMonths(s.cfg.start, 1), 'rent', 'Airtel Money', 'AM-55192', 'Months 1–2');
  recordPay('s_6', 300000, s.cfg.start, 'rent', 'Bank transfer', 'BNK-10045', 'Semester 1');
  recordPay('s_7', 450000, s.cfg.start, 'rent', 'Bank transfer', 'BNK-10088', 'Semester 1');
  recordPay('s_8', 150000, s.cfg.start, 'rent', 'TNM Mpamba', 'MP-31105', 'Instalments 1–2');
  // Advance rental example (paid now for next month)
  const nextMonth = addMonths(base, 1).slice(0, 7);
  recordPay('s_1', 120000, base, 'advance', 'Airtel Money', 'AM-ADV-901', `${monthLabel(nextMonth)} (Advance)`);

  // Damage charges (isolated from rentals!)
  const dmg1Id = `dmg_${uid()}`;
  const dje1 = postJournal(s, {
    date: addMonths(base, -1),
    description: 'Damage charge · Broken window pane',
    sourceType: 'damage_charge',
    sourceId: dmg1Id,
    postedBy: 'Administrator',
    lines: [
      { accountCode: '1200', debit: 35000, credit: 0, residentId: 's_2' },
      { accountCode: '4100', debit: 0, credit: 35000, residentId: 's_2' },
    ],
  });
  s.dmg.push({
    id: dmg1Id,
    sid: 's_2',
    date: addMonths(base, -1),
    desc: 'Broken window pane',
    amt: 35000,
    evidenceNote: 'Room 02 inspection photo on file',
    journalId: dje1.id,
    recordedBy: 'Administrator',
  });

  const dmg2Id = `dmg_${uid()}`;
  const dje2 = postJournal(s, {
    date: addMonths(base, -1),
    description: 'Damage charge · Desk hinge repair',
    sourceType: 'damage_charge',
    sourceId: dmg2Id,
    postedBy: 'Administrator',
    lines: [
      { accountCode: '1200', debit: 15000, credit: 0, residentId: 's_4' },
      { accountCode: '4100', debit: 0, credit: 15000, residentId: 's_4' },
    ],
  });
  s.dmg.push({
    id: dmg2Id,
    sid: 's_4',
    date: addMonths(base, -1),
    desc: 'Desk hinge repair',
    amt: 15000,
    journalId: dje2.id,
    recordedBy: 'Administrator',
  });
  recordPay('s_4', 15000, base, 'damage', 'Cash', 'CSH-DMG-01', 'Desk hinge repair');

  // Pending resident payment submissions (NOT in ledger / NOT in income yet!)
  s.pend.push(
    {
      id: `pend_${uid()}`,
      sid: 's_3',
      type: 'rent',
      date: base,
      amt: 112500,
      method: 'Airtel Money',
      ref: 'AM-88421',
      note: 'Airtel Money · AM-88421',
      periodLabel: monthLabel(base.slice(0, 7)),
      by: 'resident',
      status: 'Pending',
      submittedAt: new Date().toISOString(),
    },
    {
      id: `pend_${uid()}`,
      sid: 's_2',
      type: 'rent',
      date: base,
      amt: 225000,
      method: 'Bank transfer',
      ref: 'BNK-19302',
      note: 'Bank transfer · BNK-19302',
      periodLabel: 'Instalment 2 of 2',
      by: 'resident',
      status: 'Pending',
      submittedAt: new Date().toISOString(),
    }
  );

  // Operating expenses
  const expItems: Array<{ cat: 'Security' | 'Cleaning' | 'Maintenance' | 'Utilities'; desc: string; amt: number }> = [
    { cat: 'Security', desc: 'Monthly guard service', amt: 120000 },
    { cat: 'Cleaning', desc: 'Hostel cleaning crew', amt: 80000 },
    { cat: 'Maintenance', desc: 'Plumbing & tap fixtures', amt: 45000 },
    { cat: 'Utilities', desc: 'Water & electricity bill', amt: 95000 },
  ];
  expItems.forEach((item) => {
    const eid = `exp_${uid()}`;
    const eje = postJournal(s, {
      date: base,
      description: `Expense · ${item.cat}: ${item.desc}`,
      sourceType: 'expense',
      sourceId: eid,
      postedBy: 'Administrator',
      lines: [
        { accountCode: '5000', debit: item.amt, credit: 0 },
        { accountCode: '1000', debit: 0, credit: item.amt },
      ],
    });
    s.exp.push({
      id: eid,
      date: base,
      cat: item.cat,
      desc: item.desc,
      amt: item.amt,
      method: 'Bank transfer',
      by: 'Administrator',
      journalId: eje.id,
    });
  });

  // Holiday / Short Stay with refundable deposit held as LIABILITY (2100)
  const stayId = `hol_${uid()}`;
  s.stays.push({
    id: stayId,
    ref: 'HOL-001',
    name: 'Kelvin Banda',
    phone: '0994443322',
    idt: 'National ID',
    idn: 'MW-ID-77821',
    stayType: 'Supplementary exams',
    charging: 'Fixed',
    arr: base,
    dep: addMonths(base, 1),
    room: 'room_6',
    acc: 60000,
    depo: 20000,
    method: 'Airtel Money',
  });
  postJournal(s, {
    date: base,
    description: 'Short stay HOL-001 accommodation · Kelvin Banda',
    sourceType: 'stay_accommodation',
    sourceId: stayId,
    postedBy: 'Administrator',
    lines: [
      { accountCode: '1000', debit: 60000, credit: 0, stayId },
      { accountCode: '4200', debit: 0, credit: 60000, stayId },
    ],
  });
  postJournal(s, {
    date: base,
    description: 'Refundable deposit held HOL-001 · Kelvin Banda',
    sourceType: 'stay_deposit',
    sourceId: stayId,
    postedBy: 'Administrator',
    lines: [
      { accountCode: '1000', debit: 20000, credit: 0, stayId },
      { accountCode: '2100', debit: 0, credit: 20000, stayId },
    ],
  });

  s.portalMessages = [
    {
      id: `msg_${uid()}`,
      threadId: `broadcast_${uid()}`,
      senderRole: 'admin',
      senderName: 'Administrator',
      recipientRole: 'all_residents',
      kind: 'announcement',
      topic: 'Hostel Update',
      subject: 'Welcome to Semester 1 · Portal Inbox Live',
      body: 'Use this Inbox to receive official hostel announcements, billing & inspection updates, or message Hostel Management directly anytime.',
      readByAdmin: true,
      readByResident: false,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: `msg_${uid()}`,
      threadId: 'thread_s_1',
      senderRole: 'resident',
      senderName: 'Chikondi Banda',
      senderSid: 's_1',
      recipientRole: 'admin',
      sid: 's_1',
      ownerEmail: 'chikondi@example.com',
      kind: 'message',
      topic: 'Room & Facilities',
      subject: 'Study desk lamp bulb replacement',
      body: 'Hello Management, could maintenance check the study desk lamp bulb in Room 01 when convenient? Everything else in the room is great.',
      readByAdmin: false,
      readByResident: true,
      createdAt: new Date(Date.now() - 3600000).toISOString(),
    },
  ];

  s.noticeboardPosts = [
    {
      id: 'nb_sample_study_1',
      category: 'Study Group',
      title: 'Calculus & Statistics Exam Prep Group',
      body: 'Hosting a calm evening revision session covering past papers and problem sets. Bring your notes and calculator — everyone welcome regardless of year.',
      authorRole: 'resident',
      authorName: 'Chikondi Banda',
      authorSid: 's_1',
      authorRoom: 'Room 01',
      eventDate: addMonths(base, 0),
      eventTime: '18:30',
      location: 'Hostel Common Study Area',
      contactNote: 'Drop by Room 01 or meet us at the main study table.',
      status: 'Approved',
      pinned: true,
      moderatedBy: 'Administrator',
      moderatedAt: new Date(Date.now() - 7200000).toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      updatedAt: new Date(Date.now() - 7200000).toISOString(),
    },
    {
      id: 'nb_sample_ride_1',
      category: 'Rideshare',
      title: 'Saturday Morning Ride to Zomba Town & Blantyre',
      body: 'Leaving the hostel gate at 07:30 Saturday morning. 3 seats available for anyone heading to Zomba Market or Blantyre town to split fuel fairly.',
      authorRole: 'resident',
      authorName: 'Yamikani Mwale',
      authorSid: 's_3',
      authorRoom: 'Room 03',
      price: 3500,
      currency: 'MK',
      eventDate: addMonths(base, 0),
      eventTime: '07:30',
      location: 'Main Hostel Gate → Zomba Town / Blantyre',
      contactNote: 'Reach me at Room 03 before Friday 19:00 to reserve a seat.',
      status: 'Approved',
      moderatedBy: 'Administrator',
      moderatedAt: new Date(Date.now() - 10800000).toISOString(),
      createdAt: new Date(Date.now() - 64800000).toISOString(),
      updatedAt: new Date(Date.now() - 10800000).toISOString(),
    },
    {
      id: 'nb_sample_sale_1',
      category: 'For Sale',
      title: 'Economics Textbook & Study Desk Lamp (Moving Out)',
      body: 'Clean second-hand Principles of Economics (latest edition, no torn pages) plus a working LED desk lamp. Selling together or separately before semester closing.',
      authorRole: 'resident',
      authorName: 'Thoko Phiri',
      authorSid: 's_2',
      authorRoom: 'Room 02',
      price: 18000,
      currency: 'MK',
      location: 'Room 02 (Inspect anytime after 17:00)',
      contactNote: 'Knock on Room 02 to inspect before buying.',
      status: 'Approved',
      moderatedBy: 'Administrator',
      moderatedAt: new Date(Date.now() - 14400000).toISOString(),
      createdAt: new Date(Date.now() - 43200000).toISOString(),
      updatedAt: new Date(Date.now() - 14400000).toISOString(),
    },
    {
      id: 'nb_sample_lf_1',
      category: 'Lost & Found',
      lostFoundKind: 'Found',
      title: 'Found Black USB-C Laptop Charger near Laundry Line',
      body: 'Picked up a black USB-C charger with a small blue tape mark on the cable near the back drying area yesterday afternoon. Handed safely to the caretaker desk.',
      authorRole: 'admin',
      authorName: 'Hostel Management',
      location: 'Caretaker Desk / Reception',
      contactNote: 'Claim from the caretaker by describing the adapter brand.',
      status: 'Approved',
      moderatedBy: 'Administrator',
      moderatedAt: new Date(Date.now() - 21600000).toISOString(),
      createdAt: new Date(Date.now() - 21600000).toISOString(),
      updatedAt: new Date(Date.now() - 21600000).toISOString(),
    },
    {
      id: 'nb_sample_pending_1',
      category: 'For Sale',
      title: 'Electric Kettle & Two Storage Crates',
      body: 'Used for one semester, clean and working perfectly. Available after exams next week.',
      authorRole: 'resident',
      authorName: 'Mphatso Chirwa',
      authorSid: 's_4',
      authorRoom: 'Shared 01',
      price: 12000,
      currency: 'MK',
      location: 'Shared 01',
      contactNote: 'Visit Shared 01 after 16:00.',
      status: 'Pending',
      createdAt: new Date(Date.now() - 1800000).toISOString(),
      updatedAt: new Date(Date.now() - 1800000).toISOString(),
    },
  ];

  s.log.push({
    t: new Date().toISOString(),
    m: 'Balanced sample data loaded (all ledger entries reconciled)',
    actor: 'System',
    cat: 'System',
  });

  return s;
}

export function loadState(): HostelState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedEmptyState();
    const parsed = JSON.parse(raw) as Partial<HostelState>;
    const base = seedEmptyState();
    const st: HostelState = {
      ...base,
      ...parsed,
      cfg: { ...base.cfg, ...(parsed.cfg || {}) },
      rateHistory: parsed.rateHistory || base.rateHistory,
      rooms: parsed.rooms || base.rooms,
      students: parsed.students || [],
      pays: parsed.pays || [],
      pend: parsed.pend || [],
      dmg: parsed.dmg || [],
      exp: parsed.exp || [],
      stays: parsed.stays || [],
      journal: parsed.journal || [],
      reconciliations: parsed.reconciliations || [],
      req: parsed.req || [],
      apps: parsed.apps || [],
      regs: parsed.regs || [],
      rem: parsed.rem || [],
      sems: parsed.sems || [],
      log: parsed.log || [],
      greetings: parsed.greetings || [],
      inventoryTemplates:
        parsed.inventoryTemplates && parsed.inventoryTemplates.length > 0
          ? parsed.inventoryTemplates
          : base.inventoryTemplates,
      inventoryInspections: parsed.inventoryInspections || [],
      assets: parsed.assets || [],
      consumables: parsed.consumables || [],
      stockMovements: parsed.stockMovements || [],
      maintenanceTasks: parsed.maintenanceTasks || [],
      notifications: parsed.notifications || [],
      portalMessages: parsed.portalMessages || [],
      noticeboardPosts: parsed.noticeboardPosts || [],
      hostelEvents: parsed.hostelEvents || [],
      plannerItems: parsed.plannerItems || [],
      awardCategories:
        parsed.awardCategories !== undefined
          ? parsed.awardCategories
          : base.awardCategories,
      awardNominees: parsed.awardNominees || [],
      awardVotes: parsed.awardVotes || [],
      awardWinners: parsed.awardWinners || [],
      serviceReviews: parsed.serviceReviews || [],
      slides: parsed.slides || [],
    };
    checkAndPushBirthdayNotifications(st);
    return st;
  } catch {
    return seedEmptyState();
  }
}

let pendingBackupTimer: ReturnType<typeof setTimeout> | null = null;
let lastBackupDayWritten = '';

function writeDailyBackupSnapshot(dayKey: string, serialized: string): void {
  try {
    const bkRaw = localStorage.getItem(BACKUP_KEY);
    const bk: Record<string, string> = bkRaw ? JSON.parse(bkRaw) : {};
    bk[dayKey] = serialized;
    const keys = Object.keys(bk).sort();
    if (keys.length > 3) {
      keys.slice(0, keys.length - 3).forEach((k) => delete bk[k]);
    }
    localStorage.setItem(BACKUP_KEY, JSON.stringify(bk));
    lastBackupDayWritten = dayKey;
  } catch {
    try {
      localStorage.removeItem(BACKUP_KEY);
    } catch {}
  }
}

export function saveState(state: HostelState): { ok: boolean; error?: string } {
  try {
    const serialized = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, serialized);

    const dayKey = today();
    if (pendingBackupTimer) {
      clearTimeout(pendingBackupTimer);
      pendingBackupTimer = null;
    }
    if (lastBackupDayWritten !== dayKey) {
      writeDailyBackupSnapshot(dayKey, serialized);
    } else {
      pendingBackupTimer = setTimeout(() => {
        pendingBackupTimer = null;
        writeDailyBackupSnapshot(dayKey, serialized);
      }, 1500);
    }
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error
          ? e.message
          : 'Storage limit reached. Download a JSON backup and clear old images.',
    };
  }
}

export function listBackups(): Record<string, string> {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
