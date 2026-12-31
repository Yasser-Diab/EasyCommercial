module.exports=async({api,db,customer})=>{
 const project=await api('/certificates/projects','POST',{name:'Worksheet 125 rows',customer_id:customer.id},201),scope='/project-operations/projects/'+project.id;
 const document=db.run("INSERT INTO documents(document_type,document_no,operation_no,status,party_id,party_role,project,customer_name) VALUES('invoice',991130,'991130','draft',?,'customer',?,?)",[customer.id,project.name,customer.name]).lastInsertRowid;
 db.transaction(()=>{for(let i=0;i<125;i++)db.run("INSERT INTO work_items(document_id,party_id,project,description,item_count,width_cm,height_cm,total_quantity,quantity,unit,unit_code,rate,gross_total,net_total) VALUES(?,?,?,?,1,100,150,1,1,'Pcs','count',10,10,10)",[document,customer.id,project.name,'Virtual worksheet row '+String(i+1).padStart(3,'0')]);});
 await api('/documents/'+document,'PUT',{status:'approved'});await api(scope,'POST',{boq_id:document});const items=(await api(scope+'/items?all=1')).items;
 await api(scope+'/specifications','POST',{remember:false,rows:items.map((item,index)=>({id:item.id,version:item.version,category:'windows',system:'windows-8',technical:{...item.technical,leaves:2,screen_leaves:0,tag:'VT-'+String(index+1).padStart(3,'0')}}))});
 return api(scope+'/orders','POST',{source_document_id:document,include_all:true,items:items.map(item=>({item_id:item.id,quantity:1}))});
};
