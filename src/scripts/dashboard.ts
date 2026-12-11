/**
 * Client logic for /dashboard: login, the project grid, and the project form
 * with repeatable rows, image compression and a live card preview.
 *
 * Views are driven by the URL hash so the browser back button works:
 *   (empty)          → projects tab      #new, #edit/<slug>   → project form
 *   #certificates    → certificates tab  #cert/new, #cert/edit/<id> → certificate form
 *   #cv              → CV tab
 */
import type { Project, ProjectDetailBlock } from '../types/portfolio';
import { createCertificates } from './dashboard-certificates';
import { $, autogrow, compressImage, formatSize, h, moveButtons, moveItem, orderSavedNote, setVisibility, slugify, splitList, thumbnail, visibilityPill, type FormImage } from './dashboard-shared';

interface PageData {
  manualProjects: { slug: string; title: string }[];
  maxGallery: number;
  hobbyCategory: string;
  cvPath: string;
}

type Action = 'add' | 'edit' | 'delete';
interface Pending {
  action: Action;
  slug: string;
  title: string;
  at: number;
}

const API = '/api/admin/projects';
const LOGIN_API = '/api/admin/login';
/** In `npm run dev` Vite reloads the page when projects.json changes, so the result message survives via this key. */
const PENDING_KEY = 'dashboard-pending';
const MAX_PAYLOAD = 4_000_000; // Vercel functions accept ~4.5 MB per request
const MAX_CV_BYTES = 3 * 1024 * 1024;

const CARD_COLORS = ['pop-yellow', 'pop-pink', 'pop-cyan', 'pop-green', 'pop-orange', 'pop-purple'];

function storage(key: string): string | null;
function storage(key: string, value: string | null): void;
function storage(key: string, value?: string | null) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode): fall back to memory only */
  }
  return null;
}

const readPending = (): Pending | undefined => {
  try {
    return JSON.parse(storage(PENDING_KEY) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
};

/** Cover-or-gradient thumbnail used by the grid cards and the preview. */
function coverArt(src: string | undefined, palette: [string, string], title: string, position?: string) {
  const box = h('div', { class: 'db-card-cover' });
  box.style.background = `linear-gradient(135deg, ${palette[0]}, ${palette[1]})`;
  if (src) {
    const img = thumbnail(src);
    if (position) img.style.objectPosition = position;
    box.append(img);
  } else {
    box.append(h('span', {}, title.split(' — ')[0] || 'Judul'));
  }
  return box;
}

/* ── Dashboard ───────────────────────────────────────────────────────── */

export function initDashboard() {
  const data = JSON.parse($('#dashboard-data').textContent ?? '{}') as PageData;
  const manualSlugs = new Set(data.manualProjects.map((project) => project.slug));

  const views = { login: $('#login-view'), list: $('#list-view'), form: $('#form-view'), certForm: $('#cert-form-view') };
  const form = $<HTMLFormElement>('#project-form');
  const submitButton = $<HTMLButtonElement>('#submit-button');
  const field = <T extends HTMLElement = HTMLInputElement>(name: string) =>
    form.elements.namedItem(name) as unknown as T;

  /** True once the server confirms a valid session cookie. The password is never stored. */
  let authed = false;
  let projects: Project[] = [];
  let mode: 'local' | 'github' = 'local';
  let editing: string | null = null;
  let slugTouched = false;
  let cover: FormImage | null = null;
  let savedSnapshot = '';
  let saving = false;
  let filter = 'Semua';
  /** Unsaved manual order of the project grid, or null. */
  let orderDraft: Project[] | null = null;

  /* ── Toast ─────────────────────────────────────────────────────── */

  const toastEl = $('#toast');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function toast(kind: 'success' | 'error', message: string | Node, sticky = kind === 'error') {
    clearTimeout(toastTimer);
    const close = h('button', { type: 'button', ariaLabel: 'Tutup' }, '×');
    close.addEventListener('click', () => (toastEl.hidden = true));
    toastEl.className = `db-toast is-${kind}`;
    toastEl.replaceChildren(message, close);
    toastEl.hidden = false;
    if (!sticky) toastTimer = setTimeout(() => (toastEl.hidden = true), 7000);
  }

  /* ── API ───────────────────────────────────────────────────────── */

  async function request<T>(method: string, query = '', body?: unknown, endpoint = API): Promise<T> {
    const response = await fetch(endpoint + query, {
      method,
      headers: { 'X-Dashboard': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const result = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (response.status === 401) {
      signedOut(result.error ?? 'Sesi berakhir. Silakan masuk lagi.');
      throw new Error(result.error ?? 'Sesi berakhir. Silakan masuk lagi.');
    }
    if (response.status === 413) throw new Error('Data terlalu besar. Kurangi jumlah atau ukuran gambar.');
    if (!response.ok) throw new Error(result.error ?? `Gagal (${response.status}).`);
    return result;
  }

  const certs = createCertificates({
    request: (method, query, body, endpoint) => request(method, query, body, endpoint),
    toast,
    go: (hash) => go(hash),
    showForm: () => show('certForm'),
    mode: () => mode,
  });

  async function load() {
    const [result] = await Promise.all([
      request<{ mode: 'local' | 'github'; projects: Project[] }>('GET'),
      certs.load(),
    ]);
    projects = result.projects;
    mode = result.mode;
    const badge = $('#mode-label');
    badge.textContent = mode === 'github' ? 'GitHub → Vercel' : 'Mode lokal';
    badge.title =
      mode === 'github'
        ? 'Simpan = commit ke GitHub, Vercel redeploy otomatis (±1–3 menit).'
        : 'Simpan = tulis file di komputer ini (npm run dev).';
    badge.hidden = false;
    renderList();
    refreshCv();
  }

  /* ── Views & routing ───────────────────────────────────────────── */

  const orderChanged = () => !!orderDraft && orderDraft.some((project, index) => project !== projects[index]);
  const isDirty = () =>
    (!views.form.hidden && savedSnapshot !== '' && snapshot() !== savedSnapshot) || certs.isDirty() || orderChanged() || certs.orderChanged();

  function show(view: keyof typeof views) {
    for (const [name, element] of Object.entries(views)) element.hidden = name !== view;
    $('#logout').hidden = view === 'login';
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  /* Tabs on the list view: projects, certificates, CV. */
  type Tab = 'projects' | 'certificates' | 'cv';
  function setTab(tab: Tab) {
    document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
    document.querySelectorAll<HTMLElement>('[data-panel]').forEach((panel) => (panel.hidden = panel.dataset.panel !== tab));
    const add = $<HTMLButtonElement>('#new-project');
    add.hidden = tab === 'cv';
    add.textContent = tab === 'certificates' ? '+ Sertifikat baru' : '+ Proyek baru';
    add.dataset.target = tab === 'certificates' ? 'cert/new' : 'new';
  }
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button) =>
    button.addEventListener('click', () => go(button.dataset.tab === 'projects' ? '' : button.dataset.tab!)),
  );

  function route() {
    if (!authed) return show('login');
    const hash = decodeURIComponent(location.hash.slice(1));
    if (certs.route(hash)) return;
    if (hash === 'certificates' || hash === 'cv') {
      setTab(hash);
      show('list');
    } else if (hash === 'new') {
      resetForm();
      show('form');
      captureSnapshot();
      field('title').focus({ preventScroll: true });
    } else if (hash.startsWith('edit/')) {
      const project = projects.find((item) => item.slug === hash.slice(5));
      if (!project) {
        toast('error', 'Proyek tidak ditemukan.');
        return go('');
      }
      fillForm(project);
      show('form');
      captureSnapshot();
    } else {
      setTab('projects');
      show('list');
    }
  }

  /** Navigate, asking first when the form has unsaved changes. */
  function go(hash: string) {
    if (isDirty() && !confirm('Ada perubahan yang belum disimpan. Tinggalkan form?')) return;
    savedSnapshot = '';
    certs.clearSnapshot();
    orderDraft = null;
    certs.discardOrder();
    renderList();
    if (location.hash.slice(1) === hash) route();
    else if (hash) location.hash = hash;
    else history.pushState(null, '', location.pathname), route();
  }

  let lastHash = location.hash;
  window.addEventListener('hashchange', () => {
    if (isDirty() && !confirm('Ada perubahan yang belum disimpan. Tinggalkan form?')) {
      history.replaceState(null, '', lastHash || location.pathname);
      return;
    }
    lastHash = location.hash;
    savedSnapshot = '';
    certs.clearSnapshot();
    orderDraft = null;
    certs.discardOrder();
    renderList();
    route();
  });
  window.addEventListener('popstate', () => {
    if (!location.hash) {
      lastHash = '';
      savedSnapshot = '';
      certs.clearSnapshot();
      route();
    }
  });
  window.addEventListener('beforeunload', (event) => {
    if (isDirty() && !saving && !certs.isSaving()) event.preventDefault();
  });

  document.querySelectorAll<HTMLElement>('[data-back]').forEach((button) =>
    button.addEventListener('click', () => go(button.dataset.back || '')),
  );
  $<HTMLButtonElement>('#new-project').addEventListener('click', (event) =>
    go((event.currentTarget as HTMLButtonElement).dataset.target ?? 'new'),
  );

  /* ── Login / logout / theme ────────────────────────────────────── */

  const loginForm = $<HTMLFormElement>('#login-form');
  const loginError = $('#login-error');
  const loginButton = $<HTMLButtonElement>('#login-submit');

  /** Asks the server whether the session cookie is still valid. */
  async function prepareLogin() {
    try {
      return (await (await fetch(LOGIN_API, { credentials: 'same-origin' })).json()) as { authenticated: boolean };
    } catch {
      return { authenticated: false };
    }
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginError.hidden = true;
    const passwordInput = $<HTMLInputElement>('#password');
    loginButton.disabled = true;
    loginButton.textContent = 'Memeriksa…';
    try {
      const response = await fetch(LOGIN_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Dashboard': '1' },
        credentials: 'same-origin',
        body: JSON.stringify({ password: passwordInput.value }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; weakPassword?: boolean };
      if (!response.ok) throw new Error(result.error ?? `Gagal (${response.status}).`);
      passwordInput.value = '';
      authed = true;
      await load();
      route();
      if (result.weakPassword) {
        toast('error', 'Password admin terlalu pendek (kurang dari 12 karakter) dan mudah ditebak. Ganti ADMIN_PASSWORD di Vercel dengan password yang lebih panjang.');
      }
    } catch (problem) {
      authed = false;
      loginError.textContent = (problem as Error).message;
      loginError.hidden = false;
    } finally {
      loginButton.disabled = false;
      loginButton.textContent = 'Masuk';
    }
  });

  /** The server rejected the session (expired or signed out elsewhere). */
  function signedOut(message?: string) {
    authed = false;
    savedSnapshot = '';
    show('login');
    void prepareLogin();
    if (message) {
      loginError.textContent = message;
      loginError.hidden = false;
    }
  }

  $('#logout').addEventListener('click', async () => {
    if (isDirty() && !confirm('Ada perubahan yang belum disimpan. Tetap keluar?')) return;
    await fetch(LOGIN_API, { method: 'DELETE', headers: { 'X-Dashboard': '1' }, credentials: 'same-origin' }).catch(() => undefined);
    signedOut();
    loginError.hidden = true;
  });

  $('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      /* ignore */
    }
  });

  /* ── Project grid ──────────────────────────────────────────────── */

  const grid = $('#project-grid');
  const search = $<HTMLInputElement>('#search');
  search.addEventListener('input', renderList);

  function renderFilters() {
    const categories = ['Semua', ...new Set(projects.map((project) => project.category))];
    if (!categories.includes(filter)) filter = 'Semua';
    $('#filters').replaceChildren(
      ...categories.map((category) => {
        const button = h('button', { type: 'button', class: 'db-filter' }, category);
        button.setAttribute('aria-pressed', String(category === filter));
        button.addEventListener('click', () => {
          filter = category;
          renderList();
        });
        return button;
      }),
    );
  }

  function renderList() {
    renderFilters();
    $('#project-count').textContent = String(projects.length);
    const query = search.value.trim().toLowerCase();
    const source = orderDraft ?? projects;
    const canReorder = filter === 'Semua' && !query && source.length > 1;
    $('#project-order-hint').textContent = canReorder
      ? 'Atur urutan dengan tombol ↑ ↓ di kartu. Bagian Selected Work dan Hobby Projects di situs masing-masing mengikuti urutan ini.'
      : 'Hapus pencarian/filter (pilih "Semua") untuk mengatur urutan.';
    $('[data-orderbar="projects"]').hidden = !orderChanged();
    const visible = source.filter(
      (project) =>
        (filter === 'Semua' || project.category === filter) &&
        (!query || `${project.title} ${project.category} ${project.slug}`.toLowerCase().includes(query)),
    );
    $('#empty-state').hidden = visible.length > 0;
    $('#empty-state').textContent = projects.length ? 'Tidak ada proyek yang cocok.' : '';
    if (!projects.length) {
      $('#empty-state').replaceChildren('Belum ada proyek. Klik ', h('b', {}, '+ Proyek baru'), ' untuk mulai.');
    }

    grid.replaceChildren(
      ...visible.map((project) => {
        const index = source.indexOf(project);
        const edit = h('button', { type: 'button', class: 'db-btn db-btn-sm pop-yellow flex-1' }, 'Edit');
        const remove = h('button', { type: 'button', class: 'db-btn db-btn-sm db-btn-plain', ariaLabel: `Hapus ${project.title}` }, 'Hapus');
        edit.addEventListener('click', () => go(`edit/${project.slug}`));
        remove.addEventListener('click', () => deleteProject(project));
        const cover = project.cover && typeof project.cover.src === 'string' ? project.cover.src : undefined;
        return h(
          'li',
          {},
          h(
            'article',
            { class: `db-card${project.private ? ' is-private' : ''}` },
            h(
              'div',
              { class: 'relative' },
              coverArt(cover, project.palette, project.title, project.cover?.position),
              canReorder &&
                moveButtons(index, source.length, project.title, (delta) => {
                  orderDraft = moveItem(source, index, delta);
                  renderList();
                }),
            ),
            h(
              'div',
              { class: 'db-card-body' },
              h(
                'div',
                { class: 'flex flex-wrap items-center gap-1.5' },
                h('span', { class: `nb-box-sm eyebrow px-1.5 py-0.5 ${CARD_COLORS[index % CARD_COLORS.length]}` }, String(index + 1).padStart(2, '0')),
                h('span', { class: 'nb-box-sm eyebrow bg-elevated px-1.5 py-0.5' }, project.category),
                project.featured && h('span', { class: 'nb-box-sm eyebrow pop-yellow px-1.5 py-0.5' }, '★ Featured'),
                project.status && h('span', { class: 'nb-box-sm eyebrow pop-green px-1.5 py-0.5' }, project.status),
                visibilityPill(project.private, () => toggleVisibility(project)),
              ),
              h('h2', { class: 'text-lg leading-snug font-bold text-balance' }, project.title),
              h('p', { class: 'db-hint mt-0 truncate font-mono' }, `/projects/${project.slug}`),
              h(
                'div',
                { class: 'db-card-actions' },
                edit,
                !project.private &&
                  h('a', { href: `/projects/${project.slug}`, target: '_blank', rel: 'noopener', class: 'db-btn db-btn-sm db-btn-plain' }, 'Lihat ↗'),
                remove,
              ),
            ),
          ),
        );
      }),
    );
  }

  $('[data-order-cancel="projects"]').addEventListener('click', () => {
    orderDraft = null;
    renderList();
  });
  $<HTMLButtonElement>('[data-order-save="projects"]').addEventListener('click', async (event) => {
    if (!orderDraft) return;
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = 'Menyimpan…';
    orderSavedNote.set('projects');
    try {
      await request('PATCH', '', { order: orderDraft.map((project) => project.slug) });
      orderDraft = null;
      await load();
      toast('success', `Urutan proyek disimpan.${mode === 'github' ? ' Situs diperbarui dalam ±1–3 menit.' : ''}`);
    } catch (error) {
      orderSavedNote.take();
      toast('error', (error as Error).message);
    } finally {
      button.disabled = false;
      button.textContent = 'Simpan urutan';
    }
  });

  async function toggleVisibility(project: Project) {
    const next = { ...project, private: !project.private };
    const pending: Pending = { action: 'edit', slug: project.slug, title: project.title, at: Date.now() };
    storage(PENDING_KEY, JSON.stringify(pending));
    try {
      await request('PUT', '', { project: next });
      await load();
      storage(PENDING_KEY, null);
      toast('success', `"${project.title}" sekarang ${next.private ? 'Private (disembunyikan dari situs)' : 'Public (tampil di situs)'}.${mode === 'github' ? ' Situs diperbarui dalam ±1–3 menit.' : ''}`);
    } catch (error) {
      storage(PENDING_KEY, null);
      toast('error', (error as Error).message);
    }
  }

  async function deleteProject(project: Project) {
    if (!confirm(`Hapus "${project.title}" beserta gambarnya?\n\nTindakan ini tidak bisa dibatalkan dari dashboard.`)) return;
    const pending: Pending = { action: 'delete', slug: project.slug, title: project.title, at: Date.now() };
    storage(PENDING_KEY, JSON.stringify(pending));
    try {
      await request('DELETE', `?slug=${encodeURIComponent(project.slug)}`);
      await load();
      showResult(pending);
    } catch (error) {
      storage(PENDING_KEY, null);
      toast('error', (error as Error).message);
    }
  }

  function showResult({ action, slug, title }: Pending) {
    // The dev server may still reload the page right after a save; keep the
    // note a few seconds so the reloaded page can show it, then drop it.
    setTimeout(() => storage(PENDING_KEY, null), 3000);
    if (action === 'delete') {
      toast('success', `"${title}" dihapus.${mode === 'github' ? ' Situs diperbarui dalam ±1–3 menit.' : ''}`);
      return;
    }
    const link = h('a', { href: `/projects/${slug}`, target: '_blank', rel: 'noopener' }, 'lihat halamannya');
    toast(
      'success',
      h(
        'span',
        {},
        `${action === 'edit' ? 'Perubahan disimpan' : 'Proyek ditambahkan'}! `,
        mode === 'github' ? 'Situs dibangun ulang, tampil dalam ±1–3 menit — ' : 'Tersimpan di file lokal — ',
        link,
        '.',
      ),
    );
  }

  /* ── CV ────────────────────────────────────────────────────────── */

  const cvFile = $<HTMLInputElement>('#cv-file');
  const cvUpload = $<HTMLButtonElement>('#cv-upload');
  const cvChosen = $('#cv-chosen');
  let cvData: string | null = null;

  /** Shows size and date of the CV the site currently serves. */
  async function refreshCv() {
    const current = $('#cv-current');
    try {
      const response = await fetch(`${data.cvPath}?v=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
      if (!response.ok) throw new Error();
      const size = Number(response.headers.get('content-length') ?? 0);
      const modified = response.headers.get('last-modified');
      const date = modified
        ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(modified))
        : '';
      current.textContent = `CV saat ini: ${size ? formatSize(size) : 'PDF'}${date ? ` · diperbarui ${date}` : ''}`;
      $('#cv-open').hidden = false;
    } catch {
      current.textContent = 'Belum ada CV — tombol "Download CV" di situs sedang disembunyikan.';
      $('#cv-open').hidden = true;
    }
  }

  cvFile.addEventListener('change', () => {
    const file = cvFile.files?.[0];
    cvData = null;
    cvUpload.disabled = true;
    if (!file) return;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      cvChosen.textContent = 'Belum ada file dipilih';
      return toast('error', 'File CV harus berupa PDF.');
    }
    if (file.size > MAX_CV_BYTES) {
      cvChosen.textContent = 'Belum ada file dipilih';
      return toast('error', `CV terlalu besar (${formatSize(file.size)}). Maksimal 3 MB — kompres PDF-nya dulu.`);
    }
    const reader = new FileReader();
    reader.onload = () => {
      // Some systems report an empty MIME type; normalise the data URL prefix.
      cvData = (reader.result as string).replace(/^data:[^;]*;base64,/, 'data:application/pdf;base64,');
      cvChosen.textContent = `${file.name} (${formatSize(file.size)})`;
      cvUpload.disabled = false;
    };
    reader.onerror = () => toast('error', 'File tidak bisa dibaca.');
    reader.readAsDataURL(file);
  });

  cvUpload.addEventListener('click', async () => {
    if (!cvData) return;
    if (!confirm('Ganti CV di situs dengan file ini?')) return;
    cvUpload.disabled = true;
    cvUpload.textContent = 'Mengunggah…';
    try {
      const result = await request<{ mode: 'local' | 'github' }>('PUT', '', { file: cvData }, '/api/admin/cv');
      cvData = null;
      cvFile.value = '';
      cvChosen.textContent = 'Belum ada file dipilih';
      toast(
        'success',
        result.mode === 'github'
          ? 'CV diganti! Situs dibangun ulang — tombol Download CV memakai file baru dalam ±1–3 menit.'
          : 'CV diganti di file lokal.',
      );
      if (result.mode === 'local') refreshCv();
    } catch (error) {
      cvUpload.disabled = false;
      toast('error', (error as Error).message);
    } finally {
      cvUpload.textContent = 'Ganti CV';
    }
  });

  /* ── Repeatable rows ───────────────────────────────────────────── */

  const lists = {
    links: $('[data-list="links"]'),
    details: $('[data-list="details"]'),
    gallery: $('[data-list="gallery"]'),
  };
  const labels = { links: 'Link', details: 'Blok', gallery: 'Gambar' };

  /** Wraps a row with a header: number, move up/down and delete. */
  function item(kind: keyof typeof lists, body: HTMLElement) {
    const up = h('button', { type: 'button', class: 'db-icon-btn', ariaLabel: 'Pindah ke atas', title: 'Pindah ke atas' }, '↑');
    const down = h('button', { type: 'button', class: 'db-icon-btn', ariaLabel: 'Pindah ke bawah', title: 'Pindah ke bawah' }, '↓');
    const remove = h('button', { type: 'button', class: 'db-icon-btn is-danger', ariaLabel: 'Hapus', title: 'Hapus' }, '×');
    const row = h('div', { class: 'db-item' }, h('div', { class: 'db-item-head' }, h('b'), up, down, remove), body);
    up.addEventListener('click', () => {
      row.previousElementSibling?.before(row);
      renumber(kind);
    });
    down.addEventListener('click', () => {
      row.nextElementSibling?.after(row);
      renumber(kind);
    });
    remove.addEventListener('click', () => {
      row.remove();
      renumber(kind);
    });
    lists[kind].append(row);
    renumber(kind);
    return row;
  }

  function renumber(kind: keyof typeof lists) {
    const rows = [...lists[kind].children] as HTMLElement[];
    rows.forEach((row, index) => {
      $('.db-item-head b', row).textContent = `${labels[kind]} ${index + 1}`;
      const [up, down] = row.querySelectorAll<HTMLButtonElement>('.db-icon-btn');
      up.disabled = index === 0;
      down.disabled = index === rows.length - 1;
    });
    if (kind === 'gallery') $<HTMLButtonElement>('[data-add="gallery"]').disabled = rows.length >= data.maxGallery;
    updatePreview();
  }

  const labelled = (text: string, control: HTMLElement, extra: { class?: string } = {}, ...after: Node[]) =>
    h('label', extra, h('span', { class: 'db-label' }, text), control, ...after);

  function addLink(link?: { label: string; url: string; platform: string }) {
    const select = h('select', { class: 'db-input', dataset: { k: 'platform' } });
    select.innerHTML = $('#platform-options').innerHTML;
    select.value = link?.platform ?? 'website';
    const label = h('input', { class: 'db-input', value: link?.label ?? '', placeholder: 'Instagram', dataset: { k: 'label' } });
    // Suggest a label from the platform until the user types one.
    select.addEventListener('change', () => {
      if (!label.dataset.touched) label.value = select.selectedOptions[0].text.replace(/^./, (c) => c.toUpperCase());
    });
    label.addEventListener('input', () => (label.dataset.touched = '1'));
    if (link) label.dataset.touched = '1';
    return item(
      'links',
      h(
        'div',
        { class: 'db-item-grid is-link' },
        labelled('Platform', select),
        labelled('Label', label),
        labelled('URL', h('input', { class: 'db-input', type: 'url', value: link?.url ?? '', placeholder: 'https://…', dataset: { k: 'url' } })),
      ),
    );
  }

  function addDetail(block?: ProjectDetailBlock) {
    const isList = Array.isArray(block?.body);
    const type = h('select', { class: 'db-input', dataset: { k: 'type' } });
    type.append(h('option', { value: 'text' }, 'Paragraf'), h('option', { value: 'list' }, 'Daftar poin'));
    type.value = isList ? 'list' : 'text';
    const body = h('textarea', {
      class: 'db-input',
      rows: 3,
      value: isList ? (block!.body as string[]).join('\n') : ((block?.body as string) ?? ''),
      dataset: { k: 'body', autogrow: '' },
    });
    const hint = h('span', { class: 'db-hint' });
    const syncHint = () =>
      (hint.textContent = type.value === 'list' ? 'Satu poin per baris — tiap baris jadi satu bullet.' : 'Satu paragraf.');
    type.addEventListener('change', syncHint);
    syncHint();
    const row = item(
      'details',
      h(
        'div',
        { class: 'db-item-grid is-detail' },
        labelled('Judul blok', h('input', { class: 'db-input', value: block?.heading ?? '', placeholder: 'Overview', dataset: { k: 'heading' } })),
        labelled('Jenis', type),
        labelled('Isi', body, { class: 'db-span' }, hint),
      ),
    );
    requestAnimationFrame(() => autogrow(body));
    return row;
  }

  function addGallery(image?: FormImage) {
    if (lists.gallery.children.length >= data.maxGallery) return;
    const state: { image: FormImage | null } = { image: image ?? null };
    const thumb = h('div', { class: 'db-thumb' });
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', class: 'sr-only' });
    const pickText = h('span');
    const pick = h('label', { class: 'db-btn db-btn-sm pop-purple cursor-pointer' }, pickText, file);
    const paint = () => {
      thumb.replaceChildren(state.image ? h('img', { src: state.image.src, alt: '' }) : 'Belum ada gambar');
      pickText.textContent = state.image ? 'Ganti gambar' : 'Pilih gambar';
    };
    paint();
    file.addEventListener('change', async () => {
      const chosen = file.files?.[0];
      if (!chosen) return;
      try {
        state.image = await compressImage(chosen);
        paint();
        updatePreview();
      } catch {
        toast('error', 'Gambar tidak bisa dibaca.');
      }
      file.value = '';
    });
    const row = item(
      'gallery',
      h(
        'div',
        { class: 'db-item-grid is-gallery' },
        h('div', { class: 'flex flex-col gap-2' }, thumb, pick),
        h(
          'div',
          { class: 'flex min-w-0 flex-col gap-3' },
          labelled('Alt text *', h('input', { class: 'db-input', value: image?.alt ?? '', placeholder: 'Deskripsi gambar untuk pembaca layar', dataset: { k: 'alt' } })),
          labelled('Caption', h('textarea', { class: 'db-input', rows: 2, value: image?.caption ?? '', dataset: { k: 'caption', autogrow: '' } })),
        ),
      ),
    );
    (row as HTMLElement & { galleryState?: typeof state }).galleryState = state;
    return row;
  }

  document.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((button) =>
    button.addEventListener('click', () => {
      const kind = button.dataset.add as keyof typeof lists;
      const row = kind === 'links' ? addLink() : kind === 'details' ? addDetail() : addGallery();
      row?.querySelector<HTMLElement>('input:not([type=file]), textarea')?.focus();
    }),
  );

  const rowValue = (row: Element, key: string) =>
    ((row.querySelector(`[data-k="${key}"]`) as HTMLInputElement | null)?.value ?? '').trim();

  /* ── Cover ─────────────────────────────────────────────────────── */

  const coverThumb = $('[data-cover-thumb]');
  const coverFile = $<HTMLInputElement>('[data-cover-file]');
  const coverRemove = $<HTMLButtonElement>('[data-cover-remove]');

  function paintCover() {
    coverThumb.replaceChildren(cover ? h('img', { src: cover.src, alt: '' }) : 'Belum ada cover');
    coverRemove.hidden = !cover;
    $('[data-cover-pick]').textContent = cover ? 'Ganti gambar' : 'Pilih gambar';
    $('[data-cover-required]').hidden = !cover;
    updatePreview();
  }
  coverFile.addEventListener('change', async () => {
    const chosen = coverFile.files?.[0];
    if (!chosen) return;
    try {
      cover = await compressImage(chosen);
      paintCover();
    } catch {
      toast('error', 'Gambar tidak bisa dibaca.');
    }
    coverFile.value = '';
  });
  coverRemove.addEventListener('click', () => {
    cover = null;
    paintCover();
  });

  /* ── Colors ────────────────────────────────────────────────────── */

  for (const name of ['color1', 'color2']) {
    const picker = field(name);
    const hex = $<HTMLInputElement>(`[data-hex="${name}"]`);
    picker.addEventListener('input', () => (hex.value = picker.value));
    hex.addEventListener('input', () => {
      const value = hex.value.trim().startsWith('#') ? hex.value.trim() : `#${hex.value.trim()}`;
      if (/^#[0-9a-fA-F]{6}$/.test(value)) {
        picker.value = value.toLowerCase();
        updatePreview();
      }
    });
    hex.addEventListener('blur', () => (hex.value = picker.value));
  }
  const setColor = (name: string, value: string) => {
    field(name).value = value;
    $<HTMLInputElement>(`[data-hex="${name}"]`).value = value;
  };

  /* ── Form behaviour ────────────────────────────────────────────── */

  const titleInput = field('title');
  const slugInput = field('slug');
  const hobbyInput = field('isHobbyProject');
  const categoryInput = field('category');

  titleInput.addEventListener('input', () => {
    if (!slugTouched && !editing) slugInput.value = slugify(titleInput.value);
  });
  slugInput.addEventListener('input', () => (slugTouched = true));
  hobbyInput.addEventListener('change', () => {
    categoryInput.disabled = hobbyInput.checked;
    if (hobbyInput.checked) categoryInput.value = data.hobbyCategory;
    else if (categoryInput.value === data.hobbyCategory) categoryInput.value = '';
  });

  form.addEventListener('input', (event) => {
    const target = event.target as HTMLElement;
    target.classList.remove('is-invalid');
    if (target instanceof HTMLTextAreaElement && 'autogrow' in target.dataset) autogrow(target);
    updatePreview();
  });
  form.addEventListener('change', updatePreview);

  function collect(): Project {
    const text = (name: string) => field(name).value.trim();
    return {
      slug: text('slug'),
      title: text('title'),
      summary: text('summary'),
      description: text('description') || undefined,
      category: hobbyInput.checked ? data.hobbyCategory : text('category'),
      tags: splitList(text('tags')),
      tech: splitList(text('tech')),
      status: (text('status') || undefined) as Project['status'],
      year: text('year') || undefined,
      role: text('role') || undefined,
      company: text('company') || undefined,
      cover: cover ? ({ src: cover.src, variants: cover.variants, alt: text('coverAlt'), position: text('coverPosition') } as Project['cover']) : undefined,
      palette: [text('color1'), text('color2')],
      links: {
        live: text('live') || undefined,
        repo: text('repo') || undefined,
        more: [...lists.links.children].map((row) => ({
          label: rowValue(row, 'label'),
          url: rowValue(row, 'url'),
          platform: rowValue(row, 'platform') as never,
        })),
      },
      details: [...lists.details.children].map((row) => {
        const body = rowValue(row, 'body');
        return {
          heading: rowValue(row, 'heading'),
          body:
            rowValue(row, 'type') === 'list'
              ? body
                  .split('\n')
                  .map((line) => line.replace(/^[-•*]\s*/, '').trim())
                  .filter(Boolean)
              : body,
        };
      }),
      gallery: [...lists.gallery.children].flatMap((row) => {
        const image = (row as HTMLElement & { galleryState?: { image: FormImage | null } }).galleryState?.image;
        return image ? [{ src: image.src, variants: image.variants, alt: rowValue(row, 'alt'), caption: rowValue(row, 'caption') || undefined }] : [];
      }),
      featured: field('featured').checked,
      isHobbyProject: hobbyInput.checked,
      private: form.querySelector<HTMLInputElement>('input[name="visibility"]:checked')?.value === 'private',
    };
  }

  const snapshot = () => JSON.stringify(collect());
  function captureSnapshot() {
    savedSnapshot = snapshot();
    $('#dirty-label').hidden = true;
  }

  /** Returns the first problem and the control to highlight. */
  function validate(project: Project): { message: string; target: HTMLElement } | undefined {
    const rows = (kind: keyof typeof lists) => [...lists[kind].children];
    const control = (row: Element, key: string) => row.querySelector<HTMLElement>(`[data-k="${key}"]`)!;
    if (!project.title) return { message: 'Judul wajib diisi.', target: titleInput };
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug))
      return { message: 'Slug hanya boleh huruf kecil, angka dan tanda hubung.', target: slugInput };
    if (!editing && (manualSlugs.has(project.slug) || projects.some((other) => other.slug === project.slug)))
      return { message: `Slug "${project.slug}" sudah dipakai proyek lain.`, target: slugInput };
    if (!project.category) return { message: 'Kategori wajib diisi.', target: categoryInput };
    if (!project.summary) return { message: 'Ringkasan wajib diisi.', target: field('summary') };
    if (project.cover && !project.cover.alt) return { message: 'Isi alt text cover (deskripsi singkat gambar).', target: field('coverAlt') };
    for (const [name, label] of [['live', 'Link live'], ['repo', 'Repository']] as const) {
      const input = field(name);
      if (input.value && !input.checkValidity()) return { message: `${label} bukan URL yang valid.`, target: input };
    }
    for (const row of rows('links')) {
      if (!rowValue(row, 'label')) return { message: 'Isi label link (atau hapus barisnya).', target: control(row, 'label') };
      const url = control(row, 'url') as HTMLInputElement;
      if (!url.value || !url.checkValidity()) return { message: 'Isi URL link yang valid (diawali https://).', target: url };
    }
    for (const row of rows('details')) {
      if (!rowValue(row, 'heading')) return { message: 'Isi judul blok (atau hapus bloknya).', target: control(row, 'heading') };
      if (!rowValue(row, 'body')) return { message: 'Isi blok masih kosong.', target: control(row, 'body') };
    }
    for (const row of rows('gallery')) {
      if (!(row as HTMLElement & { galleryState?: { image: FormImage | null } }).galleryState?.image)
        return { message: 'Pilih gambar galeri (atau hapus barisnya).', target: row.querySelector('label.db-btn')! };
      if (!rowValue(row, 'alt')) return { message: 'Setiap gambar galeri butuh alt text.', target: control(row, 'alt') };
    }
    return undefined;
  }

  function resetForm() {
    form.reset();
    form.querySelectorAll('.is-invalid').forEach((element) => element.classList.remove('is-invalid'));
    editing = null;
    slugTouched = false;
    cover = null;
    slugInput.readOnly = false;
    slugInput.title = '';
    categoryInput.disabled = false;
    setColor('color1', '#ffd60a');
    setColor('color2', '#4d7cff');
    Object.values(lists).forEach((list) => list.replaceChildren());
    (Object.keys(lists) as (keyof typeof lists)[]).forEach(renumber);
    $('#form-title').textContent = 'Proyek baru';
    submitButton.textContent = 'Simpan proyek';
    paintCover();
    form.querySelectorAll<HTMLTextAreaElement>('textarea[data-autogrow]').forEach(autogrow);
  }

  function fillForm(project: Project) {
    resetForm();
    editing = project.slug;
    const set = (name: string, value?: string) => (field(name).value = value ?? '');
    set('title', project.title);
    set('slug', project.slug);
    slugInput.readOnly = true;
    slugInput.title = 'Slug tidak bisa diubah setelah proyek dibuat.';
    set('summary', project.summary);
    set('description', project.description);
    set('category', project.category);
    set('status', project.status);
    set('year', project.year);
    set('role', project.role);
    set('company', project.company);
    set('tags', project.tags.join(', '));
    set('tech', project.tech.join(', '));
    setColor('color1', project.palette[0]);
    setColor('color2', project.palette[1]);
    set('live', project.links?.live);
    set('repo', project.links?.repo);
    field('featured').checked = !!project.featured;
    setVisibility(form, !!project.private);
    hobbyInput.checked = !!project.isHobbyProject;
    categoryInput.disabled = hobbyInput.checked;
    if (project.cover && typeof project.cover.src === 'string') {
      cover = { src: project.cover.src };
      set('coverAlt', project.cover.alt);
      const position = project.cover.position ?? '50% 50%';
      const select = field<HTMLSelectElement>('coverPosition');
      if (![...select.options].some((option) => option.value === position)) select.append(new Option(position, position));
      select.value = position;
    }
    project.links?.more?.forEach((link) => addLink(link));
    project.details?.forEach((block) => addDetail(block));
    project.gallery?.forEach((image) => addGallery({ src: image.src as string, alt: image.alt, caption: image.caption }));
    $('#form-title').textContent = `Edit: ${project.title}`;
    submitButton.textContent = 'Simpan perubahan';
    paintCover();
    requestAnimationFrame(() => form.querySelectorAll<HTMLTextAreaElement>('textarea[data-autogrow]').forEach(autogrow));
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const project = collect();
    const problem = validate(project);
    if (problem) {
      problem.target.classList.add('is-invalid');
      problem.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      problem.target.focus({ preventScroll: true });
      return toast('error', problem.message);
    }
    const body = { project };
    if (JSON.stringify(body).length > MAX_PAYLOAD) {
      return toast('error', 'Total gambar baru terlalu besar (maks ±4 MB sekali simpan). Simpan dulu dengan sebagian galeri, lalu tambahkan sisanya lewat Edit.');
    }

    saving = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Menyimpan…';
    const pending: Pending = { action: editing ? 'edit' : 'add', slug: project.slug, title: project.title, at: Date.now() };
    // Kept in sessionStorage until shown: in dev the page may reload right after saving.
    storage(PENDING_KEY, JSON.stringify(pending));
    try {
      await request(editing ? 'PUT' : 'POST', '', body);
      await load();
      savedSnapshot = '';
      go('');
      showResult(pending);
    } catch (error) {
      storage(PENDING_KEY, null);
      toast('error', (error as Error).message);
    } finally {
      saving = false;
      submitButton.disabled = false;
      submitButton.textContent = editing ? 'Simpan perubahan' : 'Simpan proyek';
    }
  });

  /* ── Preview ───────────────────────────────────────────────────── */

  function updatePreview() {
    const text = (name: string) => field(name).value.trim();
    $('[data-slug-preview]').textContent = text('slug') || '…';
    $('[data-private-note]').hidden = form.querySelector<HTMLInputElement>('input[name="visibility"]:checked')?.value !== 'private';
    $('[data-preview-title]').textContent = text('title') || 'Judul proyek';
    $('[data-preview-summary]').textContent = text('summary') || 'Ringkasan singkat proyek tampil di sini.';
    $('[data-counter="summary"]').textContent = `${text('summary').length}/400`;

    for (const name of ['tags', 'tech']) {
      $(`[data-chips="${name}"]`).replaceChildren(...splitList(text(name)).map((chip) => h('span', { class: 'db-chip' }, chip)));
    }

    const art = coverArt(cover?.src, [text('color1'), text('color2')], text('title') || 'Judul', text('coverPosition'));
    art.className = 'db-cover-fill';
    $('[data-preview-cover]').replaceChildren(art);

    const category = hobbyInput.checked ? data.hobbyCategory : text('category') || 'Kategori';
    $('[data-preview-meta]').replaceChildren(
      h('span', { class: 'nb-box-sm eyebrow bg-elevated px-2 py-0.5' }, category),
      text('year') && h('span', { class: 'eyebrow' }, text('year')),
      text('status') && h('span', { class: 'nb-box-sm eyebrow pop-green ml-auto px-2 py-0.5' }, text('status')),
    );
    $('[data-preview-tags]').replaceChildren(
      ...splitList(text('tags')).map((tag) => h('li', { class: 'db-chip' }, tag)),
    );

    if (savedSnapshot) $('#dirty-label').hidden = !isDirty();
  }

  /* ── Start ─────────────────────────────────────────────────────── */

  resetForm();
  try {
    sessionStorage.removeItem('dashboard-password'); // left over from the old password-in-browser login
  } catch {
    /* storage unavailable */
  }
  prepareLogin()
    .then(async (status) => {
      if (!status.authenticated) return show('login');
      authed = true;
      await load();
      const pending = readPending();
      storage(PENDING_KEY, null);
      const fresh = pending && Date.now() - pending.at < 30_000;
      const landed = fresh && projects.some((project) => project.slug === pending.slug) === (pending.action !== 'delete');
      // A save that reloaded the dev server: land on the list and show the result.
      if (landed && location.hash) history.replaceState(null, '', location.pathname);
      const orderTab = orderSavedNote.take();
      if (orderTab) history.replaceState(null, '', orderTab === 'projects' ? location.pathname : `${location.pathname}#${orderTab}`);
      const certLanded = certs.consumePending();
      if (certLanded) history.replaceState(null, '', `${location.pathname}#certificates`);
      lastHash = location.hash;
      route();
      if (landed) showResult(pending);
      if (certLanded) certs.showResult(certLanded);
      if (orderTab) toast('success', `Urutan ${orderTab === 'projects' ? 'proyek' : 'sertifikat'} disimpan.`);
    })
    .catch(() => signedOut());
}
