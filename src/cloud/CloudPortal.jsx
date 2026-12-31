import React,{useLayoutEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import Platform from './Platform.jsx';
import css from '../../cloud/platform.css?inline';

// Isolate the account picker styles from the EC desktop and report styles.
export default function CloudPortal({session,onOpen}){
  const [host,setHost]=useState(null);
  const [shadow,setShadow]=useState(null);
  useLayoutEffect(()=>{
    if(host)setShadow(host.shadowRoot||host.attachShadow({mode:'open'}));
  },[host]);
  return <div ref={setHost}>{shadow&&createPortal(<>
    <style>{css.replaceAll(':root',':host')+' :host{display:block;min-height:100vh} .shell{margin:0 auto;}'}</style>
    <Platform session={session} onOpen={onOpen}/>
  </>,shadow)}</div>;
}
