export const EXPENSE_CATEGORIES = ["Groceries", "Household", "Transit", "Eating out", "Supplies", "Fun", "Other"];
export const INCOME_CATEGORIES = ["Pay", "Gift", "Other"];
export const ACTIVITIES = ["Easy jog", "Walk", "Bike ride", "Stretching", "Bodyweight strength", "Yoga"];
export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"];
export const NOTE_VISIBILITY = ["private", "household"];

const MAX_CENTS = 2_000_000;

export function isOneOf(list, value) {
  return typeof value === "string" && list.includes(value);
}

export function cleanText(value, max, { allowEmpty = false, multiline = false } = {}) {
  if (typeof value !== "string") return null;
  const text = value.replaceAll("\r\n", "\n").trim();
  if (!allowEmpty && text.length === 0) return null;
  if (text.length > max) return null;
  const blocked = multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/ : /[\u0000-\u001F]/;
  if (blocked.test(text)) return null;
  return text;
}

export function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isMonth(value) {
  return typeof value === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value);
}

export function monthBounds(month) {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5));
  const start = `${month}-01`;
  const end = monthNumber === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;
  return { start, end };
}

export function isTime(value) {
  if (value == null || value === "") return true;
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) return false;
  const [hour, minute] = value.split(":").map(Number);
  return hour <= 23 && minute <= 59;
}

export function parseAmountToCents(input) {
  if (typeof input !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(input.trim())) return null;
  const [whole, fraction = ""] = input.trim().split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return null;
  return cents;
}

export function formatMoney(cents) {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const whole = Math.floor(absolute / 100).toLocaleString("en-US");
  const fraction = String(absolute % 100).padStart(2, "0");
  return `${sign}$${whole}.${fraction}`;
}
