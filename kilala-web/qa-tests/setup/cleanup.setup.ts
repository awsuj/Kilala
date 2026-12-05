import { expect, test } from "@playwright/test";
import { cleanupQaData } from "../support/cleanup";

const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:5001";

test("cleans stale generated QA data", async ({ request }) => {
  const login = await request.post(`${API_BASE_URL}/api/auth/login`, {
    data: {
      email: process.env.SUPERADMIN_EMAIL ?? "superadmin@kilala.gov.ph",
      password: process.env.SUPERADMIN_PASSWORD ?? "Kilala2026",
    },
  });
  expect(login.status(), "SUPERADMIN login should succeed for QA cleanup").toBe(200);

  const { token } = await login.json();
  await cleanupQaData(request, token, { cleanupStale: true });
});
