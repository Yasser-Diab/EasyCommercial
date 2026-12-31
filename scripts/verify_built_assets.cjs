const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const target = path.resolve(root, process.argv[2] || "dist");
const extensions = new Set([".html", ".js", ".css"]);

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (extensions.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

const searchRoot = fs.existsSync(path.join(target, "app", "src", "main", "assets", "public"))
  ? path.join(target, "app", "src", "main", "assets", "public")
  : target;
const files = walk(searchRoot);

if (!files.length) {
  throw new Error(`No built web assets found in ${searchRoot}`);
}

const bundle = files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
const cloud = require("../electron/cloud-target.json");
const requiredMarkers = [
  "cell-suggestions",
  "/api/bootstrap",
  "/api/lookups",
  "/api/settings/terms",
  "/api/settings/report-branding",
  "/api/subscription/status",
  ...(cloud.enabled ? [
    cloud.origin, "/platform/", "owner/plan", "/api/cloud/invitations",
    "Platform settings", "Request approval", "Company login", "rememberDevice", "ECSession", "ec.lastCompany.v1",
  ] : [
    "/api/auth/login", "/api/subscription/plans", "/api/subscription/config",
    "/api/company-account", "/api/manager/public", "/api/manager-payments",
  ]),
  "yasserdiabhassan@gmail.com",
  "ec-approval-contact",
  "account-danger-zone",
];
const forbiddenMarkers = [
  "smartRates",
  "Send folder", "webkitdirectory",
  "/api/paypal/orders", "/api/paypal/subscriptions/activate", "PayPal Checkout",
  "am-manager-v1.4.3",
  "Embedded secure checkout",
  "Manager PayPal client id is not configured",
  "/api/manager-account",
  "إرسال البيانات للمدير",
  "Delete Manager account",
];

const missing = requiredMarkers.filter((marker) => !bundle.includes(marker));
if (missing.length) {
  throw new Error(`Built assets are missing required markers: ${missing.join(", ")}`);
}

const stale = forbiddenMarkers.filter((marker) => bundle.includes(marker));
if (stale.length) {
  throw new Error(`Built assets still contain stale markers: ${stale.join(", ")}`);
}

console.log(`Verified built assets in ${searchRoot}`);
