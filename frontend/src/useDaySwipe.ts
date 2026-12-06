import {useEffectEvent, useLayoutEffect, type RefObject} from 'react'

// Like Week, let the browser scroll real columns. Commit the adjacent date
// only when horizontal scrolling settles, including trackpad momentum.
export function useDaySwipe(viewport: RefObject<HTMLDivElement|null>, enabled: boolean, day:string, locked:boolean, dragging:()=>boolean, move:(days:number)=>void) {
  const isDragging=useEffectEvent(dragging)
  const turn=useEffectEvent(move)
  useLayoutEffect(()=>{
    const el=viewport.current
    if(!enabled || !el)return
    let timer:ReturnType<typeof setTimeout>
    let center=0
    let previousLeft=0
    function reset(){
      if(!el)return
      clearTimeout(timer)
      center=el.querySelector<HTMLElement>('[data-active-day]')?.offsetLeft??0
      el.scrollTo({left:center,behavior:'instant'})
      previousLeft=el.scrollLeft
    }
    function scroll(){
      if(!el || el.scrollLeft===previousLeft)return
      previousLeft=el.scrollLeft
      clearTimeout(timer)
      if(locked || isDragging()){reset();return}
      timer=setTimeout(()=>{
        const displacement=el.scrollLeft-center
        if(!isDragging() && Math.abs(displacement)>=el.clientWidth/2 && el.clientWidth>0)
          turn(Math.sign(displacement))
        else reset()
      },180)
    }
    reset()
    const observer=new ResizeObserver(reset)
    observer.observe(el)
    el.addEventListener('scroll',scroll,{passive:true})
    return ()=>{clearTimeout(timer);el.removeEventListener('scroll',scroll);observer.disconnect()}
  },[viewport,enabled,day,locked])
}
