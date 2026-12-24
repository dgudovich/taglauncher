import {
  Action, ActionPanel, closeMainWindow, Detail, environment, getPreferenceValues, Icon, List,
  open, popToRoot, showToast, Toast,
} from "@raycast/api";
import { stat } from "node:fs/promises";
import { useCallback, useEffect, useRef, useState } from "react";
import { readCatalog } from "./catalog.ts";
import {
  categoriesFor, deriveCategories, inScope,
  type ApplicationRecord, type Catalog, type Scope,
} from "./model.ts";

function useCatalog() {
  const prefix = getPreferenceValues<{ tagPrefix?: string }>().tagPrefix ?? "";
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setIsLoading(true);
    setError(null);
    try {
      const next = await readCatalog(environment.assetsPath, current.signal);
      if (!current.signal.aborted) setCatalog(next);
    } catch (cause) {
      if (!current.signal.aborted) {
        const message = cause instanceof Error ? cause.message : String(cause);
        console.error("TagLauncher catalog read failed:", message);
        setError(message);
        await showToast({ style: Toast.Style.Failure, title: "Could not read applications", message: "Refresh to try again." });
      }
    } finally {
      if (!current.signal.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  const categories = deriveCategories(catalog?.applications ?? [], prefix);
  const labels = new Map(categories.map(({ id, name }) => [id, name]));
  return { categories, labels, catalog, isLoading, error, refresh };
}

type CatalogState = ReturnType<typeof useCatalog>;

function RefreshAction({ refresh }: Pick<CatalogState, "refresh">) {
  return <Action title="Refresh Applications" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={() => void refresh()} />;
}

function Diagnostics({ state }: { state: CatalogState }) {
  const lines = state.error
    ? ["# Application catalog unavailable", "", state.error]
    : ["# Application metadata warnings", "", ...(state.catalog?.issues ?? []).flatMap((issue) => [
      `- **${issue.operation}**`, `  - Path: \`${issue.path.replaceAll("`", "\\`")}\``, `  - ${issue.message}`, "",
    ])];
  return <Detail markdown={lines.join("\n")} actions={<ActionPanel><RefreshAction refresh={state.refresh} /></ActionPanel>} />;
}

function CatalogStatus({ state }: { state: CatalogState }) {
  if (!state.error && !state.catalog?.issues.length) return null;
  return <List.Section title="Catalog status">
    <List.Item
      id="catalog-status"
      icon={Icon.ExclamationMark}
      title={state.error ? "Application catalog could not be refreshed" : `${state.catalog?.issues.length} applications could not be read`}
      subtitle={state.error ? (state.catalog ? "Showing the last successful read" : "Refresh to try again") : "Some applications were skipped; see details"}
      actions={<ActionPanel><Action.Push title="Show Details" icon={Icon.Info} target={<Diagnostics state={state} />} /><RefreshAction refresh={state.refresh} /></ActionPanel>}
    />
  </List.Section>;
}

async function launch(app: ApplicationRecord) {
  try {
    if (!(await stat(app.path)).isDirectory()) throw new Error("The application is no longer available.");
    await open(app.path);
    // Unload this command so the next launch always reads current filesystem tags.
    await popToRoot({ clearSearchBar: true });
    await closeMainWindow({ clearRootSearch: true });
  } catch (cause) {
    await showToast({ style: Toast.Style.Failure, title: `Could not open ${app.name}`, message: cause instanceof Error ? cause.message : String(cause) });
  }
}

function ApplicationItem({ app, refresh, labels }: { app: ApplicationRecord } & Pick<CatalogState, "refresh" | "labels">) {
  const tags = categoriesFor(app).map((tag) => labels.get(tag) ?? tag);
  return <List.Item
    id={app.path}
    title={app.name}
    icon={{ fileIcon: app.path }}
    keywords={[...app.finderTags, ...tags, app.bundleId ?? ""]}
    accessories={tags.length ? [{ text: tags.join(" · "), tooltip: tags.join(", ") }] : []}
    actions={<ActionPanel>
      <Action title="Open Application" icon={Icon.AppWindow} onAction={() => void launch(app)} />
      <Action.ShowInFinder path={app.path} shortcut={{ modifiers: ["cmd"], key: "enter" }} />
      <RefreshAction refresh={refresh} />
    </ActionPanel>}
  />;
}

function EmptyState({ state }: { state: CatalogState }) {
  return <List.EmptyView
    icon={state.error ? Icon.ExclamationMark : Icon.MagnifyingGlass}
    title={state.isLoading ? "Reading applications…" : state.error ? "Could not read applications" : "No applications found"}
    description={state.error ? "Refresh to try again. Your applications and tags have not been changed." : "Try another application name or Finder tag."}
    actions={<ActionPanel><RefreshAction refresh={state.refresh} /></ActionPanel>}
  />;
}

function ApplicationsView({ scope, title }: { scope: Scope; title: string }) {
  const state = useCatalog();
  const apps = state.catalog?.applications.filter((app) => inScope(app, scope)) ?? [];
  const heading = scope.kind === "tag" ? state.labels.get(scope.tag) ?? title : title;
  return <List navigationTitle={heading} isLoading={state.isLoading} searchBarPlaceholder={`Search in ${heading}…`}>
    <EmptyState state={state} />
    <List.Section title={heading} subtitle={String(apps.length)}>
      {apps.map((app) => <ApplicationItem key={app.path} app={app} labels={state.labels} refresh={state.refresh} />)}
    </List.Section>
    <CatalogStatus state={state} />
  </List>;
}

export default function BrowseApps() {
  const state = useCatalog();
  const [query, setQuery] = useState("");
  const apps = state.catalog?.applications ?? [];
  const categories = state.categories;
  const showCategories = !query.trim();
  return <List
    navigationTitle="TagLauncher"
    isLoading={state.isLoading}
    searchText={query}
    onSearchTextChange={setQuery}
    filtering={true}
    searchBarPlaceholder="Search all applications…"
  >
    <EmptyState state={state} />
    {showCategories ? state.catalog ? <>
      <List.Section title="Categories" subtitle={String(categories.length)}>
        {categories.map((category) => <List.Item
          key={category.id}
          id={`tag:${category.id}`}
          title={category.name}
          icon={Icon.Tag}
          accessories={[{ text: String(category.count) }]}
          actions={<ActionPanel>
            <Action.Push title="Open Category" icon={Icon.ChevronRight} target={<ApplicationsView scope={{ kind: "tag", tag: category.id }} title={category.name} />} onPop={() => void state.refresh()} />
            <RefreshAction refresh={state.refresh} />
          </ActionPanel>}
        />)}
      </List.Section>
      <List.Section>
        <List.Item title="All" icon={Icon.AppWindowGrid3x3} accessories={[{ text: String(apps.length) }]} actions={<ActionPanel>
          <Action.Push title="Open All Applications" target={<ApplicationsView scope={{ kind: "all" }} title="All" />} onPop={() => void state.refresh()} /><RefreshAction refresh={state.refresh} />
        </ActionPanel>} />
        <List.Item title="Untagged" icon={Icon.Tag} accessories={[{ text: String(apps.filter((app) => inScope(app, { kind: "untagged" })).length) }]} actions={<ActionPanel>
          <Action.Push title="Open Untagged Applications" target={<ApplicationsView scope={{ kind: "untagged" }} title="Untagged" />} onPop={() => void state.refresh()} /><RefreshAction refresh={state.refresh} />
        </ActionPanel>} />
      </List.Section>
    </> : null : <List.Section title="All applications" subtitle={String(apps.length)}>
      {apps.map((app) => <ApplicationItem key={app.path} app={app} labels={state.labels} refresh={state.refresh} />)}
    </List.Section>}
    <CatalogStatus state={state} />
  </List>;
}
