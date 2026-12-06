import {useCallback,useEffect,useRef,useState} from 'react'
import {focusedTime} from './focusTime'
import type {Plan} from './workspaceApi'

export type FocusSession={id:string;title:string;strict_mode:boolean;mode:'timer'|'stopwatch';goal_notified:boolean;target_ms:number|null;marks:number[];ended_ms:number|null;plan_id:string|null;logbook_id:string|null;recorded:boolean}

export function canMeasure(plan:Plan){
  return !!plan.day && !!plan.start_time && !plan.done && plan.kind!=='deadline' && !plan.draft?.allDay && plan.outcome!=='recorded'
}

export function useFocus(token:string,watchedKey:string){
  const [sessions,setSessions]=useState<FocusSession[]>([])
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [continued,setContinued]=useState(()=>localStorage.getItem(watchedKey+':continued'))
  function continueTimer(id:string){localStorage.setItem(watchedKey+':continued',id);setContinued(id)}
  const audio=useRef<AudioContext|null>(null)
  const enableSound=useCallback(()=>{
    if(typeof AudioContext==='undefined')return
    try{audio.current??=new AudioContext();void audio.current.resume().catch(()=>{})}catch{/* Browser audio policy. */}
  },[])
  useEffect(()=>()=>{void audio.current?.close();audio.current=null},[])
  const sequence=useRef(0),pending=useRef(false)
  const load=useCallback(async()=>{
    const request=++sequence.current
    const rows:FocusSession[]=[]
    for(let offset=0;;offset+=100){
      const response=await fetch('/api/focus?offset='+offset,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
      if(!response.ok)throw Error('측정 이력을 불러오지 못했어요.')
      const page:FocusSession[]=await response.json()
      rows.push(...page)
      if(page.length<100)break
    }
    if(request===sequence.current){setSessions(rows);setReady(true);setError('')}
    return rows
  },[token])

  const refresh=useCallback(()=>{void load().catch(()=>setError('측정 이력을 불러오지 못했어요.'))},[load])
  useEffect(()=>{
    refresh()
    const onVisible=()=>{if(!document.hidden)refresh()}
    document.addEventListener('visibilitychange',onVisible)
    return ()=>document.removeEventListener('visibilitychange',onVisible)
  },[refresh])
  const current=sessions.find(s=>s.ended_ms===null)
  // A restored page needs a new user gesture before it can play audio.
  const needsSound=!!current?.target_ms && !current.goal_notified
  useEffect(()=>{
    if(!needsSound)return
    window.addEventListener('pointerdown',enableSound,{once:true})
    window.addEventListener('keydown',enableSound,{once:true})
    return ()=>{window.removeEventListener('pointerdown',enableSound);window.removeEventListener('keydown',enableSound)}
  },[needsSound,enableSound])
  const command=useCallback(async(action:string,id:string,options:{title?:string;strict?:boolean;mode?:'timer'|'stopwatch';target?:number|null;plan?:string|null;logbook?:string|null}={})=>{
    if(pending.current)return
    if(action==='start' && options.target)enableSound()
    pending.current=true;setBusy(true);setError('')
    try{
      if(action==='stop' || action==='sync'){
        const watched=new Set<string>(JSON.parse(localStorage.getItem(watchedKey)??'[]'))
        watched.add(id)
        localStorage.setItem(watchedKey,JSON.stringify([...watched]))
      }
      const response=await fetch('/api/focus',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,session:id,options})})
      if(!response.ok){
        if(response.status===401)throw Error('로그인이 만료됐어요. 다시 로그인해 주세요.')
        if(action==='start' && response.status===409)throw Error('측정 시작이 충돌했어요. 진행 중인 측정을 확인하세요.')
        throw Error('측정 상태를 확인하지 못했어요. 연결을 확인한 뒤 다시 확인해 주세요.')
      }
      return (await load()).find(s=>s.id===id)
    }catch(e){await load().catch(()=>{});setError(e instanceof Error?e.message:'연결을 확인하세요.')}
    finally{pending.current=false;setBusy(false)}
  },[load,token,watchedKey,enableSound])

  useEffect(()=>{
    if(!current?.target_ms || current.goal_notified)return
    const session=current
    const goal=current.target_ms
    const controller=new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function check(){
      const remaining=goal-focusedTime(session.marks,Date.now())
      if(remaining>0){
        if(session.marks.length%2)timer=setTimeout(check,Math.min(remaining+150,2147483647))
        return
      }
      try{
        const result=await fetch('/api/focus',{method:'POST',signal:controller.signal,
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({action:'goal',session:session.id,options:{}})})
        if(!result.ok)throw Error()
        const {notify}=await result.json()
        if(controller.signal.aborted)return
        if(notify){
          setSessions(rows=>rows.map(row=>row.id===session.id?{...row,goal_notified:true}:row))
          try{
            const ctx=audio.current
            if(ctx?.state==='running'){
              const oscillator=ctx.createOscillator(), gain=ctx.createGain()
              oscillator.connect(gain);gain.connect(ctx.destination)
              gain.gain.setValueAtTime(0.12,ctx.currentTime)
              gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.3)
              oscillator.start();oscillator.stop(ctx.currentTime+0.3)
            }
            if(typeof Notification!=='undefined' && Notification.permission==='granted')new Notification('Focus 목표 도달',{body:session.title})
          }catch{/* The in-app notice remains available. */}
        }else{
          // Another tab may have claimed the goal, or the server clock may still be just short.
          timer=setTimeout(refresh,5000)
        }
      }catch{
        if(!controller.signal.aborted){setError('목표 알림을 확인하지 못했어요. 다시 시도합니다.');timer=setTimeout(check,15000)}
      }
    }
    void check()
    return ()=>{controller.abort();clearTimeout(timer)}
  },[current,refresh,token])
  return {sessions,current,ready,busy,error,refresh,command,continued,continueTimer,canStart:ready && !current && !busy}
}
export type FocusState=ReturnType<typeof useFocus>
