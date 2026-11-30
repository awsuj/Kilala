"use server";

import { cookies } from "next/headers";
import { apiFetch, ApiError } from "@/lib/api";
import { AUTH_COOKIE } from "@/lib/token";

type Result = { ok: true } | { ok: false; error: string };

export async function changePasswordAction(
  currentPassword: string,
  newPassword: string,
): Promise<Result> {
  let newToken: string | undefined;

  try {
    const body = await apiFetch<{ message?: string; token?: string }>(
      "/api/lgu/me/password",
      {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      },
    );
    if (typeof body?.token === "string" && body.token) newToken = body.token;
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 401)
        return {
          ok: false,
          error: "Your session has expired. Please sign in again.",
        };
      if (err.status >= 500)
        return {
          ok: false,
          error: "The server had a problem. Please try again.",
        };
      return { ok: false, error: err.message }; // e.g. "Current password is incorrect"
    }
    return { ok: false, error: "Could not reach the server." };
  }

  // The backend revokes the old token when the password changes and returns a
  // fresh one. Save it so the admin stays signed in. Same options as login
  // (app/login/actions.ts). If the response has no token (older backend),
  // leave the cookie alone.
  if (newToken) {
    (await cookies()).set(AUTH_COOKIE, newToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 24 * 60 * 60,
      path: "/",
    });
  }

  return { ok: true };
}
