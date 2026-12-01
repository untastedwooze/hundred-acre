import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiGet } from '@/kit/api/client'
import type { components } from '@/kit/api/schema'
import './HeaderSearch.css'

type Result = components['schemas']['SecuritySearchResult']

const DEBOUNCE_MS = 200

function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [value])
  return debounced
}

const typeLabel = (type: string | null) => (type ? type.replace(/_/g, ' ') : 'unknown type')

/** Type-ahead search for Securities by Ticker (current or historical) or name; opens the Security page. */
export default function HeaderSearch() {
  const navigate = useNavigate()
  const id = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const term = useDebounced(text.trim())
  const settled = term === text.trim() && term !== ''

  const { data: results } = useQuery({
    queryKey: ['security-search', term],
    queryFn: () => apiGet('/api/market/securities', { query: { q: term } }),
    enabled: term !== '',
  })
  const shown = open && settled && results ? results : null

  const choose = (result: Result) => {
    setOpen(false)
    setText('')
    navigate(`/securities/${result.security_id}`)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') return setOpen(false)
    if (!shown?.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setHighlight((h) => (h + step + shown.length) % shown.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const exact = shown.filter((r) => [r.ticker, r.matched_ticker].some((t) => t?.toUpperCase() === term.toUpperCase()))
      choose(exact.length === 1 ? exact[0] : shown[Math.min(highlight, shown.length - 1)])
    }
  }

  return (
    <div className="header-search">
      <input
        type="search"
        role="combobox"
        aria-label="Search Securities"
        placeholder="Search Ticker or name"
        aria-autocomplete="list"
        aria-expanded={shown !== null}
        aria-controls={`${id}-list`}
        aria-activedescendant={shown?.length ? `${id}-${highlight}` : undefined}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        onFocus={() => setOpen(true)}
      />
      {shown && (
        <ul role="listbox" id={`${id}-list`} aria-label="Securities">
          {shown.length === 0 && <li role="presentation">No matches</li>}
          {shown.map((r, i) => (
            <li
              key={r.security_id}
              role="option"
              id={`${id}-${i}`}
              aria-selected={i === highlight}
              onMouseDown={(e) => {
                e.preventDefault()
                choose(r)
              }}
              onMouseEnter={() => setHighlight(i)}
            >
              <strong>{r.matched_ticker ? `${r.matched_ticker} → ${r.ticker}` : r.ticker}</strong> {r.name ?? 'Unnamed'}
              <small> {typeLabel(r.type)}</small>
              {!r.active && <em> inactive</em>}
              {r.provisional && <em> unverified</em>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
