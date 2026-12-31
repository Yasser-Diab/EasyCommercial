const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const { paginateCertificate } = require('../server/certificate-document-html.cjs');

async function printCertificate(inputPath, options) {
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    width: 1300,
    height: 1200,
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false,
      ...(options.cloudPrint?{partition:'ec-sandbox-print',nodeIntegration:false,webSecurity:true}:{}),
    },
  });
  try {
    if(options.cloudPrint){
      const allowed=require('node:url').pathToFileURL(inputPath).href;
      const contents=window.webContents;
      contents.session.setPermissionRequestHandler((_wc,_p,callback)=>callback(false));
      contents.session.webRequest.onBeforeRequest((req,done)=>done({cancel:req.url!==allowed&&!req.url.startsWith('data:')}));
      contents.session.webRequest.onHeadersReceived((req,done)=>done({responseHeaders:{...req.responseHeaders,
        'Content-Security-Policy':["default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'"]}}));
      contents.on('will-navigate',event=>event.preventDefault());
      contents.setWindowOpenHandler(()=>({action:'deny'}));
    }
    await window.loadFile(inputPath);
    if (options.logoPng) {
      // Excel cannot embed WebP. Decode with the same renderer as the PDF.
      const png = await window.webContents.executeJavaScript(`(async () => {
        const image = document.images[0];
        await image.decode();
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(scale * image.naturalWidth));
        canvas.height = Math.max(1, Math.round(scale * image.naturalHeight));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png').split(',')[1];
      })()`);
      return { buffer:Buffer.from(png,'base64') };
    }
    await window.webContents.executeJavaScript(`window.fitReportSignatures=(${require('../server/report-signature-layout.cjs').fitReportSignatures.toString()});true;`);
    const pagination = await window.webContents.executeJavaScript(`(${(options.payment?require('../server/certificate-studio/html.cjs').paginate:options.studio?require('../server/studio-pagination.cjs').paginate:options.isoIpc?require('../server/iso-ipc.cjs').paginate:paginateCertificate).toString()})(${JSON.stringify({
      issued: options.issued === true,
      measured: options.measured === true,
      outputMode: ['auto', 'detail_only', 'summary_details', 'multi_summary'].includes(options.outputMode) ? options.outputMode : 'auto',
      hasReceipts: options.hasReceipts === true,
    })})`);
    await window.webContents.executeJavaScript('Promise.all(Array.from(document.querySelectorAll("img"), image => image.decode().catch(() => {})))');
    if(options.studio==='html'){
      const html=await window.webContents.executeJavaScript('document.documentElement.outerHTML');
      return {buffer:Buffer.from('<!doctype html>'+html),...pagination};
    }
    const buffer = await window.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
      generateTaggedPDF: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    return { buffer, ...pagination };
  } finally {
    if (!window.isDestroyed()) window.destroy();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const [, , inputPath, outputPath, optionsPath] = process.argv;
  app.on('window-all-closed', () => {});
  async function run() {
    if (!inputPath || !outputPath || !optionsPath) throw new Error('Certificate print paths are required');
    const options = JSON.parse(await fs.readFile(optionsPath, 'utf8'));
    const { buffer, ...pagination } = await printCertificate(inputPath, options);
    await fs.writeFile(outputPath, buffer);
    process.stdout.write(JSON.stringify(pagination), () => app.exit(0));
  }
  run().catch((error) => {
    process.stderr.write(error.stack || error.message, () => app.exit(1));
  });
}

module.exports = { printCertificate };
