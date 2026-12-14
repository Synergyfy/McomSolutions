import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cx } from '../../local-affiliate/ui';

export interface WizardStep {
  key: string;
  label: string;
  hint?: string;
}

/**
 * Clickable stepper for multi-step editors. Completed steps can be revisited;
 * future steps stay locked until the current one validates.
 */
export function WizardStepper({
  steps,
  current,
  onSelect,
}: {
  steps: WizardStep[];
  current: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav
      aria-label="Form steps"
      className="sticky top-0 z-20 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur sm:p-3"
    >
      <ol className="flex items-stretch gap-1 overflow-x-auto">
        {steps.map((step, index) => {
          const isActive = index === current;
          const isDone = index < current;
          const isLocked = index > current;
          return (
            <li key={step.key} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onSelect(index)}
                disabled={isLocked}
                aria-current={isActive ? 'step' : undefined}
                className={cx(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
                  isActive ? 'bg-orange-50 ring-1 ring-inset ring-orange-200' : 'hover:bg-slate-50',
                  isLocked && 'cursor-not-allowed opacity-60 hover:bg-transparent',
                )}
              >
                <span
                  className={cx(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                    isActive
                      ? 'bg-orange-600 text-white'
                      : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600',
                  )}
                >
                  {isDone ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                <span className="min-w-0">
                  <span
                    className={cx(
                      'block truncate text-[11px] font-semibold',
                      isActive ? 'text-orange-800' : 'text-slate-700',
                    )}
                  >
                    {step.label}
                  </span>
                  {step.hint ? (
                    <span className="hidden truncate text-[10px] text-slate-500 sm:block">
                      {step.hint}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Selectable explanation card used to choose between mutually exclusive
 * behaviours (fulfilment types, statuses, who can promote).
 */
export function ChoiceCard({
  id,
  selected,
  onSelect,
  title,
  description,
  bullets,
  icon,
  className,
}: {
  id?: string;
  key?: string | number;
  selected: boolean;
  onSelect: () => void;
  title: string;
  description: string;
  bullets?: string[];
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      id={id}
      onClick={onSelect}
      aria-pressed={selected}
      className={cx(
        'flex h-full w-full flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors',
        selected
          ? 'border-orange-400 bg-orange-50/70 ring-2 ring-orange-200'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
        className,
      )}
    >
      <span className="flex items-center gap-2">
        {icon ? (
          <span
            className={cx(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg',
              selected ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600',
            )}
          >
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 text-xs font-semibold text-slate-900">{title}</span>
        <span
          className={cx(
            'ml-auto flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
            selected
              ? 'border-orange-600 bg-orange-600 text-white'
              : 'border-slate-300 bg-white',
          )}
        >
          {selected ? <Check className="h-3 w-3" /> : null}
        </span>
      </span>
      <span className="text-[11px] leading-snug text-slate-600">{description}</span>
      {bullets?.length ? (
        <ul className="mt-0.5 space-y-0.5">
          {bullets.map((bullet) => (
            <li
              key={bullet}
              className="flex gap-1 text-[10px] leading-snug text-slate-500"
            >
              <span className="text-slate-400">•</span>
              {bullet}
            </li>
          ))}
        </ul>
      ) : null}
    </button>
  );
}

/** Compact label/value row used on the final review step. */
export function SummaryRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-1.5 last:border-0">
      <span className="text-[11px] font-medium text-slate-500">{label}</span>
      <span className="max-w-[70%] text-right text-[11px] font-semibold text-slate-800">
        {value}
      </span>
    </div>
  );
}
