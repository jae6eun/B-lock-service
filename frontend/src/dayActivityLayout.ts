import type {TimelineSegment} from './block'
import {isTravelBlock} from './blockDetails'
import {placeKey} from './recordSuggestions'

type Edge={fraction:number;px:number}
type Box={left:Edge;right:Edge}
type Group={
  blocks:TimelineSegment['block'][]; start:string; end:string; place:string
  depth:number; children:Group[]; until:string; column:number
}

const partialStackLimit=3
function inset(depth:number){return Math.max(6,16-3*depth)}
const rim=4

// Edges combine a share of the available width and a fixed pixel offset.
// This keeps the exposed edge clickable at every zoom and viewport width.
function interpolate(a:Edge,b:Edge,t:number):Edge{
  return {fraction:a.fraction+(b.fraction-a.fraction)*t,px:a.px+(b.px-a.px)*t}
}
export function dayActivityLayout(segments:TimelineSegment[]){
  const groups=new Map<string,Group>()
  for(const {block} of segments){
    if(isTravelBlock(block))continue
    const start=block.startDate+'T'+block.startTime
    const end=block.endDate+'T'+block.endTime
    const place=placeKey(block.placeId,block.place)||'block:'+block.id
    const key=JSON.stringify([place,start,end])
    const existing=groups.get(key)
    if(existing)existing.blocks.push(block)
    else groups.set(key,{blocks:[block],start,end,until:end,place,depth:0,children:[],column:0})
  }
  // Compare original intervals. Clipping at midnight can make distinct intervals look equal.
  const ordered=[...groups.values()].sort((a,b)=>a.start.localeCompare(b.start)||b.end.localeCompare(a.end)||a.place.localeCompare(b.place))
  const latest=new Map<string,Group[]>()
  const roots:Group[]=[]
  for(const group of ordered){
    group.blocks.sort((a,b)=>a.id.localeCompare(b.id))
    const active=(latest.get(group.place)??[]).filter(g=>g.end>group.start)
    const previous=active.at(-1)
    const contained=active.some(g=>g.end>=group.end)
    if(previous && (previous.depth<partialStackLimit || contained)){
      group.depth=previous.depth+1
      previous.children.push(group)
    }else roots.push(group)
    active.push(group)
    latest.set(group.place,active)
  }
  const boxes=new Map<string,Box>()
  let minWidth=0
  // Measure from the leaves up. Deep containment keeps a small exposed strip;
  // a long chain of partial overlaps can restart in a neighbouring column.
  const required=new Map<Group,number>()
  for(const g of [...ordered].reverse()){
    let width=40
    for(const child of g.children){
      width=Math.max(width,inset(g.depth)+required.get(child)!+rim)
      if(child.until>g.until)g.until=child.until
    }
    required.set(g,width*g.blocks.length)
  }
  const bounds=new Map<Group,Box>()
  let batch:Group[]=[], ends:string[]=[], widest=0
  function finish(){
    const count=ends.length
    minWidth=Math.max(minWidth,count*widest)
    for(const g of batch)bounds.set(g,{left:{fraction:g.column/count,px:0},right:{fraction:(g.column+1)/count,px:0}})
    batch=[];ends=[];widest=0
  }
  for(const root of roots){
    // A column stays reserved while any of its partial overlaps continues.
    const width=required.get(root)!
    if(ends.every(end=>end<=root.start))finish()
    let col=ends.findIndex(end=>end<=root.start)
    if(col<0)col=ends.length
    root.column=col
    // Include an instant marker at its start, even when the interval is zero minutes.
    ends[col]=root.until===root.start?root.until+'!':root.until
    widest=Math.max(widest,width)
    batch.push(root)
  }
  finish()
  for(const g of ordered){
    const {left,right}=bounds.get(g)!
    for(const [i,block] of g.blocks.entries()){
      const a=interpolate(left,right,i/g.blocks.length)
      const b=interpolate(left,right,(i+1)/g.blocks.length)
      boxes.set(block.id,{left:a,right:b})
      // Equal intervals occupy separate slots. A later overlay fits a single slot.
      if(i===g.blocks.length-1)for(const child of g.children){
        bounds.set(child,{left:{...a,px:a.px+inset(g.depth)},right:{...b,px:b.px-rim}})
      }
    }
  }
  // Map order is back to front, also used for DOM painting without changing z-index layers.
  return {boxes,minWidth}
}
