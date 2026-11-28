/**
 * Where /dashboard saves content (projects.json, certificates.json, files in /public).
 *
 * - local:  writes the JSON file and files in public/ (npm run dev).
 * - github: commits the same files to the repository in one commit; Vercel
 *           then redeploys the site automatically (production).
 */
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { getSecret } from 'astro:env/server';
import type { Project } from '../types/portfolio';
import type { PendingFile } from './admin-project';

export const PROJECTS_PATH = 'src/data/projects.json';
export const CERTIFICATES_PATH = 'src/data/certificates.json';

export interface Change<T> {
  /** The new content of the JSON file. Leave out to keep it unchanged (e.g. a CV upload). */
  items?: T[];
  /** New or replaced files (images, CV), paths relative to /public. */
  add: PendingFile[];
  /** Files to remove, paths relative to /public. */
  remove: string[];
  message: string;
}

export interface Store<T> {
  mode: 'local' | 'github';
  list(): Promise<T[]>;
  /** Reads the latest items, applies `change`, saves the result. */
  update(change: (items: T[]) => Change<T>): Promise<void>;
}

export class StoreError extends Error {}

const serialize = (items: unknown[]) => `${JSON.stringify(items, null, 2)}\n`;
const publicPath = (path: string) => `public${path}`;

/* ── Local files ──────────────────────────────────────────────────────── */

/** Saves run one at a time, so two quick saves never overwrite each other. */
let localQueue: Promise<unknown> = Promise.resolve();

/** Windows (and OneDrive) briefly lock a file while a watcher reads it — retry. */
async function replaceFile(target: string, content: string) {
  await writeFile(`${target}.tmp`, content);
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(`${target}.tmp`, target);
    } catch (error) {
      if (attempt >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

function localStore<T>(dataPath: string): Store<T> {
  const root = process.cwd();
  const read = async () => JSON.parse(await readFile(join(root, dataPath), 'utf8')) as T[];
  const save = async (apply: (items: T[]) => Change<T>) => {
    const change = apply(await read());
    for (const file of change.add) {
      const target = join(root, publicPath(file.path));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, Buffer.from(file.base64, 'base64'));
    }
    // Write then rename, so the dev server never reads a half-written file.
    if (change.items) await replaceFile(join(root, dataPath), serialize(change.items));
    for (const path of change.remove) {
      await unlink(join(root, publicPath(path))).catch(() => undefined);
    }
  };
  return {
    mode: 'local',
    list: read,
    update(apply) {
      const run = localQueue.then(() => save(apply));
      localQueue = run.catch(() => undefined);
      return run;
    },
  };
}

/* ── GitHub (one commit per save) ─────────────────────────────────────── */

function githubStore<T>(dataPath: string, token: string, repo: string, branch: string): Store<T> {
  const api = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'portfolio-dashboard',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      if (response.status === 401 || response.status === 403) {
        throw new StoreError('GitHub menolak token. Cek GITHUB_TOKEN (butuh izin Contents: Read and write).');
      }
      if (response.status === 422 && path.startsWith('/git/refs')) {
        throw new StoreError('Repo berubah saat menyimpan. Coba simpan lagi.');
      }
      throw new StoreError(`GitHub API ${response.status}: ${detail.slice(0, 200)}`);
    }
    return (await response.json()) as T;
  };

  const readAt = async (ref: string) => {
    const file = await api<{ content: string }>(`/contents/${dataPath}?ref=${encodeURIComponent(ref)}`);
    return JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')) as T[];
  };

  return {
    mode: 'github',
    list: () => readAt(branch),
    async update(apply) {
      const ref = await api<{ object: { sha: string } }>(`/git/ref/heads/${branch}`);
      const head = ref.object.sha;
      const commit = await api<{ tree: { sha: string } }>(`/git/commits/${head}`);
      const change = apply(await readAt(head));

      const blob = (content: string, encoding: 'base64' | 'utf-8') =>
        api<{ sha: string }>('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding }) });

      const tree: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string | null }> = [];
      for (const file of change.add) {
        const { sha } = await blob(file.base64, 'base64');
        tree.push({ path: publicPath(file.path), mode: '100644', type: 'blob', sha });
      }
      if (change.items) {
        const data = await blob(serialize(change.items), 'utf-8');
        tree.push({ path: dataPath, mode: '100644', type: 'blob', sha: data.sha });
      }
      if (change.remove.length > 0) {
        // Deleting a path that isn't in the repo fails the whole commit, so only
        // remove files that exist (older images may have no resized copies).
        const existing = await api<{ tree: { path: string }[] }>(`/git/trees/${commit.tree.sha}?recursive=1`);
        const paths = new Set(existing.tree.map((entry) => entry.path));
        for (const path of new Set(change.remove)) {
          if (paths.has(publicPath(path))) tree.push({ path: publicPath(path), mode: '100644', type: 'blob', sha: null });
        }
      }

      const newTree = await api<{ sha: string }>('/git/trees', {
        method: 'POST',
        body: JSON.stringify({ base_tree: commit.tree.sha, tree }),
      });
      const newCommit = await api<{ sha: string }>('/git/commits', {
        method: 'POST',
        body: JSON.stringify({ message: change.message, tree: newTree.sha, parents: [head] }),
      });
      await api(`/git/refs/heads/${branch}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: newCommit.sha, force: false }),
      });
    },
  };
}

/** A store for one JSON file (projects by default). */
export function getStore<T = Project>(dataPath = PROJECTS_PATH): Store<T> {
  const mode = getSecret('ADMIN_STORAGE') ?? (import.meta.env.DEV ? 'local' : 'github');
  if (mode === 'local') return localStore<T>(dataPath);
  const token = getSecret('GITHUB_TOKEN');
  if (!token) throw new StoreError('GITHUB_TOKEN belum diatur di environment variables Vercel.');
  return githubStore<T>(dataPath, token, getSecret('GITHUB_REPO') ?? 'raflirasss/portofolio-rafli', getSecret('GITHUB_BRANCH') ?? 'main');
}
