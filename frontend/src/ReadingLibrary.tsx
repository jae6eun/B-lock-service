import {PixelButton} from './PixelControls'
import {useEffect,useRef,useState} from 'react'
import type {FormEvent,ReactNode} from 'react'
import type {Archive,Link,Note} from './workspaceApi'
import './ReadingLibrary.css'
import type {Block} from './block'
import type {Change} from './useWorkspace'
import {LogbookDetail} from './LogbookDetail'
import {seoulDateTime} from './blockApi'
import {readingStats,readPages,isReading,touchesYear} from './readingStats'

const statuses={to_read:'읽을 책',reading:'읽는 중',paused:'읽기 보류',finished:'완독'}
async function thumbnail(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)
    throw new Error('표지는 10 MiB 이하의 JPG, PNG, WebP 이미지를 선택하세요.')
  const url=URL.createObjectURL(file)
  try{
    const image=new Image()
    image.src=url
    await image.decode()
    const scale=Math.min(1,240/Math.max(image.width,image.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.width*scale))
    canvas.height=Math.max(1,Math.round(image.height*scale))
    const ctx=canvas.getContext('2d')
    if(!ctx)throw new Error('표지를 변환하지 못했어요.')
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const result=canvas.toDataURL('image/jpeg',0.75)
    if(result.length>65536)throw new Error('더 작은 이미지를 선택하세요.')
    return result
  }finally{URL.revokeObjectURL(url)}
}

function BookForm({book,change,busy,onClose}:{book?:Archive;change:Change;busy:boolean;onClose:()=>void}){
  const [error,setError]=useState('')
  const [preparing,setPreparing]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const el=dialog.current;el?.showModal();return ()=>el?.close()},[])
  const initialStatus=book?book.reading_status??'':'to_read'
  const [status,setStatus]=useState(initialStatus)
  const [finishedYear,setFinishedYear]=useState(String(book?.finished_year??''))
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=e.currentTarget
    const data=new FormData(form)
    const file=data.get('cover')
    setPreparing(true);setError('')
    try{
      const fields:Record<string,unknown>={kind:'reading',title:data.get('title'),author:String(data.get('author')).trim()||null,
        total_pages:data.get('pages')?Number(data.get('pages')):null,reading_status:data.get('status')||null}
      for(const key of ['genre','publisher','short_review'])fields[key]=String(data.get(key)??'').trim()||null
      for(const key of ['prior_pages','rating','finished_year'])fields[key]=data.get(key)?Number(data.get(key)):null
      if(fields.total_pages!=null && Number(fields.prior_pages)>Number(fields.total_pages))throw new Error('이전에 읽은 페이지가 전체 페이지 수보다 많아요.')
      if(file instanceof File && file.name)fields.cover_image=await thumbnail(file)
      else if(data.has('removeCover'))fields.cover_image=null
      if(await change('archives',book?'PATCH':'POST',fields,book?.id))onClose()
      else setError('저장하지 못했어요. 입력값을 확인한 뒤 다시 시도하세요.')
    }catch(cause){setError(cause instanceof Error?cause.message:'표지 파일을 확인하세요.')}
    finally{setPreparing(false)}
  }
  return <dialog className="reading-dialog phase-eight" data-pixel-controls ref={dialog} aria-labelledby="reading-form-title" onCancel={e=>{e.preventDefault();if(!busy&&!preparing)onClose()}}>
    <header><h3 id="reading-form-title">{book?'책 정보 편집':'새 책 등록'}</h3><button onClick={onClose} disabled={busy||preparing}>닫기</button></header>
    <form className="compact-editor" onSubmit={submit}>
    <label>책 제목<input name="title" required maxLength={160} defaultValue={book?.title}/></label>
    <label>저자<input name="author" maxLength={160} defaultValue={book?.author??''}/></label>
    <label>장르<input name="genre" maxLength={160} defaultValue={book?.genre??''}/></label>
    <label>출판사<input name="publisher" maxLength={160} defaultValue={book?.publisher??''}/></label>
    <label>전체 페이지 수<input name="pages" type="number" min={1} max={2147483647} defaultValue={book?.total_pages??''}/></label>
    <label>이전에 읽은 페이지 (처음부터 몇 쪽까지)<input name="prior_pages" type="number" min={0} max={2147483647} defaultValue={book?.prior_pages??''}/></label>
    <label>별점<select name="rating" defaultValue={book?.rating??''}><option value="">미입력</option>
      {[1,2,3,4,5].map(n=><option key={n} value={n}>{n}점</option>)}</select></label>
    <label>한 줄 평<input name="short_review" maxLength={300} defaultValue={book?.short_review??''}/></label>
    <label>독서 상태<select name="status" value={status} onChange={e=>{
      setStatus(e.target.value)
      if(e.target.value==='finished'&&!finishedYear)setFinishedYear(seoulDateTime(new Date()).date.slice(0,4))
    }}>
      {book&&!book.reading_status&&<option value="">미지정</option>}
      {Object.entries(statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {status==='finished'&&<label>완독 연도 (선택)<input name="finished_year" type="number" min={1} max={9999}
      value={finishedYear} onChange={e=>setFinishedYear(e.target.value)}/></label>}
    <label>표지 이미지<input type="file" name="cover" accept="image/jpeg,image/png,image/webp"/></label>
    {book?.cover_image&&<label><input type="checkbox" name="removeCover"/>기존 표지 제거</label>}
    {error&&<p role="alert">{error}</p>}
    <PixelButton variant="primary" type="submit" disabled={busy||preparing}>{book?'책 정보 저장':'책 등록'}</PixelButton>
  </form></dialog>
}
function BookCover({book}:{book:Archive}){
  return <span className="reading-cover" aria-hidden="true">{book.cover_image?
    <img loading="lazy" src={book.cover_image} alt=""/>:<b>{book.title}</b>}</span>
}
function Statistics({stats}:{stats:ReturnType<typeof readingStats>}){
  return <p>누적 독서 {stats.minutes.toLocaleString()}분 · {stats.days}일 · {stats.count}회</p>
}
type Props={year:string;setYear:(year:string)=>void;books:Archive[];links:Link[];notes:Note[];blocks:Block[];book?:Archive;select:(id:string)=>void;
  change:Change;busy:boolean;linkForm:ReactNode;onOpenBlock:(block:Block,element:HTMLElement)=>void;onDeleted:()=>void}

export function ReadingLibrary({year,setYear,books,links,notes,blocks,book,select,change,busy,linkForm,onOpenBlock,onDeleted}:Props){
  const [editing,setEditing]=useState(false)
  const [statusFilter,setStatusFilter]=useState('')
  const ids=new Set(books.map(b=>b.id))
  const bookLinks=links.filter(l=>ids.has(l.archive_id))
  const counts=new Map<string,number>()
  for(const link of bookLinks)counts.set(link.block_id,(counts.get(link.block_id)??0)+1)
  const linkedBlocks=blocks.filter(b=>counts.has(b.id))
  const allStats=readingStats(linkedBlocks)
  const shelfStats=year?readingStats(linkedBlocks,year):allStats
  const readingIds=new Set(linkedBlocks.filter(b=>isReading(b)&&touchesYear(b,year)).map(b=>b.id))
  const readBooks=new Set(bookLinks.filter(l=>readingIds.has(l.block_id)).map(l=>l.archive_id))
  const finishedBooks=books.filter(b=>b.reading_status==='finished'&&(!year||b.finished_year===Number(year)))
  for(const b of finishedBooks)readBooks.add(b.id)
  if(!year)for(const b of books)if((b.prior_pages??0)>0)readBooks.add(b.id)
  const noteDay=(note:Note)=>note.display_at?seoulDateTime(note.display_at).date:note.record_date??''
  const bookNotes=notes.filter(n=>ids.has(n.archive_id))
  const years=new Set(allStats.dates.map(day=>day.slice(0,4)))
  const periodBlockIds=new Set<string>()
  for(const block of linkedBlocks){
    if(touchesYear(block,year))periodBlockIds.add(block.id)
    for(let y=Number(block.startDate.slice(0,4));y<=Number(block.endDate.slice(0,4));y++){
      const key=String(y).padStart(4,'0')
      if(touchesYear(block,key))years.add(key)
    }
  }
  for(const b of books)if(b.finished_year)years.add(String(b.finished_year).padStart(4,'0'))
  for(const n of bookNotes)if(noteDay(n))years.add(noteDay(n).slice(0,4))
  const visibleBooks=new Set([...readBooks,...finishedBooks.map(b=>b.id)])
  for(const link of bookLinks)if(periodBlockIds.has(link.block_id))visibleBooks.add(link.archive_id)
  for(const n of bookNotes)if(noteDay(n).startsWith(year))visibleBooks.add(n.archive_id)
  const shelf=books.filter(b=>(!year||visibleBooks.has(b.id))&&(!statusFilter||statusFilter===b.reading_status))
  const ambiguous=new Set([...counts].filter(([,count])=>count>1).map(([id])=>id))
  const perBook=new Map<string,Block[]>()
  const byId=new Map(linkedBlocks.map(b=>[b.id,b]))
  for(const link of bookLinks){
    const b=byId.get(link.block_id)
    if(!b)continue
    const items=perBook.get(link.archive_id)??[]
    items.push(b);perBook.set(link.archive_id,items)
  }
  const progress=(b:Archive)=>readPages(perBook.get(b.id)??[],b.total_pages??2147483647,ambiguous,b.prior_pages??0)
  const form=editing&&<BookForm book={book} change={change} busy={busy} onClose={()=>setEditing(false)}/>

  const yearFilter=<label>독서 기록 연도 <select value={year} onChange={e=>setYear(e.target.value)}>
    <option value="">전체 기간</option>{[...new Set([...years,...(year?[year]:[])])].sort().reverse().map(y=><option key={y} value={y}>{y}년</option>)}
  </select></label>
  if(!book)return <>
    <header className="reading-toolbar">{yearFilter}<PixelButton variant="primary" icon="add" onClick={()=>setEditing(true)}>새 책 등록</PixelButton></header>
    <p>서재 전체 {books.length}권 · 읽은 책 {readBooks.size}권 · 완독 {finishedBooks.length}권</p>
    <Statistics stats={shelfStats}/>
    <div className="reading-filters" role="group" aria-label="독서 상태 필터">{(['','reading','finished','to_read','paused'] as const).map(id=>
      <PixelButton key={id} variant={id===statusFilter?'primary':'secondary'} aria-pressed={id===statusFilter} onClick={()=>setStatusFilter(id)}>{id?statuses[id]:'전체'}</PixelButton>)}</div>
    {form}
    {!shelf.length?<p>{books.length?'조건에 맞는 책이 없어요.':'등록한 책이 여기에 표시됩니다.'}</p>:
      <ul className="reading-shelf">{shelf.map(b=><li key={b.id}><button className="reading-card" aria-label={b.title} onClick={()=>select(b.id)}>
        <BookCover book={b}/><strong>{b.title}</strong><small>{b.author||'저자 미지정'}</small>
        <span>{b.reading_status?statuses[b.reading_status]:'상태 미지정'} · {b.total_pages?Number((100*progress(b)/b.total_pages).toFixed(1))+'%':'진행률 미정'}</span>
        <small>{b.rating?'★ '+b.rating+' / 5':'별점 미입력'}</small>
        {!!b.total_pages && <progress aria-label={b.title+' 읽기 진행률'} value={progress(b)} max={b.total_pages}/>}
      </button></li>)}</ul>}
  </>
  const connected=bookLinks.filter(l=>l.archive_id===book.id)
  const activities=perBook.get(book.id)??[]
  const pages=progress(book)
  const stats=readingStats(activities,year)
  return <LogbookDetail book={book} blocks={activities.filter(b=>touchesYear(b,year))} links={connected} notes={bookNotes.filter(n=>n.archive_id===book.id&&noteDay(n).startsWith(year))}
    onOpenBlock={onOpenBlock} change={change} busy={busy} management={<>
      <BookCover book={book}/><h3>{book.title}</h3>
      <p>{book.author&&book.author+' · '}{book.reading_status?statuses[book.reading_status]:'상태 미지정'}</p>
      {book.genre&&<p>장르 · {book.genre}</p>}{book.publisher&&<p>출판사 · {book.publisher}</p>}
      {book.finished_year&&<p>완독 연도 · {book.finished_year}년</p>}
      {book.rating&&<p>별점 · {book.rating} / 5</p>}{book.short_review&&<p>한 줄 평 · {book.short_review}</p>}
      {yearFilter}<Statistics stats={stats}/>
      {stats.days>0&&<details><summary>독서한 날짜</summary>{stats.dates.join(' · ')}</details>}
      {book.prior_pages!=null&&<p>이전에 읽은 분량 · {book.prior_pages}쪽</p>}
      {!book.total_pages&&pages>0&&<p>전체 기간 읽은 페이지 · {pages}쪽</p>}
      {!!book.total_pages&&<div><p>전체 기간 읽은 페이지 {pages} / {book.total_pages}쪽 · {Number((100*pages/book.total_pages).toFixed(1))}%</p><progress aria-label="읽기 진행률" value={pages} max={book.total_pages}/></div>}
      <details><summary>통계 도움말</summary><small>독서로 표시하거나 읽은 범위를 남긴 활동을 집계합니다. 여러 책에 연결한 범위와 장·절 표기는 페이지 계산에서 제외합니다.</small></details>
      <button onClick={()=>setEditing(true)}>책 정보 편집</button>{form}
      <details><summary>책 관리</summary>
      {linkForm}
      <button disabled={busy} onClick={async()=>{
        if(window.confirm('이 책과 독서 노트를 삭제할까요? 연결된 원본 Block은 보존됩니다.')&&await change('archives','DELETE',undefined,book.id))onDeleted()
      }}>책 삭제</button></details>
    </>}/>
}
