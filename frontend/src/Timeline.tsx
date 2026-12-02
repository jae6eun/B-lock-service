import { getTimelineSegments } from './block'
import type { Block } from './block'
import './Timeline.css'

export default function Timeline({ blocks, loading, error, onRetry }: {
  blocks: Block[]
  loading: boolean
  error: string
  onRetry: () => void
}) {
  const segments = getTimelineSegments(blocks)
  const dates = [...new Set(segments.map((segment) => segment.date))]

  return (
    <section className="timeline" aria-labelledby="timeline-title">
      <header className="timeline__header">
        <h2 id="timeline-title">하루 타임라인</h2>
        <span>Block {blocks.length}개</span>
      </header>
      {loading && <p role="status">Timeline을 불러오는 중…</p>}
      {!loading && error && (
        <>
          <p role="alert">Timeline 조회에 실패했습니다. {error}</p>
          <button type="button" onClick={onRetry}>다시 불러오기</button>
        </>
      )}
      {!loading && !error && blocks.length === 0 && (
        <div className="timeline__empty">
          <span className="timeline__empty-mark" aria-hidden="true" />
          <strong>아직 기록한 Block이 없어요</strong>
          <p>첫 Block을 추가하면 날짜별로 모아 볼 수 있어요.</p>
        </div>
      )}
      {dates.map((date) => (
        <section key={date} aria-label={`${date} Timeline`}>
          <h3>{date}</h3>
          <ol className="timeline__list">
            {segments.filter((segment) => segment.date === date).map((segment) => {
              const { block } = segment
              return (
                <li key={block.id} className="timeline__block">
                  <p className="timeline__time">
                    {!segment.continuesBefore && block.startAccuracy === 'estimated' && '약 '}
                    {segment.start}–
                    {!segment.continuesAfter && block.endAccuracy === 'estimated' && '약 '}
                    {segment.end}
                  </p>
                  <p className="timeline__place" aria-label={block.place ? undefined : '장소 미입력'}>
                    {block.place || '\u00a0'}
                  </p>
                  {!block.place && <small>장소 미입력 · 장소를 채워보세요. (수정 기능은 다음 단계)</small>}
                  {block.activityName && <p>{block.activityName}</p>}
                  {segment.continuesBefore && <small>← 전날에서 이어짐 </small>}
                  {segment.continuesAfter && <small>다음 날로 이어짐 →</small>}
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </section>
  )
}
