import {useRef,useState} from 'react'

import {attachmentRequest as request,useLogbookFiles} from './useLogbookFiles'
const accept='.pdf,.docx,.hwp,.pptx,.xlsx,.jpg,.jpeg,.png,.webp,.gif'
export function LogbookFiles({token,book,store}:{token:string;book:string;store:ReturnType<typeof useLogbookFiles>}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [pending,setPending]=useState<{file:File;id:string}|null>(null)
  const input=useRef<HTMLInputElement>(null)
  const rows=store.rows?.filter(row=>row.archive_id===book)
  async function act(fn:()=>Promise<void>){
    setBusy(true);setError('')
    try{await fn()}catch(e){setError(e instanceof Error?e.message:'요청을 다시 시도하세요.')}finally{setBusy(false)}
  }
  const path=(id:string)=>'/'+book+'/'+id
  return <section aria-label="첨부 자료"><h4>첨부 자료{rows&&' · '+rows.length}</h4>
    <p>PDF, DOCX, HWP, PPTX, XLSX, JPG, PNG, GIF, WebP · 파일당 10 MiB</p>
    <input ref={input} aria-label="첨부할 파일" type="file" accept={accept} disabled={busy} onChange={e=>{
      const file=e.target.files?.[0]
      setError('');setPending(null)
      if(!file)return
      if(!file.size||file.size>10*1024*1024){setError('빈 파일은 첨부할 수 없어요. 파일당 최대 크기는 10 MiB예요.');return}
      setPending({file,id:crypto.randomUUID()})
    }}/>
    <button disabled={!pending||busy} onClick={()=>pending&&void act(async()=>{
      await request(token,path(pending.id),{method:'PUT',headers:{'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(pending.file.name)},body:pending.file})
      setPending(null);if(input.current)input.current.value='';store.reload()
    })}>첨부</button>
    {(error||store.error)&&<p role="alert">{error||store.error}</p>}
    {store.error&&<button onClick={store.reload}>목록 다시 불러오기</button>}
    {!rows&&!store.error&&<p>자료를 불러오는 중…</p>}
    {rows?.length===0&&<p>아직 첨부한 자료가 없어요.</p>}
    <ul>{rows?.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(file=><li key={file.id}>
      <strong>{file.filename}</strong> <small>{file.bytes.toLocaleString()} B · {new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul'}).format(new Date(file.created_at))}</small>
      <button disabled={busy} onClick={()=>void act(async()=>{
        const res=await request(token,path(file.id))
        const url=URL.createObjectURL(await res.blob())
        const a=document.createElement('a');a.href=url;a.download=file.filename;a.click()
        window.setTimeout(()=>URL.revokeObjectURL(url),1000)
      })}>다운로드</button>
      <button disabled={busy} onClick={()=>{if(window.confirm(file.filename+' 파일을 삭제할까요?'))void act(async()=>{
        await request(token,path(file.id),{method:'DELETE'});store.reload()
      })}}>삭제</button>
    </li>)}</ul>
  </section>
}
