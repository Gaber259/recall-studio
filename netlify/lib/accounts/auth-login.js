import { login, verifyRequestOrigin } from "@netlify/identity";
import { authError, credentials, json, publicUser, readAuthBody } from "../auth.js";

export default async function handler(request) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
  }

  try {
    verifyRequestOrigin(request);
    const { email, password } = credentials(await readAuthBody(request));

    const user = await login(email, password);
    return json({ user: publicUser(user) });
  } catch (error) {
    return authError(error, "Sign-in is temporarily unavailable. Please try again.");
  }
}
