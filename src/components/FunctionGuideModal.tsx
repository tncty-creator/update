import React, { useState, useMemo } from 'react';
import {
  BookmarkCheck,
  DoorOpen,
  CalendarDays,
  FileSpreadsheet,
  Wallet,
  Trophy,
  AlertTriangle,
  HelpCircle,
  Search,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { Modal, Button, BackButton, StatusLabel } from './ui';
import { fmtMoney } from '../lib/constants';
import type { HostelState } from '../types';

interface FunctionGuideModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  initialTopic?: string;
  role?: 'admin' | 'resident';
}

interface GuideTopic {
  id: string;
  title: string;
  category: 'Reservations & Rooms' | 'Checkout & Inspections' | 'Accounting & Finance' | 'Semesters & Rollover' | 'Community & Planner';
  icon: React.ReactNode;
  summary: string;
  whatItDoes: string;
  whyItWorksThisWay: string;
  stepByStep: string[];
  accountingTreatment?: string;
  keyPolicies?: string[];
}

export const FunctionGuideModal: React.FC<FunctionGuideModalProps> = ({
  open,
  onClose,
  state,
  initialTopic,
  role = 'resident',
}) => {
  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    initialTopic || 'room_reservation'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');

  const cur = state.cfg.cur;
  const resFee = state.cfg.reservationFeeAmount ?? 20000;
  const graceDays = state.cfg.reservationGraceDays ?? 20;

  const topics: GuideTopic[] = useMemo(
    () => [
      {
        id: 'room_reservation',
        title: 'Room Reservation Every Semester',
        category: 'Reservations & Rooms',
        icon: <BookmarkCheck className="w-5 h-5 text-[var(--ui-accent)]" />,
        summary: 'Secures your current room and bed for the upcoming semester with a non-refundable reservation fee.',
        whatItDoes:
          'At the end of every semester and during holiday breaks, continuing residents can reserve their existing room for the next term. Reserving locks your bed so it cannot be assigned to new applicants or other students.',
        whyItWorksThisWay:
          'Hostel rooms are in high demand every semester. Operating reservations on a per-semester basis gives continuing residents first priority while providing the hostel with commitment that beds will not sit vacant.',
        stepByStep: [
          'Go to the Room Reservation section on your dashboard or click "Reserve Room".',
          `Review your current room, target upcoming semester, and non-refundable fee (${fmtMoney(resFee, cur)}).`,
          'Select your payment method (Airtel Money, TNM Mpamba, Bank Transfer, or Cash) and enter your transaction reference.',
          'Submit the reservation proof. Administration verifies it and issues your official Room Reservation Receipt.',
          'Your status immediately updates to "Space Reserved" and your room is guaranteed for next semester.',
        ],
        accountingTreatment:
          'Accounted for strictly under Revenue Account 4300: Room Reservation Fees (Non-Refundable). Debited to Cash/Bank (Account 1000) and credited directly to hostel earned revenue. It is kept completely separate from your regular rental balance (Account 1100), ensuring your rental ledger is always balanced and clear.',
        keyPolicies: [
          `Non-refundable: The reservation fee of ${fmtMoney(resFee, cur)} is non-refundable and cannot be applied to reduce standard semester rent.`,
          `20-day holiday grace: After Holiday Mode is activated, residents have ${graceDays} days to reserve their room before it is released to new applicants.`,
          'Every semester: Room reservation is conducted every semester (Semester 1 → Semester 2, and Semester 2 → next year Semester 1).',
        ],
      },
      {
        id: 'room_checkout',
        title: 'Room Checkout & Inventory Inspection',
        category: 'Checkout & Inspections',
        icon: <DoorOpen className="w-5 h-5 text-[#8F7030] dark:text-[#F4C46B]" />,
        summary: 'Easy 3-step departure process comparing room fixtures, settling clearances, and returning keys.',
        whatItDoes:
          'Whenever you leave for the holiday or complete your studies, you submit a room checkout request. An administrator or staff member inspects the room against your initial check-in checklist to ensure everything is in order.',
        whyItWorksThisWay:
          'Protects residents from being unfairly charged for pre-existing room conditions. Having an arrival checklist and departure checkout creates a transparent, dispute-free audit trail.',
        stepByStep: [
          'Step 1: Declare your plans — Choose whether you are returning next semester (reserving space) or leaving permanently.',
          'Step 2: Inventory verification — Review your room checklist (mattress, desk, chair, window latches, curtains, keys). Note any maintenance needs.',
          'Step 3: Submit request & drop keys — Staff conducts the physical inspection on your chosen departure date.',
          'Step 4: Clearance Certificate — If your rental and damage accounts are balanced, you receive your signed clearance status.',
        ],
        accountingTreatment:
          'If room damage or lost property is verified by staff, a damage charge is posted to Account 1200 (Damage Receivables) and Account 4100 (Damage Recoveries). Rental accounts (1100) are never touched for damage, keeping your rent receipts clean.',
        keyPolicies: [
          'Fair wear and tear: Normal aging of furniture and paint is never charged to residents.',
          'Key return: Room keys must be handed over to management upon departure.',
          'Clearance status: Requires zero unpaid rental balances and zero unresolved damage charges.',
        ],
      },
      {
        id: 'accounting_system',
        title: 'Double-Entry Accounting & Ledger',
        category: 'Accounting & Finance',
        icon: <FileSpreadsheet className="w-5 h-5 text-[#3B5BDB] dark:text-[#8BA3F7]" />,
        summary: 'Rigorous GAAP-compliant double-entry ledger where total debits always equal total credits.',
        whatItDoes:
          'Every single transaction in the hostel—rent receipts, damage repairs, advance payments, operating expenses, and room reservation fees—posts an immutable balanced journal entry.',
        whyItWorksThisWay:
          'Eliminates lost payments, prevents accounting discrepancies, and provides full transparency for both hostel management and resident financial statements.',
        stepByStep: [
          'Every payment or charge creates a permanent journal entry with at least two balanced lines.',
          'Debits must equal Credits down to the last tambala (Dr = Cr).',
          'Trial Balance aggregates all account movements and verifies the reconciliation equation.',
          'Reconciliations can be signed off by the administrator to snapshot balanced control totals.',
        ],
        accountingTreatment:
          'Key Accounts: 1000 Cash & Bank (Asset), 1100 Rental Receivables (Asset), 1200 Damage Receivables (Asset), 2000 Advance Rentals (Liability), 2100 Security Deposits Held (Liability), 4000 Rental Income (Revenue), 4100 Damage Recoveries (Revenue), 4200 Short-Stay Income (Revenue), 4300 Room Reservation Fees (Revenue), 5000 Operating Expenses (Expense).',
        keyPolicies: [
          'Immutable ledger: Journal entries cannot be edited or deleted; erroneous postings must be corrected via formal reversal entries.',
          'Separation of funds: Damage fees, advance rent, and reservation fees are each isolated in their own accounts.',
        ],
      },
      {
        id: 'semester_rollover',
        title: 'Semester Rollover & Year Activation',
        category: 'Semesters & Rollover',
        icon: <CalendarDays className="w-5 h-5 text-[#226B4C] dark:text-[#7AD3A8]" />,
        summary: 'Seamless academic calendar transition with repeating student protection and automated room grace.',
        whatItDoes:
          'Allows the administrator to roll over from Semester 1 to Semester 2, or activate a new Academic Year. Updates resident study years, calendar milestones, and fiscal periods automatically.',
        whyItWorksThisWay:
          'Automates hostel operations so the administrator does not need to manually re-register dozens of residents. Protects repeating students by requiring their self-confirmation before advancing their cohort tag.',
        stepByStep: [
          'Semester 1 Rollover: Advances the active term to Semester 2 within the current academic year.',
          'Holiday Mode: Activates the 20-day room reservation grace period for continuing residents.',
          'Year-End Close: At the end of Semester 2, the fiscal year closes and prompts "Activate Academic Year".',
          'Repeating Student Protection: Students receive a prompt: "Are you advancing to Year X or repeating?" until they confirm, premature final-year tags are suppressed.',
        ],
        accountingTreatment:
          'Semester rollover archives the completed term into the hostel archive. Uncollected balances carry forward cleanly to the opening balance of the new semester without duplicating charges.',
        keyPolicies: [
          'Repeating student dignity: Respects student self-approval to prevent offensive or mistaken cohort graduation tags.',
          'Calendar synchronicity: Semester opening, closing, and holiday dates publish directly to the hostel calendar.',
        ],
      },
    ],
    [cur, resFee, graceDays]
  );

  const filteredTopics = useMemo(() => {
    return topics.filter((t) => {
      const matchesCategory =
        filterCategory === 'all' || t.category === filterCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.whatItDoes.toLowerCase().includes(q) ||
        t.whyItWorksThisWay.toLowerCase().includes(q) ||
        (t.accountingTreatment && t.accountingTreatment.toLowerCase().includes(q));
      return matchesCategory && matchesSearch;
    });
  }, [topics, filterCategory, searchQuery]);

  const activeTopic = useMemo(
    () => topics.find((t) => t.id === selectedTopicId) || topics[0],
    [topics, selectedTopicId]
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Hostel Operations & Function Guide"
      subtitle="Clear, step-by-step narrations of every function in the TENACITY Hostel management system."
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--ui-border)]">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[var(--ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search functions (e.g. reservation, checkout, 4300, rollover)..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-ink)] placeholder:text-[var(--ui-muted)] focus:outline-none focus:border-[var(--ui-accent)]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'Reservations & Rooms', 'Checkout & Inspections', 'Accounting & Finance', 'Semesters & Rollover'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                  filterCategory === cat
                    ? 'bg-[var(--ui-accent)] text-white'
                    : 'bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                }`}
              >
                {cat === 'all' ? 'All Functions' : cat.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start min-h-[460px]">
          <div className="md:col-span-5 space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {filteredTopics.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--ui-muted)]">
                No matching functions found for "{searchQuery}".
              </div>
            ) : (
              filteredTopics.map((topic) => {
                const isSelected = topic.id === activeTopic?.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setSelectedTopicId(topic.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                      isSelected
                        ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] shadow-sm'
                        : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                    }`}
                  >
                    <div className="p-2 rounded-lg bg-[var(--ui-surface)] border border-[var(--ui-border)] shrink-0 mt-0.5">
                      {topic.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center justify-between gap-1">
                        <span className="truncate">{topic.title}</span>
                        {isSelected && <ArrowRight className="w-3.5 h-3.5 text-[var(--ui-accent)] shrink-0" />}
                      </div>
                      <div className="text-[11px] text-[var(--ui-muted)] line-clamp-2 mt-0.5">
                        {topic.summary}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div key={activeTopic?.id} className="md:col-span-7 bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-4 sm:p-5 space-y-4 max-h-[500px] overflow-y-auto animate-view-in">
            {activeTopic ? (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-[var(--ui-border)]">
                  <div className="p-2.5 rounded-xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]">
                    {activeTopic.icon}
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                      {activeTopic.category}
                    </span>
                    <h3 className="text-base font-bold text-[var(--ui-heading)]">
                      {activeTopic.title}
                    </h3>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#226B4C] dark:text-[#7AD3A8]" />
                    What this function does
                  </div>
                  <p className="text-xs text-[var(--ui-ink)] leading-relaxed bg-[var(--ui-surface-subtle)] p-3 rounded-xl border border-[var(--ui-border)]">
                    {activeTopic.whatItDoes}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-[#8F7030] dark:text-[#F4C46B]" />
                    Why it works this way (Policy rationale)
                  </div>
                  <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                    {activeTopic.whyItWorksThisWay}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[var(--ui-accent)]" />
                    Step-by-step process
                  </div>
                  <div className="space-y-1.5">
                    {activeTopic.stepByStep.map((step, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-[var(--ui-ink)] bg-[var(--ui-surface)] p-2 rounded-lg border border-[var(--ui-border)]"
                      >
                        <span className="w-5 h-5 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span className="flex-1 leading-relaxed">{step}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {activeTopic.accountingTreatment && (
                  <div className="space-y-1.5 bg-[#EEF2FF] dark:bg-[#1E2540] border border-[#CCD7FE] dark:border-[#384877] p-3 rounded-xl">
                    <div className="text-xs font-bold text-[#3B5BDB] dark:text-[#8BA3F7] flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4" />
                      Accounting Ledger Treatment
                    </div>
                    <p className="text-xs text-[#2A3F9D] dark:text-[#BAC7FD] leading-relaxed">
                      {activeTopic.accountingTreatment}
                    </p>
                  </div>
                )}

                {activeTopic.keyPolicies && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[var(--ui-accent)]" />
                      Key hostel policies
                    </div>
                    <ul className="list-disc list-inside text-xs text-[var(--ui-muted)] space-y-1 pl-1">
                      {activeTopic.keyPolicies.map((pol, i) => (
                        <li key={i}>{pol}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--ui-border)] text-xs text-[var(--ui-muted)]">
          <div className="flex items-center gap-2">
            <BackButton onClick={onClose} label="Back" />
            <span className="hidden sm:inline">Need help? Contact hostel management or visit the reception office.</span>
          </div>
          <Button variant="primary" size="sm" onClick={onClose}>
            Got it, close guide
          </Button>
        </div>
      </div>
    </Modal>
  );
};
