import {useEffect,useRef,createContext,useContext} from 'react';
export const DraftActivity=createContext(true);
export const DraftTask=createContext(null);
const drafts=new Set();
const message=()=>document.documentElement.lang==='ar'?'توجد بيانات لم تُحفظ. المتابعة ستفقد هذه البيانات. هل تريد المتابعة؟':'You have unsaved data. Continuing will discard it. Continue?';
export function hasUnsavedWork(){return [...drafts].some(read=>read().dirty)}
export function confirmDiscard(){return window.confirm(message());}
export function useUnsavedChanges(dirty,{navigation=false}={}){
 const active=useContext(DraftActivity);
 const task=useContext(DraftTask);
 const state=useRef();state.current={dirty,navigation:navigation&&active,task};
 useEffect(()=>{const entry=()=>state.current;drafts.add(entry);return()=>drafts.delete(entry);},[]);
}
let listening=false;
export function installDraftProtection(){if(listening)return;listening=true;window.addEventListener('beforeunload',e=>{if([...drafts].some(d=>d().dirty)){e.preventDefault();e.returnValue='';}});document.addEventListener('click',e=>{const button=e.target.closest?.('[data-nav-id],.ops-tabs button,.pc-tabs button');if(!button||button.matches('.active,[aria-selected=true],[aria-pressed=true]')||![...drafts].some(d=>d().dirty&&d().navigation))return;if(!confirmDiscard()){e.preventDefault();e.stopImmediatePropagation();}},true);}
export function savedDraft(origin,path,method){if(!origin||!['POST','PUT','PATCH'].includes(String(method).toUpperCase())||/calculate|preview|pdf|xlsx|suggest|\/prepare|\/access|\/sessions/.test(path))return;origin.dispatchEvent(new CustomEvent('draft-saved',{bubbles:true}));}
if(typeof window!=='undefined')installDraftProtection();

// A background tab may own a dirty editor even when it is safe to switch away.
export function allowTaskClose(id,active){
 return ![...drafts].some(read=>{
   const draft=read();
   return draft.dirty&&(draft.task===id||(!draft.task&&active&&draft.navigation));
 })||confirmDiscard();
}

export function allowDraftNavigation(){return ![...drafts].some(d=>d().dirty&&d().navigation)||confirmDiscard()}
