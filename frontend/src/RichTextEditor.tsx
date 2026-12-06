import {useEffect,useRef} from 'react'

const allowed=new Set(['P','DIV','BR','H3','B','STRONG','I','EM','U','UL','OL','LI','BLOCKQUOTE','A'])
// 편집·읽기 양쪽에서 허용 요소만 새로 만든다. 입력 HTML의 속성이나 이벤트는 복사하지 않는다.
function cleanMarkup(value:string) {
  const source=document.createElement('template')
  source.innerHTML=value
  const output=document.createElement('div')
  function copy(parent:Node,node:Node){
    if(node.nodeType===Node.TEXT_NODE){parent.appendChild(document.createTextNode(node.textContent??''));return}
    if(!(node instanceof Element)||['SCRIPT','STYLE','IFRAME','OBJECT'].includes(node.tagName))return
    let container=parent
    if(allowed.has(node.tagName)){
      const el=document.createElement(node.tagName.toLowerCase())
      if(node.tagName==='A'){
        const href=node.getAttribute('href')??''
        if(/^https?:\/\//i.test(href)){el.setAttribute('href',href);el.setAttribute('target','_blank');el.setAttribute('rel','noopener noreferrer')}
      }
      parent.appendChild(el);container=el
    }
    node.childNodes.forEach(child=>copy(container,child))
  }
  source.content.childNodes.forEach(node=>copy(output,node))
  return output.innerHTML
}
export function RichText({value}:{value:string}){
  return <div className="blog-prose" dangerouslySetInnerHTML={{__html:cleanMarkup(value)}}/>
}
export function RichTextEditor({initial,onChange,disabled=false}:{initial:string;disabled?:boolean;onChange:(html:string)=>void}){
  const editor=useRef<HTMLDivElement>(null)
  const original=useRef(initial)
  useEffect(()=>{if(editor.current){editor.current.innerHTML=cleanMarkup(original.current);editor.current.focus()}},[])
  function update(){
    const el=editor.current
    onChange(el?.textContent?.trim()?cleanMarkup(el.innerHTML):'')
  }
  const formats=[['제목','formatBlock','h3'],['본문','formatBlock','p'],['굵게','bold'],['기울임','italic'],
    ['밑줄','underline'],['목록','insertUnorderedList'],['인용','formatBlock','blockquote'],['링크','createLink']]
  return <div className="blog-editor"><div role="toolbar" aria-label="글 서식">{formats.map(([label,cmd,arg])=>
    <button type="button" key={cmd+label} onMouseDown={e=>e.preventDefault()} onClick={()=>{
      editor.current?.focus()
      const value=cmd==='createLink'?window.prompt('연결할 https:// 또는 http:// 주소')?.trim():arg
      if(cmd==='createLink' && (!value||!/^https?:\/\//i.test(value)))return
      if(cmd==='createLink' && window.getSelection()?.isCollapsed){
        const link=document.createElement('a')
        link.href=value!;link.textContent=value!
        document.execCommand('insertHTML',false,link.outerHTML)
      }
      else document.execCommand(cmd,false,value)
      update()
    }}>{label}</button>)}</div>
    <div contentEditable={!disabled} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="글 내용"
      ref={editor} onInput={update} onDrop={e=>e.preventDefault()} onPaste={e=>{
        e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));update()
      }}/></div>
}
