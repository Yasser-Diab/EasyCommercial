import React,{useState,useRef,useEffect,useContext,createContext} from 'react'
import {ArrowLeft,ArrowRight,ChevronRight,ChevronLeft} from 'lucide-react'
import {workspaceTitle} from './workspace-cards.jsx'
import {allowDraftNavigation} from './unsaved-changes.js'

const Subpage=createContext(null)
export const WorkspaceSection=Subpage.Provider
// Nested editors own their close/dirty checks, while the workspace owns the parent screens.
export function useSectionBack(label,close,level=0){
  const register=useContext(Subpage)
  const current=useRef(close)
  current.current=close
  useEffect(()=>{
    if(!register||!label)return
    return register({label,level,close:()=>current.current?.()})
  },[register,label,level])
}

const panel=()=>document.querySelector('.ec-shell>.workspace')
function rememberPosition(top){
  const el=panel()
  if(!el)return
  el.scrollTop=top
  if(!top||el.scrollTop>=top-1)return
  const observer=new MutationObserver(()=>{
    el.scrollTop=top
    if(el.scrollTop>=top-1)stop()
  })
  const stop=()=>{observer.disconnect();clearTimeout(timeout);el.removeEventListener('pointerdown',stop);el.removeEventListener('wheel',stop)}
  const timeout=setTimeout(stop,3000)
  el.addEventListener('pointerdown',stop)
  el.addEventListener('wheel',stop)
  observer.observe(el,{childList:true,subtree:true})
  return stop
}
export function useWorkspaceTrail(route,restore,language,userKey){
  const [stack,setStack]=useState([])
  const [children,setChildren]=useState([])
  const register=React.useCallback(child=>{
    setChildren(all=>[...all,child].sort((a,b)=>a.level-b.level))
    return ()=>setChildren(all=>all.filter(item=>item!==child))
  },[])
  const pending=useRef(null),live=useRef(null)
  const child=children.at(-1)
  const en=language==='en'
  const home={tab:'dashboard',scope:null,destination:null}
  function label(r){
    if(r.childLabel)return r.childLabel
    if(r.tab==='dashboard')return en?'Home':'الرئيسية'
    if(r.tab==='customers')return r.scope?.customer?.display_name||(en?'All customers':'كل العملاء')
    if(r.destination?.detail)return r.destination.number||(en?'Report tools':'أدوات التقارير')
    if(r.destination?.caption)return r.destination.caption
    if(r.tab==='entry'&&r.editing)return (en?'Edit ':'تعديل ')+r.editing
    return workspaceTitle(r.destination?.tab===r.tab?r.destination.key:r.tab,en)||r.tab
  }
  function push(overrides={}){
    const item={...route,top:panel()?.scrollTop||0,...overrides}
    setStack(old=>[...old,item])
    history.pushState({...history.state,ecStep:true},'')
    pending.current=0
  }
  function jump(index){
    if(index>=stack.length&&child){
      for(let i=children.length-1;i>=index-stack.length;i--)if(children[i].close()===false)break
      return
    }
    const target=stack[index]||home
    pending.current=target.top||0
    setStack(stack.slice(0,Math.max(index,0)))
    restore(target)
  }
  function back(){jump(stack.length+children.length-1)}
  function reset(){setStack([]);pending.current=0}
  live.current={back,stack,child,route}
  useEffect(()=>{setStack([])},[userKey])
  useEffect(()=>{
    if(pending.current===null)return
    const y=pending.current
    pending.current=null
    return rememberPosition(y)
  },[stack])
  useEffect(()=>{
    function navigate(e){
      const {stack,child,route,back}=live.current
      if(!stack.length&&!child&&route.tab==='dashboard')return
      if(e.type==='keydown'){
        if(e.defaultPrevented||!e.altKey||e.key!=='ArrowLeft')return
        e.preventDefault()
      }
      const modal=[...document.querySelectorAll('[role=dialog]:not([hidden]),dialog[open]')].filter(item=>item.getClientRects().length).at(-1)
      if(modal){
        if(e.type==='popstate')history.pushState({...history.state,ecStep:true},'')
        modal.querySelector('button[aria-label="Close"],button[aria-label="إغلاق"],.confirmation-actions button:first-child')?.click()
        return
      }
      if(!child&&!allowDraftNavigation()){
        if(e.type==='popstate')history.pushState({...history.state,ecStep:true},'')
        return
      }
      if(child&&e.type==='popstate')history.pushState({...history.state,ecStep:true},'')
      back()
    }
    window.ecWorkspaceBack=()=>{
      if(!document.querySelector('.ec-shell>.workspace'))return false
      const current=live.current
      if(!current.stack.length&&!current.child&&current.route.tab==='dashboard')return false
      navigate({type:'device'})
      return true
    }
    window.addEventListener('popstate',navigate)
    window.addEventListener('keydown',navigate)
    return ()=>{delete window.ecWorkspaceBack;window.removeEventListener('popstate',navigate);window.removeEventListener('keydown',navigate)}
  },[])
  const Back=en?ArrowLeft:ArrowRight,Next=en?ChevronRight:ChevronLeft
  const crumbs=child?[...stack,route,...children.slice(0,-1).map(c=>({tab:route.tab,childLabel:c.label}))]:stack
  const previous=crumbs.at(-1)||home
  const bar=route.tab==='dashboard'?null:<nav className="ec-context ec-trail" data-localized aria-label={en?'Breadcrumbs':'مسار التنقل'}>
    <button className="ec-back" type="button" data-nav-id={child?undefined:previous.tab} onClick={back}><Back size={17}/>{en?'Back to ':'رجوع إلى '}<bdi>{label(previous)}</bdi></button>
    <div className="ec-crumbs">{crumbs.map((item,i)=><React.Fragment key={i}>
      <button type="button" className="ec-link" data-nav-id={i<stack.length?item.tab:undefined} onClick={()=>jump(i)}><bdi>{label(item)}</bdi></button><Next size={14}/>
    </React.Fragment>)}
    <bdi aria-current="page">{child?.label||label(route)}</bdi></div>
  </nav>
  function forget(matches){setStack(old=>old.filter(item=>!matches(item)))}
  function reconcile(update){setStack(old=>old.map(update).filter(Boolean))}
  return {bar,register,push,reset,back,forget,reconcile,hasParent:!!stack.length}
}
