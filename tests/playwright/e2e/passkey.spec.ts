// Visible passkey enrollment and discoverable sign-in against the disposable HTTPS stack.
//
// Selector contract:
// - src/pages/authentication/passkey_registration_control.tsx owns "Add passkey".
// - src/pages/authentication/sign_in_page.tsx owns "Sign in with passkey".
// - src/ribbon/app_ribbon.tsx owns the Profile menu and sign-out action.

import { expect, test, type Page, type Request } from "@playwright/test";

import { chooseSeededIdentityAtSignIn, signOutVisible } from "./real_stack_ui";

type VirtualAuthenticatorResponse = { readonly authenticatorId: string };

async function createVirtualAuthenticator(page: Page): Promise<() => Promise<void>> {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  const response = (await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })) as VirtualAuthenticatorResponse;
  return async (): Promise<void> => {
    await session.send("WebAuthn.removeVirtualAuthenticator", {
      authenticatorId: response.authenticatorId,
    });
    await session.detach();
  };
}

async function openProfile(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await page.getByRole("menuitem", { name: "Profile settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Passkeys", exact: true })).toBeVisible();
}

function requestBody(request: Request): Record<string, unknown> {
  const body: unknown = request.postDataJSON();
  if (typeof body !== "object" || body === null || Array.isArray(body))
    throw new Error("passkey registration did not send a credential object");
  return body as Record<string, unknown>;
}

function registrationAlgorithms(value: unknown): number[] {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("passkey registration start did not return an object");
  const publicKey = (value as Record<string, unknown>).publicKey;
  if (typeof publicKey !== "object" || publicKey === null || Array.isArray(publicKey))
    throw new Error("passkey registration start omitted publicKey");
  const parameters = (publicKey as Record<string, unknown>).pubKeyCredParams;
  if (!Array.isArray(parameters))
    throw new Error("passkey registration start omitted public-key algorithms");
  return parameters.map((parameter) => {
    if (typeof parameter !== "object" || parameter === null || Array.isArray(parameter))
      throw new Error("passkey registration start returned an invalid public-key algorithm");
    const algorithm = (parameter as Record<string, unknown>).alg;
    if (typeof algorithm !== "number")
      throw new Error("passkey registration start returned an invalid public-key algorithm");
    return algorithm;
  });
}

test("passkeys: a Student enrolls and returns through a discoverable credential", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const removeAuthenticator = await createVirtualAuthenticator(page);
  try {
    await page.goto("/sign-in");
    await chooseSeededIdentityAtSignIn(page, /Mary Okafor/u);
    await openProfile(page);

    const registrationStart = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/api\/auth\/passkeys\/registration\/start$/u.test(response.url()),
    );
    const registrationRequest = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        /\/api\/auth\/passkeys\/registration\/complete\//u.test(request.url()),
    );
    const registrationResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/api\/auth\/passkeys\/registration\/complete\//u.test(response.url()),
    );
    await page.getByRole("button", { name: "Add passkey", exact: true }).click();
    const [start, request, response] = await Promise.all([
      registrationStart,
      registrationRequest,
      registrationResponse,
    ]);
    expect(start.status()).toBe(200);
    // Chrome's virtual CTAP2 authenticator supplies the ES256 fallback, proving
    // ML-DSA and P-521 preference does not exclude current synced passkey providers.
    expect(registrationAlgorithms((await start.json()) as unknown)).toEqual([
      -50, -49, -48, -36, -7, -257,
    ]);
    expect(response.status()).toBe(200);
    await expect(
      page.getByRole("region", { name: "Passkeys", exact: true }).getByRole("status"),
    ).toContainText("Your passkey is ready to use.");

    const replay = await page.evaluate(
      async ({ url, credential }) =>
        fetch(url, {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(credential),
        }).then((response) => response.status),
      { url: request.url(), credential: requestBody(request) },
    );
    expect(replay).toBe(401);

    await signOutVisible(page);
    await page.getByRole("button", { name: "Sign in with passkey", exact: true }).click();
    await expect(page.getByRole("button", { name: "Profile", exact: true })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const response = await fetch("/api/auth/session", { credentials: "same-origin" });
          const body: unknown = await response.json();
          return { status: response.status, body };
        }),
      )
      .toEqual({
        status: 200,
        body: {
          authenticated: true,
          account: expect.objectContaining({ userRole: "student" }),
        },
      });
  } finally {
    await removeAuthenticator();
  }
});
