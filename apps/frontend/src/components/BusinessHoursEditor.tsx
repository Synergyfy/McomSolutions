import { Copy } from 'lucide-react';
import { cn } from '../lib/utils';
import type {
  BusinessHoursDay,
  BusinessHoursMode,
  BusinessHoursValue,
} from '../lib/businessHours';

interface BusinessHoursEditorProps {
  value: BusinessHoursValue;
  onChange: (next: BusinessHoursValue) => void;
  /** Shown when the stored hours could not be interpreted as a schedule. */
  unparsedRaw?: string | null;
}

const MODE_OPTIONS: Array<{
  mode: BusinessHoursMode;
  title: string;
  description: string;
}> = [
  { mode: 'standard', title: 'Standard Hours', description: 'Mon-Fri, 9am - 5pm' },
  { mode: '247', title: 'Open 24/7', description: 'Always open' },
  { mode: 'custom', title: 'Custom Setup', description: 'Set day-by-day' },
];

export default function BusinessHoursEditor({
  value,
  onChange,
  unparsedRaw,
}: BusinessHoursEditorProps) {
  const updateDay = (dayOfWeek: number, patch: Partial<BusinessHoursDay>) => {
    onChange({
      ...value,
      days: value.days.map((day) =>
        day.dayOfWeek === dayOfWeek ? { ...day, ...patch } : day,
      ),
    });
  };

  const copyDayToAll = (source: BusinessHoursDay) => {
    onChange({
      ...value,
      days: value.days.map((day) => ({
        ...day,
        isOpen: true,
        openTime: source.openTime,
        closeTime: source.closeTime,
      })),
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {MODE_OPTIONS.map((option) => {
          const selected = value.mode === option.mode;
          return (
            <button
              key={option.mode}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange({ ...value, mode: option.mode })}
              className={cn(
                'rounded-xl border-2 px-2 py-2.5 text-center transition-all outline-none focus-visible:ring-2 focus-visible:ring-orange-300 sm:px-4 sm:py-3',
                selected
                  ? 'border-orange-500 bg-orange-50 shadow-sm'
                  : 'border-gray-200 bg-white hover:border-orange-300',
              )}
            >
              <span className="block text-[11px] font-bold leading-tight text-gray-900 sm:text-sm">
                {option.title}
              </span>
              <span className="mt-0.5 hidden text-[11px] text-gray-500 sm:block">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>

      {value.mode === 'standard' && (
        <p className="text-[11px] text-slate-500">
          Standard Hours means <strong className="text-slate-700">9:00 AM – 5:00 PM, Monday to Friday</strong> (closed weekends).
        </p>
      )}

      {unparsedRaw && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Your saved hours (&ldquo;{unparsedRaw}&rdquo;) could not be converted into a
          day-by-day schedule. Please confirm or update the hours below before saving.
        </div>
      )}

      {value.mode === 'custom' && (
        <div className="space-y-2.5 rounded-xl border border-gray-200 bg-gray-50 p-4">
          <p className="text-[11px] leading-relaxed text-gray-500">
            Toggle a day off to mark it closed, or use <strong>Copy to all</strong> to apply one
            day’s hours to every day and adjust the exceptions after.
          </p>
          {value.days.map((day) => (
            <div
              key={day.dayOfWeek}
              className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-3"
            >
              <div className="flex items-center justify-between gap-3 sm:justify-start">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={day.isOpen}
                    aria-label={`${day.name}: ${day.isOpen ? 'open' : 'closed'}`}
                    onClick={() => updateDay(day.dayOfWeek, { isOpen: !day.isOpen })}
                    className={cn(
                      'relative h-7 w-12 shrink-0 rounded-full p-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-orange-300 sm:h-6 sm:w-11',
                      day.isOpen ? 'bg-orange-500' : 'bg-gray-300',
                    )}
                  >
                    <span
                      className={cn(
                        'block h-5 w-5 rounded-full bg-white transition-transform sm:h-4 sm:w-4',
                        day.isOpen ? 'translate-x-5' : 'translate-x-0',
                      )}
                    />
                  </button>
                  <span
                    className={cn(
                      'text-sm font-bold sm:font-semibold',
                      day.isOpen ? 'text-gray-900' : 'text-gray-400',
                    )}
                  >
                    {day.name}
                  </span>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-bold sm:hidden',
                    day.isOpen
                      ? 'bg-orange-50 text-orange-700'
                      : 'bg-gray-100 text-gray-500',
                  )}
                >
                  {day.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>

              {day.isOpen ? (
                <div className="mt-3 space-y-2 sm:mt-0 sm:flex sm:items-center sm:gap-2 sm:space-y-0">
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2">
                    <label className="block sm:flex sm:items-center sm:gap-2">
                      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400 sm:hidden">
                        Opens
                      </span>
                      <input
                        type="time"
                        aria-label={`${day.name} opening time`}
                        value={day.openTime}
                        onChange={(event) =>
                          updateDay(day.dayOfWeek, { openTime: event.target.value })
                        }
                        className="h-11 w-full rounded-lg border border-gray-200 px-2.5 text-base text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-300 sm:h-9 sm:w-auto sm:text-sm"
                      />
                    </label>
                    <label className="block sm:flex sm:items-center sm:gap-2">
                      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-400 sm:hidden">
                        Closes
                      </span>
                      <input
                        type="time"
                        aria-label={`${day.name} closing time`}
                        value={day.closeTime}
                        onChange={(event) =>
                          updateDay(day.dayOfWeek, { closeTime: event.target.value })
                        }
                        className="h-11 w-full rounded-lg border border-gray-200 px-2.5 text-base text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-300 sm:h-9 sm:w-auto sm:text-sm"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyDayToAll(day)}
                    title={`Copy ${day.name} hours to all days`}
                    aria-label={`Copy ${day.name} hours to all days`}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-[11px] font-bold text-gray-600 hover:border-orange-300 hover:text-orange-700 active:scale-[0.98] sm:h-9 sm:w-auto"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy to all
                  </button>
                </div>
              ) : (
                <span className="hidden text-sm italic text-gray-400 sm:inline">Closed</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
