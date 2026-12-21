import { hasAdminSession, isSameOriginRequest } from "@/lib/server/admin-session";
import {
  deletePortfolioImages,
  readPortfolioData,
  savePortfolioData,
} from "@/lib/server/portfolio-store";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ photoId: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "This request was not accepted." }, { status: 403 });
  }
  try {
    if (!hasAdminSession(request)) {
      return Response.json({ error: "Enter the owner PIN to make changes." }, { status: 401 });
    }

    const { photoId } = await context.params;
    const portfolio = await readPortfolioData();
    const path = photoId === "profile"
      ? portfolio.profile.photoPath
      : portfolio.photos.find((photo) => photo.id === photoId)?.path ??
        portfolio.certificates?.find((certificate) => certificate.id === photoId)?.path;
    if (!path) {
      return Response.json({ error: "That photo was not found." }, { status: 404 });
    }

    if (photoId === "profile") {
      portfolio.profile = { ...portfolio.profile, photoUrl: null, photoPath: null };
    } else {
      portfolio.photos = portfolio.photos.filter((photo) => photo.id !== photoId);
      portfolio.certificates = (portfolio.certificates ?? []).filter((certificate) => certificate.id !== photoId);
    }
    await savePortfolioData(portfolio);

    let warning: string | undefined;
    try {
      await deletePortfolioImages([path]);
    } catch (error) {
      warning = error instanceof Error ? error.message : "The image file could not be removed from storage.";
    }
    return Response.json({ portfolio, warning });
  } catch (error) {
    const status = error instanceof Error && error.message.includes("not configured") ? 503 : 500;
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not delete the selected image." },
      { status },
    );
  }
}
