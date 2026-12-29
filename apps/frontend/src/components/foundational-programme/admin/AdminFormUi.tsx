import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Info, Loader2, Search, X, type LucideIcon } from 'lucide-react'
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
        'flex items-start gap-1.5 rounded-lg bg-gray-50/80 px-2.5 py-1.5 text-[11px] font-medium leading-4 text-gray-500',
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
  size?: 'md' | 'lg' | 'xl' | '2xl'
  className?: string
}

const MODAL_SIZE_CLASSES: Record<NonNullable<FormModalProps['size']>, string> = {
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-6xl',
}

/** Accessible modal shell used for the programme create/edit forms. */
export function FormModal({
  title,
  subtitle,
  icon: Icon,
  onClose,
  children,
  footer,
  size = 'md',
  className,
}: FormModalProps) {
  const titleId = useId()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose()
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
          'relative z-10 w-full rounded-2xl border border-gray-100 bg-white shadow-2xl my-auto',
          MODAL_SIZE_CLASSES[size],
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-3.5">
          <div className="flex items-start gap-2.5 min-w-0">
            {Icon && (
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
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
            className="rounded-lg p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-3.5 p-5 text-xs">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 px-5 py-3 bg-gray-50/50 rounded-b-2xl">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export interface SearchableSelectOption {
  value: string
  label: string
  sublabel?: string
}

interface SearchableSelectProps {
  value: string
  onChange: (value: string) => void
  options: SearchableSelectOption[]
  selectedLabel?: string
  placeholder?: string
  searchPlaceholder?: string
  searchValue?: string
  onSearchChange?: (query: string) => void
  isLoading?: boolean
  emptyText?: string
  className?: string
}

/**
 * Dropdown with an embedded search bar. Supports both local filtering and
 * controlled server-side search via `searchValue` + `onSearchChange`.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  selectedLabel,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  searchValue,
  onSearchChange,
  isLoading = false,
  emptyText = 'No matches found.',
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [localQuery, setLocalQuery] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const isControlledSearch = searchValue !== undefined && onSearchChange !== undefined
  const query = isControlledSearch ? searchValue : localQuery
  const setQuery = (next: string) => {
    if (isControlledSearch) onSearchChange(next)
    else setLocalQuery(next)
  }

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  )
  const displayLabel = selectedOption?.label || selectedLabel || ''

  const visibleOptions = useMemo(() => {
    if (isControlledSearch) return options
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q)),
    )
  }, [isControlledSearch, options, query])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20)
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [open])

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'w-full px-3 py-2 rounded-xl border bg-white text-left flex items-center justify-between gap-2 transition-colors',
          open
            ? 'border-orange-400 ring-2 ring-orange-500/15'
            : 'border-gray-200 hover:border-gray-300',
        )}
      >
        <span className={cn('truncate', displayLabel ? 'text-gray-900 font-medium' : 'text-gray-400')}>
          {displayLabel || placeholder}
        </span>
        <ChevronDown
          className={cn('w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden">
          <div className="p-2 border-b border-gray-100 bg-gray-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    setOpen(false)
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-gray-200 bg-white text-xs focus:outline-none focus:border-orange-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {isLoading ? (
              <div className="px-3 py-4 text-center text-[11px] text-gray-400 flex items-center justify-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching…
              </div>
            ) : visibleOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-gray-400">{emptyText}</div>
            ) : (
              visibleOptions.map((opt) => {
                const isSelected = opt.value === value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value)
                      setOpen(false)
                    }}
                    className={cn(
                      'w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition-colors',
                      isSelected ? 'bg-orange-50 text-orange-900' : 'hover:bg-gray-50 text-gray-800',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-4 truncate">{opt.label}</p>
                      {opt.sublabel && (
                        <p className="text-[10px] text-gray-400 truncate mt-0.5">{opt.sublabel}</p>
                      )}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0 mt-0.5" />}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
