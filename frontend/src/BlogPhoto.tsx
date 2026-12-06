import {useEffect,useRef,useState} from 'react'
import {blogRequest} from './blogApi'

export function BlogPhoto({photo,token}:{photo:string;token:string}){
  const [src,setSrc]=useState(''),[error,setError]=useState(false),[attempt,retry]=useState(0)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const c=new AbortController()
    let url=''
    blogRequest(token,'photos/'+photo,{signal:c.signal}).then(r=>r.blob()).then(blob=>{
      if(c.signal.aborted)return
      url=URL.createObjectURL(blob);setSrc(url);setError(false)
    }).catch(()=>{if(!c.signal.aborted)setError(true)})
    return ()=>{c.abort();if(url)URL.revokeObjectURL(url)}
  },[photo,token,attempt])
  if(error)return <button onClick={()=>retry(a=>a+1)}>사진 다시 불러오기</button>
  if(!src)return <small>사진 불러오는 중…</small>
  return <><button className="blog-thumbnail" aria-label="사진 확대" onClick={()=>dialog.current?.showModal()}><img src={src} alt="기록 사진"/></button>
    <dialog ref={dialog} aria-label="사진 크게 보기"><button autoFocus onClick={()=>dialog.current?.close()}>닫기</button><img src={src} alt="확대한 기록 사진"/></dialog></>
}
