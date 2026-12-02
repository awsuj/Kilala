// PH TIN: 9 digits plus an optional 3 to 5 digit branch code (000 or 00000 = head office)
export const digitsOnly = (s: string) => s.replace(/\D/g, "");

// Rebuilds the whole value from its digits, so only digits ever show up,
// the dashes are always in the right place, and nothing trails at the end.
export function formatTin(value: string): string {
  const d = digitsOnly(value).slice(0, 14);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9), d.slice(9)]
    .filter(Boolean)
    .join("-");
}

// 9 digits, or 9 plus a 3 to 5 digit branch code
export const isValidTin = (value: string) =>
  /^\d{9}(\d{3,5})?$/.test(digitsOnly(value));
