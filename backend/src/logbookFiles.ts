import express from 'express'
import type {Response} from 'express'
import {requireUser} from './requireUser.ts'

const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
const bucket = '/storage/v1/object/logbook-files'
const office = 'application/vnd.openxmlformats-officedocument.'
const types: Record<string,[string,string]> = {
  pdf:['application/pdf','%PDF-'],hwp:['application/x-hwp','d0cf11e0a1b11ae1'],
  docx:[office+'wordprocessingml.document','word/document.xml'],pptx:[office+'presentationml.presentation','ppt/presentation.xml'],
  xlsx:[office+'spreadsheetml.sheet','xl/workbook.xml'],png:['image/png','89504e470d0a1a0a'],
  jpg:['image/jpeg','ffd8ff'],jpeg:['image/jpeg','ffd8ff'],gif:['image/gif','GIF8'],webp:['image/webp','WEBP'],
}
function fileType(name:string,data:Buffer){
  const ext=name.split('.').pop()?.toLowerCase()??''
  const type=Object.hasOwn(types,ext)?types[ext]:null
  if(!type)return null
  const [mime,signature]=type
  if(mime.startsWith(office)){
    if(!data.subarray(0,4).equals(Buffer.from('504b0304','hex')))return null
    const entry=Buffer.from(signature)
    const header=Buffer.from('504b0102','hex')
    for(let i=data.indexOf(header);i>=0 && i+46<=data.length;i=data.indexOf(header,i+4)){
      const length=data.readUInt16LE(i+28)
      if(length===entry.length && data.subarray(i+46,i+46+length).equals(entry))return mime
    }
    return null
  }
  if(ext==='hwp' && !data.includes(Buffer.from('FileHeader','utf16le')))return null
  if(ext==='webp')return data.subarray(0,4).toString()==='RIFF' && data.subarray(8,12).toString()==='WEBP'?mime:null
  const prefix=Buffer.from(signature,/^[0-9a-f]+$/.test(signature)?'hex':'ascii')
  return data.subarray(0,prefix.length).equals(prefix)?mime:null
}
class FileError extends Error {
  status:number
  constructor(status:number,message:string){super(message);this.status=status}
}
async function upstream(res:Response,path:string,options:RequestInit={}){
  return fetch(new URL(path,res.locals.supabaseEndpoint),{...options,redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{...res.locals.supabaseHeaders,...options.headers}})
}
async function rest(res:Response,query:string,method='GET',body?:object){
  const result=await upstream(res,'/rest/v1/'+query,{method,headers:{'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(body)})
  if(!result.ok)throw new FileError(503,'첨부 자료 정보를 확인하지 못했어요. 다시 시도하세요.')
  return await result.json() as {id:string;filename:string;bytes:number;object_path:string;removing:boolean}[]
}
function filter(res:Response,book:string,id?:string){
  return 'user_id=eq.'+res.locals.userId+'&archive_id=eq.'+book+(id?'&id=eq.'+id:'')
}
async function removeFile(res:Response,book:string,id:string){
  const query='logbook_files?'+filter(res,book,id)
  const [file]=await rest(res,query,'PATCH',{removing:true})
  if(!file)return
  const result=await upstream(res,bucket,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[file.object_path]})})
  if(!result.ok)throw new FileError(503,'파일 삭제를 완료하지 못했어요. 다시 시도하세요.')
  await rest(res,query,'DELETE')
}
export async function cleanLogbookFiles(res:Response,book:string){
  for(;;){
    const files=await rest(res,'logbook_files?'+filter(res,book)+'&select=id&limit=50')
    if(!files.length)return
    for(const file of files)await removeFile(res,book,file.id)
  }
}
export const logbookFiles=express.Router()
logbookFiles.use(requireUser)
logbookFiles.get('/',async(req,res)=>{
  const offset=String(req.query.offset??'0')
  if(!/^\d{1,9}$/.test(offset)){res.sendStatus(400);return}
  res.json(await rest(res,'available_logbook_files?user_id=eq.'+res.locals.userId+'&select=id,archive_id,filename,bytes,created_at&order=id&limit=100&offset='+offset))
})
logbookFiles.use('/:book/:id',async(req,res,next)=>{
  const {book,id}=req.params
  if(!uuid.test(book)||!uuid.test(id)){res.sendStatus(400);return}
  const rows=await rest(res,'archives?id=eq.'+book+'&kind=eq.collection&user_id=eq.'+res.locals.userId+'&select=id')
  if(!rows.length){res.sendStatus(404);return}
  next()
})
logbookFiles.put('/:book/:id',express.raw({type:'application/octet-stream',limit:'10mb',inflate:false}),async(req,res)=>{
  const {book,id}=req.params
  let name=''
  try{name=decodeURIComponent(req.get('X-Filename')??'')}catch{/* invalid name */}
  const data=req.body
  if(!name.trim()||name.length>200||/[\/\\\p{Cc}]/u.test(name)||!Buffer.isBuffer(data)||data.length<2){res.sendStatus(400);return}
  const mime=fileType(name,data)
  if(!mime)throw new FileError(415,'파일 형식과 확장자를 확인하세요.')
  const query=filter(res,book,id)
  let [row]=await rest(res,'logbook_files?'+query)
  if(row){
    if(row.filename!==name||row.bytes!==data.length||row.removing)throw new FileError(409,'첨부 등록 상태를 확인하세요.')
    if((await rest(res,'available_logbook_files?'+query)).length){res.sendStatus(201);return}
  }else{
    const reserved=await rest(res,'logbook_files','POST',{id,archive_id:book,filename:name,bytes:data.length})
    row=reserved[0]
  }
  const result=await upstream(res,bucket+'/'+row.object_path,{method:'POST',headers:{'Content-Type':mime},body:new Uint8Array(data)})
  if(!result.ok && !(await rest(res,'available_logbook_files?'+query)).length)
    throw new FileError(503,'업로드를 완료하지 못했어요. 같은 파일로 다시 시도하세요.')
  res.sendStatus(201)
})
logbookFiles.get('/:book/:id',async(req,res)=>{
  const [file]=await rest(res,'logbook_files?'+filter(res,req.params.book,req.params.id))
  if(!file){res.sendStatus(404);return}
  const result=await upstream(res,'/storage/v1/object/authenticated/logbook-files/'+file.object_path)
  if(!result.ok)throw new FileError(503,'파일을 내려받지 못했어요.')
  res.set({'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.filename)})
  res.send(Buffer.from(await result.arrayBuffer()))
})
logbookFiles.delete('/:book/:id',async(req,res)=>{
  await removeFile(res,req.params.book,req.params.id)
  res.sendStatus(204)
})
logbookFiles.use(((err,_req,res,_next)=>{
  const status=err instanceof FileError?err.status:err.type==='entity.too.large'?413:503
  res.status(status).json({error:err instanceof FileError?err.message:status===413?'파일당 10 MiB까지 첨부할 수 있어요.':'첨부 자료 요청에 실패했어요. 다시 시도하세요.'})
}) satisfies express.ErrorRequestHandler)
