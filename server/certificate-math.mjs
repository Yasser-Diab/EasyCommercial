const SCALE = 1_000_000_000_000n;
const MAX = 90_000_000_000;
const UNIT_FACTORS = {mm: 1_000_000_000n, cm: 10_000_000_000n, m: SCALE};


function decimal(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).trim().replace(/[٠-٩۰-۹]/g, (digit) =>
    String(digit.charCodeAt(0) - (digit.charCodeAt(0) <= 0x669 ? 0x660 : 0x6f0)))
    .replace(/٫/g, ".");
  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(normalized);
  if (!match || (!match[2] && !match[3]) || !Number.isFinite(Number(normalized)) ||
      Math.abs(Number(normalized)) > MAX) return null;
  const frac = (match[3] || "").padEnd(13, "0");
  const minor = BigInt(match[2] || "0") * SCALE + BigInt(frac.slice(0, 12)) +
    (Number(frac[12]) >= 5 ? 1n : 0n);
  return match[1] === "-" ? -minor : minor;
}

function divide(value, divisor) {
  const magnitude = value < 0n ? -value : value;
  const rounded = (magnitude + divisor / 2n) / divisor;
  return value < 0n ? -rounded : rounded;
}

const multiply = (a, b) => divide(a * b, SCALE);
const moneyMinorBig = (value) => divide(value, SCALE / 100n);
const money = (minor) => Number(minor) / 100;
const numeric = (value) => Number(value) / Number(SCALE);
const minorNumber = (value) => Number(moneyMinorBig(value));

function toMinor(value) {
  const amount = decimal(value);
  return amount === null ? null : minorNumber(amount);
}

function positive(value) {
  return value !== null && value >= 0n;
}

function present(value) {
  return value !== null && value !== undefined && value !== "";
}

function quantityAt(value, scale) {
  const step = 10n ** BigInt(12 - scale);
  return divide(value, step) * step;
}

export {SCALE, MAX, UNIT_FACTORS, decimal, divide, multiply, moneyMinorBig, money, numeric, minorNumber, toMinor, positive, present, quantityAt};
