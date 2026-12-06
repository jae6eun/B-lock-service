import express from 'express'
import { requireUser } from './requireUser.ts'

export const focus = express.Router()
focus.use(requireUser, express.json({limit:'8kb'}))
focus.all('/', async (req,res) => {
  const {supabaseEndpoint,supabaseHeaders,userId}=res.locals
  const command=req.method==='POST'
  if (!command && req.method!=='GET') {res.sendStatus(405);return}
  const url=new URL(command?'/rest/v1/rpc/focus_command':'/rest/v1/rpc/focus_page',supabaseEndpoint)
  let payload=req.body
  if (command) {
    const {action,session,options}=req.body ?? {}
    if (Object.keys(req.body ?? {}).some(key=>!['action','session','options'].includes(key)) || !['start','pause','resume','stop','sync','goal'].includes(action) || typeof session!=='string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(session) || !options || typeof options!=='object' || Array.isArray(options) ||
      Object.keys(options).some(key=>action!=='start'||!['title','strict','target','mode','plan','logbook'].includes(key)) ||
      (action==='start' && (typeof options.title!=='string' || !options.title.trim() || options.title.length>160 ||
       typeof options.strict!=='boolean' || (options.mode!==undefined && !['timer','stopwatch'].includes(options.mode)) || (options.mode==='timer' && options.target==null) || (options.target!=null && (!Number.isSafeInteger(options.target)||options.target<60000))))) {
      res.sendStatus(400);return
    }
    if(action==='goal'){url.pathname='/rest/v1/rpc/claim_focus_goal';payload={session}}
  } else {
    const offset=req.query.offset??'0'
    if(typeof offset!=='string'||!/^\d{1,9}$/.test(offset)){res.sendStatus(400);return}
    url.searchParams.set('select','id,user_id,title,strict_mode,target_ms,plan_id,logbook_id,marks,ended_ms,recorded,mode,goal_notified')
    payload={page_offset:Number(offset)}
  }
  try {
    const response=await fetch(url,{method:'POST',headers:{...supabaseHeaders,'Content-Type':'application/json'},
      body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(8000)})
    if(!response.ok){res.sendStatus([400,401,403,404,409].includes(response.status)?response.status:503);return}
    if(req.body?.action==='goal' && command){res.json({notify:(await response.json())===true});return}
    if(command){res.sendStatus(204);return}
    const rows=await response.json()
    if (!Array.isArray(rows) || rows.some(row=>row?.user_id!==userId)) {res.sendStatus(503);return}
    res.json(rows.map(({user_id: _owner,...session})=>session))
  } catch {res.sendStatus(503)}
})
