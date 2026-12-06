import express from 'express'
import type {Response} from 'express'
import {createHash} from 'node:crypto'
import {requireUser} from './requireUser.ts'

export const blog=express.Router()
blog.use(requireUser)
const uuid=(v:unknown)=>typeof v==='string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)
const hash=(v:unknown)=>typeof v==='string' && /^[0-9a-f]{64}$/.test(v)
const integer=(v:unknown)=>Number.isSafeInteger(v) && Number(v)>=0
function remote(res:Response,path:string,method:string,body?:BodyInit,type='application/json'){
  return fetch(new URL(path,res.locals.supabaseEndpoint),{method,redirect:'error',
    headers:{...res.locals.supabaseHeaders,'Content-Type':type},body,signal:AbortSignal.timeout(20000)})
}
function rpc(res:Response,name:string,args:object){
  return remote(res,'/rest/v1/rpc/'+name,'POST',JSON.stringify(args))
}
const objectPath=(res:Response,key:string)=>'/storage/v1/object/daily-blog/'+res.locals.userId+'/'+key
async function sweep(res:Response){
  const result=await rpc(res,'daily_blog_unused',{})
  if(!result.ok)return
  const rows:{hash:string}[]=await result.json()
  if(rows.length)await remote(res,'/storage/v1/object/daily-blog','DELETE',JSON.stringify({
    prefixes:rows.filter(r=>hash(r.hash)).map(r=>res.locals.userId+'/'+r.hash)}))
}

blog.post('/photos',express.raw({type:['image/jpeg','image/png','image/webp'],limit:'3mb'}),async(req,res)=>{
  const buf=req.body
  if(!Buffer.isBuffer(buf)){res.sendStatus(415);return}
  const type=buf.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':
    buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':
    buf.toString('ascii',0,4)==='RIFF' && buf.toString('ascii',8,12)==='WEBP'?'image/webp':''
  if(!type || type!==req.get('content-type')){res.sendStatus(415);return}
  const key=createHash('sha256').update(buf).digest('hex')
  const path=objectPath(res,key)
  const upload=await remote(res,path,'POST',new Uint8Array(buf),type)
  if(!upload.ok){
    if(![400,409].includes(upload.status) || !(await remote(res,path.replace('/object/','/object/info/'),'GET')).ok){
      res.sendStatus(503);return
    }
  }
  res.json({photo:key})
})
blog.get('/photos/:key',async(req,res)=>{
  const key=req.params.key
  if(!hash(key)){res.sendStatus(400);return}
  const result=await remote(res,objectPath(res,key).replace('/object/','/object/authenticated/'),'GET')
  if(!result.ok){res.sendStatus(result.status>=500?503:404);return}
  const type=result.headers.get('content-type')?.split(';')[0]
  if(!type || !['image/jpeg','image/png','image/webp'].includes(type)){res.sendStatus(415);return}
  res.set('X-Content-Type-Options','nosniff').type(type).send(Buffer.from(await result.arrayBuffer()))
})

// Calendar cells only need the heading and star, never the journal contents.
blog.get('/travel-photos',async(req,res)=>{
  const offset=String(req.query.offset??0)
  if(!/^\d{1,9}$/.test(offset)){res.sendStatus(400);return}
  const query=new URLSearchParams({select:'trip_id,block_id,photo',user_id:'eq.'+res.locals.userId,
    order:'trip_id,starts_at,block_id,position,entry_id',limit:'100',offset})
  const result=await remote(res,'/rest/v1/travel_block_photos?'+query,'GET')
  if(!result.ok){res.sendStatus(503);return}
  res.set('Cache-Control','no-store').json(await result.json())
})

blog.get('/calendar',async(req,res)=>{
  const {from,to}=req.query
  const validDay=(day:unknown):day is string=>typeof day==='string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day
  if(!validDay(from)||!validDay(to)||to<from||Date.parse(to)-Date.parse(from)>41*86400000){res.sendStatus(400);return}
  const query=new URLSearchParams({select:'day,title,starred',user_id:'eq.'+res.locals.userId,day:'gte.'+from})
  query.append('day','lte.'+to)
  const result=await remote(res,'/rest/v1/blog_days?'+query,'GET')
  if(!result.ok){res.sendStatus(503);return}
  res.set('Cache-Control','no-store').json(await result.json())
})

blog.param('day',(req,res,next,day)=>{
  const ms=Date.parse(day+'T00:00:00Z')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day){res.sendStatus(400);return}
  next()
})
blog.get('/:day',async(req,res)=>{
  const result=await rpc(res,'daily_blog_read',{d:req.params.day})
  if(!result.ok){res.sendStatus(503);return}
  res.json(await result.json())
  void sweep(res).catch(()=>{}) // 다음 조회에서 재시도한다.
})
blog.post('/:day',express.json({limit:'256kb'}),async(req,res)=>{
  const {expected,change}=req.body??{}
  if(!integer(expected)||!change || !['meta','save','move','remove','pair','unpair','removeRow','undo'].includes(change.op) ||
    (change.op!=='meta' && !uuid(change.id)) ||
    (change.op==='pair' && !uuid(change.textId)) ||
    (change.op==='meta' && ((change.title!==undefined && (typeof change.title!=='string'||change.title.length>160)) ||
      (change.starred!==undefined && typeof change.starred!=='boolean'))) ||
    (change.op==='save' && !((typeof change.body==='string' && change.body.trim() && change.body.length<=60000 && !change.photo)||
      (hash(change.photo) && change.body==null))) || (change.blockId!=null && !uuid(change.blockId)) ||
    (change.order!==undefined && (!Array.isArray(change.order)||!change.order.every((i:{id?:string;slot?:number})=>i&&uuid(i.id)&&integer(i.slot))))){
    res.sendStatus(400);return
  }
  const result=await rpc(res,'daily_blog_write',{d:req.params.day,expected,change})
  if(!result.ok){
    const code=(await result.json().catch(()=>({}))).code
    res.sendStatus(code==='40001'||code==='23505'?409:code==='42501'?403:result.status<500?400:503);return
  }
  res.json(await result.json())
})
// 정리 요청은 DB에서 참조 여부를 다시 확인하는 Storage RLS와 FK를 거친다.
blog.delete('/photos/:key',async(req,res)=>{
  if(!hash(req.params.key)){res.sendStatus(400);return}
  const result=await remote(res,'/storage/v1/object/daily-blog','DELETE',JSON.stringify({prefixes:[res.locals.userId+'/'+req.params.key]}))
  res.sendStatus(result.ok?204:503)
})
const errorHandler:express.ErrorRequestHandler=(err,_req,res,_next)=>{
  res.sendStatus(err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:503)
}
blog.use(errorHandler)
