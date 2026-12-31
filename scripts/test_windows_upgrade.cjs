// NSIS staging regression. No registry writes or real application processes.
// Run after electron-builder has provisioned its own NSIS compiler.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const cache = path.join(process.env.ELECTRON_BUILDER_CACHE || path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache'), 'nsis');
const compiler = process.env.MAKENSIS || fs.readdirSync(cache).filter(p=>/^nsis-\d/.test(p)).sort().reverse()
  .map(p=>path.join(cache,p,'makensis.exe')).find(p=>fs.existsSync(p));
assert(compiler, 'NSIS compiler required');
const template = fs.readFileSync(path.resolve('node_modules/app-builder-lib/templates/nsis/uninstaller.nsh'),'utf8');
const fn = template.match(/Function un\.atomicRMDir[\s\S]*?FunctionEnd/)[0].replaceAll('un.atomicRMDir','atomicRMDir');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'EC-test-'));
const run = (command,args,expected=0) => {
  const out = spawnSync(command,args,{cwd:dir,encoding:'utf8',windowsHide:true,timeout:30000});
  if(out.error)throw out.error;
  assert.equal(out.status,expected,command+' returned '+out.status+' '+out.stdout+' '+out.stderr);
};
const script = 'Unicode true\nRequestExecutionLevel user\nSilentInstall silent\nOutFile "probe.exe"\n' +
  '!include "LogicLib.nsh"\n!define UNINSTALL_FILENAME "Uninstall Easy Commercial.exe"\n' +
  '!include "' + path.resolve('build/installer.nsh') + '"\n' + fn + '\n' + String.raw`
Section
  InitPluginsDir
  StrCpy $INSTDIR "$EXEDIR\app"
  StrCpy $R8 "$INSTDIR"
  IfFileExists "$EXEDIR\patch" 0 test
    !insertmacro ecPrepareLegacy
    IfFileExists "$INSTDIR\resources\app.asar" +2
    SetErrorLevel 44
    IfFileExists "$INSTDIR\.ec-ln-1\keep" +2
    SetErrorLevel 45
  test:
  CreateDirectory "$PLUGINSDIR\old-install"
  Push ""
  Call atomicRMDir
  Pop $R0
  StrCmp $R0 0 success
  SetErrorLevel 43
  success:
SectionEnd
`;
const root = path.join(dir,'app');
const add = (name,content='fixture') => {
  const p=path.join(root,name);
  assert(p.startsWith(root+path.sep));
  fs.mkdirSync(path.dirname(p),{recursive:true});
  fs.writeFileSync(p,content);
};
const files=process.argv.includes('--installed-fixture') ?
  fs.readdirSync(path.join(process.env.LOCALAPPDATA,'Programs','Easy Commercial','resources','app.asar.unpacked','node_modules','@capacitor','local-notifications','android','build'),{recursive:true})
    .filter(f=>f.endsWith('.class')) :
  ['intermediates/javac/debug/compileDebugJavaWithJavac/classes/com/capacitorjs/plugins/localnotifications/LocalNotificationRestoreReceiver.class'];
assert(files.length);
const seed=()=>{
  add('resources/app.asar');
  add('.ec-ln-1/keep');
  for(const file of files) add('resources/app.asar.unpacked/node_modules/@capacitor/local-notifications/android/build/'+file);
};
try {
  fs.writeFileSync(path.join(dir,'probe.nsi'),script);
  run(compiler,['/V2','probe.nsi']);
  seed();
  const probe=path.join(dir,'probe.exe');
  run(probe,[],43);
  console.log('Reproduced old NSIS staging failure with no running application in fixture.');
  seed();
  fs.writeFileSync(path.join(dir,'patch'),'');
  run(probe,[]);
  assert.equal(fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).length,0);
  console.log('Patched staging passed ('+files.length+' legacy paths). No files left behind.');
} finally {
  if(path.dirname(dir)===path.resolve(os.tmpdir()) && path.basename(dir).startsWith('EC-test-'))fs.rmSync(dir,{recursive:true,force:true});
}
