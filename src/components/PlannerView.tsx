import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Plus,
  Lock,
  CheckCircle2,
  Circle,
  Trash2,
  Edit3,
  Clock,
  Bell,
} from 'lucide-react';
import { addDays, addMonths, fmtMoney, today, uid } from '../lib/constants';
import { isBirthdayOnDate } from '../lib/notifications';
import { getTimeframedSchedule } from '../lib/paymentTimeframes';
import type {
  HostelState,
  PlannerItem,
  PlannerItemKind,
  PlannerRecurrence,
  Resident,
  SyncOutcome,
} from '../types';
import { BackButton, Button, EmptyState, Field, Modal, StatusLabel, inputCls } from './ui';

const KINDS: PlannerItemKind[] = [
  'To-Do',
  'Assignment',
  'Exam',
  'Study Schedule',
  'Personal Reminder',
  'Note',
];

const RECURRENCE_LABELS: Record<PlannerRecurrence, string> = {
  none: 'One-time',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

function nextRecurringDate(iso: string, rec: PlannerRecurrence): string {
  if (rec === 'daily') return addDays(iso, 1);
  if (rec === 'weekly') return addDays(iso, 7);
  if (rec === 'monthly') return addMonths(iso, 1);
  return iso;
}

interface PlannerViewProps {
  state: HostelState;
  resident: Resident;
  ownerUid: string;
  ownerEmail?: string;
  runSyncedMutation: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const PlannerView: React.FC<PlannerViewProps> = ({
  state,
  resident,
  ownerUid,
  ownerEmail,
  runSyncedMutation,
  notify,
}) => {
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day' | 'list'>('month');
  const [selectedMonth, setSelectedMonth] = useState(today().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today());
  const [kindFilter, setKindFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlannerItem | null>(null);
  const [kind, setKind] = useState<PlannerItemKind>('To-Do');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [date, setDate] = useState(today());
  const [time, setTime] = useState('');
  const [recurring, setRecurring] = useState<PlannerRecurrence>('none');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  // Strictly scope to this resident's private items
  const myItems = useMemo(() => {
    return (state.plannerItems || []).filter(
      (item) =>
        item.sid === resident.id ||
        (ownerUid && item.ownerUid === ownerUid)
    );
  }, [state.plannerItems, resident.id, ownerUid]);

  // Read-only official hostel events + rent deadlines
  const officialEvents = useMemo(() => {
    return (state.hostelEvents || []).filter(
      (ev) => !ev.academicYear || !resident.academicYear || ev.academicYear === resident.academicYear
    );
  }, [state.hostelEvents, resident.academicYear]);

  const rentSchedule = useMemo(() => {
    return getTimeframedSchedule(state, resident);
  }, [state, resident]);

  const openCreate = (presetDate?: string) => {
    setEditing(null);
    setKind('To-Do');
    setTitle('');
    setDetails('');
    setDate(presetDate || selectedDate || today());
    setTime('');
    setRecurring('none');
    setReminderEnabled(true);
    setModalOpen(true);
  };

  const openEdit = (item: PlannerItem) => {
    setEditing(item);
    setKind(item.kind);
    setTitle(item.title);
    setDetails(item.details || '');
    setDate(item.date);
    setTime(item.time || '');
    setRecurring(item.recurring || 'none');
    setReminderEnabled(item.reminderEnabled);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) {
      notify('Please provide a title and date.', 'error');
      return;
    }
    setSaving(true);
    const nowIso = new Date().toISOString();
    const effectiveUid = ownerUid || resident.ownerUid || resident.id;
    const item: PlannerItem = {
      id: editing?.id || `plan_${uid()}`,
      ownerUid: effectiveUid,
      ...(ownerEmail || resident.email
        ? { ownerEmail: (ownerEmail || resident.email || '').toLowerCase() }
        : {}),
      sid: resident.id,
      kind,
      title: title.trim(),
      ...(details.trim() ? { details: details.trim() } : {}),
      date,
      ...(time ? { time } : {}),
      recurring,
      completed: editing?.completed ?? false,
      reminderEnabled,
      createdAt: editing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const res = await runSyncedMutation((draft) => {
      draft.plannerItems = draft.plannerItems || [];
      if (editing) {
        const idx = draft.plannerItems.findIndex((x) => x.id === editing.id);
        if (idx >= 0) draft.plannerItems[idx] = item;
      } else {
        draft.plannerItems.push(item);
      }
    });
    setSaving(false);

    if (res.localOk) {
      notify(editing ? 'Planner item updated.' : 'Private planner item saved.', 'success');
      setModalOpen(false);
    }
  };

  const toggleComplete = async (item: PlannerItem) => {
    const nowIso = new Date().toISOString();
    await runSyncedMutation((draft) => {
      const list = draft.plannerItems || [];
      const target = list.find((x) => x.id === item.id);
      if (!target) return;
      if (!target.completed && target.recurring !== 'none') {
        target.date = nextRecurringDate(target.date, target.recurring);
        target.updatedAt = nowIso;
      } else {
        target.completed = !target.completed;
        target.updatedAt = nowIso;
      }
    });
    notify(
      item.recurring !== 'none' && !item.completed
        ? `Scheduled next ${item.recurring} occurrence.`
        : item.completed
          ? 'Marked incomplete.'
          : 'Task completed.',
      'success'
    );
  };

  const deleteItem = async (item: PlannerItem) => {
    await runSyncedMutation((draft) => {
      draft.plannerItems = (draft.plannerItems || []).filter((x) => x.id !== item.id);
    });
    notify(`Removed "${item.title}".`, 'info');
  };

  const monthCells = useMemo(() => {
    const [yrStr, moStr] = selectedMonth.split('-');
    const yr = Number(yrStr) || new Date().getFullYear();
    const mo = (Number(moStr) || 1) - 1;
    const first = new Date(yr, mo, 1);
    const daysInMonth = new Date(yr, mo + 1, 0).getDate();
    const leadBlanks = first.getDay();
    const cells: Array<{ day?: number; iso?: string }> = [];
    for (let i = 0; i < leadBlanks; i++) cells.push({});
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: `${yr}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      });
    }
    return cells;
  }, [selectedMonth]);

  const weekDates = useMemo(() => {
    const anchor = selectedDate || today();
    return Array.from({ length: 7 }, (_, i) => addDays(anchor, i));
  }, [selectedDate]);

  const dayEntries = (iso: string) => {
    const personal = myItems.filter((i) => i.date === iso);
    const events = officialEvents.filter(
      (e) => e.date === iso || (e.endDate && iso >= e.date && iso <= e.endDate)
    );
    const rents = rentSchedule.filter((r) => r.date === iso);
    const isBirthday = isBirthdayOnDate(resident.dob, iso);
    return { personal, events, rents, isBirthday };
  };

  const filteredList = useMemo(() => {
    return [...myItems]
      .filter((i) => (kindFilter === 'ALL' ? true : i.kind === kindFilter))
      .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));
  }, [myItems, kindFilter]);

  const selectedDayData = dayEntries(selectedDate);

  return (
    <div className="space-y-4 animate-view-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calendar size={18} className="text-emerald-700" /> My Planner
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage study schedules, assignments, exam dates, notes, and personal reminders alongside hostel & rent deadlines.
          </p>
        </div>
        <Button variant="primary" onClick={() => openCreate()}>
          <Plus size={15} /> Add Note / Task / Reminder
        </Button>
      </div>

      {/* Explicit Privacy Notice */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-100">
        <Lock size={15} className="shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-300" />
        <div>
          <span className="font-semibold">Strictly private to your account:</span> Your personal
          notes, study timetables, to-dos, and reminders cannot be read or accessed by hostel administrators.
        </div>
      </div>

      {/* View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['month', 'week', 'day', 'list'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border capitalize transition-colors ${
                viewMode === m
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {m === 'list' ? 'Tasks & Notes' : `${m} View`}
            </button>
          ))}
        </div>
        {viewMode === 'month' ? (
          <input
            type="month"
            className={`${inputCls} w-auto text-xs py-1.5`}
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
          />
        ) : viewMode !== 'list' ? (
          <input
            type="date"
            className={`${inputCls} w-auto text-xs py-1.5`}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />
        ) : null}
      </div>

      {viewMode !== 'month' && (
        <div className="flex items-center justify-between gap-3 animate-slide-left">
          <BackButton onClick={() => setViewMode('month')} label="Back to Month View" />
          <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
            {viewMode === 'list' ? 'Tasks & Notes' : `${viewMode} view`}
          </span>
        </div>
      )}

      {viewMode === 'month' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 pb-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell, idx) => {
                if (!cell.iso)
                  return (
                    <div
                      key={`empty_${idx}`}
                      className="min-h-[66px] rounded-xl bg-slate-50/40 dark:bg-slate-900/20"
                    />
                  );
                const d = dayEntries(cell.iso);
                const isSelected = cell.iso === selectedDate;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso!)}
                    className={`min-h-[66px] rounded-xl border p-1.5 text-left transition-colors ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500'
                        : cell.iso === today()
                          ? 'border-teal-400 bg-teal-50/40 dark:bg-teal-950/20'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {cell.day}
                    </div>
                    <div className="space-y-0.5 mt-1">
                      {d.isBirthday && (
                        <div className="truncate rounded bg-[#C6A15B] text-[#0D2F2D] px-1 py-0.5 text-[9px] font-bold">
                          🎂 My Birthday
                        </div>
                      )}
                      {d.rents.map((r, i) => (
                        <div
                          key={`r_${i}`}
                          className="truncate rounded bg-rose-600 text-white px-1 py-0.5 text-[9px] font-semibold"
                        >
                          Rent: {r.label}
                        </div>
                      ))}
                      {d.events.slice(0, 1).map((ev) => (
                        <div
                          key={ev.id}
                          className="truncate rounded bg-teal-600 text-white px-1 py-0.5 text-[9px]"
                        >
                          {ev.title}
                        </div>
                      ))}
                      {d.personal.slice(0, 2).map((p) => (
                        <div
                          key={p.id}
                          className={`truncate rounded px-1 py-0.5 text-[9px] ${
                            p.completed
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-500 line-through'
                              : 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100'
                          }`}
                        >
                          {p.title}
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Agenda */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Agenda · {selectedDate}
              </h3>
              <Button variant="secondary" size="sm" onClick={() => openCreate(selectedDate)}>
                <Plus size={13} /> Add
              </Button>
            </div>
            {selectedDayData.isBirthday && (
              <div className="rounded-xl border border-[#C6A15B]/70 bg-gradient-to-r from-[#FCF7EC] to-[#EFF7F5] dark:from-[#2C2412] dark:to-[#112F2C] p-3 text-xs">
                <p className="font-bold text-[#8A641E] dark:text-[#F5D06B]">
                  🎉 Happy Birthday, {resident.preferredName || resident.name.split(' ')[0]}!
                </p>
                <p className="text-slate-700 dark:text-slate-200 mt-0.5">
                  Wishing you a wonderful birthday from {state.cfg.name || 'TENACITY Hostel'}!
                </p>
              </div>
            )}
            {selectedDayData.rents.map((r, i) => (
              <div
                key={i}
                className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 p-2.5 text-xs"
              >
                <p className="font-semibold text-rose-800 dark:text-rose-200">
                  Rent Deadline: {r.label}
                </p>
                <p className="text-rose-700 dark:text-rose-300">
                  Scheduled: {fmtMoney(r.amount, state.cfg.cur)} ({r.period})
                </p>
              </div>
            ))}
            {selectedDayData.events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 p-2.5 text-xs"
              >
                <StatusLabel tone="teal">{ev.category}</StatusLabel>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mt-1">{ev.title}</p>
                {ev.description && <p className="text-slate-600 dark:text-slate-300 mt-0.5">{ev.description}</p>}
              </div>
            ))}
            {selectedDayData.personal.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 text-xs space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleComplete(item)}
                    className="flex items-start gap-2 text-left flex-1"
                  >
                    {item.completed ? (
                      <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle size={15} className="text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p
                        className={`font-semibold ${
                          item.completed
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.kind}
                        {item.time ? ` · ${item.time}` : ''}
                        {item.recurring !== 'none' ? ` · ${RECURRENCE_LABELS[item.recurring]}` : ''}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => openEdit(item)} className="text-slate-500 hover:text-slate-800">
                      <Edit3 size={13} />
                    </button>
                    <button type="button" onClick={() => deleteItem(item)} className="text-rose-500 hover:text-rose-700">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                {item.details && <p className="text-slate-600 dark:text-slate-300 pl-6">{item.details}</p>}
              </div>
            ))}
            {!selectedDayData.isBirthday &&
              selectedDayData.rents.length === 0 &&
              selectedDayData.events.length === 0 &&
              selectedDayData.personal.length === 0 && (
                <p className="text-xs text-slate-400 py-4 text-center">
                  Nothing scheduled for {selectedDate}.
                </p>
              )}
          </div>
        </div>
      )}

      {viewMode === 'week' && (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDates.map((dIso) => {
            const d = dayEntries(dIso);
            return (
              <div
                key={dIso}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{dIso}</span>
                  <button
                    type="button"
                    onClick={() => openCreate(dIso)}
                    className="text-emerald-700 hover:underline text-[11px]"
                  >
                    + Add
                  </button>
                </div>
                {d.rents.map((r, i) => (
                  <div key={i} className="rounded-lg bg-rose-50 dark:bg-rose-950/40 p-1.5 text-[11px] text-rose-700 dark:text-rose-200">
                    Rent: {r.label}
                  </div>
                ))}
                {d.events.map((ev) => (
                  <div key={ev.id} className="rounded-lg bg-teal-50 dark:bg-teal-950/40 p-1.5 text-[11px] text-teal-800 dark:text-teal-200">
                    {ev.title}
                  </div>
                ))}
                {d.personal.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-[11px]"
                  >
                    <p className={p.completed ? 'line-through text-slate-400 font-medium' : 'font-medium'}>
                      {p.title}
                    </p>
                    <span className="text-[10px] text-slate-400">{p.kind}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'day' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily Schedule — {selectedDate}
            </h3>
            <Button variant="secondary" size="sm" onClick={() => openCreate(selectedDate)}>
              <Plus size={14} /> Add for {selectedDate}
            </Button>
          </div>
          {selectedDayData.isBirthday && (
            <div className="rounded-xl border border-[#C6A15B]/70 bg-gradient-to-r from-[#FCF7EC] to-[#EFF7F5] dark:from-[#2C2412] dark:to-[#112F2C] p-3 text-xs">
              <strong>🎂 Happy Birthday!</strong> Best wishes from {state.cfg.name || 'TENACITY Hostel'} on your special day!
            </div>
          )}
          {selectedDayData.rents.map((r, i) => (
            <div key={i} className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs">
              <strong>Rent Deadline:</strong> {r.label} — {fmtMoney(r.amount, state.cfg.cur)} ({r.period})
            </div>
          ))}
          {selectedDayData.events.map((ev) => (
            <div key={ev.id} className="rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 p-3 text-xs">
              <StatusLabel tone="teal">{ev.category}</StatusLabel>{' '}
              <strong className="ml-1">{ev.title}</strong>
              {ev.startTime ? ` · ${ev.startTime}` : ''}
              {ev.location ? ` · ${ev.location}` : ''}
              {ev.description && <p className="text-slate-600 dark:text-slate-300 mt-1">{ev.description}</p>}
            </div>
          ))}
          {!selectedDayData.isBirthday && selectedDayData.personal.length === 0 && selectedDayData.events.length === 0 && selectedDayData.rents.length === 0 ? (
            <EmptyState
              title={`No items for ${selectedDate}`}
              description="Add study blocks, assignments, exams, or personal reminders."
            />
          ) : (
            selectedDayData.personal.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-3"
              >
                <div className="flex items-start gap-2.5">
                  <button type="button" onClick={() => toggleComplete(item)} className="mt-0.5">
                    {item.completed ? (
                      <CheckCircle2 size={16} className="text-emerald-600" />
                    ) : (
                      <Circle size={16} className="text-slate-400" />
                    )}
                  </button>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusLabel tone="amber">{item.kind}</StatusLabel>
                      {item.time && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                          <Clock size={12} /> {item.time}
                        </span>
                      )}
                      {item.reminderEnabled && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                          <Bell size={12} /> Reminder on
                        </span>
                      )}
                    </div>
                    <p className={`text-sm font-semibold mt-1 ${item.completed ? 'line-through text-slate-400' : ''}`}>
                      {item.title}
                    </p>
                    {item.details && <p className="text-xs text-slate-500 mt-0.5">{item.details}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
                    <Edit3 size={14} />
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => deleteItem(item)}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {viewMode === 'list' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              All Private Tasks, Notes & Reminders ({filteredList.length})
            </h3>
            <select
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
            >
              <option value="ALL">All types</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
          {filteredList.length === 0 ? (
            <EmptyState
              title="Your personal planner is empty"
              description="Add assignment deadlines, exams, study timetables, or private notes."
            />
          ) : (
            <div className="space-y-2">
              {filteredList.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-3"
                >
                  <div className="flex items-start gap-2.5">
                    <button type="button" onClick={() => toggleComplete(item)} className="mt-0.5">
                      {item.completed ? (
                        <CheckCircle2 size={16} className="text-emerald-600" />
                      ) : (
                        <Circle size={16} className="text-slate-400" />
                      )}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusLabel tone="neutral">{item.kind}</StatusLabel>
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {item.date}{item.time ? ` · ${item.time}` : ''}
                        </span>
                        {item.recurring !== 'none' && (
                          <StatusLabel tone="teal">{RECURRENCE_LABELS[item.recurring]}</StatusLabel>
                        )}
                      </div>
                      <p className={`text-sm font-semibold mt-0.5 ${item.completed ? 'line-through text-slate-400' : ''}`}>
                        {item.title}
                      </p>
                      {item.details && <p className="text-xs text-slate-500 mt-0.5">{item.details}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
                      <Edit3 size={14} /> Edit
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => deleteItem(item)}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Private Planner Item' : 'New Private Planner Item'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type *">
              <select
                className={inputCls}
                value={kind}
                onChange={(e) => setKind(e.target.value as PlannerItemKind)}
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Recurrence">
              <select
                className={inputCls}
                value={recurring}
                onChange={(e) => setRecurring(e.target.value as PlannerRecurrence)}
              >
                {Object.entries(RECURRENCE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Title *">
            <input
              className={inputCls}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. CSC 301 Assignment / Study session / Private note"
              required
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date *">
              <input
                type="date"
                className={inputCls}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </Field>
            <Field label="Time (optional)">
              <input
                type="time"
                className={inputCls}
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Private Notes / Details">
            <textarea
              className={inputCls}
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Only visible to your account"
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
            />
            Send in-app reminder notification when due
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Save Private Item'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
