export const defaultTicketWidth=100;
export const defaultTicketHeight=50;

function dimension(value,fallback){
  return value==null||value===''?fallback:Number(value);
}

export function ticketPageSpec({ticketLayout='label',ticketWidth,ticketHeight}={}){
  if(ticketLayout==='sheet')return {layout:'sheet',width:210,height:297,qrSize:33};

  const width=dimension(ticketWidth,defaultTicketWidth);
  const height=dimension(ticketHeight,defaultTicketHeight);
  if(ticketLayout!=='label'||!Number.isFinite(width)||!Number.isFinite(height)||
      width<60||width>300||height<35||height>250){
    throw Object.assign(new Error('Choose a label 60–300 mm wide and 35–250 mm high.'),{code:'invalidTicketSize'});
  }
  return {layout:'label',width,height,qrSize:Math.min(height-5,width*.41,70)};
}
