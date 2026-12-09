import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixStatCard } from '../components/EpixPage';
import { epixBookings } from '../lib/api';
import { CalendarDays, Check, X, RotateCcw, Clock } from 'lucide-react';

type Booking = {
  id: string;
  date: string;
  time: string;
  location: string;
  status: string;
  notes: string | null;
  user_id: string;
  package_id: string | null;
  packages?: { name: string; price: number } | null;
  user_profiles?: { name: string; phone: string } | null;
  clientId?: string;
};

type AvailabilityStatus = 'available' | 'busy' | 'partial';

const STATUS_STYLES: Record<string, string> = {
  pending:  'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  booked:   'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  confirmed:'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  completed:'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  cancelled:'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

const AVAIL_STYLES: Record<AvailabilityStatus, string> = {
  available: 'bg-green-100 border-green-300 dark:bg-green-900/30 dark:border-green-700',
  busy:      'bg-red-100 border-red-300 dark:bg-red-900/30 dark:border-red-700',
  partial:   'bg-amber-100 border-amber-300 dark:bg-amber-900/30 dark:border-amber-700',
};

const AVAIL_TEXT: Record<AvailabilityStatus, string> = {
  available: 'text-green-700 dark:text-green-400',
  busy:      'text-red-700 dark:text-red-400',
  partial:   'text-amber-700 dark:text-amber-400',
};

const BookingsPage: React.FC = () => {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarOffset, setCalendarOffset] = useState(0);
  const [availability, setAvailability] = useState<Map<string, AvailabilityStatus>>(new Map());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [rescheduleBooking, setRescheduleBooking] = useState<Booking | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  const loadBookings = useCallback(async () => {
    try {
      const res = await epixBookings.list();
      setBookings(res.bookings || []);
    } catch { /* empty */ }
    setLoading(false);
  }, []);

  const loadAvailability = useCallback(async () => {
    try {
      const res = await epixBookings.availability();
      const map = new Map<string, AvailabilityStatus>();
      (res.availability || []).forEach((item: { date: string; status: AvailabilityStatus }) =>
        map.set(item.date, item.status)
      );
      setAvailability(map);
    } catch { /* empty */ }
  }, []);

  useEffect(() => { loadBookings(); }, [loadBookings]);
  useEffect(() => { if (showCalendar) loadAvailability(); }, [showCalendar, loadAvailability]);

  const updateStatus = async (id: string, status: string, clientId?: string) => {
    setActionLoading(id);
    try {
      await epixBookings.update(id, { status });
      await loadBookings();
      showToast(`Booking ${status}`);
    } catch { showToast('Failed to update'); }
    setActionLoading(null);
  };

  const handleReschedule = async () => {
    if (!rescheduleBooking || !rescheduleDate) return;
    setActionLoading(rescheduleBooking.id);
    try {
      await epixBookings.update(rescheduleBooking.id, {
        date: rescheduleDate,
        time: rescheduleTime || rescheduleBooking.time,
        status: 'confirmed',
      });
      setRescheduleBooking(null);
      await loadBookings();
      showToast('Booking rescheduled');
    } catch { showToast('Failed to reschedule'); }
    setActionLoading(null);
  };

  const setDayStatus = async (dateStr: string, status: AvailabilityStatus) => {
    try {
      await epixBookings.setAvailability({ date: dateStr, status });
      setAvailability(prev => { const next = new Map(prev); next.set(dateStr, status); return next; });
      setSelectedDate(null);
    } catch { /* empty */ }
  };

  const filtered = bookings.filter(b => filter === 'all' || b.status === filter);
  const counts = {
    all: bookings.length,
    pending: bookings.filter(b => b.status === 'pending' || b.status === 'booked').length,
    confirmed: bookings.filter(b => b.status === 'confirmed').length,
    completed: bookings.filter(b => b.status === 'completed').length,
    cancelled: bookings.filter(b => b.status === 'cancelled').length,
  };

  // Calendar math
  const now = new Date();
  const viewDate = new Date(now.getFullYear(), now.getMonth() + calendarOffset, 1);
  const daysInMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate();
  const firstDay = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1).getDay();
  const monthName = viewDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const calDays: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) calDays.push(null);
  for (let d = 1; d <= daysInMonth; d++) calDays.push(d);
  const formatDateStr = (d: number) =>
    `${viewDate.getFullYear()}-${String(viewDate.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  return (
    <EpixPage
      title="Bookings"
      subtitle={`${counts.pending} pending · ${counts.confirmed} confirmed`}
      actions={
        <button
          onClick={() => setShowCalendar(!showCalendar)}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            showCalendar
              ? 'bg-accent-dark text-white'
              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
          }`}
        >
          <CalendarDays className="w-4 h-4 inline mr-1" />
          Availability Calendar
        </button>
      }
    >
      {toast && (
        <div className="fixed top-6 right-6 z-50 px-5 py-3 rounded-lg text-sm font-medium bg-white dark:bg-neutral-800 border border-accent-dark/30 text-accent-dark shadow-lg">
          {toast}
        </div>
      )}

      {/* Availability Calendar */}
      {showCalendar && (
        <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => setCalendarOffset(p => p - 1)} className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">‹</button>
            <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">{monthName}</h3>
            <button onClick={() => setCalendarOffset(p => p + 1)} className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 mb-2">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
              <div key={i} className="text-center text-xs font-semibold text-neutral-400 dark:text-neutral-500 py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calDays.map((day, i) => {
              if (!day) return <div key={`e-${i}`} />;
              const dateStr = formatDateStr(day);
              const avail = availability.get(dateStr);
              const isSelected = selectedDate === dateStr;
              return (
                <button
                  key={dateStr}
                  onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                  className={`aspect-square rounded-lg text-sm font-medium transition-colors ${
                    isSelected
                      ? 'ring-2 ring-accent-dark'
                      : avail
                        ? AVAIL_STYLES[avail]
                        : 'bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                  } hover:opacity-80`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          {selectedDate && (
            <div className="mt-4 p-4 rounded-lg bg-neutral-50 dark:bg-neutral-800">
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-3">Set {selectedDate} as:</p>
              <div className="flex gap-2">
                {(['available', 'busy', 'partial'] as AvailabilityStatus[]).map(s => (
                  <button
                    key={s}
                    onClick={() => setDayStatus(selectedDate, s)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium border capitalize ${AVAIL_STYLES[s]} ${AVAIL_TEXT[s]}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-4 mt-4">
            {(['available', 'busy', 'partial'] as AvailabilityStatus[]).map(s => (
              <div key={s} className="flex items-center gap-1.5">
                <div className={`w-3 h-3 rounded border ${AVAIL_STYLES[s]}`} />
                <span className={`text-xs capitalize ${AVAIL_TEXT[s]}`}>{s}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter chips */}
      <div className="flex gap-2 flex-wrap">
        {(['all', 'pending', 'confirmed', 'completed', 'cancelled'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              filter === f
                ? 'bg-accent-dark text-white'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700'
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)} ({counts[f as keyof typeof counts] ?? bookings.length})
          </button>
        ))}
      </div>

      {/* Bookings list */}
      {loading ? (
        <div className="text-center py-16 text-neutral-400">Loading bookings...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-600 text-neutral-400">
          No bookings found.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(b => (
            <div
              key={b.id}
              className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-5 hover:border-accent-dark/30 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-lg bg-accent-dark/10 border border-accent-dark/20 flex items-center justify-center font-bold text-accent-dark flex-shrink-0">
                      {(b.user_profiles?.name || '?').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {b.user_profiles?.name || 'Unknown Client'}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {b.user_profiles?.phone || 'No phone'}
                      </p>
                    </div>
                    <span className={`ml-auto px-3 py-1 rounded-lg text-xs font-semibold ${STATUS_STYLES[b.status] || STATUS_STYLES.pending}`}>
                      {b.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                    {[
                      { label: 'Date', value: b.date },
                      { label: 'Time', value: b.time },
                      { label: 'Location', value: b.location || '—' },
                      { label: 'Package', value: b.packages?.name || '—' },
                    ].map(item => (
                      <div key={item.label}>
                        <p className="text-[10px] uppercase tracking-wider text-neutral-400 dark:text-neutral-500 mb-0.5">{item.label}</p>
                        <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{item.value}</p>
                      </div>
                    ))}
                  </div>

                  {b.packages?.price && (
                    <p className="text-sm font-bold text-accent-dark mb-1">KES {b.packages.price.toLocaleString()}</p>
                  )}
                  {b.notes && <p className="text-xs text-neutral-400 italic">{b.notes}</p>}
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-1.5 min-w-[110px]">
                  {(b.status === 'pending' || b.status === 'booked') && (
                    <button
                      onClick={() => updateStatus(b.id, 'confirmed', b.clientId)}
                      disabled={actionLoading === b.id}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/50 disabled:opacity-50"
                    >
                      <Check className="w-3 h-3 inline mr-1" />Confirm
                    </button>
                  )}
                  {b.status === 'confirmed' && (
                    <button
                      onClick={() => updateStatus(b.id, 'completed', b.clientId)}
                      disabled={actionLoading === b.id}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-50"
                    >
                      <Check className="w-3 h-3 inline mr-1" />Complete
                    </button>
                  )}
                  {(b.status === 'pending' || b.status === 'confirmed' || b.status === 'booked') && (
                    <>
                      <button
                        onClick={() => { setRescheduleBooking(b); setRescheduleDate(b.date); setRescheduleTime(b.time); }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700"
                      >
                        <RotateCcw className="w-3 h-3 inline mr-1" />Reschedule
                      </button>
                      <button
                        onClick={() => updateStatus(b.id, 'cancelled', b.clientId)}
                        disabled={actionLoading === b.id}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 disabled:opacity-50"
                      >
                        <X className="w-3 h-3 inline mr-1" />Cancel
                      </button>
                    </>
                  )}
                  {b.status === 'cancelled' && (
                    <button
                      onClick={() => updateStatus(b.id, 'pending', b.clientId)}
                      disabled={actionLoading === b.id}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3 inline mr-1" />Re-open
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reschedule modal */}
      {rescheduleBooking && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl p-6 max-w-md w-full">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-1">Reschedule Booking</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">
              {rescheduleBooking.user_profiles?.name}
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">New Date</label>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={e => setRescheduleDate(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1">New Time</label>
                <input
                  type="time"
                  value={rescheduleTime}
                  onChange={e => setRescheduleTime(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                />
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button
                onClick={() => setRescheduleBooking(null)}
                className="flex-1 py-2.5 rounded-lg text-sm font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800"
              >
                Cancel
              </button>
              <button
                onClick={handleReschedule}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-accent-dark text-white hover:opacity-90"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </EpixPage>
  );
};

export default BookingsPage;
