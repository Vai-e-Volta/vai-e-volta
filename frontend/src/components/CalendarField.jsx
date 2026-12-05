import { useEffect, useId, useRef, useState } from 'react';
import { isoToBrDate, parseDateInput, todayIso } from '../utils/format';
import { inputClassName } from './FormField';
import { smallInputClassName } from './filters/filterStyles';

const MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function toYearMonth(isoDate) {
  const match = /^(\d{4})-(\d{2})/.exec(isoDate ?? '');
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1 };
}

function initialView({ value, defaultMonth, min, max, today }) {
  const normalizedValue = parseDateInput(value);
  if (normalizedValue) return toYearMonth(normalizedValue);
  if (defaultMonth && toYearMonth(defaultMonth)) return toYearMonth(defaultMonth);
  let target = today;
  if (min && target < min) target = min;
  if (max && target > max) target = max;
  return toYearMonth(target) ?? { year: 2026, month: 0 };
}

function formatIso(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isDateBooked(iso, bookedPeriods) {
  return bookedPeriods.some(
    (period) =>
      period.start_date && period.end_date && iso >= period.start_date && iso <= period.end_date,
  );
}

function CalendarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className="h-4 w-4 shrink-0 text-slate-400"
    >
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M3 8.5h14M6.5 3v3M13.5 3v3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Seletor visual de data por calendário em pt-BR (sem digitação manual).
 * Exibe dd/mm/aaaa no botão e emite AAAA-MM-DD ao selecionar um dia.
 */
export default function CalendarField({
  label,
  value,
  onChange,
  error,
  min,
  max,
  bookedPeriods = [],
  rangeStart,
  rangeEnd,
  defaultMonth,
  align = 'left',
  compact = false,
  open: controlledOpen,
  onOpenChange,
}) {
  const id = useId();
  const errorId = `${id}-erro`;
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const today = todayIso();
  const isoValue = parseDateInput(value) ?? '';

  const [view, setView] = useState(() =>
    initialView({ value: isoValue, defaultMonth, min, max, today }),
  );

  function setOpen(next) {
    if (next) {
      setView(initialView({ value: isoValue, defaultMonth, min, max, today }));
    }
    if (isControlled) onOpenChange?.(next);
    else setUncontrolledOpen(next);
  }

  useEffect(() => {
    if (!open) return undefined;
    function handlePointerDown(event) {
      if (!containerRef.current?.contains(event.target)) {
        if (isControlled) onOpenChange?.(false);
        else setUncontrolledOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (isControlled) onOpenChange?.(false);
        else setUncontrolledOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isControlled, onOpenChange]);

  const firstWeekday = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate();

  function shiftMonth(delta) {
    setView((current) => {
      const date = new Date(Date.UTC(current.year, current.month + delta, 1));
      return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
    });
  }

  function selectDay(iso) {
    onChange(iso);
    setOpen(false);
  }

  const display = isoToBrDate(isoValue);
  const baseTriggerClass = compact ? smallInputClassName : inputClassName;
  const popoverPosition = align === 'right' ? 'left-0 sm:left-auto sm:right-0' : 'left-0';

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <label
        htmlFor={id}
        className={compact ? 'text-xs text-slate-400' : 'text-sm font-medium text-slate-200'}
      >
        {label}
      </label>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onClick={() => setOpen(!open)}
        className={`${compact ? 'mt-1' : 'mt-1.5'} flex items-center justify-between gap-2 text-left ${baseTriggerClass}`}
      >
        <span className={display ? 'tabular-nums text-white' : 'text-slate-400'}>
          {display || 'Selecionar data'}
        </span>
        <CalendarIcon />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Calendário: ${label}`}
          className={`absolute ${popoverPosition} z-30 mt-2 w-72 rounded-xl border border-line bg-surface p-3.5 shadow-2xl shadow-black/50`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => shiftMonth(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-slate-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              ‹
            </button>
            <span className="text-sm font-semibold text-white">
              {MONTHS[view.month]} de {view.year}
            </span>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => shiftMonth(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-slate-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              ›
            </button>
          </div>

          <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-medium uppercase text-slate-400">
            {WEEKDAYS.map((weekday) => (
              <span key={weekday}>{weekday}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstWeekday }, (_, i) => (
              <span key={`empty-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const day = index + 1;
              const iso = formatIso(view.year, view.month, day);
              const booked = isDateBooked(iso, bookedPeriods);
              const outOfBounds = Boolean((min && iso < min) || (max && iso > max));
              const disabled = booked || outOfBounds;
              const selected = iso === isoValue;
              const edge = (rangeStart && iso === rangeStart) || (rangeEnd && iso === rangeEnd);
              const inRange =
                rangeStart &&
                rangeEnd &&
                rangeStart <= rangeEnd &&
                iso > rangeStart &&
                iso < rangeEnd;
              const isToday = iso === today;

              let dayStyle = 'text-slate-200 hover:bg-white/10 hover:text-white';
              if (selected || edge) {
                dayStyle = 'bg-accent font-semibold text-ink';
              } else if (booked) {
                dayStyle = 'cursor-not-allowed text-slate-600 line-through decoration-red-400/70';
              } else if (outOfBounds) {
                dayStyle = 'cursor-not-allowed text-slate-600 opacity-50';
              } else if (inRange) {
                dayStyle = 'bg-accent/20 font-medium text-accent hover:bg-accent/30';
              }

              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  aria-label={isoToBrDate(iso)}
                  aria-pressed={selected}
                  title={booked ? 'Período já reservado' : undefined}
                  onClick={() => selectDay(iso)}
                  className={`flex h-9 w-full items-center justify-center rounded-lg text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${dayStyle} ${
                    isToday && !selected && !edge ? 'ring-1 ring-flow/60' : ''
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {(isoValue || bookedPeriods.length > 0) && (
            <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-xs">
              {bookedPeriods.length > 0 ? (
                <span className="text-slate-400">Riscado = já reservado</span>
              ) : (
                <span />
              )}
              {isoValue && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="font-medium text-flow hover:text-flow-hover focus-visible:outline-none focus-visible:underline"
                >
                  Limpar
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <p id={errorId} className={`${compact ? 'mt-1 text-xs' : 'mt-1.5 text-sm'} text-red-300`}>
          {error}
        </p>
      )}
    </div>
  );
}
