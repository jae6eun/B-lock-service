import type {Block} from './block'
import {dailyActivity} from './logbookActivity'

export function isReading(b:Block){
  if(b.activityType==='이동')return false
  if(b.details?.['독서 여부'])return b.details['독서 여부']==='독서'
  return b.activityType==='독서'||!!b.details?.['읽은 범위']?.trim()
}
export function touchesYear(b:Block,year:string){
  if(!year)return true
  const start=b.startDate+'T'+b.startTime,end=b.endDate+'T'+b.endTime
  const boundary=year+'-01-01T00:00'
  return b.startDate.slice(0,4)<=year && (end>boundary || start===end && start===boundary)
}
export function readingStats(blocks:Block[],year=''){
  const reading=blocks.filter(b=>isReading(b)&&touchesYear(b,year))
  const days=dailyActivity(reading)
  const inYear=[...days].filter(([day])=>day.startsWith(year))
  return {count:reading.length,days:inYear.length,minutes:inYear.reduce((sum,[,minutes])=>sum+minutes,0),dates:inYear.map(([day])=>day).sort()}
}

// Pages are inclusive. Leave prose, chapter labels and ambiguous multi-book ranges in the log.
export function readPages(blocks:Block[],total:number,ambiguous:Set<string>,prior=0){
  const ranges:[number,number][]=prior>0?[[1,Math.min(total,prior)]]:[]
  for(const block of blocks){
    if(!isReading(block)||ambiguous.has(block.id))continue
    const raw=block.details?.['읽은 범위']??''
    const parsed:[number,number][]=[]
    const pieces=raw.trim().split(/[,;\n]/)
    for(const piece of pieces){
      const match=piece.trim().match(/^(?:pp?\.\s*)?(\d+)\s*(?:쪽|페이지)?(?:\s*[-~–—]\s*(?:p\.\s*)?(\d+)\s*(?:쪽|페이지)?)?$/i)
      if(!match)break
      const first=Number(match[1]),last=Number(match[2]??match[1])
      if(!Number.isSafeInteger(last)||first<1||first>last)break
      parsed.push([first,last])
    }
    if(parsed.length===pieces.length){
      for(const [first,last] of parsed)if(first<=total)ranges.push([first,Math.min(last,total)])
    }
  }
  let end=0, pages=0
  for(const [a,b] of ranges.sort((x,y)=>x[0]-y[0])){
    pages+=Math.max(0,b-Math.max(end,a-1));end=Math.max(end,b)
  }
  return pages
}
