import { acceptInvite, confirmEmail, login, recoverPassword, verifyRequestOrigin } from "@netlify/identity";
import { authError, json, publicUser, readAuthBody } from "../auth.js";

export default async function handler(request) {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
  try {
    verifyRequestOrigin(request);
    const { type, token, password } = await readAuthBody(request);
    if (!["confirmation", "recovery", "invite"].includes(type) || typeof token !== "string" || !token || token.length > 4096) {
      return json({ error: "This account link is invalid. Request a new link." }, 400);
    }
    if (type === "confirmation") {
      const user = await confirmEmail(token);
      return json({ confirmed: true, email: user.email });
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 1024) {
      return json({ error: "Use at least 8 characters for your password." }, 400);
    }
    const verified = type === "invite" ? await acceptInvite(token, password) : await recoverPassword(token, password);
    try {
      const user = await login(verified.email, password);
      return json({ user: publicUser(user) });
    } catch {
      return json({ passwordUpdated: true, signInRequired: true, email: verified.email });
    }
  } catch (error) {
    const response = authError(error, "Could not complete this account link. Request a new link or try again.");
    return [400, 401, 404].includes(response.status) ? json({ error: "This account link is invalid or expired. Request a new link." }, 400) : response;
  }
}
