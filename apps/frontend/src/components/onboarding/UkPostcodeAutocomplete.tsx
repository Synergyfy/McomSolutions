import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { AlertCircle, CheckCircle2, Loader2, MapPin, Search } from 'lucide-react'
import { apiClient } from '../../services/api'
import { cn } from '../../lib/utils'

export interface UkPostcodeSuggestion {
  postcode: string
  city: string
  borough: string
  ward: string
  region: string
  country: string
  label: string
  suggestedAddress: string
}

const UK_POSTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/

interface Props {
  value: string
  onChange: (postcode: string) => void
  onSelectSuggestion: (suggestion: UkPostcodeSuggestion) => void
  onBlurValid?: (postcode: string) => void
  placeholder?: string
  inputClassName?: string
}

export default function UkPostcodeAutocomplete({
  value,
  onChange,
  onSelectSuggestion,
  onBlurValid,
  placeholder = 'Start typing a UK postcode (e.g. SW1A 1AA)',
  inputClassName,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [suggestions, setSuggestions] = useState<UkPostcodeSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [searchedQuery, setSearchedQuery] = useState('')
  const justSelectedRef = useRef(false)

  const trimmed = value.trim().toUpperCase()
  const isValidUk = UK_POSTCODE_RE.test(trimmed)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (justSelectedRef.current) {
      justSelectedRef.current = false
      return
    }
    if (trimmed.length < 2) {
      setSuggestions([])
      setOpen(false)
      setSearchedQuery('')
      return
    }

    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const res = await apiClient.get('/geography/postcode-autocomplete', {
          params: { q: trimmed },
        })
        if (cancelled) return
        const rows: UkPostcodeSuggestion[] = Array.isArray(res.data?.data) ? res.data.data : []
        setSuggestions(rows)
        setSearchedQuery(trimmed)
        setActiveIndex(rows.length > 0 ? 0 : -1)
        setOpen(true)
      } catch {
        if (!cancelled) {
          setSuggestions([])
          setSearchedQuery(trimmed)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 220)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [trimmed])

  const handlePick = (item: UkPostcodeSuggestion) => {
    justSelectedRef.current = true
    onChange(item.postcode)
    onSelectSuggestion(item)
    setOpen(false)
    setActiveIndex(-1)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (prev + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault()
      handlePick(suggestions[activeIndex])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showNoUkMatch =
    open &&
    !loading &&
    searchedQuery === trimmed &&
    trimmed.length >= 3 &&
    suggestions.length === 0 &&
    !isValidUk

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={value}
          onChange={(e) => {
            const next = e.target.value.toUpperCase()
            onChange(next)
            if (next.trim().length >= 2) setOpen(true)
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true)
          }}
          onBlur={() => {
            if (isValidUk) onBlurValid?.(trimmed)
          }}
          onKeyDown={handleKeyDown}
          autoComplete="postal-code"
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={open}
          className={cn(
            'w-full h-12 pl-10 pr-10 rounded-xl border border-slate-200 bg-white text-base sm:h-11 sm:text-sm text-slate-900 placeholder:text-slate-400 uppercase focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors',
            inputClassName,
          )}
        />
        <div className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2">
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-orange-600" />
          ) : isValidUk ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          ) : null}
        </div>
      </div>

      {/* Live UK Postcode Dropdown */}
      {open && (suggestions.length > 0 || showNoUkMatch) && (
        <div
          role="listbox"
          className="absolute z-40 mt-1.5 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10"
        >
          {suggestions.length > 0 ? (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto py-1">
              {suggestions.map((item, idx) => {
                const area = [item.ward, item.borough, item.city]
                  .filter(Boolean)
                  .filter((p, i, arr) => arr.indexOf(p) === i)
                  .join(', ')
                return (
                  <li key={item.postcode}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={idx === activeIndex}
                      onMouseDown={(e) => {
                        // Prevent input blur before selection registers
                        e.preventDefault()
                        handlePick(item)
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={cn(
                        'w-full px-3.5 py-2.5 text-left transition-colors flex items-start gap-2.5',
                        idx === activeIndex ? 'bg-orange-50' : 'hover:bg-slate-50',
                      )}
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-950">
                            {item.postcode}
                          </span>
                          {item.country && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                              {item.country}
                            </span>
                          )}
                        </div>
                        {area && (
                          <p className="truncate text-xs text-slate-500 mt-0.5">{area}</p>
                        )}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="flex items-start gap-2.5 px-4 py-3 text-xs text-amber-800 bg-amber-50/70">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                No matching UK postcode found for <strong>{trimmed}</strong>. We only accept valid
                UK postcodes (e.g. SW1A 1AA).
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
