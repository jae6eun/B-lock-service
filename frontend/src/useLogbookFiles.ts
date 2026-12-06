import {useEffect,useState} from 'react'
type Attachment={id:string;archive_id:string;filename:string;bytes:number;created_at:string}
const endpoint='/api/logbook-files'
export async function attachmentRequest(token:string,suffix:string,options:RequestInit={}){
  const res=await fetch(endpoint+suffix,{...options,cache:'no-store',headers:{Authorization:'Bearer '+token,...options.headers}})
  if(!res.ok){
    const body=await res.json().catch(()=>null)
    throw new Error(body?.error??'첨부 자료 요청에 실패했어요. 다시 시도하세요.')
  }
  return res
}
export function useLogbookFiles(token:string,enabled:boolean){
  const [snapshot,setSnapshot]=useState<{token:string;rows:Attachment[]}|null>(null)
  const [error,setError]=useState('')
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    if(!enabled)return
    const controller=new AbortController()
    async function load(){
      const rows:Attachment[]=[]
      for(let offset=0;;offset+=100){
        const res=await attachmentRequest(token,'?offset='+offset,{signal:controller.signal})
        const page:Attachment[]=await res.json()
        rows.push(...page)
        if(page.length<100)break
      }
      if(!controller.signal.aborted){setSnapshot({token,rows});setError('')}
    }
    void load().catch(e=>{if(!controller.signal.aborted){setSnapshot(null);setError(e.message)}})
    return ()=>controller.abort()
  },[token,enabled,revision])
  return {rows:snapshot?.token===token?snapshot.rows:null,error,reload:()=>setRevision(n=>n+1)}
}
