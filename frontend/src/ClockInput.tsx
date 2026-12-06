import type { InputHTMLAttributes } from 'react'

import {clockPattern} from './block'

export function ClockInput({onInput, ...props}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'pattern' | 'inputMode'>) {
  return <input {...props} className={['clock-input', props.className].filter(Boolean).join(' ')}
    type="text" inputMode="numeric" autoComplete="off" placeholder="HH:mm" maxLength={5}
    pattern={clockPattern} title="24시간제 시각을 09:30처럼 입력하세요."
    onInput={event=>{
      const input=event.currentTarget
      if (/^\d{4}$/.test(input.value)) input.value=input.value.slice(0,2)+':'+input.value.slice(2)
      onInput?.(event)
    }}/>
}
