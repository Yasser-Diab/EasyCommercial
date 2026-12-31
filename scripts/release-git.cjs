'use strict';
// Only the EasyCommercial checkout may be published. Do not stage a parent
// repository, generated binaries, runtime data or the machine signing identity.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=fs.realpathSync(path.resolve(__dirname,'..'));
const version=require('../package.json').version;
function git(args,options={}){
  const result=spawnSync('git',['--literal-pathspecs',...args],{
    cwd:root,encoding:'utf8',maxBuffer:32*1024*1024,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'},...options
  });
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Git '+args[0]+' failed. Check access, conflicts and branch history. '+(result.stderr||'').replace(/https?:\/\/[^/\s]*@/g,'https://'));
  return result.stdout;
}
const list=args=>git(args).split('\0').filter(Boolean);
const head=()=>git(['rev-parse','HEAD']).trim();
const changed=()=>[...new Set([
  ...list(['diff','--name-only','--no-renames','-z','HEAD']),
  ...list(['diff','--cached','--name-only','--no-renames','-z']),
  ...list(['ls-files','--others','--exclude-standard','-z'])
])];
function guard(){
  const top=fs.realpathSync(git(['rev-parse','--show-toplevel']).trim());
  if(top!==root||git(['branch','--show-current']).trim()!=='main')throw Error('Run in the EasyCommercial main checkout.');
  for(const flags of [[],['--push']]){
    const url=git(['remote','get-url',...flags,'--all','origin']).trim();
    if(!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)Yasser-Diab\/EasyCommercial(?:\.git)?$/i.test(url))
      throw Error('Expected one origin pointing at github.com/Yasser-Diab/EasyCommercial.');
  }
  for(const ref of ['MERGE_HEAD','REVERT_HEAD','CHERRY_PICK_HEAD','rebase-apply','rebase-merge']){
    if(fs.existsSync(path.resolve(root,git(['rev-parse','--git-path',ref]).trim())))throw Error('Finish the current Git operation first.');
  }
}
function checkFile(file,source){
  const sourceDir=/^(?:src|server|electron|config|scripts|cloud|deployment|android|build|\.github)\//;
  const rootFile=/^(?:\.gitignore|README\.md|ENTRY GRID\.md|Cloudflare-AR\.txt|npm shortcuts\.txt|index\.html|package(?:-lock)?\.json|capacitor\.config\.json|electron-builder\.variant\.cjs|vite\.config\.js)$/;
  const extension=/\.(?:bat|cjs|css|gitignore|gradle|html|ico|java|js|json|jsx|md|mjs|nsh|png|pro|properties|ps1|py|sql|svg|ts|tsx|txt|webp|xml|ya?ml)$/i;
  const privateFile=/(^|\/)(?:\.env|\.dev\.vars|\.ec-signing|\.wrangler|local\.properties|google-services\.json|node_modules|tmp|backups?|private|credentials?|secrets?|\.npmrc)(?:[.\/_-]|$)/i;
  if((!rootFile.test(file)&&!(sourceDir.test(file)&&extension.test(file)))||privateFile.test(file))
    throw Error('Review file before release. Outside the public source list: '+file);
  const local=path.join(root,file);
  if(!source&&!fs.existsSync(local))return; // tracked deletion
  if(!source&&(fs.lstatSync(local).isSymbolicLink()||!fs.realpathSync(local).startsWith(root+path.sep)))
    throw Error('Refusing linked file '+file);
  const data=source?git(['show',source+':'+file],{encoding:'buffer'}):fs.readFileSync(local);
  if(data.length>10*1024*1024)throw Error('Review large file '+file);
  if(/\.(?:ico|webp|png)$/i.test(file))return;
  const secret=/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?:github_pat_|gh[pousr]_)[a-zA-Z0-9_]{30,}|(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN|storePassword|keyPassword|client_secret|refresh_token)["']?\s*[:=]\s*["'][^"'$\s]{10,}["']|https?:\/\/[^/\s:@]+:[^/\s@]{6,}@/i;
  if(data.includes(0)||secret.test(data.toString('utf8')))throw Error('Review binary or possible credential in '+file);
}
function upstream(){
  git(['fetch','--no-tags','origin','refs/heads/main:refs/remotes/origin/main']);
  git(['merge-base','--is-ancestor','origin/main','HEAD']);
  // Inspect outgoing commits, including a sensitive file added then removed.
  for(const rev of git(['rev-list','origin/main..HEAD']).trim().split('\n').filter(Boolean)){
    for(const file of list(['diff-tree','--root','-m','--no-commit-id','--name-only','-z','-r','--diff-filter=ACMRT',rev]))
      checkFile(file,rev);
  }
}
function clean(){
  if(changed().length)throw Error('Source changed during release. Check git status and rebuild.');
}
function main(command){
  guard();
  const record=path.resolve(root,git(['rev-parse','--git-path','easycommercial-build']).trim());
  if(command==='check'||command==='snapshot'){
    upstream();
    const files=changed();
    for(const file of files)checkFile(file);
    if(command==='check'){
      git(['push','--dry-run','origin','HEAD:refs/heads/main']);
      console.log('GitHub main ready. Reviewed '+files.length+' changed source paths.');
      return;
    }
    if(files.length){
      git(['add','-A','--pathspec-from-file=-','--pathspec-file-nul'],{input:files.join('\0')+'\0'});
      if(list(['diff','--cached','--name-only','-z']).length)
        git(['commit','-m','Release EasyCommercial '+version]);
    }
    clean();
    fs.writeFileSync(record,version+' '+head());
    console.log('Building EasyCommercial '+version+' at '+head());
    return;
  }
  if(command!=='verify'&&command!=='push')throw Error('Expected check, snapshot, verify or push.');
  clean();
  const commit=head();
  if(!fs.existsSync(record)||fs.readFileSync(record,'utf8')!==version+' '+commit)
    throw Error('Build commit mismatch. Run npm run app from the source checkout.');
  upstream();
  if(command==='verify')return console.log('Verified build commit '+commit);
  git(['push','origin',commit+':refs/heads/main']);
  if(git(['ls-remote','origin','refs/heads/main']).split(/\s/)[0]!==commit)throw Error('Could not verify origin/main after push.');
  clean();
  console.log('GitHub main verified at '+commit);
}
if(require.main===module){
  try{main(process.argv[2])}catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={checkFile};
