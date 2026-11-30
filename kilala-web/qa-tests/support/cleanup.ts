import { expect, type APIRequestContext } from "@playwright/test";

const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:5001";

type QaCleanupSelection = {
  cardholderNumbers?: string[];
  businessPermitNumbers?: string[];
  cleanupStale?: boolean;
  cleanupAll?: boolean;
};

export async function cleanupQaData(
  request: APIRequestContext,
  token: string,
  selection: QaCleanupSelection,
) {
  const response = await request.post(`${API_BASE_URL}/api/testing/cleanup-qa-data`, {
    headers: { Authorization: `Bearer ${token}` },
    data: selection,
  });
  expect(response.status(), "QA data cleanup should succeed").toBe(200);
  return response.json() as Promise<{
    deletedCardholders: number;
    deletedBusinesses: number;
    deletedPlaceholderUsers: number;
  }>;
}
