import { login, signup, verifyRequestOrigin } from "@netlify/identity";
import { authError, credentials, json, publicUser, readAuthBody } from "../auth.js";

export default async function handler(request) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
  }

  try {
    verifyRequestOrigin(request);
    const { email, password } = credentials(await readAuthBody(request), true);
    const created = await signup(email, password);
    if (!created.confirmedAt) return json({ confirmationRequired: true, email });
    try {
      const user = await login(email, password);
      return json({ user: publicUser(user) });
    } catch {
      return json({ accountCreated: true, signInRequired: true, email });
    }
  } catch (error) {
    return authError(error, "Account creation is temporarily unavailable. Please try again.");
  }
}
