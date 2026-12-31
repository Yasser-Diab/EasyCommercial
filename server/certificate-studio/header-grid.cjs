// All rows share tracks. A short last row may span tracks but cannot slide
// labels between two column starts. Width requests are rounded to grid spans.
function headerGrid(meta,setup,size,maxColumns=5){
 const room=setup.width-setup.margins.left-setup.margins.right;
 const limit=Math.min(maxColumns,Math.max(1,Math.floor(room/(43*size/10))));
 let columns=Math.min(limit,Math.max(1,meta.length));
 if(meta.length===6&&columns>=3)columns=3;
 if(meta.length===7&&columns===5)columns=4;
 const rows=[];
 let used=0,row=[];
 function finish(){
   if(!row.length)return;
   if(used<columns&&!row.some(cell=>cell.field.width)){
     row.forEach((cell,i)=>{
       cell.start=Math.floor(i*columns/row.length);
       cell.span=Math.floor((i+1)*columns/row.length)-cell.start;
     });
   }
   rows.push(row);
   used=0;row=[];
 }
 for(const field of meta){
   const span=field.width?Math.max(1,Math.min(columns,Math.round(field.width*columns/100))):1;
   if(used+span>columns)finish();
   row.push({field,start:used,span});
   used+=span;
 }
 finish();
 const weights=Array.from({length:columns},()=>1);
 // For single-track fields keep the preferred width as the shared track width.
 for(const cells of rows)for(const {field,start,span} of cells){
   if(field.width&&span===1)weights[start]=Math.max(.55,field.width*columns/100);
 }
 return {columns,rows,weights};
}
module.exports={headerGrid};
