const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:5001";

export default async function globalTeardown() {
  const login = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: process.env.SUPERADMIN_EMAIL ?? "superadmin@kilala.gov.ph",
      password: process.env.SUPERADMIN_PASSWORD ?? "Kilala2026",
    }),
  });
  if (!login.ok) {
    throw new Error(`SUPERADMIN login for QA cleanup failed (${login.status}).`);
  }

  const { token } = (await login.json()) as { token: string };
  const cleanup = await fetch(`${API_BASE_URL}/api/testing/cleanup-qa-data`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ cleanupAll: true }),
  });
  if (!cleanup.ok) {
    throw new Error(`QA data cleanup failed (${cleanup.status}).`);
  }

  const result = (await cleanup.json()) as {
    deletedCardholders: number;
    deletedBusinesses: number;
    deletedPlaceholderUsers: number;
  };
  console.log(
    `Removed ${result.deletedCardholders} QA cardholders and ${result.deletedBusinesses} QA businesses.`,
  );
}
