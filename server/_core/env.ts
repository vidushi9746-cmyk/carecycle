// Runtime configuration (Vercel environment variables). Read at use time.
type Provider = "openai" | "gemini";
const provider = (): Provider => ((process.env.AI_PROVIDER ?? "").toLowerCase() === "gemini" ? "gemini" : "openai");
export const ENV = {
  get appId() { return "carecycle"; },
  /** Secret for session JWTs and signed notification-action tokens. */
  get cookieSecret() { return process.env.JWT_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  get cronSecret() { return process.env.CRON_SECRET ?? ""; },
  get aiProvider() { return provider(); },
  get aiApiKey() { return process.env.AI_API_KEY ?? ""; },
  get aiBaseUrl() {
    if (process.env.AI_BASE_URL) return process.env.AI_BASE_URL.replace(/\/+$/, "");
    return provider() === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai" : "https://api.openai.com/v1";
  },
  get aiModel() { return process.env.AI_MODEL || (provider() === "gemini" ? "gemini-2.5-flash" : "gpt-4.1-mini"); },
  get transcribeModel() { return process.env.AI_TRANSCRIBE_MODEL || (provider() === "gemini" ? this.aiModel : "gpt-4o-mini-transcribe"); },
};
