import type { CardRecord, DisabilityNature, NewRecordInput } from "./types";

// Shape returned by GET /api/lgu/cardholders (cardholder_profiles row + email).
// disability_nature is the additive columns — optional so
// the adapter works against the current backend before the migration lands.
export interface BackendCardholder {
  id: string;
  lgu_id_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  date_of_birth: string;
  sex: string;
  address: string;
  privilege_type: "PWD" | "SENIOR_CITIZEN";
  disability_type: string | null;
  disability_nature?: string | null;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "SUSPENDED";
  issued_date: string;
  expiry_date: string | null;
  photo_url?: string | null;
}

const MANILA_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Postgres dates can arrive as a plain date or as a UTC timestamp.
 *  The UI wants YYYY-MM-DD in Philippine time. */
const dateOnly = (s: string | null): string => {
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; // already a plain date
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : MANILA_DATE.format(d);
};

export function toCardRecord(
  row: BackendCardholder,
  lguName: string,
): CardRecord {
  const isPwd = row.privilege_type === "PWD";
  return {
    dbId: row.id,
    id: row.lgu_id_number,
    firstName: row.first_name,
    middleName: row.middle_name ?? "",
    lastName: row.last_name,
    birthdate: dateOnly(row.date_of_birth),
    sex: row.sex,
    address: row.address,
    issuingLgu: lguName || "—",
    issuingDate: dateOnly(row.issued_date),
    type: isPwd ? "PWD" : "Senior",
    pwd: isPwd
      ? {
          disabilityType: row.disability_type ?? "",
          // Prefer the stored nature; otherwise infer from whether it expires.
          disabilityNature:
            (row.disability_nature as DisabilityNature | undefined) ??
            (row.expiry_date ? "TEMPORARY_OR_PROGRESSIVE" : "PERMANENT"),
        }
      : undefined,
    // Senior Citizen cards never expire — ignore any stored expiry_date so a
    // legacy/mis-entered value can't mark a senior as expiring or expired.
    expiry: !isPwd || !row.expiry_date ? null : dateOnly(row.expiry_date),
    photoUrl: row.photo_url ?? null,
    // REVOKED has no distinct UI state yet; surface it as suspended.
    suspended: row.status === "SUSPENDED" || row.status === "REVOKED",
    // No cardholder audit table yet — seed a single "Added" event from issuance.
    history: [{ at: dateOnly(row.issued_date), action: "Added" }],
  };
}

/** Build the POST /api/lgu/cardholders body. Extra fields are ignored by the
 *  current backend and consumed once the additive migration ships. */
export function newRecordBody(input: NewRecordInput, expiry: string | null) {
  return {
    lgu_id_number: input.cardNumber,
    first_name: input.firstName,
    middle_name: input.middleName || null,
    last_name: input.lastName,
    date_of_birth: input.birthdate,
    sex: input.sex,
    address: input.address,
    privilege_type: input.privilegeType === "Senior" ? "SENIOR_CITIZEN" : "PWD",
    disability_type: input.pwd?.disabilityType ?? null,
    expiry_date: expiry,
    disability_nature: input.pwd?.disabilityNature ?? null,
    issued_date: input.issuingDate || null,
    photo_url: input.photoUrl ?? null,
  };
}
