import { useId, useRef, useState } from 'react'
import { PixelIcon } from './PixelIcon'

export function PeopleEntry({ names, options, onChange, onDraft }: {
  names: string[]
  options: string[]
  onChange: (names: string[]) => void
  onDraft: (draft: string) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const query = value.trim().toLocaleLowerCase()
  const matches = [...new Set(options)].filter(name => !names.includes(name) && name.toLocaleLowerCase().includes(query)).slice(0, 8)
  const visible = open && matches.length > 0

  function update(value: string) {
    setValue(value)
    onDraft(value)
    setOpen(true)
    setActive(-1)
  }

  function add(name: string) {
    const additions = name.split(',').map(item => item.trim()).filter(Boolean)
    onChange([...names, ...new Set(additions.filter(item => !names.includes(item)))])
    update('')
    setOpen(false)
    input.current?.focus()
  }

  function remove(index: number) {
    onChange(names.filter((_, position) => position !== index))
    input.current?.focus()
  }

  return <div className="entry-row people-entry">
    <label htmlFor={id}>사람</label>
    <div className="people-entry__control">
      <div className="px-input-shell people-entry__shell">
        {names.map((name, index) => <span className="people-entry__tag" key={index}>
          {name}<button type="button" aria-label={name+' 삭제'} onClick={() => remove(index)}><PixelIcon name="close"/></button>
        </span>)}
        <input ref={input} id={id} value={value} placeholder={names.length ? '이름 입력' : '함께한 사람 입력'}
          role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={visible}
          aria-controls={visible ? id+'-list' : undefined}
          aria-activedescendant={visible && matches[active] ? id+'-'+active : undefined}
          onFocus={() => setOpen(true)} onBlur={() => {setOpen(false);setActive(-1)}}
          onChange={event => {
            const text = event.target.value
            const lastComma = text.lastIndexOf(',')
            if (lastComma < 0 || (event.nativeEvent as InputEvent).isComposing) update(text)
            else {
              add(text.slice(0,lastComma))
              update(text.slice(lastComma + 1).trimStart())
            }
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.ctrlKey || event.metaKey) return
            const key = event.key
            if ((key === 'ArrowDown' || key === 'ArrowUp') && matches.length) {
              event.preventDefault()
              setOpen(true)
              setActive(active < 0 ? (key === 'ArrowDown' ? 0 : matches.length - 1) : (active + (key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
            } else if (key === 'Enter' && (value.trim() || visible && matches[active])) {
              event.preventDefault()
              event.stopPropagation()
              add((visible && matches[active]) || value)
            } else if (key === 'Backspace' && !value && names.length) {
              event.preventDefault()
              remove(names.length - 1)
            } else if (key === 'Escape' && visible) {
              event.stopPropagation()
              setOpen(false)
            }
          }}/>
      </div>
      {visible && <div className="entry-options" id={id+'-list'} role="listbox" aria-label="사람 추천">
        {matches.map((name,index) => <button key={name} type="button" id={id+'-'+index} role="option" aria-selected={index === active}
          tabIndex={-1} onMouseDown={event => event.preventDefault()} onClick={() => add(name)}>{name}</button>)}
      </div>}
    </div>
  </div>
}
