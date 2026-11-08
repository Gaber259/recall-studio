import { requestPasswordRecovery, verifyRequestOrigin } from "@netlify/identity";
import { authError, credentials, json, readAuthBody } from "../auth.js";

export default async function handler(request) {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
  try {
    verifyRequestOrigin(request);
    const { email } = credentials({ ...(await readAuthBody(request)), password: "validation-only" });
    try {
      await requestPasswordRecovery(email);
    } catch (error) {
      if (![400, 404].includes(error.status ?? error.cause?.status)) throw error;
    }
    return json({ ok: true, message: "If that email has an account, a reset link has been sent." });
  } catch (error) {
    return authError(error, "Could not send a reset link. Please try again.");
  }
}
