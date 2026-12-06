export type BlogEntry={id:string; textId?:string|null; slot:number; position:number; body:string|null; photo:string|null; blockId:string|null}
export type BlogDay={title:string; starred:boolean; revision:number; undo?:{id:string;until:string}[]; entries:BlogEntry[]}
export async function blogRequest(token:string,path:string,init:RequestInit={}) {
  const res=await fetch('/api/blog/'+path,{...init,cache:'no-store',headers:{...init.headers,Authorization:'Bearer '+token}})
  if(!res.ok)throw new Error(res.status===409?'다른 창에서 기록이 바뀌었어요. 최신 기록을 불러온 뒤 다시 저장하세요.':
    res.status===413?'사진은 3MB까지 첨부할 수 있어요.':res.status===415?'JPEG, PNG, WebP 사진을 선택하세요.':
    res.status===401?'로그인이 만료됐어요.':'요청을 완료하지 못했어요. 연결을 확인하고 다시 시도하세요.')
  return res
}
