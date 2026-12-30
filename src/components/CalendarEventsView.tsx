import React, { useMemo, useState } from 'react';
import { CalendarDays, Plus, Edit3, Trash2, MapPin, Clock, Cake } from 'lucide-react';
import { addDays, today, uid } from '../lib/constants';
import { isBirthdayOnDate } from '../lib/notifications';
import type { HostelEvent, HostelEventCategory, HostelState } from '../types';
import { Button, EmptyState, Field, Modal, StatusLabel, inputCls } from './ui';

const EVENT_CATEGORIES: HostelEventCategory[] = [
  'Semester Opening',
  'Semester Closing',
  'Hostel Meeting',
  'Cleaning Schedule',
  'Maintenance',
  'Celebration',
  'Announcement',
  'Academic Calendar',
  'Examination Date',
  'Other',
];

const catTone = (
  c: HostelEventCategory
): 'amber' | 'green' | 'neutral' | 'red' | 'teal' => {
  if (c === 'Examination Date' || c === 'Maintenance') return 'red';
  if (c === 'Semester Opening' || c === 'Semester Closing' || c === 'Academic Calendar')
    return 'teal';
  if (c === 'Celebration') return 'green';
  if (c === 'Hostel Meeting' || c === 'Cleaning Schedule') return 'amber';
  return 'neutral';
};

interface CalendarEventsViewProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const CalendarEventsView: React.FC<CalendarEventsViewProps> = ({
  state,
  updateState,
  notify,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(today().slice(0, 7));
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HostelEvent | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<HostelEventCategory>('Announcement');
  const [date, setDate] = useState(today());
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [academicYear, setAcademicYear] = useState<string>('');

  const events = state.hostelEvents || [];
  const campaignEnd = addDays(state.cfg.start, Math.max(1, (state.cfg.semesterWelcomeDays || 14) - 1));

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setCategory('Announcement');
    setDate(today());
    setEndDate('');
    setStartTime('');
    setEndTime('');
    setLocation('TENACITY Hostel');
    setDescription('');
    setAcademicYear('');
    setModalOpen(true);
  };

  const openEdit = (ev: HostelEvent) => {
    setEditing(ev);
    setTitle(ev.title);
    setCategory(ev.category);
    setDate(ev.date);
    setEndDate(ev.endDate || '');
    setStartTime(ev.startTime || '');
    setEndTime(ev.endTime || '');
    setLocation(ev.location || '');
    setDescription(ev.description || '');
    setAcademicYear(ev.academicYear ? String(ev.academicYear) : '');
    setModalOpen(true);
  };

  const saveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) {
      notify('Please provide an event title and date.', 'error');
      return;
    }
    const nowIso = new Date().toISOString();
    const yr = Number(academicYear);
    const payload: HostelEvent = {
      id: editing?.id || `ev_${uid()}`,
      title: title.trim(),
      category,
      date,
      ...(endDate && endDate >= date ? { endDate } : {}),
      ...(startTime ? { startTime } : {}),
      ...(endTime ? { endTime } : {}),
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(yr >= 1 && yr <= 5 ? { academicYear: yr as 1 | 2 | 3 | 4 | 5 } : {}),
      createdBy: 'Administrator',
      updatedAt: nowIso,
    };

    const ok = updateState((draft) => {
      draft.hostelEvents = draft.hostelEvents || [];
      if (editing) {
        const idx = draft.hostelEvents.findIndex((x) => x.id === editing.id);
        if (idx >= 0) draft.hostelEvents[idx] = payload;
      } else {
        draft.hostelEvents.push(payload);
      }
      draft.log.push({
        t: nowIso,
        m: `${editing ? 'Updated' : 'Published'} official event: ${payload.title} (${payload.date})`,
        actor: 'Administrator',
        cat: 'System',
      });
    });

    if (ok) {
      notify(editing ? 'Official event updated.' : 'Official event published to resident planners.', 'success');
      setModalOpen(false);
    }
  };

  const deleteEvent = (ev: HostelEvent) => {
    updateState((draft) => {
      draft.hostelEvents = (draft.hostelEvents || []).filter((x) => x.id !== ev.id);
    });
    notify(`Deleted "${ev.title}".`, 'info');
  };

  const filteredEvents = useMemo(() => {
    return [...events]
      .filter((e) => (catFilter === 'ALL' ? true : e.category === catFilter))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [events, catFilter]);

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

  const activeResidentsWithDob = useMemo(
    () => (state.students || []).filter((s) => !s.former && Boolean(s.dob)),
    [state.students]
  );

  const monthBirthdays = useMemo(() => {
    const [yrStr, moStr] = selectedMonth.split('-');
    return activeResidentsWithDob
      .map((s) => {
        const parts = (s.dob || '').split('-');
        const m = parts.length >= 3 ? parts[1] : parts[0];
        const d = parts.length >= 3 ? parts[2] : parts[1];
        if (m !== moStr || !d) return null;
        return {
          resident: s,
          iso: `${yrStr}-${m}-${d.padStart(2, '0')}`,
          dayNum: Number(d) || 1,
        };
      })
      .filter((x): x is { resident: (typeof activeResidentsWithDob)[number]; iso: string; dayNum: number } => Boolean(x))
      .sort((a, b) => a.dayNum - b.dayNum);
  }, [activeResidentsWithDob, selectedMonth]);

  const todaysBirthdays = useMemo(
    () => activeResidentsWithDob.filter((s) => isBirthdayOnDate(s.dob, today())),
    [activeResidentsWithDob]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CalendarDays size={18} className="text-emerald-700" /> Official Hostel & Academic Calendar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Publish hostel meetings, cleaning schedules, announcements, and verified university calendar or exam dates. No dates are auto-invented.
          </p>
        </div>
        <Button variant="primary" onClick={openCreate}>
          <Plus size={15} /> Publish Event / Announcement
        </Button>
      </div>

      {/* Automatic Hostel Semester Milestones */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            {state.cfg.sem} Opening
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {state.cfg.start}
          </p>
        </div>
        <div className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
            14-Day Welcome Campaign
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {state.cfg.start} to {campaignEnd}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {state.cfg.sem} Closing
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            {state.cfg.end}
          </p>
        </div>
      </div>

      {/* Month Calendar Grid */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Monthly View</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            />
            <select
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="ALL">All categories</option>
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 pb-1">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {monthCells.map((cell, idx) => {
            if (!cell.iso) return <div key={`empty_${idx}`} className="min-h-[64px] rounded-xl bg-slate-50/40 dark:bg-slate-900/20" />;
            const dayEvents = filteredEvents.filter(
              (ev) => ev.date === cell.iso || (ev.endDate && cell.iso! >= ev.date && cell.iso! <= ev.endDate)
            );
            const dayBirthdays = activeResidentsWithDob.filter((s) =>
              isBirthdayOnDate(s.dob, cell.iso!)
            );
            const isToday = cell.iso === today();
            return (
              <div
                key={cell.iso}
                className={`min-h-[72px] rounded-xl border p-1.5 text-left ${
                  isToday
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900/40'
                }`}
              >
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {cell.day}
                </div>
                <div className="space-y-0.5 mt-1">
                  {cell.iso === state.cfg.start && (
                    <div className="truncate rounded bg-emerald-600 text-white px-1 py-0.5 text-[9px] font-semibold">
                      Sem Start
                    </div>
                  )}
                  {cell.iso === state.cfg.end && (
                    <div className="truncate rounded bg-slate-700 text-white px-1 py-0.5 text-[9px] font-semibold">
                      Sem End
                    </div>
                  )}
                  {dayBirthdays.slice(0, 2).map((bRes) => (
                    <div
                      key={`bday_${bRes.id}`}
                      className="truncate rounded bg-[#C6A15B] text-[#0D2F2D] px-1 py-0.5 text-[9px] font-semibold"
                      title={`Birthday: ${bRes.name} (automatic Happy Birthday wish sent)`}
                    >
                      🎂 {bRes.preferredName || bRes.name.split(' ')[0]}
                    </div>
                  ))}
                  {dayBirthdays.length > 2 && (
                    <div className="text-[9px] text-[#9A762B] dark:text-[#F5D06B]">
                      +{dayBirthdays.length - 2} birthday(s)
                    </div>
                  )}
                  {dayEvents.slice(0, 2).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => openEdit(ev)}
                      className="block w-full truncate rounded bg-teal-600/90 text-white px-1 py-0.5 text-[9px] text-left hover:bg-teal-700"
                      title={ev.title}
                    >
                      {ev.title}
                    </button>
                  ))}
                  {dayEvents.length > 2 && (
                    <div className="text-[9px] text-slate-400">+{dayEvents.length - 2} more</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Resident Birthdays This Month & Automatic Greeting Status */}
      <div className="rounded-2xl border border-[#E6D5AE] dark:border-[#6E5322] bg-gradient-to-r from-[#FCF7EC] to-[#EFF7F5] dark:from-[#261E0F] dark:to-[#102927] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cake size={17} className="text-[#9A762B] dark:text-[#F5D06B]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Resident Birthdays in {selectedMonth} ({monthBirthdays.length})
            </h3>
          </div>
          <span className="text-[11px] font-medium text-[#226B4C] dark:text-[#7AD3A8]">
            Automatic Happy Birthday wish sent to portal on birthday
          </span>
        </div>

        {todaysBirthdays.length > 0 && (
          <div className="rounded-xl border border-[#C6A15B]/60 bg-white/80 dark:bg-slate-900/50 px-3 py-2 text-xs text-slate-800 dark:text-slate-100">
            <span className="font-bold text-[#8A641E] dark:text-[#F5D06B]">Celebrating today: </span>
            {todaysBirthdays.map((r) => r.name).join(', ')} — automated birthday greeting active in their notification center.
          </div>
        )}

        {monthBirthdays.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300">
            No resident birthdays recorded for {selectedMonth}. Add a resident&apos;s Date of Birth when creating or editing their profile to schedule automatic birthday greetings.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {monthBirthdays.map(({ resident: bRes, iso }) => {
              const roomName = state.rooms.find((rm) => rm.id === bRes.room)?.name || bRes.room;
              return (
                <div
                  key={bRes.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#C6A15B]/45 bg-white/90 dark:bg-slate-900/70 px-3 py-1.5 text-xs"
                >
                  <span>🎂</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{bRes.name}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {iso}{roomName ? ` · ${roomName}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Upcoming List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Published Events & Official Dates ({filteredEvents.length})
        </h3>
        {filteredEvents.length === 0 ? (
          <EmptyState
            title="No official events published yet"
            description="Click Publish Event / Announcement to share hostel meetings, cleaning days, or university exam/academic dates."
          />
        ) : (
          <div className="space-y-2">
            {filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusLabel tone={catTone(ev.category)}>{ev.category}</StatusLabel>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {ev.date}{ev.endDate ? ` – ${ev.endDate}` : ''}
                    </span>
                    {ev.startTime && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock size={11} /> {ev.startTime}{ev.endTime ? `–${ev.endTime}` : ''}
                      </span>
                    )}
                    {ev.location && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin size={11} /> {ev.location}
                      </span>
                    )}
                    {ev.academicYear && <StatusLabel tone="neutral">Year {ev.academicYear}</StatusLabel>}
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ev.title}</p>
                  {ev.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">{ev.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(ev)}>
                    <Edit3 size={14} /> Edit
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => deleteEvent(ev)}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Official Event' : 'Publish Official Event or Academic Date'}
      >
        <form onSubmit={saveEvent} className="space-y-3">
          <Field label="Event or announcement title *">
            <input
              className={inputCls}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Semester Opening General Meeting / UNIMA Exams"
              required
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category *">
              <select
                className={inputCls}
                value={category}
                onChange={(e) => setCategory(e.target.value as HostelEventCategory)}
              >
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target academic year (optional)">
              <select
                className={inputCls}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
              >
                <option value="">All residents</option>
                <option value="1">Year 1 (FRESHMAN)</option>
                <option value="2">Year 2 (CONTIE)</option>
                <option value="3">Year 3 (ASSOCIATE)</option>
                <option value="4">Year 4 (AMBUYE FINALE)</option>
                <option value="5">Year 5 ({state.cfg.honoursNickname || 'GALANTA'})</option>
              </select>
            </Field>
          </div>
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
            <Field label="End date (optional multi-day)">
              <input
                type="date"
                className={inputCls}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Start time">
              <input
                type="time"
                className={inputCls}
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </Field>
            <Field label="End time">
              <input
                type="time"
                className={inputCls}
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </Field>
            <Field label="Location">
              <input
                className={inputCls}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Details / Instructions">
            <textarea
              className={inputCls}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Official information visible in residents' planners and calendars"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {editing ? 'Save Changes' : 'Publish Event'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
