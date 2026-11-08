import { logout, verifyRequestOrigin } from "@netlify/identity";
import { authError, json } from "../auth.js";

export default async function handler(request) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
  }

  try {
    verifyRequestOrigin(request);
    await logout();
    return json({ ok: true });
  } catch (error) {
    return authError(error, "Could not sign out. Please try again.");
  }
}
