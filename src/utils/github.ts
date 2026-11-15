import type { Project, RepositoryMeta } from '../types/portfolio';

const API = 'https://api.github.com/repos/';
const timeoutMs = 5000;

function repoPath(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'github.com') return undefined;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return undefined;
    return `${parts[0]}/${parts[1].replace(/\.git$/, '')}`;
  } catch {
    return undefined;
  }
}

async function fetchRepo(path: string): Promise<RepositoryMeta | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API}${path}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'rafli-portfolio-build' },
      signal: controller.signal,
    });
    if (!response.ok) return undefined;
    const data = (await response.json()) as {
      owner?: { login?: string };
      name?: string;
      description?: string | null;
      language?: string | null;
      stargazers_count?: number;
      forks_count?: number;
      updated_at?: string;
      topics?: string[];
    };
    if (!data.owner?.login || !data.name || !data.updated_at) return undefined;
    return {
      owner: data.owner.login,
      name: data.name,
      description: data.description ?? undefined,
      language: data.language ?? undefined,
      stars: data.stargazers_count ?? 0,
      forks: data.forks_count ?? 0,
      updatedAt: data.updated_at,
      topics: data.topics ?? [],
    };
  } catch (error) {
    console.warn(`[github] Could not refresh ${path}; using local portfolio data`, error instanceof Error ? error.message : error);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Refreshes only technical repository metadata. Editorial fields stay local:
 * title, summary, description, category, order, screenshots and project links.
 * GitHub failure never blocks a static build.
 */
export async function syncGithubProjects(projects: Project[]): Promise<Project[]> {
  const hobbyProjects = projects.filter((project) => project.isHobbyProject && project.links?.repo);
  const metadata = await Promise.all(
    hobbyProjects.map(async (project) => {
      const path = repoPath(project.links?.repo ?? '');
      return path ? [project.slug, await fetchRepo(path)] as const : [project.slug, undefined] as const;
    }),
  );
  const bySlug = new Map(metadata);

  return projects.map((project) => {
    const repositoryMeta = bySlug.get(project.slug);
    if (!repositoryMeta) return project;
    const autoTech = [repositoryMeta.language, ...repositoryMeta.topics].filter(
      (value): value is string => Boolean(value),
    );
    return {
      ...project,
      repositoryMeta,
      tech: autoTech.length > 0 ? [...new Set(autoTech)] : project.tech,
    };
  });
}

/** Used by UI to render a compact last-updated date consistently. */
export function formatRepositoryDate(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(new Date(value));
}
