import { DEFAULT_PORTFOLIO, isPortfolioData } from "@/lib/portfolio";
import {
  hasAdminSession,
  isSameOriginRequest,
} from "@/lib/server/admin-session";
import {
  isPortfolioStorageConfigured,
  readPortfolioData,
  savePortfolioData,
} from "@/lib/server/portfolio-store";

export async function GET() {
  if (!isPortfolioStorageConfigured()) {
    return Response.json({ portfolio: DEFAULT_PORTFOLIO, configured: false });
  }
  try {
    return Response.json({ portfolio: await readPortfolioData(), configured: true });
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      return Response.json({
        portfolio: DEFAULT_PORTFOLIO,
        configured: false,
        warning: "Shared storage is unavailable. Edits will be saved in this browser only until shared storage is restored.",
      });
    }
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not load portfolio data." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "This request was not accepted." }, { status: 403 });
  }
  try {
    if (!hasAdminSession(request)) {
      return Response.json({ error: "Enter the owner PIN to make changes." }, { status: 401 });
    }
    const data: unknown = await request.json();
    if (!isPortfolioData(data) || data.profile.name.trim().length === 0) {
      return Response.json({ error: "The portfolio data is incomplete or invalid." }, { status: 400 });
    }
    if (data.projects.length > 30 || data.skills.length > 20 || data.photos.length > 500) {
      return Response.json({ error: "The portfolio contains more items than allowed." }, { status: 400 });
    }
    const textExceedsLimits =
      data.profile.name.length > 120 ||
      data.profile.role.length > 160 ||
      data.profile.description.length > 6000 ||
      data.profile.email.length > 320 ||
      (data.profile.githubUrl?.length ?? 0) > 1000 ||
      data.profile.location.length > 160 ||
      data.profile.details?.some((detail) => detail.label.length > 80 || detail.value.length > 500) ||
      data.projects.some((project) =>
        project.title.length > 180 ||
        project.description.length > 4000 ||
        project.github.length > 1000 ||
        project.demo.length > 1000 ||
        project.tech.length > 30 ||
        project.tech.some((item) => item.length > 80),
      ) ||
      data.skills.some((group) =>
        group.group.length > 100 ||
        group.items.length > 50 ||
        group.items.some((item) => item.length > 100),
      ) ||
      data.photos.some((photo) => photo.title.length > 240 || photo.url.length > 2000);
    if (textExceedsLimits) {
      return Response.json({ error: "One or more portfolio fields exceed the allowed length." }, { status: 400 });
    }
    await savePortfolioData(data);
    return Response.json({ portfolio: data });
  } catch (error) {
    const status = error instanceof Error && error.message.includes("not configured") ? 503 : 500;
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not save portfolio data." },
      { status },
    );
  }
}
