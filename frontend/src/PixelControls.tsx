import { useEffect, useId, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ComponentPropsWithRef, InputHTMLAttributes, KeyboardEvent, ReactNode, RefObject, TextareaHTMLAttributes } from 'react'
import { PixelIcon } from './PixelIcon'
import './PixelControls.css'

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'text' | 'icon'
  icon?: string
}

export function PixelButton({ variant = 'secondary', icon, children, className = '', type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`px-button px-button--${variant} ${className}`}>
    <span>{icon && <PixelIcon name={icon} />}{children}</span>
  </button>
}

type FieldLabel = { label: string; message?: string; invalid?: boolean }

function PixelFieldLabel({ label, message, invalid, children }: FieldLabel & { children: ReactNode }) {
  return <label className="px-field" data-invalid={invalid || undefined}>
    <span className="px-field-label">{label}</span>
    {children}
    {message && <small>{message}</small>}
  </label>
}

export function PixelInput({ label, message, invalid, type = 'text', ...props }: FieldLabel & InputHTMLAttributes<HTMLInputElement>) {
  const icon = type === 'date' ? 'calendar' : type === 'time' ? 'clock' : undefined
  return <PixelFieldLabel label={label} message={message} invalid={invalid}>
    <span className="px-input-shell" data-picker={!!icon || undefined}>{icon && <PixelIcon name={icon} />}
      <input {...props} type={type} aria-invalid={invalid || undefined} />
    </span>
  </PixelFieldLabel>
}

export function PixelTextarea({ label, message, invalid, ...props }: FieldLabel & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <PixelFieldLabel label={label} message={message} invalid={invalid}>
    <textarea {...props} rows={props.rows ?? 3} aria-invalid={invalid || undefined} />
  </PixelFieldLabel>
}

export function PixelSegmented<T extends string>({ label, values, value, disabled = false, onChange }: {
  label: string; values: readonly T[]; value: T; disabled?: boolean; onChange: (value: T) => void
}) {
  return <div className="px-segment" role="group" aria-label={label}>
    {values.map(item => <button type="button" key={item} disabled={disabled && item !== value} aria-pressed={item === value} onClick={() => onChange(item)}>{item}</button>)}
  </div>
}

export function PixelChoice({ label, kind = 'checkbox', ...props }: {
  label: string; kind?: 'checkbox' | 'toggle'
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return <label className={`px-choice px-choice--${kind}`}>
    <input {...props} type="checkbox" role={kind === 'toggle' ? 'switch' : undefined} />
    <span aria-hidden="true" className="px-choice-indicator">{kind === 'checkbox' && <PixelIcon name="check" />}</span>
    <span>{label}</span>
  </label>
}

export function PixelModuleButton({ expanded, icon, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { expanded: boolean; icon?: string }) {
  return <PixelButton {...props} className="px-module" icon={icon} aria-expanded={expanded}>
    {!icon && <span className="px-module-symbol" aria-hidden="true">{expanded ? '−' : '+'}</span>}{children}
  </PixelButton>
}

export function PixelNavItem({ current, icon, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  current?: boolean; icon: string
}) {
  return <button {...props} type="button" className="px-nav" aria-current={current ? 'page' : undefined}>
    <PixelIcon name={icon} />{children}
  </button>
}

export type Suggestion = { id: string; label: string; secondary?: string }

export function PixelSuggestion({ item, id, active, onSelect }: {
  item: Suggestion; id: string; active?: boolean; onSelect: () => void
}) {
  return <button type="button" className="px-suggestion" role="option" id={id} tabIndex={-1}
    aria-selected={!!active} onMouseDown={event => event.preventDefault()} onClick={onSelect}>
    <PixelIcon name="place" /><span><strong>{item.label}</strong>{item.secondary && <small>{item.secondary}</small>}</span>
  </button>
}

export function PixelAutocomplete({ label, value, options, onChange, onSelect, initialOpen = false, loading }: {
  label: string; value: string; options: Suggestion[]; onChange: (value: string) => void
  onSelect: (item: Suggestion) => void; initialOpen?: boolean; loading?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(initialOpen)
  const [active, setActive] = useState(-1)
  function choose(item: Suggestion) {
    onSelect(item)
    setOpen(false)
    setActive(-1)
  }
  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') { setOpen(false); setActive(-1); return }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length) {
      event.preventDefault()
      setOpen(true)
      const delta = event.key === 'ArrowDown' ? 1 : -1
      setActive(index => index < 0 && delta < 0 ? options.length - 1 : (index + delta + options.length) % options.length)
    }
    if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault()
      choose(options[active])
    }
  }
  return <div className="px-autocomplete">
    <label className="px-field-label" htmlFor={id}>{label}</label>
    <div className="px-input-shell"><PixelIcon name="search" />
      <input id={id} role="combobox" aria-autocomplete="list" autoComplete="off" value={value}
        aria-expanded={open} aria-controls={open ? id + '-list' : undefined}
        aria-activedescendant={open && options[active] ? id + '-' + options[active].id : undefined}
        onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1) }} onKeyDown={handleKey}
        onChange={event => { onChange(event.target.value); setActive(-1); setOpen(true) }} />
    </div>
    {open && <div className="px-floating px-dropdown" id={id + '-list'} role="listbox" aria-label={label + ' 결과'} aria-busy={loading || undefined}>
      {loading || !options.length ? <div role="status" className="px-dropdown-message">{loading ? '검색 중…' : '검색 결과가 없어요.'}</div> :
        options.map((item, index) => <PixelSuggestion key={item.id} item={item} id={id + '-' + item.id}
          active={index === active} onSelect={() => choose(item)} />)}
    </div>}
  </div>
}

export function PixelPopover({ open, anchor, title, children, onClose, preview = false }: {
  open: boolean; anchor?: RefObject<HTMLElement | null>; title: string; children: ReactNode; onClose: () => void; preview?: boolean
}) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open || preview) return
    const element = panel.current
    const trigger = anchor?.current
    if (!element || !trigger) return

    element.showPopover()
    function position() {
      if (!element || !trigger) return
      const bounds = trigger.getBoundingClientRect()
      const x = Math.max(8, Math.min(bounds.left, window.innerWidth - element.offsetWidth - 8))
      const y = bounds.bottom + element.offsetHeight + 8 <= window.innerHeight
        ? bounds.bottom + 6 : Math.max(8, bounds.top - element.offsetHeight - 6)
      Object.assign(element.style, { left: `${x}px`, top: `${y}px` })
    }
    position()
    element.querySelector<HTMLElement>('button')?.focus()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      element.hidePopover()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      if (trigger.isConnected) trigger.focus()
    }
  }, [open, anchor, preview])
  if (!open) return null
  return <div ref={panel} className="px-floating px-popover" data-preview={preview || undefined}
    popover={preview ? undefined : 'manual'} role="dialog" aria-labelledby={id}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
    <header><h3 id={id}>{title}</h3><PixelButton variant="icon" icon="close" aria-label="입력창 닫기" onClick={onClose} /></header>
    <div className="px-popover-content">{children}</div>
  </div>
}

export function PixelNotice({ kind, children, dismiss }: { kind: 'success' | 'error' | 'loading'; children: ReactNode; dismiss?: () => void }) {
  return <div className="px-notice" data-kind={kind} role={kind === 'error' ? 'alert' : 'status'}>
    {kind === 'loading' ? <i className="px-loader" aria-hidden="true" /> : <PixelIcon name={kind === 'success' ? 'check' : 'warning'} />}
    <span>{children}</span>
    {dismiss && <PixelButton variant="icon" icon="close" aria-label="알림 닫기" onClick={dismiss} />}
  </div>
}

export function PixelList({ children }: { children: ReactNode }) {
  return <ul className="px-list">{children}</ul>
}

export function PixelDivider() {
  return <hr className="px-divider" />
}

export function PixelToast({ children, dismiss }: { children: ReactNode; dismiss: () => void }) {
  return <aside className="px-toast"><PixelNotice kind="success" dismiss={dismiss}>{children}</PixelNotice></aside>
}
