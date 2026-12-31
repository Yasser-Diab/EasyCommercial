const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const ExcelJS = require("exceljs");
const {statementProjectLabel} = require("../server/document-locations.cjs");

module.exports = async ({api, db, origin, user}) => {
  const out = path.resolve("tmp/statement-location-211");
  await fs.mkdir(out, {recursive:true});
  const project = "المدرسة الإنجليزية";
  const name = "Location sample 211";
  const party = await api("/certificates/customers", "POST", {name}, 201);
  const cases = [
    [[["مبنى أ","الدور الأول"],["مبنى أ","الدور الأول"]], "مبنى أ - الدور الأول"],
    [[["B2","U1"],["b2 ","U2"],["B2","U3"]], "B2 - U1 / U2 / U3"],
    [[["B3","11"],["B3","12"],["B3","13"],["B3","14"]], "B3"],
    [[["A","الدور الثاني"],["B","الدور الثاني"],["C","الدور الثاني"],["D","الدور الثاني"]], "الدور الثاني"],
    [[["A","1"],["B","2"],["C","3"],["D","4"]], ""],
    [[["A","101"],["B","202"]], "A - 101\nB - 202"],
    [[["برج ٧ / الدور الخامس / شقة ٣",""]], "برج ٧ - الدور الخامس / شقة ٣"],
    [[["","الدور الأرضي"]], "الدور الأرضي"],
    [[["",""]], ""],
  ];
  const expected = cases.map(([,location])=>[project, location].filter(Boolean).join("\n"));
  let debit = 0;
  const ids = [];
  for (const [i,[pairs]] of cases.entries()) {
    const id = db.run("INSERT INTO documents(document_type,document_no,operation_no,status,party_id,customer_name,project,building_unit,entry_date) VALUES(?,?,?,'approved',?,?,?,?,?)",
      [i === 6 ? "price_offer":"invoice", 91800+i, "09180"+i, party.id, name, project, pairs[0][0], "2026-10-0"+(i+1)]).lastInsertRowid;
    ids.push(id);
    for (const [building, unit] of pairs) {
      db.run("INSERT INTO work_items(document_id,party_id,project,building_unit,floor_apartment,work_type,quantity,gross_total,net_total) VALUES(?,?,?,?,?,'توريد وتركيب ألومنيوم',1,1250,1250)",[id,party.id,project,building,unit]);
      debit += 1250;
    }
  }
  db.run("INSERT INTO work_items(document_id,building_unit,net_total,deleted_at) VALUES(?,'deleted',999,CURRENT_TIMESTAMP)", [ids[0]]);
  db.run("INSERT INTO work_items(document_id,party_id,project,collection_amount,entry_date) VALUES(?,?,?,150,'2026-10-10')", [ids[0],party.id,project]);
  db.run("INSERT INTO work_items(document_id,party_id,project,building_unit,floor_apartment,collection_amount,entry_date) VALUES(?,?,?,'Tower 3','F4',250,'2026-10-11')", [ids[1],party.id,project]);
  expected.push(project,project+"\nTower 3 - F4");
  const q = new URLSearchParams({party_id:party.id,project,report_language:"ar"});
  for (const type of ["statement","tax-statement","non-tax-statement"]) {
    const data = await api("/documents/"+type+"?"+q);
    assert.deepEqual(data.statementRows.map(row=>row.project_label), expected);
    assert.equal(data.project,project);
    assert.equal(data.building_unit,"");
    assert.ok(data.statementRows.every(row=>row.project===project));
    assert.equal(data.totals.debit,debit);
    assert.equal(data.totals.credit,400);
    assert.equal(data.statementRows.at(-1).balance,debit-400);
  }
  const filtered=await api("/documents/statement?"+new URLSearchParams({party_id:party.id,project:"B"}));
  assert.equal(filtered.statementRows.find(row=>row.document_id===ids[4]).project_label,project);
  assert.equal(statementProjectLabel({project,building_unit:"T6 / 7"}),project+"\nT6 - 7");
  assert.equal(statementProjectLabel({project,building_unit:"T6"},[{floor_apartment:"2"}]),project+"\nT6 - 2");
  assert.equal(statementProjectLabel({project},[{building_unit:"T6",floor_apartment:"T6 / 2"}]),project+"\nT6 - 2");
  const resource = async (format,lang="ar")=>{
    q.set("report_language", lang);
    const r = await fetch(origin+"/api/documents/statement/"+format+"?"+q, {headers:{Authorization:"Bearer "+user.certificate_session}});
    if (!r.ok) throw Error((await r.text()).slice(0,500));
    return Buffer.from(await r.arrayBuffer());
  };
  const html = (await resource("html")).toString();
  assert.ok(html.includes("<bdi>"+project+"</bdi><br><bdi>مبنى أ - الدور الأول</bdi>"));
  assert.ok((await resource("xml")).toString().includes(project+"&#10;مبنى أ - الدور الأول"));
  const xlsx=await resource("xlsx");
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(xlsx);
  const sheet=wb.worksheets[0];
  const rows=sheet.getRows(1,sheet.rowCount).filter(row=>String(row.getCell(1).value).startsWith("2026-10-"));
  assert.deepEqual(rows.map(row=>row.getCell(3).value),expected);
  assert.ok(rows.every(row=>row.getCell(3).alignment.wrapText));
  await fs.writeFile(path.join(out,"statement-ar.xlsx"),xlsx);
  for(const lang of ["ar","en"])await fs.writeFile(path.join(out,"statement-"+lang+".pdf"),await resource("pdf",lang));
  console.log("Statements passed: project on top, 1–3 pairs, 4+ shared fields, full bill with filters, legacy fields, deleted rows, payment separation, unchanged balances, PDF, XLSX and XML.");
};
if(require.main===module){
  const result=require("node:child_process").spawnSync(process.execPath,[require.resolve("./test_vehicle_shipments.cjs")],{stdio:"inherit",env:{...process.env,AM_SHIPMENT_QA_HOOK:__filename}});
  process.exitCode=result.status??1;
}
