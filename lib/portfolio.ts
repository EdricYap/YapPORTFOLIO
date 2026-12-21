export type ProjectCategory = "Web & Database" | "Networking" | "Hardware";

export interface ProfileDetail {
  label: string;
  value: string;
}

export interface PortfolioProfile {
  name: string;
  role: string;
  description: string;
  email: string;
  githubUrl?: string;
  location: string;
  photoUrl: string | null;
  photoPath: string | null;
  details?: ProfileDetail[];
}

export interface TourPhoto {
  id: string;
  title: string;
  url: string;
  path: string;
  aspect?: "square" | "landscape";
}

export interface Certificate {
  id: string;
  title: string;
  issuer: string;
  url: string;
  path: string;
  aspect?: "square" | "landscape";
}

export interface Project {
  id: string;
  title: string;
  category: ProjectCategory;
  description: string;
  tech: string[];
  github: string;
  demo: string;
  accent: "cyan" | "violet" | "amber";
}

export interface SkillGroup {
  group: string;
  items: string[];
}

export interface PortfolioData {
  profile: PortfolioProfile;
  projects: Project[];
  skills: SkillGroup[];
  photos: TourPhoto[];
  certificates: Certificate[];
}

export const DEFAULT_PORTFOLIO: PortfolioData = {
  profile: {
    name: "Edric Engelbert Yap",
    role: "Web Developer & IT Student",
    description:
      "I design practical digital solutions through web development, database systems, computer networking, and hardware projects. I am motivated to grow through hands-on work, continuous learning, and real-world experience.",
    email: "your.email@example.com",
    githubUrl: "https://github.com/EdricYap",
    location: "Philippines",
    photoUrl: null,
    photoPath: null,
    details: [],
  },
  projects: [
    {
      id: "coffee-shop-inventory",
      title: "Coffee Shop Inventory & Storage",
      category: "Web & Database",
      description: "A stock and supplier system for tracking batches, locations, and inventory transactions.",
      tech: ["PHP", "MySQL", "XAMPP"],
      github: "https://github.com/yourusername/coffee-shop-inventory",
      demo: "",
      accent: "cyan",
    },
    {
      id: "enterprise-vlan-routing",
      title: "Enterprise VLAN & Routing Lab",
      category: "Networking",
      description: "A multi-subnet network topology using switching, VLSM, IPv6, OSPF, and EIGRP.",
      tech: ["Packet Tracer", "VLSM", "OSPF"],
      github: "https://github.com/yourusername/networking-labs",
      demo: "",
      accent: "violet",
    },
    {
      id: "arduino-rain-detector",
      title: "Arduino Rain Detector",
      category: "Hardware",
      description: "An Arduino prototype that detects rainfall and automatically activates a servo mechanism.",
      tech: ["Arduino", "C++", "Sensors"],
      github: "https://github.com/yourusername/arduino-rain-detector",
      demo: "",
      accent: "amber",
    },
  ],
  skills: [
    { group: "Web & Data", items: ["Next.js", "React", "TypeScript", "PHP", "MySQL", "Firebase"] },
    { group: "Networks", items: ["IPv4 / IPv6", "Subnetting", "OSPF & EIGRP", "VLANs", "Linux"] },
    { group: "Hardware & Tools", items: ["Arduino", "C++", "Git & GitHub", "XAMPP", "VS Code"] },
  ],
  photos: [],
  certificates: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSafeExternalLink(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeStoragePath(value: unknown, folder: "gallery" | "profile" | "certificate"): value is string {
  return typeof value === "string" && new RegExp(`^${folder}/[a-zA-Z0-9._-]+$`).test(value);
}

export function isPortfolioData(value: unknown): value is PortfolioData {
  if (!isRecord(value) || !isRecord(value.profile)) return false;
  const { profile, projects, skills, photos, certificates = [] } = value;
  return Boolean(
    typeof profile.name === "string" &&
      typeof profile.role === "string" &&
      typeof profile.description === "string" &&
      typeof profile.email === "string" &&
      (profile.githubUrl === undefined || (
        typeof profile.githubUrl === "string" &&
        (profile.githubUrl === "" || isSafeExternalLink(profile.githubUrl))
      )) &&
      typeof profile.location === "string" &&
      (profile.photoUrl === null || (typeof profile.photoUrl === "string" && isSafeExternalLink(profile.photoUrl))) &&
      (profile.photoPath === null || isSafeStoragePath(profile.photoPath, "profile")) &&
      (profile.details === undefined || (
        Array.isArray(profile.details) &&
        profile.details.length <= 20 &&
        profile.details.every((detail) =>
          isRecord(detail) &&
          typeof detail.label === "string" &&
          typeof detail.value === "string",
        )
      )) &&
      Array.isArray(projects) &&
      projects.every((project) =>
        isRecord(project) &&
        typeof project.id === "string" &&
        typeof project.title === "string" &&
        (project.category === "Web & Database" || project.category === "Networking" || project.category === "Hardware") &&
        typeof project.description === "string" &&
        Array.isArray(project.tech) &&
        project.tech.every((item) => typeof item === "string") &&
        typeof project.github === "string" &&
        isSafeExternalLink(project.github) &&
        typeof project.demo === "string" &&
        isSafeExternalLink(project.demo) &&
        (project.accent === "cyan" || project.accent === "violet" || project.accent === "amber"),
      ) &&
      Array.isArray(skills) &&
      skills.every((group) =>
        isRecord(group) &&
        typeof group.group === "string" &&
        Array.isArray(group.items) &&
        group.items.every((item) => typeof item === "string"),
      ) &&
      Array.isArray(photos) &&
      photos.every((photo) =>
        isRecord(photo) &&
        typeof photo.id === "string" &&
        typeof photo.title === "string" &&
        typeof photo.url === "string" &&
        photo.url.length > 0 &&
        isSafeExternalLink(photo.url) &&
        isSafeStoragePath(photo.path, "gallery") &&
        (photo.aspect === undefined || photo.aspect === "square" || photo.aspect === "landscape"),
      ) &&
      Array.isArray(certificates) &&
      certificates.every((certificate) =>
        isRecord(certificate) &&
        typeof certificate.id === "string" &&
        typeof certificate.title === "string" &&
        typeof certificate.issuer === "string" &&
        typeof certificate.url === "string" &&
        certificate.url.length > 0 &&
        isSafeExternalLink(certificate.url) &&
        isSafeStoragePath(certificate.path, "certificate") &&
        (certificate.aspect === undefined || certificate.aspect === "square" || certificate.aspect === "landscape"),
      ),
  );
}
