const {certificateSessionUser,accessFor,fail,parse,str}=require('./certificate-access.cjs');
const directory=require('./signature-directory.cjs');
function initialize(db){db.exec("CREATE TABLE IF NOT EXISTS report_signer_profiles(document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,data TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)");}
function inherited(db,document,kind){
  const project=db.get('SELECT o.details FROM ops_projects o JOIN cert_projects p ON p.id=o.project_id WHERE p.customer_id=? AND p.name=?',[document.party_id,document.project]);
  return parse(project?.details,{}).report_signatures?.[kind]??directory.defaults(db,kind);
}
function profile(db,document){const saved=db.get('SELECT * FROM report_signer_profiles WHERE document_id=?',[document.id]);return {version:saved?.version||0,...(saved?parse(saved.data,{}):{enabled:true,people:inherited(db,document,document.document_type==='invoice'?'invoice':'quotation')})};}
function report(db,document,type,query={}){if(!document||!['offer','price_offer','invoice'].includes(type))return [];const result=profile(db,document);return query.show_signatures==='0'||!result.enabled?[]:result.people;}
function register(app,db){
  const router=require('express').Router();
  function context(req,id){if(!certificateSessionUser(db,req))fail(401,'Sign in to manage report signatures');const access=accessFor(db,req),identity=require('./report-logos.cjs').identity(db,access,id);return {access,...identity};}
  router.get('/',(req,res)=>{const c=context(req,req.query.document_id);res.json({...profile(db,c.document),directory:directory.directory(db),can_edit:Boolean(c.access.user.can_create_invoices||c.access.capabilities.includes('edit_draft')||c.access.capabilities.includes('ops_edit'))});});
  router.post('/',(req,res)=>{const c=context(req,req.body.document_id);if(!(c.access.user.can_create_invoices||c.access.capabilities.includes('edit_draft')||c.access.capabilities.includes('ops_edit')))fail(403,'Document editing permission is required');const old=profile(db,c.document);if(Number(req.body.version)!==old.version)fail(409,'Output signatures changed. Reload before saving');const people=(req.body.people||[]).map(person=>({name:str(person.name,200),title:str(person.title,200),side:person.side==='client'?'client':'company'})).filter(person=>person.name||person.title);if(people.length>40)fail(400,'Use up to 40 signers');db.run('INSERT INTO report_signer_profiles(document_id,data) VALUES(?,?) ON CONFLICT(document_id) DO UPDATE SET data=excluded.data,version=version+1',[c.document.id,JSON.stringify({enabled:req.body.enabled!==false,people})]);res.json(profile(db,c.document));});
  router.use((error,req,res,next)=>error.status?res.status(error.status).json({error:error.message}):next(error));
  app.use('/api/report-signers',router);
}
module.exports={initialize,register,profile,report};
