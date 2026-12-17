import {
  adminCookie,
  clearedAdminCookie,
  createAdminSession,
  hasAdminSession,
  isSameOriginRequest,
  verifyPortfolioPin,
} from "@/lib/server/admin-session";
import { isPortfolioStorageConfigured } from "@/lib/server/portfolio-store";

function adminMode(): "shared" | "local" | null {
  const pin = process.env.PORTFOLIO_EDIT_PIN;
  if (!pin || pin.length < 4) return null;
  if (isPortfolioStorageConfigured()) return "shared";
  return process.env.NODE_ENV === "production" ? null : "local";
}

export async function GET(request: Request) {
  const mode = adminMode();
  if (!mode) {
    return Response.json({ authenticated: false, configured: false });
  }
  try {
    return Response.json({ authenticated: hasAdminSession(request), configured: true, mode });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not verify the owner session." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "This request was not accepted." }, { status: 403 });
  }
  const mode = adminMode();
  if (!mode) {
    return Response.json(
      { error: "Set PORTFOLIO_EDIT_PIN to enable local editing, or configure Supabase for shared editing." },
      { status: 503 },
    );
  }

  try {
    const body: unknown = await request.json();
    const pin = body && typeof body === "object" && "pin" in body && typeof body.pin === "string"
      ? body.pin
      : "";
    if (!verifyPortfolioPin(pin)) {
      return Response.json({ error: "That PIN is not correct." }, { status: 401 });
    }

    const token = createAdminSession();
    return Response.json(
      { authenticated: true, mode },
      { headers: { "Set-Cookie": adminCookie(token) } },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not verify the owner PIN." },
      { status: 503 },
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "This request was not accepted." }, { status: 403 });
  }
  return Response.json(
    { authenticated: false },
    { headers: { "Set-Cookie": clearedAdminCookie() } },
  );
}
