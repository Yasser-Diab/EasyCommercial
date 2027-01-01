'use strict'
// Read the same approved, localized report model rendered for the PDF. This
// includes edited reports, car-specific quantities and notes, never hidden raw data.
const {parseDocument} = require('htmlparser2')
const ExcelJS = require('exceljs')
function text(node) {
  if(node.type==='text')return node.data
  if(node.name==='br')return '\n'
  if(['style','script','img','svg'].includes(node.name))return ''
  return (node.children||[]).map(text).join('')+(['p','li','div','small'].includes(node.name)?'\n':'')
}
const value=node=>text(node).replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim()
function lines(html) {
  const rows=[]
  function visit(n){
    if(['style','head','script','svg','img'].includes(n.name))return
    if(n.name==='tr'){
      const cells=(n.children||[]).filter(c=>['td','th'].includes(c.name))
      if(cells.length)rows.push({cells:cells.map(value),style:cells.some(c=>c.name==='th')?'head':n.parent.name==='tfoot'?'total':'data'})
    }else if(n.name==='dl'){
      for(const group of n.children.filter(c=>c.name==='div')){
        const cells=group.children.filter(c=>['dt','dd'].includes(c.name)).map(value)
        if(cells.length)rows.push({cells,style:'field'})
      }
    }else if(['header','h1','h2','h3','h4','p','li'].includes(n.name)||/\b(watermark|classification|signer|signature-line|signature-item)\b/.test(n.attribs?.class||'')){
      if(value(n))rows.push({cells:[value(n)],style:['h1','h2','header'].includes(n.name)?'title':'note'})
    }else{
      for(const c of n.children||[])visit(c)
    }
  }
  visit(parseDocument(html))
  return rows
}
async function workbook(html,locale){
  const ar=locale==='ar',book=new ExcelJS.Workbook()
  const rows=lines(html)
  if(!rows.length)throw Error('No report content')
  const count=rows.reduce((n,r)=>Math.max(n,r.cells.length),3)
  const sheet=book.addWorksheet(ar?'التفاصيل':'Details',{views:[{rightToLeft:ar}],pageSetup:{
    paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,orientation:count>6?'landscape':'portrait'}})
  const widths=Array.from({length:count},(_,i)=>i===0?23:i===1?37:16)
  for(const r of rows)if(r.cells.length>2)r.cells.forEach((v,i)=>widths[i]=Math.max(widths[i],Math.min(v.length+3,42)))
  widths.forEach((w,i)=>sheet.getColumn(i+1).width=w)
  let labels=[]
  for(const {cells,style} of rows){
    if(style==='head')labels=cells
    const data=cells.map((v,i)=>{
      if(['data','total'].includes(style)&&i>0&&/quantity|count|area|balance|projects|approved invoices|open orders|work items|الرصيد|المشروعات|فواتير معتمدة|أوامر مفتوحة|بنود التشغيل|المساحة|frames|leaves|screens|blades|fixed|الكمية|العدد|الحلوق|الضلف|السكاكين|السلك|الثوابت/i.test(labels[i]||'')&&/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v))return Number(v.replaceAll(',',''))
      return v.slice(0,32767)
    })
    const row=sheet.addRow(data)
    if(cells.length<=2&&cells.length<count)sheet.mergeCells(row.number,cells.length,row.number,count)
    let height=24
    data.forEach((v,i)=>{
      const cell=row.getCell(i+1),dark=style==='title'||style==='head'
      const width=i===cells.length-1?widths.slice(i).reduce((a,b)=>a+b,0):widths[i]
      height=Math.max(height,8+17*String(v).split('\n').reduce((n,s)=>n+Math.max(1,Math.ceil(s.length*1.22/width)),0))
      cell.font={name:'Arial',size:style==='title'?15:11,bold:dark||style==='total'||(style==='field'&&i===0),color:{argb:dark?'FFFFFFFF':'FF173644'}}
      cell.alignment={vertical:'middle',horizontal:style==='field'||String(v).length>22?(ar?'right':'left'):'center',wrapText:true,readingOrder:ar?'rtl':'ltr'}
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:dark?'FF17485B':style==='total'?'FFD6EBE6':row.number%2?'FFF1F6F8':'FFFFFFFF'}}
      cell.border={bottom:{style:'thin',color:{argb:'FFD4E2E9'}}}
      if(typeof v==='number')cell.numFmt='#,##0.####'
    })
    row.height=Math.min(400,height)
  }
  return Buffer.from(await book.xlsx.writeBuffer())
}
async function send(res,html,locale,name){
  const file=await workbook(html,locale)
  res.set('Cache-Control','no-store').attachment(name.replace(/\.pdf$/i,'.xlsx'))
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(file)
}
module.exports={workbook,send}

