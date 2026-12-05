import { useState } from 'react';
import { addDaysIso, formatCurrency, parseDateInput } from '../utils/format';
import { proposalSummary } from '../utils/rentalPeriod';
import CalendarField from './CalendarField';

function computeEndMax(startIso, maxDate, maxDays, bookedPeriods) {
  let limit = maxDate ?? '';
  if (startIso && maxDays >= 1) {
    const byDays = addDaysIso(startIso, maxDays - 1);
    if (byDays && (!limit || byDays < limit)) limit = byDays;
  }
  if (startIso && bookedPeriods.length > 0) {
    const nextBooked = bookedPeriods
      .map((p) => p.start_date)
      .filter((date) => date && date > startIso)
      .sort()[0];
    if (nextBooked) {
      const beforeBooked = addDaysIso(nextBooked, -1);
      if (beforeBooked && (!limit || beforeBooked < limit)) limit = beforeBooked;
    }
  }
  return limit || undefined;
}

/**
 * Escolha do período (F-32) por calendários de início e fim, com o resumo "N dia(s) · R$ X"
 * (F-33). O resumo é só um auxílio visual; o valor vale como estimativa (RN-43).
 */
export default function DateRangePicker({
  value,
  errors = {},
  dailyPrice,
  onChange,
  minDate,
  maxDate,
  maxDays,
  bookedPeriods = [],
}) {
  const [activeField, setActiveField] = useState(null);
  const startIso = parseDateInput(value.start) ?? '';
  const endIso = parseDateInput(value.end) ?? '';
  const summary = proposalSummary(value, dailyPrice);
  const endMax = computeEndMax(startIso, maxDate, maxDays, bookedPeriods);

  function handleStartChange(start) {
    const nextEnd = start && endIso && endIso < start ? '' : value.end;
    onChange({ ...value, start, end: nextEnd });
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row">
        <CalendarField
          label="Início"
          value={value.start}
          error={errors.start_date}
          min={minDate}
          max={maxDate}
          bookedPeriods={bookedPeriods}
          rangeStart={startIso}
          rangeEnd={endIso}
          open={activeField === 'start'}
          onOpenChange={(open) => setActiveField(open ? 'start' : null)}
          onChange={handleStartChange}
        />
        <CalendarField
          label="Fim"
          value={value.end}
          error={errors.end_date}
          min={startIso || minDate}
          max={endMax}
          defaultMonth={startIso || minDate}
          bookedPeriods={bookedPeriods}
          rangeStart={startIso}
          rangeEnd={endIso}
          align="right"
          open={activeField === 'end'}
          onOpenChange={(open) => setActiveField(open ? 'end' : null)}
          onChange={(end) => onChange({ ...value, end })}
        />
      </div>
      <p aria-live="polite" className="mt-4 text-slate-300">
        {summary ? (
          <>
            <span className="font-semibold text-white">
              {summary.days === 1 ? '1 dia' : `${summary.days} dias`} ·{' '}
              {formatCurrency(summary.total)}
            </span>{' '}
            <span className="text-sm text-slate-400">valor estimado, sem cobrança pelo app</span>
          </>
        ) : (
          <span className="text-sm text-slate-400">
            Escolha as datas para ver o total estimado.
          </span>
        )}
      </p>
    </div>
  );
}
