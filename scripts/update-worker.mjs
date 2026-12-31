import files from './files.json';
import {serve} from './worker-response.mjs';
export default {fetch(request,env,ctx){return serve(files,request,env,ctx)}};
