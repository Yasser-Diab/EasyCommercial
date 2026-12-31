const {parse,encode,fail,str,scopeSql}=require('../certificate-access.cjs');
const production=require('../project-operations/production.cjs');
let engine;
const load=()=>engine||(engine=import('./service.mjs'));
function initialize(db){
  require('./profile-deletion.cjs').initialize(db);
  require('./standalone.cjs').initialize(db);
  db.exec(`CREATE TABLE IF NOT EXISTS ops_fabrication_cut_defaults(system TEXT NOT NULL,frame TEXT NOT NULL,method TEXT NOT NULL,data TEXT NOT NULL,updated_by INTEGER REFERENCES users(id),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(system,frame,method));
 CREATE TABLE IF NOT EXISTS ops_fabrication_jobs(order_id INTEGER PRIMARY KEY REFERENCES ops_orders(id) ON DELETE CASCADE,version INTEGER NOT NULL,data TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ops_fabrication_revisions(id INTEGER PRIMARY KEY AUTOINCREMENT,order_id INTEGER NOT NULL REFERENCES ops_orders(id) ON DELETE CASCADE,revision INTEGER NOT NULL,data TEXT NOT NULL,created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(order_id,revision));
    CREATE TABLE IF NOT EXISTS ops_fabrication_rules(id INTEGER PRIMARY KEY AUTOINCREMENT,version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ops_fabrication_components(id INTEGER PRIMARY KEY AUTOINCREMENT,version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ops_fabrication_systems(system TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ops_fabrication_tickets(code TEXT PRIMARY KEY,identity_key TEXT NOT NULL UNIQUE,order_id INTEGER NOT NULL REFERENCES ops_orders(id) ON DELETE CASCADE,revision INTEGER NOT NULL,opening_id TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`);
}
function register({db,get,endpoint,base,order,branding,renderPdf}){
  get('/fabrication/orders',(req,access)=>{
    const scope=scopeSql(access,'p.id'),q='%'+str(req.query.q,200)+'%';
    return db.all(`SELECT o.id,o.project_id,o.reference,o.status,p.name project,c.display_name customer FROM ops_orders o JOIN cert_projects p ON p.id=o.project_id JOIN parties c ON c.id=p.customer_id WHERE o.kind='manufacturing' AND ${scope.clause} AND (o.reference LIKE ? OR p.name LIKE ? OR c.display_name LIKE ?) ORDER BY o.id DESC LIMIT 500`,[...scope.params,q,q,q]);
  });
  get('/fabrication/standalone',(req,access)=>require('./standalone.cjs').list(db,access,req.query.q));
  endpoint('post','/fabrication/standalone','ops_edit',(req,access)=>require('./standalone.cjs').create(db,access,req.body));
  get('/fabrication/library',async(req,access)=> (await load()).library(db,req.query,access.user));
  const materials=require('../material-library.cjs');
  get('/fabrication/materials',(req)=>materials.entries(db,req.query));
  get('/fabrication/accessories',(req)=>require('../company-library.cjs').entries(db,{...req.query,category_id:'accessories',limit:200}));
  endpoint('post','/fabrication/glass/calculate','ops_view',(req)=>materials.calculate(db,req.body));
  get('/fabrication/cutting-defaults',async(req)=>(await load()).getCuttingDefault(db,req.query));
  endpoint('post','/fabrication/cutting-defaults','ops_edit',async(req,access)=>(await load()).rememberCuttingDefault(db,req.body,access.user));
  get('/fabrication/preferences',(req)=>materials.preferences(db,req.query));
  endpoint('post','/fabrication/preferences','ops_edit',(req)=>materials.remember(db,req.body));
  endpoint('post','/fabrication/profiles/delete-review','ops_view',async(req,access)=>(await load()).reviewProfileDeletion(db,req.body,access.user));
  endpoint('delete','/fabrication/profiles','ops_view',async(req,access)=>(await load()).deleteProfile(db,req.body,access.user));
  get('/fabrication/tickets/:code',(req)=>{const ticket=require('./ticket-identities.cjs').lookup(db,req.params.code);const access=require('../project-operations/core.cjs').authorizeOperations(db,req,'ops_view',ticket.project_id);if(ticket.standalone_id)require('./standalone.cjs').current(db,access,ticket.standalone_id);return ticket;});
  endpoint('post','/fabrication/components','ops_edit',async(req,access)=> (await load()).saveComponent(db,req.body,access.user));
  endpoint('post','/fabrication/components/batch','ops_edit',async(req,access)=> (await load()).saveComponents(db,req.body,access.user));
  endpoint('post','/fabrication/systems','ops_edit',async(req,access)=> (await load()).saveSystem(db,req.body,access.user));
  endpoint('post','/fabrication/presets','ops_edit',async(req,access)=> (await load()).savePreset(db,req.body,access.user));
  get('/fabrication/profile-image/:image',async(req,access,id,res)=>{
    if(!/^[a-f0-9]{64}\.(png|webp)$/.test(req.params.image))fail(404,'Drawing not found');
    const file=require('node:path').join(__dirname,req.params.image.endsWith('.webp')?'data/catalogue-pages':'data/profile-images',req.params.image);
    if(!require('node:fs').existsSync(file))fail(404,'Drawing not found');
    return {data_url:'data:image/'+(req.params.image.endsWith('.webp')?'webp':'png')+';base64,'+require('node:fs').readFileSync(file).toString('base64')};
  });
  endpoint('post','/fabrication/rules','ops_edit',async(req,access)=> (await load()).saveRule(db,req.body,access.user));
  for(const standalone of [false,true]){
    const path=standalone?'/fabrication/standalone/:fabricationId':base+'/orders/:orderId/fabrication';
    const resolve=(req,access,id)=>standalone?require('./standalone.cjs').current(db,access,req.params.fabricationId):order(req,id);
    get(path,async(req,access,id)=>(await load()).job(db,resolve(req,access,id),req.query.refresh_source==='1'));
    endpoint('delete',path,'ops_edit',(req,access,id)=>standalone?require('./standalone.cjs').remove(db,access,resolve(req,access,id),req.body||{}):require('../project-operations/allowance-deletion.cjs').fabrication(db,access,resolve(req,access,id),req.body||{}),true);
    endpoint('post',path,'ops_edit',async(req,access,id)=>(await load()).save(db,resolve(req,access,id),req.body,access.user));
    endpoint('post',path+'/calculate','ops_view',async(req,access,id)=>(await load()).preview(db,resolve(req,access,id),req.body));
    endpoint('post',path+'/issue','ops_release',async(req,access,id)=>(await load()).issue(db,resolve(req,access,id),req.body,access.user));
    if(!standalone)endpoint('post',path+'/loading-components','ops_edit',async(req,access,id)=>(await load()).applyLoading(db,resolve(req,access,id),req.body,access.user));
    endpoint('post',path+'/export-jobs','ops_export',async(req,access,id)=>({...require('./bundle.cjs').start({service:await load(),db,current:resolve(req,access,id),options:req.body,branding:branding(),renderPdf,user:access.user}),export_context:require('../report-export-context.cjs').resolve(db,{path:req.originalUrl,body:{kind:'bundle'},query:{}})}));
    get(path+'/export-jobs/:jobId',(req,access,id)=>require('./bundle.cjs').status(req.params.jobId,access.user,resolve(req,access,id)),'ops_export');
    get(path+'/export-jobs/:jobId/download',(req,access,id,res)=>{const job=require('./bundle.cjs').download(req.params.jobId,access.user,resolve(req,access,id));res.set('Cache-Control','no-store').attachment(job.filename).type('application/zip').send(job.bytes);},'ops_export');
    endpoint('post',path+'/pdf','ops_export',async(req,access,id,res)=>{
      const service=await load(),current=resolve(req,access,id),output=service.output(db,current,req.body,branding());
      const renderer=require('./render-document.cjs');
      require('../report-page-setup.cjs').headers(res,renderer.setupFor(output));
      const pdf=await renderer.renderDocument(output,renderPdf,{report_language:req.body.locale==='ar'?'ar':'en',prepared_by:access.user.display_name||access.user.username});
      res.set('Cache-Control','no-store').set('Access-Control-Expose-Headers','Content-Disposition, X-Report-Page-Setup').attachment(output.filename).type('application/pdf').send(pdf);
    });
  }
}
module.exports={initialize,register};
