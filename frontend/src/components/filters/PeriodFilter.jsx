import { useState } from 'react';
import { parsePeriod } from '../../utils/feedFilters';
import CalendarField from '../CalendarField';
import FilterSection from './FilterSection';

/**
 * Período desejado (F-22): "preciso de … até …" escolhido em calendários.
 * Só vale com as duas datas (RN-29) e envia AAAA-MM-DD na URL/API.
 */
export default function PeriodFilter({ from, until, onChange }) {
  const [dates, setDates] = useState({ from: from ?? '', until: until ?? '' });
  const [synced, setSynced] = useState({ from, until });
  const [activeField, setActiveField] = useState(null);
  const [errors, setErrors] = useState({});

  // A URL mudou por fora (limpar, voltar): os campos mostram os novos valores.
  if (synced.from !== from || synced.until !== until) {
    setSynced({ from, until });
    setDates({ from: from ?? '', until: until ?? '' });
    setErrors({});
  }

  function update(field, value) {
    setDates((current) => {
      const next = { ...current, [field]: value };
      if (field === 'from' && value && next.until && next.until < value) {
        next.until = '';
      }
      return next;
    });
    setErrors({});
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = parsePeriod(dates.from, dates.until);
    setErrors(result.errors);
    if (Object.keys(result.errors).length === 0) onChange(result.values);
  }

  return (
    <FilterSection
      title="Período"
      onClear={from || until ? () => onChange({ needed_from: null, needed_until: null }) : null}
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3">
        <CalendarField
          label="Preciso de"
          value={dates.from}
          error={errors.needed_from}
          rangeStart={dates.from}
          rangeEnd={dates.until}
          compact
          open={activeField === 'from'}
          onOpenChange={(open) => setActiveField(open ? 'from' : null)}
          onChange={(value) => update('from', value)}
        />
        <CalendarField
          label="até"
          value={dates.until}
          error={errors.needed_until}
          min={dates.from || undefined}
          defaultMonth={dates.from || undefined}
          rangeStart={dates.from}
          rangeEnd={dates.until}
          compact
          open={activeField === 'until'}
          onOpenChange={(open) => setActiveField(open ? 'until' : null)}
          onChange={(value) => update('until', value)}
        />
        <button
          type="submit"
          className="w-full rounded-lg border border-accent/50 px-3 py-2 text-sm font-medium text-accent hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Aplicar período
        </button>
      </form>
    </FilterSection>
  );
}
