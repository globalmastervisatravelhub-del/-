// Platform values are read at use time. See the Webdev service/authentication skills.
export const ENV = {
  get appId() { return process.env.MANUS_PROJECT_ID ?? ""; },
  get cookieSecret() { return process.env.MANUS_JWT_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get betterAuthSecret() { return process.env.BETTER_AUTH_SECRET ?? process.env.MANUS_JWT_SECRET ?? ""; },
  get betterAuthUrl() { return process.env.BETTER_AUTH_URL ?? ""; },
  get ownerAdminEmail() { return (process.env.OWNER_ADMIN_EMAIL ?? "ayanahmedhasan9@gmail.com").trim().toLowerCase(); },
  get ownerAdminHandle() { return (process.env.OWNER_ADMIN_HANDLE ?? "33228800A").trim().toLowerCase(); },
  get oAuthServerUrl() { return process.env.MANUS_OAUTH_API_URL ?? ""; },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() { return process.env.OWNER_OPEN_ID ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  get forgeApiUrl() { return process.env.MANUS_API_URL ?? ""; },
  get forgeApiKey() { return process.env.MANUS_API_KEY ?? ""; },
};
