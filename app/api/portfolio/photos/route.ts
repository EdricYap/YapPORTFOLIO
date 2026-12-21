import { randomUUID } from "node:crypto";
import {
  hasAdminSession,
  isSameOriginRequest,
} from "@/lib/server/admin-session";
import {
  deletePortfolioImages,
  readPortfolioData,
  savePortfolioData,
  uploadPortfolioImage,
} from "@/lib/server/portfolio-store";
import type { Certificate, TourPhoto } from "@/lib/portfolio";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_TOTAL_UPLOAD_SIZE = 40 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 20;

function safeFileName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 80) || "photo";
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "This request was not accepted." }, { status: 403 });
  }
  try {
    if (!hasAdminSession(request)) {
      return Response.json({ error: "Enter the owner PIN to make changes." }, { status: 401 });
    }

    const formData = await request.formData();
    const kind = formData.get("kind");
    const files = formData.getAll("files").filter((entry): entry is File => entry instanceof File);
    const aspect = formData.get("aspect");
    const titles = formData.getAll("titles").map((entry) => typeof entry === "string" ? entry.trim() : "");
    if ((kind !== "gallery" && kind !== "profile" && kind !== "certificate") || files.length === 0) {
      return Response.json({ error: "Choose one or more image files to upload." }, { status: 400 });
    }
    if ((kind === "gallery" || kind === "certificate") && (
      titles.length !== files.length ||
      titles.some((title) => title.length === 0 || title.length > 240)
    )) {
      return Response.json({ error: "Enter a photo name of no more than 240 characters for each photo." }, { status: 400 });
    }
    if ((kind === "gallery" || kind === "certificate") && aspect !== null && aspect !== "square" && aspect !== "landscape") {
      return Response.json({ error: "Choose a square or landscape photo crop." }, { status: 400 });
    }
    if ((kind === "profile" && files.length !== 1) || files.length > MAX_FILES_PER_UPLOAD) {
      return Response.json({ error: "Upload one profile image or up to 20 tour images at a time." }, { status: 400 });
    }
    if (files.some((file) => !ALLOWED_IMAGE_TYPES.has(file.type) || file.size === 0 || file.size > MAX_FILE_SIZE)) {
      return Response.json(
        { error: "Use JPG, PNG, WebP, AVIF, or GIF images that are no larger than 20 MB each." },
        { status: 400 },
      );
    }
    if (files.reduce((total, file) => total + file.size, 0) > MAX_TOTAL_UPLOAD_SIZE) {
      return Response.json({ error: "A single upload cannot exceed 40 MB in total." }, { status: 400 });
    }

    const portfolio = await readPortfolioData();
    const previousProfilePath = portfolio.profile.photoPath;
    const uploadedPaths: string[] = [];
    try {
      const uploaded: Array<TourPhoto | Certificate> = [];
      for (const [index, file] of files.entries()) {
        const path = `${kind}/${randomUUID()}-${safeFileName(file.name)}`;
        const url = await uploadPortfolioImage(file, path);
        uploadedPaths.push(path);
        uploaded.push({
          id: randomUUID(),
          title: kind === "gallery" || kind === "certificate" ? titles[index] : file.name.replace(/\.[^.]+$/, "") || "Profile photo",
          path,
          url,
          ...(kind === "gallery" || kind === "certificate" ? { aspect: aspect === "landscape" ? "landscape" as const : "square" as const } : {}),
          ...(kind === "certificate" ? { issuer: "Certificate issuer" } : {}),
        });
      }

      if (kind === "profile") {
        const image = uploaded[0];
        portfolio.profile = {
          ...portfolio.profile,
          photoUrl: image.url,
          photoPath: image.path,
        };
        await savePortfolioData(portfolio);
        let warning: string | undefined;
        if (previousProfilePath) {
          try {
            await deletePortfolioImages([previousProfilePath]);
          } catch (error) {
            warning = error instanceof Error ? error.message : "The previous profile image could not be removed.";
          }
        }
        return Response.json({ portfolio, warning });
      }

      if (kind === "certificate") {
        portfolio.certificates = [
          ...(portfolio.certificates ?? []),
          ...(uploaded as Certificate[]),
        ];
      } else {
        portfolio.photos = [...portfolio.photos, ...(uploaded as TourPhoto[])];
      }
      await savePortfolioData(portfolio);
      return Response.json({ portfolio });
    } catch (error) {
      try {
        await deletePortfolioImages(uploadedPaths);
      } catch (cleanupError) {
        const originalMessage = error instanceof Error ? error.message : "Image upload failed.";
        const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : "Temporary image cleanup failed.";
        throw new Error(`${originalMessage} ${cleanupMessage}`);
      }
      throw error;
    }
  } catch (error) {
    const status = error instanceof Error && error.message.includes("not configured") ? 503 : 500;
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not upload the selected images." },
      { status },
    );
  }
}
