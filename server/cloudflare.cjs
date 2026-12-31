const yaml = require("js-yaml");
const config = require("./update-config.json");

function feedUrl(value = config.url) {
  const raw = String(value || "").trim();
  if (!/^https:\/\/[a-z0-9.-]+(\/[a-z0-9_-]+)*\/?$/i.test(raw))
    throw new Error("اضبط رابط HTTPS للتحديثات باستخدام npm run updates:setup");
  const url = new URL(raw);
  if (url.hostname.endsWith(".r2.cloudflarestorage.com"))
    throw new Error("استخدم رابط القراءة العام وليس عنوان S3");
  return url.href.replace(/\/+$/, "") + "/";
}

function validateWindows(info) {
  const name = 'EasyCommercial-Setup-' + info?.version + '.exe';
  const file = info?.files?.[0];
  if (!/^\d+\.\d+\.\d+$/.test(info?.version) || info.files?.length !== 1 ||
      file?.url !== name || info.path !== name || file.sha512 !== info.sha512 ||
      !/^[A-Za-z0-9+/]{86}==$/.test(info.sha512) || !(file.size > 0) || info.packages)
    throw new Error("Invalid latest.yml");
  return file;
}

async function latest(platform, installedVersion, code, compare, channel='stable', track='android') {
  const base = feedUrl();
  const android = String(platform).toLowerCase().includes("android");
  const legacy=android && track==='legacy';
  const url = new URL((channel==='testing'?'beta':'latest')+(android?(legacy?'-legacy.json':'-android.json'):'.yml'),base);
  url.searchParams.set("check", Date.now());
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("Cloudflare HTTP " + response.status);
  const info = android ? await response.json() : yaml.load(await response.text(), {schema: yaml.JSON_SCHEMA});
  const file = android ? info : validateWindows(info);
  if (android && (!/^\d+\.\d+\.\d+$/.test(info.version) ||
      !Number.isSafeInteger(info.versionCode) || info.versionCode <= 0 ||
      file.url !== (legacy?'EasyCommercial-Android-Legacy-v':'EasyCommercial-Android-v') + info.version + '.apk' ||
      !/^[a-f0-9]{64}$/.test(file.sha256))) throw new Error("Invalid Android metadata");
  const downloadUrl = new URL(file.url, base).href;
  const newer = compare(info.version, installedVersion);
  return {
    currentVersion: installedVersion, installedVersion, installedVersionCode: code || null,
    latestVersion: info.version, latestVersionCode: android ? info.versionCode : null,
    updateAvailable: android && code > 0 ? newer >= 0 && info.versionCode > code : newer > 0,
    releaseName: 'Easy Commercial ' + info.version, downloadUrl, releaseUrl: downloadUrl,
    size: file.size, assetName: file.url, publishedAt: info.releaseDate || '',
    sha256: file.sha256 || '', sha512: file.sha512 || '', repository: base,
    notes:info.ec?.notes||{},mandatory:info.ec?.mandatory===true,minimumServerVersion:info.ec?.minimumServerVersion||'',channel,manifest:{version:info.version,channel}
  };
}
module.exports = {feedUrl, latest, validateWindows};
