/** Tipos del script `scripts/build-latest-json.mjs` para las pruebas. */

export interface ReleaseFile {
  name: string;
  path: string;
}

export interface ReleasePlatformEntry {
  signature: string;
  url: string;
}

export interface ReleaseManifest {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, ReleasePlatformEntry>;
}

export interface ReleasePlan {
  manifest: ReleaseManifest;
  copies: Array<{ from: string; to: string }>;
  files: string[];
}

export function buildReleasePlan(options: {
  files: ReleaseFile[];
  version: string;
  tag: string;
  repo: string;
  notes?: string;
  pubDate?: string;
  darwinArch?: string | null;
  baseUrl?: string | null;
}): ReleasePlan;
