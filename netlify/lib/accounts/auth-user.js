import { authenticatedUser, authError, json, publicUser } from "../auth.js";

export default async function handler(request) {
  if (request.method !== "GET") {
    return json({ error: "Method not allowed" }, 405, { Allow: "GET" });
  }

  try {
    const user = await authenticatedUser();
    return json({ user: user ? publicUser(user) : null });
  } catch (error) {
    return authError(error, "Could not check the signed-in account. Please try again.");
  }
}
