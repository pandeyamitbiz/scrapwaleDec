const env = process.env;
export const config = {
  port: Number(env.PORT ?? 8787),
  databaseUrl: env.DATABASE_URL ?? 'postgres://localhost:5432/scrapwale',
  /** Origins allowed to call the API with cookies. In production: https://admin.thescrapwale.com */
  adminOrigins: (env.ADMIN_ORIGINS ?? 'http://localhost:5174').split(',').map((s) => s.trim()),
  /** Landing site origins that may call /v1/public/*. In production: https://thescrapwale.com */
  publicOrigins: (env.PUBLIC_ORIGINS ?? 'http://localhost:4321').split(',').map((s) => s.trim()),
  /** Set to .thescrapwale.com in production so the cookie works between admin.* and api.* */
  cookieDomain: env.COOKIE_DOMAIN || undefined,
  production: env.NODE_ENV === 'production',
  sessionSecret: env.SESSION_SECRET ?? 'dev-only-secret-change-me',
  /** Dev only: accept this code instead of an authenticator app. Ignored in production. */
  devFixedTotp: env.NODE_ENV === 'production' ? undefined : env.DEV_FIXED_TOTP,
  sessionHours: 12,
  /** Secrets come only from the server env file. With them unset the webhook rejects everything and sends fail. */
  whatsapp: {
    token: env.WHATSAPP_TOKEN ?? '',
    appSecret: env.WHATSAPP_APP_SECRET ?? '',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN ?? '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? '1077504362107565',
    wabaId: env.WHATSAPP_WABA_ID ?? '2104179473491757',
    apiVersion: env.WHATSAPP_API_VERSION ?? 'v27.0',
    otpTemplate: env.WHATSAPP_OTP_TEMPLATE ?? 'authentication',
    /** Must match the language each template was approved in. */
    languages: { en: env.WHATSAPP_LANG_EN ?? 'en_US', hi: env.WHATSAPP_LANG_HI ?? 'hi' },
  },
};
if (config.production && config.sessionSecret === 'dev-only-secret-change-me') throw new Error('Set SESSION_SECRET in production.');
