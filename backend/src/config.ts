const env = process.env;
export const config = {
  port: Number(env.PORT ?? 8787),
  databaseUrl: env.DATABASE_URL ?? 'postgres://localhost:5432/scrapwale',
  /** Origins allowed to call the API with cookies. In production: https://admin.scrapwale.tech */
  adminOrigins: (env.ADMIN_ORIGINS ?? 'http://localhost:5174').split(',').map((s) => s.trim()),
  /** Landing site origins that may call /v1/public/*. In production: https://scrapwale.tech */
  publicOrigins: (env.PUBLIC_ORIGINS ?? 'http://localhost:4321').split(',').map((s) => s.trim()),
  /** Set to .scrapwale.tech in production so the cookie works between admin.* and api.* */
  cookieDomain: env.COOKIE_DOMAIN || undefined,
  production: env.NODE_ENV === 'production',
  sessionSecret: env.SESSION_SECRET ?? 'dev-only-secret-change-me',
  /** Dev only: accept this code instead of an authenticator app. Ignored in production. */
  devFixedTotp: env.NODE_ENV === 'production' ? undefined : env.DEV_FIXED_TOTP,
  /** Admin sign-in asks for the 6-digit authenticator code only when ADMIN_REQUIRE_TOTP=true. Default off: password only. Read live so tests can switch it. */
  get requireTotp() { return process.env.ADMIN_REQUIRE_TOTP === 'true'; },
  sessionHours: 12,
  /** Customer and vendor app sign-in. */
  appAuth: {
    /** Signs access tokens and hashes codes. Unset: derived from SESSION_SECRET. */
    secret: env.APP_AUTH_SECRET ?? '',
    /** Dev only: every code is this one and nothing is sent. Ignored in production. */
    devFixedOtp: env.NODE_ENV === 'production' ? undefined : env.DEV_FIXED_OTP,
    /** Store reviewer account: set both to let one number sign in with a fixed code. Off by default. */
    reviewPhone: env.APP_REVIEW_PHONE ?? '',
    reviewOtp: env.APP_REVIEW_OTP ?? '',
    dailyCap: Number(env.OTP_DAILY_CAP ?? 500),
  },
  /** Where this API is reached from outside; the checkout page link is built on it. */
  publicUrl: env.API_PUBLIC_URL ?? (env.NODE_ENV === 'production' ? 'https://api.scrapwale.tech' : `http://localhost:${env.PORT ?? 8787}`),
  /** Vendor plan payments. Keys come only from the server env file; "test" unless set to "live". */
  razorpay: {
    mode: (env.RAZORPAY_MODE === 'live' ? 'live' : 'test') as 'test' | 'live',
    test: { keyId: env.RAZORPAY_TEST_KEY_ID ?? '', keySecret: env.RAZORPAY_TEST_KEY_SECRET ?? '', webhookSecret: env.RAZORPAY_TEST_WEBHOOK_SECRET ?? '' },
    live: { keyId: env.RAZORPAY_LIVE_KEY_ID ?? '', keySecret: env.RAZORPAY_LIVE_KEY_SECRET ?? '', webhookSecret: env.RAZORPAY_LIVE_WEBHOOK_SECRET ?? '' },
  },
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
