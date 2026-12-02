import { useRef, useState } from 'react'
import './BlockCreateForm.css'

import type { BlockInput, TimeAccuracy } from './block'
import type { FormEvent } from 'react'

export default function BlockCreateForm({ onAddBlock }: { onAddBlock: (input: BlockInput) => Promise<void> }) {
  const [activityName, setActivityName] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [startAccuracy, setStartAccuracy] = useState<TimeAccuracy>('exact')
  const [endDate, setEndDate] = useState('')
  const [endTime, setEndTime] = useState('')
  const [endAccuracy, setEndAccuracy] = useState<TimeAccuracy>('exact')
  const [place, setPlace] = useState('')

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    setMessage('')
    if (!place.trim() && !activityName.trim()) {
      setError('장소 또는 활동을 하나 이상 입력하세요.')
      return
    }
    if (!startDate || !startTime || !endDate || !endTime) {
      setError('시작·종료 날짜와 시간을 모두 입력하세요.')
      return
    }
    if (`${endDate}T${endTime}` < `${startDate}T${startTime}`) {
      setError('종료 날짜·시간이 시작보다 이릅니다. 입력값을 확인하세요.')
      return
    }
    submitting.current = true
    setSaving(true)
    setError('')
    try {
      await onAddBlock({ place, activityName, startDate, startTime, startAccuracy, endDate, endTime, endAccuracy })
      setMessage('Block을 저장했습니다.')
    } catch (error) {
      setError(`저장 결과를 확인하지 못했습니다. ${error instanceof Error ? error.message : ''} 다시 저장하기 전에 Timeline을 확인하세요.`)
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <section className="block-create" aria-labelledby="block-create-title">
      <header className="block-create__header">
        <h2 id="block-create-title">Block 만들기</h2>
        <p id="block-form-help">
          테스트 계정에서는 연습용 기록을 입력하세요.
        </p>
      </header>

      <form
        className="block-form"
        aria-labelledby="block-create-title"
        aria-describedby="block-form-help"
        onSubmit={handleSubmit}
      >
        <div className="block-form__field">
          <label htmlFor="place">장소</label>
          <input
            id="place"
            name="place"
            aria-describedby="identity-help"
            type="text"
            placeholder="예: 아주대학교 근처 카페"
            value={place}
            onChange={(event) => setPlace(event.target.value)}
          />
        </div>
        <div className="block-form__field">
          <label htmlFor="activity-name">활동</label>
          <input
            id="activity-name"
            name="activityName"
            aria-describedby="identity-help"
            type="text"
            placeholder="예: 과제, 버스 이동"
            value={activityName}
            onChange={(event) => setActivityName(event.target.value)}
          />
          <p className="block-form__hint">입력한 활동: {activityName}</p>
        </div>

        <p id="identity-help" className="block-form__hint">
          장소와 활동 중 하나만 입력해도 돼요.
        </p>

        <fieldset className="compact-time" aria-describedby="time-help">
          <legend>시간</legend>
          <p id="time-help" className="block-form__hint">
            시각이 대략적이면 ‘추정’에 체크하세요. 기본값은 정확한 시간이에요.
          </p>
          <div className="compact-time__row" role="group" aria-label="시작">
            <span className="compact-time__label">시작</span>
            <input
              aria-label="시작 날짜"
              name="startDate"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
            <input
              aria-label="시작 시간"
              name="startTime"
              type="time"
              step={60}
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
            />
            <label className="compact-time__estimated">
              <input
                type="checkbox"
                aria-label="시작 추정 시간"
                name="startEstimated"
                checked={startAccuracy === 'estimated'}
                onChange={(event) => setStartAccuracy(event.target.checked ? 'estimated' : 'exact')}
              />
              추정
            </label>
          </div>
          <div className="compact-time__row" role="group" aria-label="종료">
            <span className="compact-time__label">종료</span>
            <input
              aria-label="종료 날짜"
              name="endDate"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
            <input
              aria-label="종료 시간"
              name="endTime"
              type="time"
              step={60}
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
            />
            <label className="compact-time__estimated">
              <input
                type="checkbox"
                aria-label="종료 추정 시간"
                name="endEstimated"
                checked={endAccuracy === 'estimated'}
                onChange={(event) => setEndAccuracy(event.target.checked ? 'estimated' : 'exact')}
              />
              추정
            </label>
          </div>
        </fieldset>

        {error && <p role="alert" className="block-form__error">{error}</p>}
        <button className="block-form__add" type="submit" disabled={saving}>
          {saving ? '저장 중…' : '+ Block 추가'}
        </button>
        <p role="status" className="block-form__hint">{message}</p>
      </form>
    </section>
  )
}
