import {createContext,useContext,useEffect,useRef,useState} from 'react'

export const RecoveryScope=createContext(null)
export function readLocal(key,fallback=null){
 try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}
}
export function saveLocal(key,value){
 try{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}
}
// Read once per mounted editor. Documents keep their version checks when resuming.
export function useRecovery(name){
 const scope=useContext(RecoveryScope)
 const key=scope&&name?scope+':recovery:'+name:null
 const [initial]=useState(()=>key?readLocal(key):null)
 const pending=useRef(null)
 const [error,failed]=useState(false)
 function flush(){
   if(!pending.current)return
   const {key,value}=pending.current
   if(!saveLocal(key,value))failed(true)
   pending.current=null
 }
 useEffect(()=>{
   window.addEventListener('pagehide',flush)
   window.addEventListener('beforeunload',flush)
   return()=>{flush();window.removeEventListener('pagehide',flush);window.removeEventListener('beforeunload',flush)}
 },[])
 function clear(){pending.current=null;if(key)saveLocal(key,null)}
 function remember(value){if(key)pending.current={key,value}}
 useEffect(()=>{const timer=setTimeout(flush,300);return()=>clearTimeout(timer)})
 return {initial,remember,clear,error,flush}
}

export function useHDLibrary(path){
 const key=useContext(RecoveryScope)+':hd-library:'+path
 const [enabled,setEnabled]=useState(()=>readLocal(key,false))
 useEffect(()=>{
   const update=e=>{if(e.detail?.key===key)setEnabled(e.detail.enabled)}
   window.addEventListener('ec-library-selection',update)
   return()=>window.removeEventListener('ec-library-selection',update)
 },[key])
 return [enabled,value=>{
   setEnabled(value)
   saveLocal(key,value)
   window.dispatchEvent(new CustomEvent('ec-library-selection',{detail:{key,enabled:value}}))
 }]
}
