import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "portfolio_admin";
const SESSION_DURATION_SECONDS = 60 * 60 * 12;
const LOCAL_SESSION_KEY = randomBytes(32).toString("base64url");

function signingKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (key && key.length >= 32) return key;
  if (process.env.NODE_ENV !== "production") return LOCAL_SESSION_KEY;
  throw new Error("Set SUPABASE_SERVICE_ROLE_KEY in the server environment.");
}

function secureEqual(left: string, right: string) {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function verifyPortfolioPin(pin: string) {
  const expected = process.env.PORTFOLIO_EDIT_PIN;
  if (!expected || expected.length < 4) {
    throw new Error("Set PORTFOLIO_EDIT_PIN in .env.local to a PIN with at least 4 characters.");
  }
  return secureEqual(pin, expected);
}

function signature(expiresAt: string) {
  return createHmac("sha256", signingKey()).update(`portfolio-admin-session:${expiresAt}`).digest("base64url");
}

export function createAdminSession() {
  const expiresAt = String(Date.now() + SESSION_DURATION_SECONDS * 1000);
  return `${expiresAt}.${signature(expiresAt)}`;
}

export function hasAdminSession(request: Request) {
  const token = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_COOKIE}=`))
    ?.slice(ADMIN_COOKIE.length + 1);
  if (!token) return false;

  const [expiresAt, providedSignature] = token.split(".");
  if (!expiresAt || !providedSignature || Number(expiresAt) <= Date.now()) return false;
  return secureEqual(providedSignature, signature(expiresAt));
}

export function adminCookie(token: string) {
  return `${ADMIN_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DURATION_SECONDS}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

export function clearedAdminCookie() {
  return `${ADMIN_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
