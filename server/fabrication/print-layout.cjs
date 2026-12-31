// Serialized into both Electron PDF paths. Labels must fit physically, without
// silently losing a description or shrinking barcode bars to make room.
function prepareFabricationLabelsPrint(){
 for(const label of document.querySelectorAll('.fabrication-label')){
  if(label.querySelector('.ticket-dimensions')){
   const top=label.querySelector('.ticket-top'),heading=label.querySelector('.ticket-heading'),parties=label.querySelector('.ticket-parties'),barcode=label.querySelector('.ticket-barcode');
   if(heading.scrollHeight>top.clientHeight+2||heading.scrollWidth>heading.clientWidth+2||parties.getBoundingClientRect().bottom>barcode.getBoundingClientRect().top-1)throw new Error('Ticket content does not fit. Choose a larger ticket size or shorten its opening description.');
   continue;
  }
  const main=label.querySelector('.ticket-main'),description=label.querySelector('.ticket-description');
  for(const selector of ['.ticket-description','.ticket-tag strong','.ticket-parties']){
   const node=label.querySelector(selector);if(!node)continue;let size=parseFloat(getComputedStyle(node).fontSize);
   for(let i=0;i<18&&(node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1)&&size>8;i++){size-=.35;node.style.fontSize=size+'px';}
  }
  for(let i=0;i<14&&main.scrollHeight>main.clientHeight+1;i++){const size=parseFloat(getComputedStyle(description).fontSize);if(size<=8)break;description.style.fontSize=(size-.35)+'px';}
  if(main.scrollHeight>main.clientHeight+1||main.scrollWidth>main.clientWidth+1||['.ticket-description','.ticket-parties'].some(selector=>{const node=label.querySelector(selector);return node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1;}))throw new Error('Ticket content does not fit. Choose a larger ticket size or shorten its opening description.');
 }
}
module.exports={prepareFabricationLabelsPrint};
