import { useEffect, useId, type ReactNode } from 'react'
import { Info, X, type LucideIcon } from 'lucide-react'
import { cn } from '../../../lib/utils'
import FieldTooltip from '../../common/FieldTooltip'

/**
 * Shared small building blocks for the Foundational Access admin forms.
 * Every field gets a plain-English tooltip and every form ends with a
 * footnote explaining what submitting it actually does.
 */

interface FormFieldProps {
  label?: ReactNode
  tooltip?: string
  htmlFor?: string
  required?: boolean
  className?: string
  children: ReactNode
}

export function FormField({
  label,
  tooltip,
  htmlFor,
  required,
  className,
  children,
}: FormFieldProps) {
  const labelContent = label ? (
    <>
      <span>
        {label}
        {required && <span className="ml-0.5 text-orange-600">*</span>}
      </span>
      {tooltip && <FieldTooltip text={tooltip} label={typeof label === 'string' ? `About ${label}` : 'About this field'} />}
    </>
  ) : null
  const labelClass = 'mb-1 flex items-center gap-1.5 font-semibold text-gray-600'
  return (
    <div className={className}>
      {labelContent &&
        (htmlFor ? (
          <label htmlFor={htmlFor} className={labelClass}>
            {labelContent}
          </label>
        ) : (
          <span className={labelClass}>{labelContent}</span>
        ))}
      {children}
    </div>
  )
}

interface CheckboxFieldProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  label: ReactNode
  tooltip?: string
  className?: string
}

export function CheckboxField({
  checked,
  onChange,
  disabled,
  label,
  tooltip,
  className,
}: CheckboxFieldProps) {
  return (
    <label
      className={cn(
        'inline-flex items-start gap-1.5 text-left',
        disabled && 'cursor-not-allowed opacity-70',
        className,
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 shrink-0 rounded border-gray-300 accent-orange-600"
      />
      <span className="leading-4">{label}</span>
      {tooltip && (
        <FieldTooltip
          text={tooltip}
          label={typeof label === 'string' ? `About ${label}` : 'About this option'}
        />
      )}
    </label>
  )
}

interface WithTooltipProps {
  text: string
  children: ReactNode
  className?: string
  align?: 'left' | 'center' | 'right'
}

/**
 * Wraps a compact control (e.g. a search box in a toolbar) with the same
 * plain-language help icon used by labelled form fields.
 */
export function WithTooltip({ text, children, className, align = 'left' }: WithTooltipProps) {
  return (
    <span className={cn('inline-flex items-center gap-1 min-w-0', className)}>
      {children}
      <FieldTooltip text={text} label="About this field" align={align} />
    </span>
  )
}

interface FormFootnoteProps {
  children: ReactNode
  className?: string
}

/** Plain-language note at the bottom of a form explaining what it does. */
export function FormFootnote({ children, className }: FormFootnoteProps) {
  return (
    <p
      role="note"
      className={cn(
        'flex items-start gap-1.5 rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-2 text-[11px] font-medium leading-4 text-gray-500',
        className,
      )}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

interface FormModalProps {
  title: string
  subtitle?: string
  icon?: LucideIcon
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  className?: string
}

/** Accessible modal shell used for the programme create/edit forms. */
export function FormModal({
  title,
  subtitle,
  icon: Icon,
  onClose,
  children,
  footer,
  className,
}: FormModalProps) {
  const titleId = useId()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 py-8 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 w-full max-w-xl rounded-2xl border border-gray-100 bg-white shadow-2xl',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="flex items-start gap-2.5">
            {Icon && (
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <div>
              <h3 id={titleId} className="text-sm font-bold text-gray-900">
                {title}
              </h3>
              {subtitle && <p className="mt-0.5 text-[11px] text-gray-500">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-3 p-5 text-xs">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
