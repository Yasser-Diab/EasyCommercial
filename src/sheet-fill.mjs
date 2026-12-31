// Coordinates always follow visible rows and columns, including RTL column order.
export function box(a,b=a){
  return {r0:Math.min(a.r,b.r),r1:Math.max(a.r,b.r),c0:Math.min(a.c,b.c),c1:Math.max(a.c,b.c)};
}
export function bounds(range){
  if(!range)return null;
  if(range.r0!=null)return range;
  const {rowStart:r0,rowEnd:r1,colStart:c0,colEnd:c1}=range;
  return {r0,r1,c0,c1};
}
export function extend(source,point,dx,dy){
  const vertical=point.r<source.r0||point.r>source.r1;
  const horizontal=point.c<source.c0||point.c>source.c1;
  if(!vertical&&!horizontal)return null;
  if(vertical&&(!horizontal||Math.abs(dy)>=Math.abs(dx)))return {axis:'r',end:point.r};
  return {axis:'c',end:point.c};
}
// Keep serials exact, including long IDs, zero padding, decimals and Arabic digits.
// A hyphen in B-009 separates a label and its serial. It isn't a minus sign.
function token(raw){
  const text=String(raw??'');
  const ascii=text.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16)).replace(/٫/g,'.');
  const numeric=ascii.match(/^(\s*)([+-]?\d+)(?:\.(\d+))?(\s*)$/);
  const last=numeric||ascii.match(/^([\s\S]*?)(\d+)([^\d]*)$/);
  if(!last)return null;
  const [,prefix,whole]=last,dec=numeric?.[3]||'',integer=whole.replace(/^[+-]/,'');
  const start=prefix.length,stop=start+whole.length+(dec?dec.length+1:0);
  const digit=text[start+(whole.length-integer.length)],base=digit.charCodeAt(0)-Number(integer[0]);
  return {prefix:text.slice(0,start),suffix:text.slice(stop),scale:dec.length,number:BigInt(whole+dec),
    width:integer.startsWith('0')?integer.length:1,base,plus:whole.startsWith('+'),sep:text[start+whole.length]};
}
function generator(values){
  const a=token(values[0]);
  const b=values.length>1?token(values[1]):null;
  const pair=b&&a&&b.prefix===a.prefix&&b.suffix===a.suffix;
  if(values.length>1&&!pair){
    // A repeated block can contain labels, blanks and different ID prefixes.
    const lines=values.map(v=>generator([v]));
    if(!lines.some(Boolean))return null;
    return i=>{
      const k=((i%values.length)+values.length)%values.length;
      return lines[k]?.(Math.floor(i/values.length))??values[k];
    };
  }
  if(!a)return null;
  const precision=pair?Math.max(a.scale,b.scale):a.scale;
  const unit=10n**BigInt(precision),scaled=x=>x.number*10n**BigInt(precision-x.scale);
  const start=scaled(a),step=pair?(scaled(b)-start||unit):unit;
  return i=>{
    const n=start+BigInt(i)*step,abs=n<0n?-n:n;
    const whole=String(abs/unit).padStart(a.width,'0');
    const frac=precision?(a.scale?a.sep:b.sep)+String(abs%unit).padStart(precision,'0'):'';
    const digits=(whole+frac).replace(/\d/g,d=>String.fromCharCode(a.base+Number(d)));
    return a.prefix+(n<0n?'-':a.plus?'+':'')+digits+a.suffix;
  };
}
export function planFill(source,{axis,end},read,allowed,serializable=()=>true){
  const vertical=axis==='r',other=vertical?'c':'r';
  const lo=source[axis+'0'],hi=source[axis+'1'];
  if(end>=lo&&end<=hi)return null;
  const dir=end<lo?-1:1,first=dir<0?lo-1:hi+1,period=hi-lo+1;
  const pos=(i,j)=>vertical?{r:i,c:j}:{r:j,c:i};
  const cells=[],series=[];let hasSeries=false;
  for(let j=source[other+'0'];j<=source[other+'1'];j++){
    const seed=Array.from({length:period},(_,offset)=>read(pos(lo+offset,j))??'');
    const get=serializable(pos(lo,j))?generator(seed):null;
    for(let i=first;dir*(end-i)>=0;i+=dir){
      const p=pos(i,j);if(!allowed(p))continue;
      const value=seed[((i-lo)%period+period)%period];
      const serial=get&&serializable(p)?get(i-lo):value;
      if(String(serial)!==String(value))hasSeries=true;
      cells.push({...p,value});series.push({...p,value:serial});
    }
  }
  if(!cells.length)return null;
  const range={...source,[axis+(dir<0?'0':'1')]:end};
  const {r,c}=cells.reduce((best,p)=>dir*(p[axis]-best[axis])>=0?p:best);
  return {cells,series,hasSeries,range,last:{r,c},dir,axis};
}
