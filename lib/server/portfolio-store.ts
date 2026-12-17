import "server-only";

import { DEFAULT_PORTFOLIO, isPortfolioData, type PortfolioData } from "@/lib/portfolio";

interface PortfolioRow {
  data: unknown;
}

function supabaseCredentials() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Shared portfolio storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
  return { url, serviceKey };
}

export function isPortfolioStorageConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function encodedPath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function supabaseRequest(path: string, init: RequestInit = {}) {
  const { url, serviceKey } = supabaseCredentials();
  const response = await fetch(`${url}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      ...init.headers,
    },
  });
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Shared portfolio storage request failed (${response.status}): ${details.slice(0, 400)}`);
  }
  return response;
}

export async function readPortfolioData(): Promise<PortfolioData> {
  const response = await supabaseRequest("/rest/v1/portfolio_content?id=eq.1&select=data");
  const rows = (await response.json()) as PortfolioRow[];
  if (rows.length === 0) return DEFAULT_PORTFOLIO;
  if (!isPortfolioData(rows[0].data)) {
    throw new Error("The shared portfolio record has an invalid data shape.");
  }
  return rows[0].data;
}

export async function savePortfolioData(data: PortfolioData) {
  await supabaseRequest("/rest/v1/portfolio_content?on_conflict=id", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify([{ id: 1, data }]),
  });
}

export async function uploadPortfolioImage(file: File, path: string) {
  await supabaseRequest(`/storage/v1/object/portfolio-media/${encodedPath(path)}`, {
    method: "POST",
    headers: {
      "Content-Type": file.type,
      "x-upsert": "false",
    },
    body: file,
  });
  const { url } = supabaseCredentials();
  const publicUrl = `${url}/storage/v1/object/public/portfolio-media/${encodedPath(path)}`;
  return publicUrl;
}

export async function deletePortfolioImages(paths: string[]) {
  if (paths.length === 0) return;
  await supabaseRequest("/storage/v1/object/portfolio-media", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
  });
}
