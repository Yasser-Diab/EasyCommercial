const pageSetup=require('../report-page-setup.cjs');
function setupFor(output){return output.page_setup||pageSetup.current()||pageSetup.inferred(output.html,true);}
async function renderDocument(output,renderPdf,metadata={}){
 const setup=setupFor(output),raw=await pageSetup.run(setup,()=>renderPdf(output.html,{landscape:true,...metadata,...output.print_options}));
 return output.page_setup?await pageSetup.fitPdf(raw,output.page_setup):raw;
}
module.exports={setupFor,renderDocument};
