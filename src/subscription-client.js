const DEFAULT_API_BASE = "http://192.168.137.1:4181";
const MANAGER_RECEIVER_HOST = "manager.yasserdiab.site";

function cleanApiBase(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function defaultApiBaseForCurrentPage() {
  if (typeof location !== "undefined" && location.protocol === "https:") {
    return cleanApiBase(location.origin);
  }
  return DEFAULT_API_BASE;
}

function safeApiBaseForCurrentPage(value) {
  const clean = cleanApiBase(value);
  if (!clean) return defaultApiBaseForCurrentPage();
  try {
    const url = new URL(clean);
    if (
      typeof location !== "undefined" &&
      location.protocol === "https:" &&
      url.protocol === "http:"
    ) {
      return defaultApiBaseForCurrentPage();
    }
  } catch {
    return defaultApiBaseForCurrentPage();
  }
  return clean;
}

async function localRequest(apiBase = defaultApiBaseForCurrentPage(), path, options = {}) {
  const base = safeApiBaseForCurrentPage(apiBase);
  const body =
    options.body && typeof options.body !== "string"
      ? JSON.stringify(options.body)
      : options.body;
  const response = await fetch(`${base}${path}`, {
    ...options,
    body,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(
      response.ok
        ? "The payment server returned an unreadable response."
        : `Payment server error (${response.status}).`,
    );
  }
  if (!response.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${response.status}`);
  }
  return data;
}

export async function loadManagerSubscriptionConfig(apiBase = DEFAULT_API_BASE) {
  const gatewayData = await localRequest(apiBase, "/api/subscription/config").catch(
    () => null,
  );
  const [publicData, plansData] = gatewayData
    ? [gatewayData, { plans: gatewayData.plans || [] }]
    : await Promise.all([
        localRequest(apiBase, "/api/manager/public").catch(() => null),
        localRequest(apiBase, "/api/subscription/plans").catch(() => ({ plans: [] })),
      ]);
  return {
    company: null,
    access: null,
    subscription: null,
    plans: publicData?.plans || plansData?.plans || [],
    api: null,
    receiver: MANAGER_RECEIVER_HOST,
    source: publicData?.source || "",
  };
}

export async function loadManagerSubscriptionStatus(apiBase = DEFAULT_API_BASE) {
  return localRequest(apiBase, "/api/manager-subscription/status");
}

export async function loadManagerPayments(apiBase = DEFAULT_API_BASE) {
  const rows = await localRequest(apiBase, "/api/manager-payments").catch(() => []);
  return { payments: Array.isArray(rows) ? rows : rows?.payments || [] };
}

