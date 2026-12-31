import {useUnsavedChanges} from './unsaved-changes.js';
import {useEffect,useRef,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import './settings-category.css';

export default function SettingsCategory({id,title,description,icon:Icon,children,onOpenChange}){
  const [open,setOpen]=useState(()=>{try{return localStorage.getItem('settingsCategory:'+id)==='open';}catch{return false;}});
  useEffect(()=>{onOpenChange?.(open)},[open,onOpenChange]);
  const [mounted,setMounted]=useState(open),[dirty,setDirty]=useState(false),root=useRef(null);useUnsavedChanges(dirty,{navigation:true});
  useEffect(()=>{const clear=()=>setDirty(false),node=root.current;node?.addEventListener('draft-saved',clear);return()=>node?.removeEventListener('draft-saved',clear);},[]);
  return <details ref={root} onInputCapture={()=>{if(id!=="updates")setDirty(true)}} onChangeCapture={()=>{if(id!=="updates")setDirty(true)}} className="settings-category" data-settings-category={id} open={open} onToggle={event=>{
    const next=event.currentTarget.open;setOpen(next);if(next)setMounted(true);try{localStorage.setItem('settingsCategory:'+id,next?'open':'closed');}catch{}
  }}>
    <summary><span className="settings-category-icon">{Icon&&<Icon size={21}/>}</span><span className="settings-category-heading"><h2>{title}</h2><span>{description}</span></span><ChevronDown className="settings-category-chevron" size={18}/></summary>
    <div className="settings-category-content">{mounted&&children}</div>
  </details>;
}
