/**
 * For scripts/e2e-login.cjs only: loaded into its TEST server with node --require, it answers for Google's token
 * endpoint. The "code" is the profile itself, so the test decides who signs in. Nothing in src/ knows about it.
 */
const real = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url?.url ?? url) !== "https://oauth2.googleapis.com/token") return real(url, init);
  const profile = JSON.parse(Buffer.from(new URLSearchParams(init.body).get("code"), "base64url").toString("utf8"));
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const claims = { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, ...profile };
  return Response.json({ id_token: `${part({ alg: "none" })}.${part(claims)}.x` });
};
