import { readFile } from "node:fs/promises";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const WEB_BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000";
const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:5001";
const ADMIN_EMAIL = "admin@makati.gov.ph";
const ADMIN_PASSWORD = "MockHashForTestingOnly123456789012";

interface LoginResponse {
  token: string;
  user: { role: string };
}

interface VerificationLog {
  is_valid: boolean;
  lgu_id_number: string;
}

async function loginAsAdmin(request: APIRequestContext, page: Page) {
  const response = await request.post(`${API_BASE_URL}/api/auth/login`, {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  expect(response.status()).toBe(200);

  const { token, user } = (await response.json()) as LoginResponse;
  expect(user.role).toBe("LGU_ADMIN");
  await page.context().addCookies([
    {
      name: process.env.AUTH_COOKIE || "kilala_token",
      value: token,
      url: WEB_BASE_URL,
    },
  ]);
  return token;
}

test.describe("Reports page", () => {
  test("filters audit log rows, clears filters, and exports the visible rows", async ({
    page,
    request,
  }) => {
    const token = await loginAsAdmin(request, page);
    const response = await request.get(`${API_BASE_URL}/api/lgu/logs`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status()).toBe(200);
    const logs = (await response.json()) as VerificationLog[];

    await page.goto("/dashboard/reports");
    const auditCard = page
      .getByText("Verification audit log", { exact: true })
      .locator("../..");

    if (logs.length === 0) {
      await expect(auditCard.getByText("No verification scans recorded yet.")).toBeVisible();
      await expect(auditCard.getByRole("button", { name: "Export CSV" })).toBeDisabled();
      return;
    }

    const selectedResult = logs.some((log) => log.is_valid) ? "valid" : "invalid";
    const matchingLogs = logs.filter((log) => log.is_valid === (selectedResult === "valid"));
    await page.getByLabel("Filter by result").selectOption(selectedResult);

    const rows = auditCard.getByRole("table").getByRole("row");
    await expect(rows).toHaveCount(matchingLogs.length + 1);
    await expect(auditCard.getByText(`${matchingLogs.length} of ${logs.length}`)).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await auditCard.getByRole("button", { name: "Export CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("kilala-verification-log.csv");

    const downloadPath = await download.path();
    if (!downloadPath) {
      throw new Error("The verification CSV download did not produce a file.");
    }
    const csv = await readFile(downloadPath, "utf8");
    expect(csv).toContain('"Scanned at","Cardholder","ID No.","Type","Business","Branch","Result","Reason"');
    expect(csv).toContain(matchingLogs[0].lgu_id_number);
    const excludedLog = logs.find(
      (log) => log.is_valid !== (selectedResult === "valid"),
    );
    if (excludedLog) expect(csv).not.toContain(excludedLog.lgu_id_number);

    await auditCard.getByRole("button", { name: "Clear" }).click();
    await expect(rows).toHaveCount(logs.length + 1);
    await expect(auditCard.getByText(`${logs.length} of ${logs.length}`)).toBeVisible();
  });
});
