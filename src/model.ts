export interface ApplicationRecord {
  path: string;
  name: string;
  bundleId?: string | null;
  finderTags: string[];
}

export interface CatalogIssue {
  path: string;
  operation: string;
  message: string;
}

export interface Catalog {
  version: 1;
  applications: ApplicationRecord[];
  issues: CatalogIssue[];
}

export interface Category {
  id: string;
  name: string;
  count: number;
}

export function categoriesFor(app: ApplicationRecord): string[] {
  return [...new Set(app.finderTags.filter((t) => t.length > 0))]
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

export function deriveCategories(applications: ApplicationRecord[], prefix = ""): Category[] {
  const counts = new Map<string, number>();
  for (const app of applications) {
    for (const tag of categoriesFor(app)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => {
      const shorter = prefix && id.startsWith(prefix) ? id.slice(prefix.length) : "";
      // Reserve every original name, including names with repeated prefixes.
      const name = shorter.trim() && !counts.has(shorter) ? shorter : id;
      return { id, name, count };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

export type Scope = { kind: "all" } | { kind: "untagged" } | { kind: "tag"; tag: string };

export function inScope(app: ApplicationRecord, scope: Scope): boolean {
  if (scope.kind === "all") return true;
  const tags = categoriesFor(app);
  return scope.kind === "untagged" ? tags.length === 0 : tags.includes(scope.tag);
}

export function parseCatalog(text: string): Catalog {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null) throw new Error("Invalid application catalog");
  const catalog = value as Partial<Catalog>;
  if (catalog.version !== 1 || !Array.isArray(catalog.applications) || !Array.isArray(catalog.issues)) {
    throw new Error("Unsupported application catalog format");
  }
  const seen = new Set<string>();
  for (const app of catalog.applications) {
    if (typeof app?.path !== "string" || !app.path.startsWith("/") || typeof app.name !== "string" || !app.name || !Array.isArray(app.finderTags) || !app.finderTags.every((tag: unknown) => typeof tag === "string")) {
      throw new Error(`Invalid application metadata: ${typeof app?.path === "string" ? app.path : "unknown path"}`);
    }
    if (seen.has(app.path)) throw new Error("Duplicate application path in catalog");
    seen.add(app.path);
  }
  for (const issue of catalog.issues) {
    if (!issue || typeof issue.path !== "string" || typeof issue.operation !== "string" || typeof issue.message !== "string") {
      throw new Error("Invalid catalog read warning");
    }
  }
  return catalog as Catalog;
}
