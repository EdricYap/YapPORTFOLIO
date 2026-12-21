import type { Certificate, PortfolioData, PortfolioProfile, TourPhoto } from "@/lib/portfolio";

const DATABASE_NAME = "yap-portfolio-local";
const DATABASE_VERSION = 1;
const STORE_NAME = "portfolio";

type StoredProfile = Omit<PortfolioProfile, "photoUrl" | "photoPath">;

interface StoredPortfolio {
  profile: StoredProfile;
  profilePhoto: Blob | null;
  projects: PortfolioData["projects"];
  skills: PortfolioData["skills"];
  photos: Array<{ id: string; title: string; aspect?: TourPhoto["aspect"]; blob: Blob }>;
  certificates: Array<{ id: string; title: string; issuer: string; aspect?: Certificate["aspect"]; blob: Blob }>;
}

interface LocalSaveOptions {
  profilePhoto?: Blob | null;
  photoBlobs?: ReadonlyMap<string, Blob>;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support local photo storage."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local portfolio storage."));
    request.onblocked = () => reject(new Error("Local portfolio storage is blocked by another open tab."));
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not read local portfolio data."));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Local portfolio changes were not saved."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Local portfolio changes were not saved."));
  });
}

async function readStoredPortfolio(): Promise<StoredPortfolio | undefined> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const completed = transactionComplete(transaction);
    const stored = await requestValue<StoredPortfolio | undefined>(
      transaction.objectStore(STORE_NAME).get("current"),
    );
    await completed;
    return stored;
  } finally {
    database.close();
  }
}

export async function loadLocalPortfolio(fallback: PortfolioData) {
  const stored = await readStoredPortfolio();
  if (!stored) return { portfolio: fallback, objectUrls: [] as string[] };

  const objectUrls: string[] = [];
  const profileUrl = stored.profilePhoto ? URL.createObjectURL(stored.profilePhoto) : null;
  if (profileUrl) objectUrls.push(profileUrl);
  const photos: TourPhoto[] = stored.photos.map(({ id, title, aspect, blob }) => {
    const url = URL.createObjectURL(blob);
    objectUrls.push(url);
    return { id, title, url, path: `gallery/${id}`, aspect };
  });
  const certificates: Certificate[] = (stored.certificates ?? []).map(({ id, title, issuer, aspect, blob }) => {
    const url = URL.createObjectURL(blob);
    objectUrls.push(url);
    return { id, title, issuer, url, path: `certificate/${id}`, aspect };
  });

  return {
    portfolio: {
      profile: {
        ...stored.profile,
        photoUrl: profileUrl,
        photoPath: profileUrl ? "profile/local-photo" : null,
      },
      projects: stored.projects,
      skills: stored.skills,
      photos,
      certificates,
    },
    objectUrls,
  };
}

export async function saveLocalPortfolio(data: PortfolioData, options: LocalSaveOptions = {}) {
  const previous = await readStoredPortfolio();
  const photos = data.photos.map((photo) => {
    const blob = options.photoBlobs?.get(photo.id) ?? previous?.photos.find((item) => item.id === photo.id)?.blob;
    if (!blob) {
      throw new Error(`Could not find the saved image for "${photo.title}". Please add it again.`);
    }
    return { id: photo.id, title: photo.title, aspect: photo.aspect, blob };
  });
  const profilePhoto = options.profilePhoto !== undefined
    ? options.profilePhoto
    : previous?.profilePhoto ?? null;
  const certificates = data.certificates.map((certificate) => {
    const blob = options.photoBlobs?.get(certificate.id) ?? previous?.certificates?.find((item) => item.id === certificate.id)?.blob;
    if (!blob) throw new Error(`Could not find the saved image for "${certificate.title}". Please add it again.`);
    return {
      id: certificate.id,
      title: certificate.title,
      issuer: certificate.issuer,
      aspect: certificate.aspect,
      blob,
    };
  });
  const { photoUrl: _photoUrl, photoPath: _photoPath, ...profile } = data.profile;
  void _photoUrl;
  void _photoPath;
  const stored: StoredPortfolio = {
    profile,
    profilePhoto,
    projects: data.projects,
    skills: data.skills,
    photos,
    certificates,
  };

  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completed = transactionComplete(transaction);
    transaction.objectStore(STORE_NAME).put(stored, "current");
    await completed;
  } finally {
    database.close();
  }
}
