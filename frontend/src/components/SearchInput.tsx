import { useEffect, useId, useRef, useState } from 'react'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

interface SearchInputProps {
  label: string
  placeholder: string
  /** The search the page starts with, e.g. from the URL. */
  initialValue: string
  maxLength: number
  /** Called with the trimmed text once typing pauses, not on every key. */
  onSearch: (value: string) => void
}

export function SearchInput({ label, placeholder, initialValue, maxLength, onSearch }: SearchInputProps) {
  const id = useId()
  const [text, setText] = useState(initialValue)
  const debounced = useDebouncedValue(text.trim())
  const onSearchRef = useRef(onSearch)
  useEffect(() => {
    onSearchRef.current = onSearch
  })

  useEffect(() => {
    onSearchRef.current(debounced)
  }, [debounced])

  return (
    <div className="field admin-search">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={text}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
      />
    </div>
  )
}
