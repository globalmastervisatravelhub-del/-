export type AccountAuthInput = {
  email?: string;
  username?: string;
  name?: string;
  password: string;
};

async function callAuth(path: string, body?: Record<string, unknown>) {
  const response = await fetch(`/api/auth${path}`, {
    method: body ? "POST" : "GET",
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null) as { message?: string; error?: { message?: string } } | null;
  if (!response.ok) {
    throw new Error(payload?.message ?? payload?.error?.message ?? "Account request failed");
  }
  return payload;
}

export function signInWithEmail(email: string, password: string) {
  return callAuth("/sign-in/email", { email, password });
}

export function signInWithUsername(username: string, password: string) {
  return callAuth("/sign-in/username", { username, password });
}

export function signUpWithEmail(input: Required<AccountAuthInput>) {
  return callAuth("/sign-up/email", input);
}

export function signOutAccount() {
  return callAuth("/sign-out");
}
