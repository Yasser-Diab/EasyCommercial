import {gridView,scrollChain} from './sheet-gestures.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// Only inspect content under the candidate icon, never the entire sheet.
// This keeps the icon out of the next row's text, editor and dropdown.
function occupied(x,y,badge){
  const hit=document.elementFromPoint(x,y);
  if(!hit||hit===badge||badge.contains(hit))return false;
  const cell=hit.closest('[data-sr][data-sc],td,th');
  if(!cell)return !!hit.closest('button,a,input,textarea,select,[role=toolbar],[role=menu]');
  const overlaps=r=>r.left<x+7&&r.right>x-7&&r.top<y+7&&r.bottom>y-7;
  for(const child of cell.querySelectorAll('button,input,textarea,select,.ec-sheet-grip')){
    if(overlaps(child.getBoundingClientRect())&&(child.matches('button,select,.ec-sheet-grip')||child.value))return true;
  }
  if(!cell.textContent.trim())return false;
  const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT),range=document.createRange();
  for(let text=walker.nextNode();text;text=walker.nextNode()){
    if(!text.data.trim())continue;
    range.selectNodeContents(text);
    if(Array.from(range.getClientRects()).some(overlaps))return true;
  }
  return false;
}

export function placeBadge(node,host,cell,plan,rtl){
  node.hidden=true;
  if(!cell||!cell.isConnected||!host.clientWidth)return;
  const rect=cell.getBoundingClientRect();
  const {left,right,top,bottom}=gridView(host,scrollChain(host));
  const x0=Math.max(left,rect.left),x1=Math.min(right,rect.right);
  const y0=Math.max(top,rect.top),y1=Math.min(bottom,rect.bottom);
  if(x1<=x0||y1<=y0)return;
  const hit=document.elementFromPoint((x0+x1)/2,(y0+y1)/2);
  if(!cell.contains(hit)&&!cell.closest('td')?.contains(hit))return;
  const vertical=plan.axis==='r',up=vertical&&plan.dir<0;
  const atLeft=vertical?rtl:rtl===(plan.dir>0);
  const edge=vertical?(up?rect.top:rect.bottom):(atLeft?rect.left:rect.right);
  const along=(lo,hi,reverse)=>[12,28,46,(hi-lo)/2,hi-lo-14].map(d=>reverse?hi-d:lo+d);
  const v=window.visualViewport,originX=v?.offsetLeft||0,originY=v?.offsetTop||0;
  const maxX=originX+(v?.width||innerWidth)-9,maxY=originY+(v?.height||innerHeight)-9;
  const positions=[];
  if(vertical){
    const y=edge+(up?-12:12);
    for(const x of along(x0,x1,!atLeft))positions.push([x,y]);
    positions.push([x0-12,y],[x1+12,y],[left+10,y],[right-10,y]);
  }else{
    const x=edge+(atLeft?-12:12);
    for(const y of along(y0,y1,true))positions.push([x,y]);
    positions.push([x,y1+12],[x,y0-12]);
  }
  // In a dense sheet or at the very edge, use a clear part of the frame.
  // Do not cover the source or hide the command when the last row fills the view.
  const anchorX=atLeft?x0+12:x1-12,anchorY=up?y0-12:y1+12;
  positions.push([anchorX,up?top-11:bottom+11],[left-11,anchorY],[right+11,anchorY]);
  const visible=positions.filter(([x,y])=>x>=originX+9&&x<=maxX&&y>=originY+9&&y<=maxY);
  const [x,y]=visible.find(([x,y])=>!occupied(x,y,node))||visible[0]||
    [clamp(anchorX,originX+9,maxX),clamp(anchorY,originY+9,maxY)];
  // Global themes disable transforms on every button. Direct coordinates work
  // with that rule, and also account for a containing dialog with its own origin.
  node.style.left='0px';node.style.top='0px';node.hidden=false;
  const base=node.getBoundingClientRect();
  const sx=base.width/node.offsetWidth||1,sy=base.height/node.offsetHeight||1;
  node.style.left=((x-base.left-base.width/2)/sx)+'px';
  node.style.top=((y-base.top-base.height/2)/sy)+'px';
}
