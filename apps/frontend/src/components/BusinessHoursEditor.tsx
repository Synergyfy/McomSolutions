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

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {MODE_OPTIONS.map((option) => {
          const selected = value.mode === option.mode;
          return (
            <button
              key={option.mode}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange({ ...value, mode: option.mode })}
              className={cn(
                'rounded-xl border-2 px-4 py-3 text-center transition-all outline-none focus-visible:ring-2 focus-visible:ring-orange-300',
                selected
                  ? 'border-orange-500 bg-orange-50 shadow-sm'
                  : 'border-gray-200 bg-white hover:border-orange-300',
              )}
            >
              <span className="block text-sm font-bold text-gray-900">{option.title}</span>
              <span className="mt-0.5 block text-xs text-gray-500">{option.description}</span>
            </button>
          );
        })}
      </div>

      {unparsedRaw && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Your saved hours (&ldquo;{unparsedRaw}&rdquo;) could not be converted into a
          day-by-day schedule. Please confirm or update the hours below before saving.
        </div>
      )}

      {value.mode === 'custom' && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-gray-200 bg-gray-50 p-4">
          {value.days.map((day) => (
            <div
              key={day.dayOfWeek}
              className="flex flex-col justify-between gap-3 rounded-lg border border-gray-100 bg-white p-3 shadow-sm sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={day.isOpen}
                  aria-label={`${day.name}: ${day.isOpen ? 'open' : 'closed'}`}
                  onClick={() => updateDay(day.dayOfWeek, { isOpen: !day.isOpen })}
                  className={cn(
                    'relative h-6 w-11 shrink-0 rounded-full p-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-orange-300',
                    day.isOpen ? 'bg-orange-500' : 'bg-gray-300',
                  )}
                >
                  <span
                    className={cn(
                      'block h-4 w-4 rounded-full bg-white transition-transform',
                      day.isOpen ? 'translate-x-5' : 'translate-x-0',
                    )}
                  />
                </button>
                <span
                  className={cn(
                    'text-sm font-semibold',
                    day.isOpen ? 'text-gray-900' : 'text-gray-400',
                  )}
                >
                  {day.name}
                </span>
              </div>

              {day.isOpen ? (
                <div className="flex items-center gap-2 pl-14 sm:pl-0">
                  <input
                    type="time"
                    aria-label={`${day.name} opening time`}
                    value={day.openTime}
                    onChange={(event) =>
                      updateDay(day.dayOfWeek, { openTime: event.target.value })
                    }
                    className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                  <span className="text-sm text-gray-400">to</span>
                  <input
                    type="time"
                    aria-label={`${day.name} closing time`}
                    value={day.closeTime}
                    onChange={(event) =>
                      updateDay(day.dayOfWeek, { closeTime: event.target.value })
                    }
                    className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                </div>
              ) : (
                <span className="pl-14 text-sm italic text-gray-400 sm:pl-0">Closed</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
