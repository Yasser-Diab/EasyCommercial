const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { version } = require('../package.json');
const { createServer } = require('../server/index.cjs');

function requestJson(port, route) {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}${route}`, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        try {
          resolve({ status: response.statusCode, data: JSON.parse(body) });
        } catch (error) {
          reject(error);
        }
      });
    }).on('error', reject);
  });
}

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'am-version-route-'));
  const originalFetch = global.fetch;
  const config = require('../server/update-config.json');
  config.url = 'https://updates.example.invalid/easy/';
  const {feedUrl,validateWindows} = require('../server/cloudflare.cjs');
  assert.throws(() => feedUrl('http://example.org'));
  assert.throws(() => feedUrl('https://example.org/?token=123'));
  const name = 'EasyCommercial-Setup-2.0.0.exe';
  const sha512 = Buffer.alloc(64).toString('base64');
  const info = {version:'2.0.0', path:name, sha512, files:[{url:name,size:123,sha512}]};
  assert.throws(()=>validateWindows({...info,files:[{...info.files[0],url:'https://other.example/file.exe'}]}));
  global.fetch = async (url) => {
    assert.equal(url.origin, 'https://updates.example.invalid');
    if(url.pathname === '/easy/latest-android.json') return Response.json({
      version:'2.0.0',versionCode:2000000,url:'EasyCommercial-Android-v2.0.0.apk',sha256:'a'.repeat(64)
    });
    assert.equal(url.pathname,'/easy/latest.yml');
    return new Response(require('js-yaml').dump(info));
  };

  let api;
  let httpServer;
  try {
    api = await createServer({ dataDir, port: 0 });
    httpServer = await api.listen(0, '127.0.0.1');
    const port = httpServer.address().port;
    const health = await requestJson(port, '/api/health');
    assert.equal(health.data.serverVersion, version);
    assert.equal(health.data.databaseSchemaVersion, 13);

    const oldDevice = await requestJson(
      port,
      '/api/update/latest?platform=win32&installed_version=1.4.2',
    );
    const currentDevice = await requestJson(
      port,
      '/api/update/latest?platform=win32&installed_version=2.0.0',
    );
    assert.equal(oldDevice.data.installedVersion, '1.4.2');
    assert.equal(oldDevice.data.latestVersion, '2.0.0');
    assert.equal(oldDevice.data.updateAvailable, true);
    assert.equal(currentDevice.data.installedVersion, '2.0.0');
    assert.equal(currentDevice.data.updateAvailable, false);
    assert.equal(oldDevice.data.downloadUrl,config.url+name);
    const mobile = await requestJson(port,'/api/update/latest?platform=android&installed_version=1.9.0&version_code=1009000');
    assert.equal(mobile.data.updateAvailable,true);
    assert.equal(mobile.data.downloadUrl,config.url+'EasyCommercial-Android-v2.0.0.apk');
    global.fetch = async()=>new Response('',{status:404});
    const missing = await requestJson(port,'/api/update/latest?platform=win32');
    assert.equal(missing.status,502);
    assert.equal(missing.data.updateAvailable,false);
  } finally {
    await new Promise((resolve) => httpServer?.close(resolve) || resolve());
    await api?.close?.();
    global.fetch = originalFetch;
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  console.log('Per-device update route and database schema version verified.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
