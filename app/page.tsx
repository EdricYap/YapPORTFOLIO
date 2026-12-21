"use client";

import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  DEFAULT_PORTFOLIO,
  isPortfolioData,
  type PortfolioData,
  type ProfileDetail,
  type PortfolioProfile,
  type Project,
  type ProjectCategory,
  type SkillGroup,
  type TourPhoto,
  type Certificate,
} from "@/lib/portfolio";
import { loadLocalPortfolio, saveLocalPortfolio } from "@/lib/portfolio-local";

type CategoryFilter = "All" | ProjectCategory;
type CropKind = "profile" | "gallery" | "certificate";

interface PhotoCropSession {
  files: File[];
  titles: string[];
  kind: CropKind;
  aspect: "square" | "landscape";
  index: number;
  completed: File[];
  uploaded: number;
  sourceUrl: string;
  zoom: number;
  offsetX: number;
  offsetY: number;
}

interface CropDragState {
  pointerId: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
}

const PROJECT_CATEGORIES: ProjectCategory[] = ["Web & Database", "Networking", "Hardware"];
const MAX_PHOTO_SIZE = 20 * 1024 * 1024;
const MAX_PHOTOS_PER_UPLOAD = 100;
const MAX_TOTAL_PHOTOS = 500;
const MAX_FILES_PER_SERVER_UPLOAD = 20;
const MAX_TOTAL_SERVER_UPLOAD_SIZE = 40 * 1024 * 1024;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts[parts.length - 1][0] : ""}`.toUpperCase() || "EY";
}

function getFirstAndLastName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]}` : parts[0] ?? "";
}

async function responseError(response: Response) {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    return `Request failed (${response.status}).`;
  }
  return `Request failed (${response.status}).`;
}

async function readPortfolioResponse(response: Response): Promise<{ portfolio: PortfolioData; warning?: string }> {
  if (!response.ok) throw new Error(await responseError(response));
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("portfolio" in body) || !isPortfolioData(body.portfolio)) {
    throw new Error("The server returned invalid portfolio data.");
  }
  return {
    portfolio: body.portfolio,
    warning: "warning" in body && typeof body.warning === "string" ? body.warning : undefined,
  };
}

export default function Portfolio() {
  const [activeTab, setActiveTab] = useState<CategoryFilter>("All");
  const [portfolio, setPortfolio] = useState<PortfolioData>(DEFAULT_PORTFOLIO);
  const [profileDraft, setProfileDraft] = useState<PortfolioProfile>(DEFAULT_PORTFOLIO.profile);
  const [projectsDraft, setProjectsDraft] = useState<Project[]>(DEFAULT_PORTFOLIO.projects);
  const [skillsDraft, setSkillsDraft] = useState<SkillGroup[]>(DEFAULT_PORTFOLIO.skills);
  const [editorOpen, setEditorOpen] = useState(false);
  const [pinPromptOpen, setPinPromptOpen] = useState(false);
  const [pinEntry, setPinEntry] = useState("");
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [adminConfigured, setAdminConfigured] = useState(false);
  const [storageMode, setStorageMode] = useState<"loading" | "local" | "shared">("loading");
  const [editorMessage, setEditorMessage] = useState("");
  const [tourInputError, setTourInputError] = useState("");
  const [zoomedPhoto, setZoomedPhoto] = useState<(TourPhoto | Certificate) | null>(null);
  const [tourIndex, setTourIndex] = useState(0);
  const [tourPhotoAspects, setTourPhotoAspects] = useState<Record<string, "square" | "landscape">>({});
  const [cropSession, setCropSession] = useState<PhotoCropSession | null>(null);
  const [cropReady, setCropReady] = useState(false);
  const [cropBusy, setCropBusy] = useState(false);
  const [cropError, setCropError] = useState("");
  const profileInput = useRef<HTMLInputElement>(null);
  const tourInput = useRef<HTMLInputElement>(null);
  const certificateInput = useRef<HTMLInputElement>(null);
  const cropFrame = useRef<HTMLDivElement>(null);
  const cropImage = useRef<HTMLImageElement>(null);
  const cropSourceUrl = useRef<string | null>(null);
  const cropDrag = useRef<CropDragState | null>(null);
  const tourSwipeStart = useRef<number | null>(null);
  const tourSwipeHandled = useRef(false);
  const localObjectUrls = useRef(new Set<string>());

  const profile = portfolio.profile;
  const tourPhotos = portfolio.photos;
  const certificates = portfolio.certificates ?? [];
  const safeTourIndex = tourPhotos.length === 0 ? 0 : Math.min(tourIndex, tourPhotos.length - 1);
  const currentTourPhoto = tourPhotos[safeTourIndex] ?? null;
  const previousTourPhoto = tourPhotos.length > 1 ? tourPhotos[(safeTourIndex - 1 + tourPhotos.length) % tourPhotos.length] : null;
  const nextTourPhoto = tourPhotos.length > 1 ? tourPhotos[(safeTourIndex + 1) % tourPhotos.length] : null;
  const getTourPhotoAspect = (photo: TourPhoto) => tourPhotoAspects[photo.id] ?? photo.aspect ?? "square";
  const recordTourPhotoAspect = (photoId: string, image: HTMLImageElement) => {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const ratio = image.naturalWidth / image.naturalHeight;
    const aspect = Math.abs(ratio - 1) <= 0.05 ? "square" : "landscape";
    setTourPhotoAspects((current) => current[photoId] === aspect
      ? current
      : { ...current, [photoId]: aspect });
  };
  const filteredProjects = activeTab === "All"
    ? portfolio.projects
    : portfolio.projects.filter((project) => project.category === activeTab);

  useEffect(() => {
    if (tourPhotos.length === 0 || zoomedPhoto || editorOpen || pinPromptOpen || cropSession) return;
    const handleTourKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && (
        event.target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)
      )) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setTourIndex((index) => (index - 1 + tourPhotos.length) % tourPhotos.length);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setTourIndex((index) => (index + 1) % tourPhotos.length);
      }
    };
    window.addEventListener("keydown", handleTourKey);
    return () => window.removeEventListener("keydown", handleTourKey);
  }, [tourPhotos.length, zoomedPhoto, editorOpen, pinPromptOpen, cropSession]);

  useEffect(() => {
    let cancelled = false;
    const loadPortfolio = async () => {
      try {
        const response = await fetch("/api/portfolio", { cache: "no-store" });
        if (!response.ok) throw new Error(await responseError(response));
        const body: unknown = await response.json();
        if (!body || typeof body !== "object" || !("portfolio" in body) || !isPortfolioData(body.portfolio)) {
          throw new Error("The server returned invalid portfolio data.");
        }
        const sharedStorage = "configured" in body && body.configured === true;
        const local = sharedStorage
          ? null
          : await loadLocalPortfolio(DEFAULT_PORTFOLIO);
        if (cancelled) {
          local?.objectUrls.forEach(URL.revokeObjectURL);
          return;
        }
        const loadedPortfolio = local?.portfolio ?? body.portfolio;
        local?.objectUrls.forEach((url) => localObjectUrls.current.add(url));
        setPortfolio(loadedPortfolio);
        setProfileDraft(loadedPortfolio.profile);
        setProjectsDraft(loadedPortfolio.projects);
        setSkillsDraft(loadedPortfolio.skills);
        setStorageMode(sharedStorage ? "shared" : "local");
        if ("warning" in body && typeof body.warning === "string") {
          setEditorMessage(body.warning);
        }
      } catch (error) {
        if (!cancelled) {
          setEditorMessage(error instanceof Error ? error.message : "Could not load shared portfolio data.");
        }
      }

      try {
        const response = await fetch("/api/admin/session", { cache: "no-store" });
        if (!response.ok) throw new Error(await responseError(response));
        const body: unknown = await response.json();
        if (!body || typeof body !== "object") throw new Error("Could not verify the owner session.");
        if (!cancelled) {
          setAdminConfigured("configured" in body && body.configured === true);
          setAdminAuthenticated("authenticated" in body && body.authenticated === true);
        }
      } catch {
        if (!cancelled) setAdminAuthenticated(false);
      }
    };

    void loadPortfolio();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => () => {
    localObjectUrls.current.forEach(URL.revokeObjectURL);
    localObjectUrls.current.clear();
    if (cropSourceUrl.current) URL.revokeObjectURL(cropSourceUrl.current);
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setZoomedPhoto(null);
        setEditorOpen(false);
        setPinPromptOpen(false);
        if (cropSession && !cropBusy) {
          if (cropSourceUrl.current) URL.revokeObjectURL(cropSourceUrl.current);
          cropSourceUrl.current = null;
          setCropSession(null);
        }
      }
    };
    if (zoomedPhoto || editorOpen || pinPromptOpen || cropSession) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", closeOnEscape);
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [zoomedPhoto, editorOpen, pinPromptOpen, cropSession, cropBusy]);

  const openEditor = () => {
    setEditorMessage("");
    setProfileDraft(portfolio.profile);
    setProjectsDraft(portfolio.projects);
    setSkillsDraft(portfolio.skills);
    if (adminAuthenticated) {
      setEditorOpen(true);
    } else {
      setPinEntry("");
      setPinPromptOpen(true);
    }
  };

  const authenticateOwner = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEditorMessage("");
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinEntry }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setAdminAuthenticated(true);
      setPinPromptOpen(false);
      setEditorOpen(true);
      setPinEntry("");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not verify the owner PIN.");
    }
  };

  const signOut = async () => {
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      if (!response.ok) throw new Error(await responseError(response));
      setAdminAuthenticated(false);
      setEditorOpen(false);
      setEditorMessage("Owner editing session ended.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not end the editing session.");
    }
  };

  const updateProfileDraft = (key: keyof PortfolioProfile, value: string) => {
    setProfileDraft((current) => ({ ...current, [key]: value }));
  };

  const addProfileDetail = () => {
    setProfileDraft((current) => ({
      ...current,
      details: [...(current.details ?? []), { label: "", value: "" }],
    }));
  };

  const updateProfileDetail = (index: number, update: Partial<ProfileDetail>) => {
    setProfileDraft((current) => ({
      ...current,
      details: (current.details ?? []).map((detail, itemIndex) =>
        itemIndex === index ? { ...detail, ...update } : detail),
    }));
  };

  const removeProfileDetail = (index: number) => {
    setProfileDraft((current) => ({
      ...current,
      details: (current.details ?? []).filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const persistPortfolio = async (next: PortfolioData) => {
    if (storageMode === "local") {
      await saveLocalPortfolio(next);
      setPortfolio(next);
      return next;
    }
    if (storageMode !== "shared") {
      throw new Error("Portfolio storage is still loading. Please try again.");
    }
    const { portfolio: saved } = await readPortfolioResponse(await fetch("/api/portfolio", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }));
    setPortfolio(saved);
    return saved;
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!profileDraft.name.trim()) {
      setEditorMessage("Please enter your name before saving.");
      return;
    }
    if (profileDraft.details?.some((detail) => !detail.label.trim() || !detail.value.trim())) {
      setEditorMessage("Complete or remove every extra profile detail before saving.");
      return;
    }
    try {
      const updatedProfile = {
        ...profileDraft,
        name: profileDraft.name.trim(),
        details: (profileDraft.details ?? []).map((detail) => ({
          label: detail.label.trim(),
          value: detail.value.trim(),
        })),
      };
      const next: PortfolioData = { ...portfolio, profile: updatedProfile };
      const saved = await persistPortfolio(next);
      setProfileDraft(saved.profile);
      setEditorMessage(storageMode === "local" ? "Profile saved on this browser." : "Profile saved and published.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not save your profile.");
    }
  };

  const beginPhotoCrop = (files: File[], kind: CropKind) => {
    const rejectSelection = (message: string) => {
      setEditorMessage(message);
      if (kind === "gallery") setTourInputError(message);
      if (kind === "certificate") setEditorMessage(message);
    };
    if (files.length > MAX_PHOTOS_PER_UPLOAD) {
      rejectSelection(`Choose no more than ${MAX_PHOTOS_PER_UPLOAD} photos at a time.`);
      return;
    }
    if (kind === "gallery" && portfolio.photos.length + files.length > MAX_TOTAL_PHOTOS) {
      rejectSelection(`The gallery can contain up to ${MAX_TOTAL_PHOTOS} photos.`);
      return;
    }
    if (kind === "certificate" && (portfolio.certificates ?? []).length + files.length > 100) {
      rejectSelection("The certificates gallery can contain up to 100 certificates.");
      return;
    }
    const invalidFile = files.find((file) =>
      !["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size === 0 ||
      file.size > MAX_PHOTO_SIZE,
    );
    if (invalidFile) {
      rejectSelection(`"${invalidFile.name}" is not a supported image or exceeds the 20 MB limit.`);
      return;
    }
    setEditorMessage("");
    if (kind === "gallery") setTourInputError("");
    if (cropSourceUrl.current) URL.revokeObjectURL(cropSourceUrl.current);
    const sourceUrl = URL.createObjectURL(files[0]);
    cropSourceUrl.current = sourceUrl;
    cropDrag.current = null;
    setCropReady(false);
    setCropError("");
    setCropSession({
      files,
      titles: files.map((file) => file.name.replace(/\.[^.]+$/, "").trim().slice(0, 240) || "Tour photo"),
      kind,
      aspect: "square",
      index: 0,
      completed: [],
      uploaded: 0,
      sourceUrl,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });
  };

  const closePhotoCrop = () => {
    if (cropSourceUrl.current) URL.revokeObjectURL(cropSourceUrl.current);
    cropSourceUrl.current = null;
    cropDrag.current = null;
    setCropReady(false);
    setCropError("");
    setCropSession(null);
  };

  const updateProfilePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) beginPhotoCrop([file], "profile");
  };

  const uploadProfilePhoto = async (file: File): Promise<boolean> => {
    try {
      if (storageMode === "local") {
        const url = URL.createObjectURL(file);
        const next: PortfolioData = {
          ...portfolio,
          profile: { ...portfolio.profile, photoUrl: url, photoPath: "profile/local-photo" },
        };
        try {
          await saveLocalPortfolio(next, { profilePhoto: file });
          localObjectUrls.current.add(url);
          setPortfolio(next);
          setProfileDraft(next.profile);
          setEditorMessage("Profile photo saved on this browser.");
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
        return true;
      }
      if (storageMode !== "shared") throw new Error("Portfolio storage is still loading. Please try again.");
      const formData = new FormData();
      formData.set("kind", "profile");
      formData.append("files", file);
      const { portfolio: saved, warning } = await readPortfolioResponse(await fetch("/api/portfolio/photos", {
        method: "POST",
        body: formData,
      }));
      setPortfolio(saved);
      setProfileDraft(saved.profile);
      setEditorMessage(warning ?? "Profile photo published for all visitors.");
      return true;
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not upload the profile photo.");
      return false;
    }
  };

  const onCropPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!cropSession || !cropImage.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    cropDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: cropSession.offsetX,
      offsetY: cropSession.offsetY,
    };
  };

  const onCropPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = cropDrag.current;
    const image = cropImage.current;
    const frame = cropFrame.current;
    if (!cropSession || !drag || drag.pointerId !== event.pointerId || !image || !frame) return;
    const bounds = frame.getBoundingClientRect();
    const coverScale = Math.max(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
    const imageScale = coverScale * cropSession.zoom;
    const maxX = Math.max(0, (image.naturalWidth * imageScale - bounds.width) / 2);
    const maxY = Math.max(0, (image.naturalHeight * imageScale - bounds.height) / 2);
    const offsetX = Math.max(-maxX, Math.min(maxX, drag.offsetX + event.clientX - drag.startX));
    const offsetY = Math.max(-maxY, Math.min(maxY, drag.offsetY + event.clientY - drag.startY));
    setCropSession((current) => current ? { ...current, offsetX, offsetY } : current);
  };

  const onCropPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (cropDrag.current?.pointerId === event.pointerId) cropDrag.current = null;
  };

  const uploadTourPhotos = async (
    files: File[],
    aspect: "square" | "landscape",
    titles: string[],
    uploadedCount: number,
    kind: "gallery" | "certificate" = "gallery",
  ): Promise<boolean> => {
    try {
      if (titles.length !== files.length || titles.some((title) => !title.trim() || title.trim().length > 240)) {
        throw new Error("Enter a photo name of no more than 240 characters for each photo.");
      }
      if (storageMode === "local") {
        const photoBlobs = new Map<string, Blob>();
        const addedPhotos = files.map((file, index): TourPhoto | Certificate => {
          const id = crypto.randomUUID();
          const url = URL.createObjectURL(file);
          photoBlobs.set(id, file);
          if (kind === "certificate") {
            return {
              id,
              title: titles[index].trim(),
              issuer: "Certificate issuer",
              url,
              path: `certificate/${id}`,
              aspect,
            };
          }
          return {
            id,
            title: titles[index].trim(),
            url,
            path: `gallery/${id}`,
            aspect,
          };
        });
        const next: PortfolioData = kind === "certificate"
          ? { ...portfolio, certificates: [...(portfolio.certificates ?? []), ...(addedPhotos as Certificate[])] }
          : { ...portfolio, photos: [...portfolio.photos, ...(addedPhotos as TourPhoto[])] };
        try {
          await saveLocalPortfolio(next, { photoBlobs });
          addedPhotos.forEach((photo) => localObjectUrls.current.add(photo.url));
          setPortfolio(next);
          setEditorMessage(`${files.length} ${kind === "certificate" ? "certificate" : "photo"}${files.length === 1 ? "" : "s"} added to this browser.`);
        } catch (error) {
          addedPhotos.forEach((photo) => URL.revokeObjectURL(photo.url));
          throw error;
        }
        return true;
      }
      if (storageMode !== "shared") throw new Error("Portfolio storage is still loading. Please try again.");
      let chunk: number[] = [];
      let chunkSize = 0;
      const chunks: number[][] = [];
      for (let index = uploadedCount; index < files.length; index += 1) {
        const file = files[index];
        if (file.size > MAX_PHOTO_SIZE) {
          throw new Error(`"${file.name}" exceeds the 20 MB upload limit after cropping.`);
        }
        if (chunk.length > 0 && (
          chunk.length >= MAX_FILES_PER_SERVER_UPLOAD ||
          chunkSize + file.size > MAX_TOTAL_SERVER_UPLOAD_SIZE
        )) {
          chunks.push(chunk);
          chunk = [];
          chunkSize = 0;
        }
        chunk.push(index);
        chunkSize += file.size;
      }
      if (chunk.length > 0) chunks.push(chunk);

      for (const indexes of chunks) {
        const formData = new FormData();
        formData.set("kind", kind);
        formData.set("aspect", aspect);
        indexes.forEach((index) => {
          formData.append("files", files[index]);
          formData.append("titles", titles[index].trim());
        });
        const { portfolio: saved, warning } = await readPortfolioResponse(await fetch("/api/portfolio/photos", {
          method: "POST",
          body: formData,
        }));
        setPortfolio(saved);
        const uploaded = indexes[indexes.length - 1] + 1;
        setCropSession((current) => current ? { ...current, uploaded } : current);
        setEditorMessage(warning ?? `${uploaded} of ${files.length} photos published for all visitors.`);
      }
      if (storageMode === "shared") {
        setEditorMessage(`${files.length} photo${files.length === 1 ? "" : "s"} published for all visitors.`);
      }
      return true;
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not upload the selected photos.");
      return false;
    }
  };

  const applyPhotoCrop = async () => {
    if (!cropSession || !cropReady || cropBusy) return;
    if ((cropSession.kind === "gallery" || cropSession.kind === "certificate") && !cropSession.titles[cropSession.index]?.trim()) {
      setCropError(cropSession.kind === "certificate"
        ? "Enter a name for this certificate before adding it."
        : "Enter a name for this photo before adding it.");
      return;
    }
    setCropBusy(true);
    setCropError("");
    try {
      const image = cropImage.current;
      const frame = cropFrame.current;
      if (!image || !frame || !image.naturalWidth || !image.naturalHeight) {
        throw new Error("The selected photo is not ready to crop.");
      }
      const frameBounds = frame.getBoundingClientRect();
      const coverScale = Math.max(frameBounds.width / image.naturalWidth, frameBounds.height / image.naturalHeight);
      const imageScale = coverScale * cropSession.zoom;
      const sourceWidth = Math.min(image.naturalWidth, frameBounds.width / imageScale);
      const sourceHeight = Math.min(image.naturalHeight, frameBounds.height / imageScale);
      const sourceX = Math.max(0, Math.min(image.naturalWidth - sourceWidth,
        (image.naturalWidth - sourceWidth) / 2 - cropSession.offsetX / imageScale));
      const sourceY = Math.max(0, Math.min(image.naturalHeight - sourceHeight,
        (image.naturalHeight - sourceHeight) / 2 - cropSession.offsetY / imageScale));
      const canvas = document.createElement("canvas");
      canvas.width = cropSession.aspect === "landscape" ? 1600 : 1200;
      canvas.height = cropSession.aspect === "landscape" ? 900 : 1200;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the photo crop.");
      context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("Could not create the cropped photo."));
        }, "image/webp", 0.92);
      });
      const fileName = cropSession.files[cropSession.index].name.replace(/\.[^.]+$/, "") || "photo";
      const croppedFile = new File([blob], `${fileName}.webp`, { type: blob.type || "image/webp" });
      const completed = [...cropSession.completed, croppedFile];

      if (cropSession.index + 1 < cropSession.files.length) {
        const nextUrl = URL.createObjectURL(cropSession.files[cropSession.index + 1]);
        if (cropSourceUrl.current) URL.revokeObjectURL(cropSourceUrl.current);
        cropSourceUrl.current = nextUrl;
        cropDrag.current = null;
        setCropReady(false);
        setCropError("");
        setCropSession({
          ...cropSession,
          aspect: cropSession.aspect,
          index: cropSession.index + 1,
          completed,
          sourceUrl: nextUrl,
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
        });
        return;
      }

      const uploaded = cropSession.kind === "profile"
        ? await uploadProfilePhoto(croppedFile)
        : await uploadTourPhotos(
            completed,
            cropSession.aspect,
            cropSession.titles,
            cropSession.uploaded,
            cropSession.kind,
          );
      if (uploaded) {
        closePhotoCrop();
      } else {
        setCropError("Upload failed. Review the message below, then retry or cancel.");
      }
    } catch (error) {
      setCropError(error instanceof Error ? error.message : "Could not crop the selected photo.");
    } finally {
      setCropBusy(false);
    }
  };

  const removeProfilePhoto = async () => {
    try {
      if (storageMode === "local") {
        const next: PortfolioData = {
          ...portfolio,
          profile: { ...portfolio.profile, photoUrl: null, photoPath: null },
        };
        await saveLocalPortfolio(next, { profilePhoto: null });
        setPortfolio(next);
        setProfileDraft(next.profile);
        setEditorMessage("Profile photo removed.");
        return;
      }
      if (storageMode !== "shared") throw new Error("Portfolio storage is still loading. Please try again.");
      const { portfolio: saved, warning } = await readPortfolioResponse(await fetch("/api/portfolio/photos/profile", {
        method: "DELETE",
      }));
      setPortfolio(saved);
      setProfileDraft(saved.profile);
      setEditorMessage(warning ?? "Profile photo removed.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not remove your profile photo.");
    }
  };

  const addTourPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    beginPhotoCrop(files, "gallery");
  };

  const addCertificates = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    beginPhotoCrop(files, "certificate");
  };

  const renameTourPhoto = async (id: string, title: string) => {
    const nextTitle = title.trim();
    if (!nextTitle) {
      setEditorMessage("Photo titles cannot be empty.");
      return;
    }
    const next: PortfolioData = {
      ...portfolio,
      photos: portfolio.photos.map((photo) => photo.id === id ? { ...photo, title: nextTitle } : photo),
    };
    try {
      await persistPortfolio(next);
      setZoomedPhoto((photo) => photo?.id === id ? { ...photo, title: nextTitle } : photo);
      setEditorMessage(storageMode === "local" ? "Photo title saved." : "Photo title saved and published.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not save the photo title.");
    }
  };

  const deleteTourPhoto = async (id: string) => {
    try {
      if (storageMode === "local") {
        const next: PortfolioData = {
          ...portfolio,
          photos: portfolio.photos.filter((photo) => photo.id !== id),
        };
        await saveLocalPortfolio(next);
        setPortfolio(next);
        setZoomedPhoto((photo) => photo?.id === id ? null : photo);
        setEditorMessage("Photo removed from this browser.");
        return;
      }
      if (storageMode !== "shared") throw new Error("Portfolio storage is still loading. Please try again.");
      const { portfolio: saved, warning } = await readPortfolioResponse(await fetch(`/api/portfolio/photos/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }));
      setPortfolio(saved);
      setZoomedPhoto((photo) => photo?.id === id ? null : photo);
      setEditorMessage(warning ?? "Photo removed from the shared gallery.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not delete the photo.");
    }
  };

  const updateCertificate = async (id: string, updates: Partial<Pick<Certificate, "title" | "issuer">>) => {
    const next: PortfolioData = {
      ...portfolio,
      certificates: (portfolio.certificates ?? []).map((certificate) =>
        certificate.id === id ? { ...certificate, ...updates } : certificate),
    };
    try {
      await persistPortfolio(next);
      setEditorMessage(storageMode === "local" ? "Certificate details saved." : "Certificate details saved and published.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not save the certificate details.");
    }
  };

  const deleteCertificate = async (id: string) => {
    try {
      if (storageMode === "local") {
        const next: PortfolioData = {
          ...portfolio,
          certificates: (portfolio.certificates ?? []).filter((certificate) => certificate.id !== id),
        };
        await saveLocalPortfolio(next);
        setPortfolio(next);
        setZoomedPhoto((item) => item?.id === id ? null : item);
        setEditorMessage("Certificate removed from this browser.");
        return;
      }
      if (storageMode !== "shared") throw new Error("Portfolio storage is still loading. Please try again.");
      const { portfolio: saved, warning } = await readPortfolioResponse(await fetch(`/api/portfolio/photos/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }));
      setPortfolio(saved);
      setZoomedPhoto((item) => item?.id === id ? null : item);
      setEditorMessage(warning ?? "Certificate removed.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not delete the certificate.");
    }
  };

  const saveProjectsAndSkills = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const next: PortfolioData = { ...portfolio, projects: projectsDraft, skills: skillsDraft };
      const saved = await persistPortfolio(next);
      setProjectsDraft(saved.projects);
      setSkillsDraft(saved.skills);
      setEditorMessage(storageMode === "local" ? "Projects and skills saved on this browser." : "Projects and skills saved and published.");
    } catch (error) {
      setEditorMessage(error instanceof Error ? error.message : "Could not save projects and skills.");
    }
  };

  const updateProject = (id: string, update: Partial<Project>) => {
    setProjectsDraft((projects) => projects.map((project) => project.id === id ? { ...project, ...update } : project));
  };

  const addProject = () => {
    setProjectsDraft((projects) => [...projects, {
      id: crypto.randomUUID(),
      title: "New featured project",
      category: "Web & Database",
      description: "",
      tech: [],
      github: "",
      demo: "",
      accent: "cyan",
    }]);
  };

  const updateSkillGroup = (index: number, update: Partial<SkillGroup>) => {
    setSkillsDraft((groups) => groups.map((group, itemIndex) => itemIndex === index ? { ...group, ...update } : group));
  };

  const addSkillGroup = () => setSkillsDraft((groups) => [...groups, { group: "New skill group", items: [] }]);

  return (
    <div className="site-shell">
      <div className="star-field" aria-hidden="true" />
      <div className="space-time-grid" aria-hidden="true" />
      <div className="milky-way" aria-hidden="true" />
      <div className="falling-star falling-star-one" aria-hidden="true" />
      <div className="falling-star falling-star-two" aria-hidden="true" />
      <div className="falling-star falling-star-three" aria-hidden="true" />
      <div className="falling-star falling-star-four" aria-hidden="true" />
      <div className="falling-star falling-star-five" aria-hidden="true" />
      <div className="falling-star falling-star-six" aria-hidden="true" />
      <div className="falling-star falling-star-seven" aria-hidden="true" />
      <div className="falling-star falling-star-eight" aria-hidden="true" />
      <div className="falling-star falling-star-nine" aria-hidden="true" />
      <div className="falling-star falling-star-ten" aria-hidden="true" />
      <div className="falling-star falling-star-eleven" aria-hidden="true" />
      <div className="falling-star falling-star-twelve" aria-hidden="true" />
      <div className="falling-star falling-star-thirteen" aria-hidden="true" />
      <div className="falling-star falling-star-fourteen" aria-hidden="true" />
      <div className="falling-star falling-star-fifteen" aria-hidden="true" />
      <div className="falling-star falling-star-sixteen" aria-hidden="true" />
      <div className="nebula nebula-one" aria-hidden="true" />
      <div className="nebula nebula-two" aria-hidden="true" />
      <div className="comet" aria-hidden="true" />
      <div className="black-hole" aria-hidden="true" />
      <div className="space-planet space-planet-one" aria-hidden="true" />
      <div className="space-planet space-planet-two" aria-hidden="true" />
      <div className="space-planet space-planet-three" aria-hidden="true" />
      <div className="pulsar" aria-hidden="true" />
      <div className="asteroid-belt" aria-hidden="true" />
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Go to top">
          {profile.photoUrl ? (
            <Image className="brand-avatar" src={profile.photoUrl} alt="" width={38} height={38} unoptimized />
          ) : (
            <span>EY</span>
          )}
          <b>{getFirstAndLastName(profile.name)}</b>
        </a>
        <nav className="section-nav" aria-label="Main navigation">
          <a href="#resume" aria-label="Introduction, Jupiter">Introduction</a>
          <a href="#tour" aria-label="Tour, Earth">Tour</a>
          <a href="#projects" aria-label="Projects, Mars">Projects</a>
          <a href="#contact" aria-label="Contact, Saturn">Contact</a>
        </nav>
        <div className="topbar-tools">
          <a className="topbar-status" href="#contact"><i /> Available</a>
          <button className="editor-trigger" onClick={openEditor} aria-label="Open owner editor" title="Owner access">✦</button>
        </div>
      </header>

      <main id="top">
        <section className="hero" id="about">
          <div className="hero-copy">
            <p className="eyebrow"><span /> {profile.role} · {profile.location}</p>
            <h1>{profile.name}</h1>
            <h2 className="hero-role">{profile.role}</h2>
            <p className="hero-lead">{profile.description}</p>
            <div className="hero-actions">
              <a className="button-primary" href="#projects">View projects <span>↗</span></a>
              <a className="button-quiet" href="#tour">View tour journal <span>↓</span></a>
            </div>
          </div>

          <div className="hero-orbit solar-system" aria-label="Solar system navigation">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit orbit-three" />
            <div className="sun">
              {profile.photoUrl ? (
                <Image src={profile.photoUrl} alt={profile.name} width={500} height={500} unoptimized />
              ) : (
                <div className="sun-placeholder">
                  <span>{getInitials(profile.name)}</span>
                  <small>{profile.name.split(/\s+/).slice(0, 2).join(" ")}</small>
                </div>
              )}
            </div>
            {adminAuthenticated && (
              <button className="sun-upload" onClick={() => profileInput.current?.click()} aria-label="Upload profile photo">＋</button>
            )}
            <a className="orbit-destination destination-introduction" href="#resume" aria-label="Go to Introduction">
              <i className="destination-planet planet-jupiter" />
              <b>Introduction</b>
            </a>
            <a className="orbit-destination destination-tour" href="#tour" aria-label="Go to Tour">
              <i className="destination-planet planet-earth" />
              <b>Tour</b>
            </a>
            <a className="orbit-destination destination-projects" href="#projects" aria-label="Go to Projects">
              <i className="destination-planet planet-mars" />
              <b>Projects</b>
            </a>
            <a className="orbit-destination destination-contact" href="#contact" aria-label="Go to Contact">
              <i className="destination-planet planet-saturn">
                <span className="saturn-ring saturn-ring-back" aria-hidden="true" />
                <span className="saturn-ring saturn-ring-front" aria-hidden="true" />
              </i>
              <b>Contact</b>
            </a>
            <div className="planet-decoration destination-mercury" aria-hidden="true">
              <i className="destination-planet planet-mercury" />
            </div>
            <div className="planet-decoration destination-venus" aria-hidden="true">
              <i className="destination-planet planet-venus" />
            </div>
            <div className="planet-decoration destination-uranus" aria-hidden="true">
              <i className="destination-planet planet-uranus" />
            </div>
            <div className="planet-decoration destination-neptune" aria-hidden="true">
              <i className="destination-planet planet-neptune" />
            </div>
            {adminAuthenticated && (
              <input ref={profileInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={updateProfilePhoto} hidden />
            )}
          </div>
        </section>

        <section className="metrics" aria-label="Profile highlights">
          <div><strong>IT</strong><span>Student</span></div>
          <div><strong>{String(portfolio.skills.reduce((count, group) => count + group.items.length, 0)).padStart(2, "0")}+</strong><span>Core skills</span></div>
          <div><strong>{String(portfolio.projects.length).padStart(2, "0")}</strong><span>Featured projects</span></div>
          <div><strong>{String(portfolio.photos.length).padStart(2, "0")}</strong><span>Tour memories</span></div>
        </section>

        <section className="resume-section" id="resume">
          <div className="section-heading resume-heading">
            <div>
              <p className="eyebrow"><span /> Get to know me</p>
              <h2>About myself</h2>
            </div>
            <button className="resume-button" type="button" onClick={() => window.print()}>
              Print introduction <span>↓</span>
            </button>
          </div>

          <div className="resume-layout">
            <aside className="resume-summary">
              <div className="resume-profile-photo">
                {profile.photoUrl ? (
                  <Image src={profile.photoUrl} alt={profile.name} width={240} height={240} unoptimized />
                ) : (
                  <span>{getInitials(profile.name)}</span>
                )}
              </div>
              <p className="resume-name">{profile.name}</p>
              <p>{profile.role}</p>
              <dl>
                <div><dt>Location</dt><dd>{profile.location}</dd></div>
                <div><dt>Email</dt><dd><a href={`mailto:${profile.email}`}>{profile.email}</a></dd></div>
                <div><dt>Focus</dt><dd>Web, data, networks &amp; hardware</dd></div>
                {(profile.details ?? []).map((detail, index) => (
                  <div key={`${detail.label}-${index}`}>
                    <dt>{detail.label}</dt>
                    <dd>{detail.value}</dd>
                  </div>
                ))}
              </dl>
            </aside>
            <div className="resume-content">
              <article className="resume-block">
                <h3>My introduction</h3>
                <p>{profile.description}</p>
              </article>
              <article className="resume-block">
                <h3>What drives me</h3>
                <div className="resume-entry">
                  <div>
                    <strong>Continuous growth</strong>
                    <span>I enjoy learning new tools and improving my work through every project.</span>
                  </div>
                  <time>Mindset</time>
                </div>
              </article>
              <article className="resume-block">
                <h3>What I enjoy building</h3>
                <div className="resume-entry">
                  <div>
                    <strong>Useful digital systems</strong>
                    <span>Web applications and databases that solve practical problems.</span>
                  </div>
                  <time>Build</time>
                </div>
                <div className="resume-entry">
                  <div>
                    <strong>Connected systems</strong>
                    <span>Network designs that improve communication and understanding.</span>
                  </div>
                  <time>Explore</time>
                </div>
                <div className="resume-entry">
                  <div>
                    <strong>Hands-on technology</strong>
                    <span>Hardware prototypes that bring code and electronics together.</span>
                  </div>
                  <time>Create</time>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="certificates-section" id="certificates">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span /> Credentials</p>
              <h2>Certificates</h2>
            </div>
            {adminAuthenticated ? (
              <button className="certificate-add-button" type="button" onClick={() => certificateInput.current?.click()}>
                Add certificate <span>＋</span>
              </button>
            ) : (
              <p>Training, course completion, and professional certificates.</p>
            )}
          </div>
          {certificates.length > 0 ? (
            <div className="certificate-grid">
              {certificates.map((certificate) => (
                <button
                  className="certificate-card"
                  type="button"
                  key={certificate.id}
                  onClick={() => setZoomedPhoto(certificate)}
                  aria-label={`View certificate: ${certificate.title}`}
                >
                  <div className="certificate-image">
                    <Image src={certificate.url} alt={certificate.title} width={800} height={600} unoptimized />
                  </div>
                  <div className="certificate-caption">
                    <strong>{certificate.title}</strong>
                    {certificate.issuer && <span>{certificate.issuer}</span>}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="certificate-empty">
              <span>No certificates added yet</span>
              <p>{adminAuthenticated ? "Use Add certificate to place your first credential here." : "Certificates will appear here."}</p>
            </div>
          )}
          {adminAuthenticated && (
            <input
              ref={certificateInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
              multiple
              onChange={addCertificates}
              hidden
            />
          )}
        </section>

        <section className="tour-section" id="tour">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span /> Educational tour</p>
              <h2>Tour memories</h2>
            </div>
            <p>Step into a cosmic gallery of tour memories. Select a frame, or browse with the arrows.</p>
          </div>

          <div className="gallery-room tour-slider" aria-label="Educational tour photo museum">
            {adminAuthenticated && (
              <button className="gallery-add-button" onClick={() => tourInput.current?.click()}>
                Add tour photos <span>＋</span>
              </button>
            )}
            {currentTourPhoto ? (
              <div className="tour-gallery-stage">
                {previousTourPhoto && (
                  <button
                    className={`tour-side-frame tour-side-frame-prev is-${getTourPhotoAspect(previousTourPhoto)}`}
                    type="button"
                    onClick={() => setTourIndex((safeTourIndex - 1 + tourPhotos.length) % tourPhotos.length)}
                    aria-label={`View previous photo: ${previousTourPhoto.title}`}
                  >
                    <Image
                      src={previousTourPhoto.url}
                      alt=""
                      width={500}
                      height={350}
                      unoptimized
                      onLoad={(event) => recordTourPhotoAspect(previousTourPhoto.id, event.currentTarget)}
                    />
                    <span>{previousTourPhoto.title}</span>
                  </button>
                )}
                {nextTourPhoto && (
                  <button
                    className={`tour-side-frame tour-side-frame-next is-${getTourPhotoAspect(nextTourPhoto)}`}
                    type="button"
                    onClick={() => setTourIndex((safeTourIndex + 1) % tourPhotos.length)}
                    aria-label={`View next photo: ${nextTourPhoto.title}`}
                  >
                    <Image
                      src={nextTourPhoto.url}
                      alt=""
                      width={500}
                      height={350}
                      unoptimized
                      onLoad={(event) => recordTourPhotoAspect(nextTourPhoto.id, event.currentTarget)}
                    />
                    <span>{nextTourPhoto.title}</span>
                  </button>
                )}
                <div
                  className={`tour-slide is-${getTourPhotoAspect(currentTourPhoto)}`}
                  key={currentTourPhoto.id}
                  onPointerDown={(event) => {
                    tourSwipeStart.current = event.clientX;
                    tourSwipeHandled.current = false;
                  }}
                  onPointerUp={(event) => {
                    if (tourSwipeStart.current === null) return;
                    const distance = event.clientX - tourSwipeStart.current;
                    tourSwipeStart.current = null;
                    if (Math.abs(distance) < 40) return;
                    tourSwipeHandled.current = true;
                    window.setTimeout(() => {
                      tourSwipeHandled.current = false;
                    }, 0);
                    setTourIndex((index) => distance > 0
                      ? (index - 1 + tourPhotos.length) % tourPhotos.length
                      : (index + 1) % tourPhotos.length);
                  }}
                  onPointerCancel={() => {
                    tourSwipeStart.current = null;
                    tourSwipeHandled.current = false;
                  }}
                >
                  <button
                    className="tour-slide-image"
                    onClick={() => {
                      if (tourSwipeHandled.current) {
                        tourSwipeHandled.current = false;
                        return;
                      }
                      setZoomedPhoto(currentTourPhoto);
                    }}
                    aria-label={`Zoom in on ${currentTourPhoto.title}`}
                  >
                    <Image
                      src={currentTourPhoto.url}
                      alt={currentTourPhoto.title}
                      width={1600}
                      height={1000}
                      unoptimized
                      onLoad={(event) => recordTourPhotoAspect(currentTourPhoto.id, event.currentTarget)}
                    />
                  </button>
                  <div className="tour-slide-caption">
                    <span>{String(safeTourIndex + 1).padStart(2, "0")} / {String(tourPhotos.length).padStart(2, "0")}</span>
                    <p>{currentTourPhoto.title}</p>
                  </div>
                </div>
                <button
                  className="tour-slide-arrow tour-slide-prev"
                  type="button"
                  onClick={() => setTourIndex((index) => (index - 1 + tourPhotos.length) % tourPhotos.length)}
                  aria-label="Previous tour photo"
                >
                  ‹
                </button>
                <button
                  className="tour-slide-arrow tour-slide-next"
                  type="button"
                  onClick={() => setTourIndex((index) => (index + 1) % tourPhotos.length)}
                  aria-label="Next tour photo"
                >
                  ›
                </button>
                <div className="tour-slide-dots" aria-label="Choose a tour photo">
                  {tourPhotos.map((photo, index) => (
                    <button
                      key={photo.id}
                      type="button"
                      className={index === safeTourIndex ? "active" : ""}
                      onClick={() => setTourIndex(index)}
                      aria-label={`Show tour photo ${index + 1}: ${photo.title}`}
                      aria-current={index === safeTourIndex ? "true" : undefined}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="empty-gallery tour-empty">
                <span>No tour photos yet</span>
                <p>{adminAuthenticated ? "Use Add tour photos to add your first memory." : "Tour photographs will appear here."}</p>
              </div>
            )}
          </div>
          {adminAuthenticated && (
            <input ref={tourInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple onChange={addTourPhotos} hidden />
          )}
          {adminAuthenticated && tourInputError && (
            <p className="editor-message is-error" role="alert">{tourInputError}</p>
          )}
        </section>

        <section className="projects-section" id="projects">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span /> Selected work</p>
              <h2>Featured projects</h2>
            </div>
            <div className="project-tabs" aria-label="Project categories">
              {(["All", ...PROJECT_CATEGORIES] as CategoryFilter[]).map((tab) => (
                <button
                  key={tab}
                  className={activeTab === tab ? "active" : ""}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="projects-grid">
            {filteredProjects.map((project, index) => (
              <article className={`project-card project-${project.accent}`} key={project.id}>
                <div className="project-index">{String(index + 1).padStart(2, "0")}</div>
                <div className="project-visual">
                  <div className="project-rings"><i /><i /><i /></div>
                  <span>{project.category === "Hardware" ? "HW" : project.category === "Networking" ? "NET" : "DEV"}</span>
                </div>
                <p>{project.category}</p>
                <h3>{project.title}</h3>
                <span className="project-description">{project.description}</span>
                <div className="project-footer">
                  <div>{project.tech.map((item) => <i key={item}>{item}</i>)}</div>
                  {project.github && <a href={project.github} target="_blank" rel="noreferrer" aria-label={`View ${project.title}`}>↗</a>}
                </div>
              </article>
            ))}
            {filteredProjects.length === 0 && <p className="empty-projects">No projects in this category yet.</p>}
          </div>
        </section>

        <section className="skills-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow"><span /> Capability map</p>
              <h2>Technical skills</h2>
            </div>
          </div>
          <div className="skills-grid">
            {portfolio.skills.map(({ group, items }, index) => (
              <article key={group}>
                <div className="skill-head"><span>{String(index + 1).padStart(2, "0")}</span><b>{group}</b></div>
                <ul>
                  {items.map((item) => <li key={item}><i />{item}</li>)}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="contact-section" id="contact">
          <div className="contact-glow" />
          <p className="eyebrow"><span /> Open for opportunities</p>
          <h2>Let&apos;s work<br /><em>and build together.</em></h2>
          <div className="contact-actions">
            <a className="button-primary" href={`mailto:${profile.email}`}>Send an email <span>↗</span></a>
            <a className="button-quiet" href={profile.githubUrl || DEFAULT_PORTFOLIO.profile.githubUrl} target="_blank" rel="noreferrer">GitHub profile <span>↗</span></a>
          </div>
        </section>
      </main>

      {pinPromptOpen && (
        <div className="editor-overlay" role="dialog" aria-modal="true" aria-labelledby="pin-title">
          <button className="editor-backdrop" onClick={() => setPinPromptOpen(false)} aria-label="Close PIN prompt" />
          <section className="editor-panel pin-panel">
            <header className="editor-header">
              <div>
                <p className="eyebrow"><span /> Owner access</p>
                <h2 id="pin-title">Confirm it&apos;s you</h2>
              </div>
              <button onClick={() => setPinPromptOpen(false)} aria-label="Close PIN prompt">×</button>
            </header>
            {adminConfigured ? (
              <form className="profile-editor" onSubmit={authenticateOwner}>
                <p className="pin-explanation">Enter your private portfolio PIN to manage content. Visitors can view the portfolio but cannot make changes.</p>
                <label>
                  Owner PIN
                  <input
                    type="password"
                    value={pinEntry}
                    onChange={(event) => setPinEntry(event.target.value)}
                    autoComplete="current-password"
                    required
                    autoFocus
                  />
                </label>
                <button className="editor-save" type="submit">Unlock editor</button>
              </form>
            ) : (
              <div className="profile-editor">
                <p className="pin-explanation">Owner-only editing is not configured yet. Add the server settings and run the Supabase setup in the README before enabling shared edits.</p>
              </div>
            )}
            {editorMessage && <p className="editor-message is-error" role="alert">{editorMessage}</p>}
            {storageMode === "local" && adminConfigured && (
              <p className="editor-message is-local" role="status">Local mode saves edits and photos in this browser only. Configure Supabase to share them with visitors.</p>
            )}
          </section>
        </div>
      )}

      {editorOpen && adminAuthenticated && (
        <div className="editor-overlay" role="dialog" aria-modal="true" aria-labelledby="editor-title">
          <button className="editor-backdrop" onClick={() => setEditorOpen(false)} aria-label="Close portfolio editor" />
          <section className="editor-panel">
            <header className="editor-header">
              <div>
                <p className="eyebrow"><span /> Owner controls</p>
                <h2 id="editor-title">Edit your portfolio</h2>
              </div>
              <div className="editor-header-actions">
                <button className="editor-signout" onClick={() => void signOut()}>Sign out</button>
                <button onClick={() => setEditorOpen(false)} aria-label="Close editor">×</button>
              </div>
            </header>

            <form className="profile-editor" onSubmit={saveProfile}>
              <h3>About you</h3>
              <label>
                Name
                <input value={profileDraft.name} onChange={(event) => updateProfileDraft("name", event.target.value)} required />
              </label>
              <label>
                Role
                <input value={profileDraft.role} onChange={(event) => updateProfileDraft("role", event.target.value)} />
              </label>
              <label>
                Introduction
                <textarea value={profileDraft.description} onChange={(event) => updateProfileDraft("description", event.target.value)} rows={4} />
              </label>
              <div className="editor-field-row">
                <label>
                  Email
                  <input type="email" value={profileDraft.email} onChange={(event) => updateProfileDraft("email", event.target.value)} />
                </label>
                <label>
                  Location
                  <input value={profileDraft.location} onChange={(event) => updateProfileDraft("location", event.target.value)} />
                </label>
              </div>
              <label>
                GitHub profile URL
                <input
                  type="url"
                  value={profileDraft.githubUrl || DEFAULT_PORTFOLIO.profile.githubUrl}
                  onChange={(event) => updateProfileDraft("githubUrl", event.target.value)}
                  placeholder="https://github.com/yourusername"
                />
              </label>
              <section className="profile-details-editor" aria-label="Additional profile details">
                <div className="profile-detail-heading">
                  <div>
                    <h4>Additional details</h4>
                    <p>Add age, education, interests, or anything else you want visitors to know.</p>
                  </div>
                  <button
                    type="button"
                    onClick={addProfileDetail}
                    disabled={(profileDraft.details?.length ?? 0) >= 20}
                  >
                    ＋ Add detail
                  </button>
                </div>
                {(profileDraft.details ?? []).map((detail, index) => (
                  <div className="profile-detail-row" key={`profile-detail-${index}`}>
                    <label>
                      Detail
                      <input
                        value={detail.label}
                        onChange={(event) => updateProfileDetail(index, { label: event.target.value })}
                        maxLength={80}
                        placeholder="Age"
                        required
                      />
                    </label>
                    <label>
                      Information
                      <input
                        value={detail.value}
                        onChange={(event) => updateProfileDetail(index, { value: event.target.value })}
                        maxLength={500}
                        placeholder="Your information"
                        required
                      />
                    </label>
                    <button
                      className="profile-detail-remove"
                      type="button"
                      onClick={() => removeProfileDetail(index)}
                      aria-label={`Remove ${detail.label || "profile detail"}`}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </section>
              <div className="profile-photo-controls">
                <button type="button" onClick={() => profileInput.current?.click()}>Change profile photo</button>
                {profile.photoUrl && <button type="button" onClick={() => void removeProfilePhoto()}>Remove profile photo</button>}
              </div>
              <button className="editor-save" type="submit">Save profile</button>
            </form>

            <form className="project-manager" onSubmit={saveProjectsAndSkills}>
              <div className="photo-manager-heading">
                <div>
                  <h3>Featured projects</h3>
                  <p>Update, add, or remove projects shown to visitors.</p>
                </div>
                <button type="button" onClick={addProject}>＋ Add project</button>
              </div>
              {projectsDraft.map((project) => (
                <article className="project-edit-card" key={project.id}>
                  <label>
                    Project title
                    <input value={project.title} onChange={(event) => updateProject(project.id, { title: event.target.value })} required />
                  </label>
                  <label>
                    Category
                    <select
                      value={project.category}
                      onChange={(event) => {
                        const category = PROJECT_CATEGORIES.find((item) => item === event.target.value);
                        if (category) updateProject(project.id, { category });
                      }}
                    >
                      {PROJECT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                    </select>
                  </label>
                  <label>
                    Description
                    <textarea value={project.description} onChange={(event) => updateProject(project.id, { description: event.target.value })} rows={3} />
                  </label>
                  <label>
                    Technologies (comma separated)
                    <input value={project.tech.join(", ")} onChange={(event) => updateProject(project.id, { tech: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} />
                  </label>
                  <label>
                    Project link
                    <input type="url" value={project.github} onChange={(event) => updateProject(project.id, { github: event.target.value })} placeholder="https://..." />
                  </label>
                  <button className="project-remove-button" type="button" onClick={() => setProjectsDraft((projects) => projects.filter((item) => item.id !== project.id))}>Remove project</button>
                </article>
              ))}

              <div className="photo-manager-heading skills-editor-heading">
                <div>
                  <h3>Skills</h3>
                  <p>Keep skill names comma-separated.</p>
                </div>
                <button type="button" onClick={addSkillGroup}>＋ Add group</button>
              </div>
              {skillsDraft.map((group, index) => (
                <div className="skill-edit-row" key={`${group.group}-${index}`}>
                  <label>
                    Group name
                    <input value={group.group} onChange={(event) => updateSkillGroup(index, { group: event.target.value })} required />
                  </label>
                  <label>
                    Skills
                    <input value={group.items.join(", ")} onChange={(event) => updateSkillGroup(index, { items: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} />
                  </label>
                  <button className="project-remove-button" type="button" onClick={() => setSkillsDraft((groups) => groups.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
                </div>
              ))}
              <button className="editor-save" type="submit">Save projects and skills</button>
            </form>

            <section className="photo-manager certificate-manager">
              <div className="photo-manager-heading">
                <div>
                  <h3>Certificates</h3>
                  <p>Add certificate images and set their names and issuing organizations.</p>
                </div>
                <button type="button" onClick={() => certificateInput.current?.click()}>＋ Add certificate</button>
              </div>
              {certificates.length === 0 ? (
                <p className="photo-manager-empty">No certificates added yet.</p>
              ) : (
                <ul>
                  {certificates.map((certificate) => (
                    <li key={certificate.id}>
                      <Image src={certificate.url} alt="" width={72} height={54} unoptimized />
                      <label>
                        Certificate name
                        <input
                          value={certificate.title}
                          onChange={(event) => setPortfolio((current) => ({
                            ...current,
                            certificates: (current.certificates ?? []).map((item) =>
                              item.id === certificate.id ? { ...item, title: event.target.value } : item),
                          }))}
                          onBlur={(event) => void updateCertificate(certificate.id, { title: event.target.value })}
                        />
                      </label>
                      <label>
                        Issuer
                        <input
                          value={certificate.issuer}
                          onChange={(event) => setPortfolio((current) => ({
                            ...current,
                            certificates: (current.certificates ?? []).map((item) =>
                              item.id === certificate.id ? { ...item, issuer: event.target.value } : item),
                          }))}
                          onBlur={(event) => void updateCertificate(certificate.id, { issuer: event.target.value })}
                        />
                      </label>
                      <button type="button" onClick={() => void deleteCertificate(certificate.id)} aria-label={`Delete ${certificate.title}`}>Delete</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="photo-manager">
              <div className="photo-manager-heading">
                <div>
                  <h3>Tour photos</h3>
                  <p>{storageMode === "local" ? "Saved in this browser only. Add up to 100 photos per batch." : "Shared with visitors. Add up to 100 photos per batch; each image can be up to 20 MB."}</p>
                </div>
                <button type="button" onClick={() => tourInput.current?.click()}>＋ Add photos</button>
              </div>
              {tourPhotos.length === 0 ? (
                <p className="photo-manager-empty">No tour photos added yet.</p>
              ) : (
                <ul>
                  {tourPhotos.map((photo) => (
                    <li key={photo.id}>
                      <Image src={photo.url} alt="" width={72} height={54} unoptimized />
                      <label>
                        Photo title
                        <input
                          value={photo.title}
                          onChange={(event) => setPortfolio((current) => ({
                            ...current,
                            photos: current.photos.map((item) => item.id === photo.id ? { ...item, title: event.target.value } : item),
                          }))}
                          onBlur={(event) => void renameTourPhoto(photo.id, event.target.value)}
                        />
                      </label>
                      <button type="button" onClick={() => void deleteTourPhoto(photo.id)} aria-label={`Delete ${photo.title}`}>Delete</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {storageMode === "local" && (
              <p className="editor-message is-local" role="status">Local mode: your edits and photos are saved in this browser only. Configure Supabase to publish them to all visitors.</p>
            )}
            {editorMessage && (
              <p className={`editor-message ${/Could not|not configured|failed|invalid|Enter the owner PIN|Request failed/i.test(editorMessage) ? "is-error" : ""}`} role="status">
                {editorMessage}
              </p>
            )}
          </section>
        </div>
      )}

      {cropSession && (
        <div className="photo-crop-overlay" role="dialog" aria-modal="true" aria-labelledby="crop-title">
          <button
            className="photo-crop-backdrop"
            onClick={closePhotoCrop}
            aria-label="Cancel photo crop"
            disabled={cropBusy}
          />
          <section className="photo-crop-panel">
            <header className="photo-crop-header">
              <div>
                <p className="eyebrow"><span /> Photo preparation</p>
                <h2 id="crop-title">{cropSession.kind === "profile" ? "Crop your profile photo" : cropSession.kind === "certificate" ? "Crop certificate" : "Crop tour photo"}</h2>
                {(cropSession.kind === "gallery" || cropSession.kind === "certificate") && cropSession.files.length > 1 && (
                  <p className="photo-crop-progress">Photo {cropSession.index + 1} of {cropSession.files.length}</p>
                )}
                {(cropSession.kind === "gallery" || cropSession.kind === "certificate") && cropSession.uploaded > 0 && (
                  <p className="photo-crop-progress">
                    {cropSession.uploaded} photo{cropSession.uploaded === 1 ? "" : "s"} saved; retry will continue with the rest.
                  </p>
                )}
              </div>
              <button type="button" onClick={closePhotoCrop} aria-label="Cancel photo crop" disabled={cropBusy}>×</button>
            </header>
            <div
              className={`photo-crop-preview${cropSession.aspect === "landscape" ? " is-landscape" : ""}`}
              ref={cropFrame}
              onPointerDown={onCropPointerDown}
              onPointerMove={onCropPointerMove}
              onPointerUp={onCropPointerEnd}
              onPointerCancel={onCropPointerEnd}
              aria-label="Drag to reposition the crop"
            >
              <Image
                ref={cropImage}
                src={cropSession.sourceUrl}
                alt="Photo crop preview"
                width={1200}
                height={1200}
                unoptimized
                draggable={false}
                onLoad={() => setCropReady(true)}
                style={{
                  transform: `translate(${cropSession.offsetX}px, ${cropSession.offsetY}px) scale(${cropSession.zoom})`,
                }}
              />
              <span className="photo-crop-frame" aria-hidden="true" />
            </div>
            <p className="photo-crop-help">
              Drag the photo to reposition it, then adjust the zoom.
              {cropSession.kind === "profile"
                ? " Profile photos use a square crop."
                : cropSession.kind === "certificate"
                  ? " Choose a crop that keeps the full certificate readable."
                  : " Choose square or landscape for this tour photo."}
            </p>
            {(cropSession.kind === "gallery" || cropSession.kind === "certificate") && (
              <>
                <label className="photo-crop-title">
                  {cropSession.kind === "certificate" ? "Certificate name" : "Photo name"}
                  <input
                    value={cropSession.titles[cropSession.index]}
                    onChange={(event) => {
                      const title = event.target.value;
                      setCropSession((current) => current
                        ? {
                          ...current,
                          titles: current.titles.map((item, index) => index === current.index ? title : item),
                        }
                        : current);
                    }}
                    maxLength={240}
                    required
                    autoComplete="off"
                  />
                </label>
                <div className="photo-crop-aspect" aria-label="Tour photo crop shape">
                  <button
                    type="button"
                    aria-pressed={cropSession.aspect === "square"}
                    onClick={() => setCropSession((current) => current
                      ? { ...current, aspect: "square", offsetX: 0, offsetY: 0 }
                      : current)}
                    disabled={!cropReady || cropBusy}
                  >
                    Square
                  </button>
                  <button
                    type="button"
                    aria-pressed={cropSession.aspect === "landscape"}
                    onClick={() => setCropSession((current) => current
                      ? { ...current, aspect: "landscape", offsetX: 0, offsetY: 0 }
                      : current)}
                    disabled={!cropReady || cropBusy}
                  >
                    Landscape 16:9
                  </button>
                </div>
              </>
            )}
            <label className="photo-crop-zoom">
              Zoom
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={cropSession.zoom}
                onChange={(event) => setCropSession((current) => current
                  ? { ...current, zoom: Number(event.target.value) }
                  : current)}
                disabled={!cropReady || cropBusy}
              />
            </label>
            {cropError && <p className="photo-crop-error" role="alert">{cropError}</p>}
            {editorMessage && <p className="photo-crop-error" role="status">{editorMessage}</p>}
            <div className="photo-crop-actions">
              <button type="button" onClick={closePhotoCrop} disabled={cropBusy}>Cancel</button>
              <button
                type="button"
                onClick={() => setCropSession((current) => current ? { ...current, offsetX: 0, offsetY: 0, zoom: 1 } : current)}
                disabled={!cropReady || cropBusy}
              >
                Reset crop
              </button>
              <button type="button" onClick={() => void applyPhotoCrop()} disabled={!cropReady || cropBusy}>
                {cropBusy
                  ? "Saving…"
                  : cropSession.kind === "profile"
                    ? "Crop and save"
                    : cropSession.index + 1 < cropSession.files.length
                      ? "Crop and continue"
                      : cropSession.files.length > 1
                        ? "Crop and add photos"
                        : "Crop and add photo"}
              </button>
            </div>
          </section>
        </div>
      )}

      {zoomedPhoto && (
        <div className="photo-lightbox" role="dialog" aria-modal="true" aria-label={zoomedPhoto.title}>
          <button className="lightbox-backdrop" onClick={() => setZoomedPhoto(null)} aria-label="Close photo" />
          <div className="lightbox-frame">
            <button className="lightbox-close" onClick={() => setZoomedPhoto(null)} aria-label="Close photo">×</button>
            <Image src={zoomedPhoto.url} alt={zoomedPhoto.title} width={1600} height={1200} unoptimized />
            <p>{zoomedPhoto.title}</p>
          </div>
        </div>
      )}

      <footer>
        <a className="brand" href="#top"><span>EY</span><b>{profile.name}</b></a>
        <p>© 2026 {profile.name}</p>
        <a href="#top">Back to top ↑</a>
      </footer>
    </div>
  );
}
