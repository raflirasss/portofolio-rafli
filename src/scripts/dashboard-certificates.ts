/**
 * Certificates tab of /dashboard: the certificate list and the
 * add/edit form (preview image + PDF upload).
 *
 * Routes (URL hash): #certificates (list), #cert/new, #cert/edit/<id>.
 */
import type { Certificate } from '../types/portfolio';
import { $, autogrow, compressImage, formatSize, h, moveButtons, moveItem, orderSavedNote, setVisibility, slugify, splitList, thumbnail, visibilityPill, type FormImage } from './dashboard-shared';

const API = '/api/admin/certificates';
const MAX_PAYLOAD = 4_000_000;
const MAX_PDF_BYTES = 2.5 * 1024 * 1024;
/** Survives the dev-server reload that follows a save (see the projects equivalent). */
const PENDING_KEY = 'dashboard-cert-pending';

export interface CertificateContext {
  request<T>(method: string, query: string, body: unknown, endpoint: string): Promise<T>;
  toast(kind: 'success' | 'error', message: string | Node): void;
  go(hash: string): void;
  showForm(): void;
  mode(): 'local' | 'github';
}

interface Pending {
  action: 'add' | 'edit' | 'delete';
  id: string;
  title: string;
  at: number;
}

const session = {
  get(): Pending | undefined {
    try {
      return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') ?? undefined;
    } catch {
      return undefined;
    }
  },
  set(value: Pending | null) {
    try {
      if (value) sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
      else sessionStorage.removeItem(PENDING_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

/** "June 21, 2024" ⇄ "2024-06-21" for <input type="date">. */
function toInputDate(value?: string) {
  const time = value ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) return '';
  const date = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function fromInputDate(value: string) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export function createCertificates(ctx: CertificateContext) {
  const form = $<HTMLFormElement>('#cert-form');
  const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form.elements.namedItem(name) as unknown as T;
  const submit = $<HTMLButtonElement>('#cert-submit');
  const grid = $('#cert-grid');

  let certificates: Certificate[] = [];
  /** Unsaved manual order, or null. */
  let orderDraft: Certificate[] | null = null;
  const orderChanged = () => !!orderDraft && orderDraft.some((certificate, index) => certificate !== certificates[index]);
  let editing: string | null = null;
  let image: FormImage | null = null;
  /** Existing PDF path, or a new upload as a data URL. */
  let pdf: { src: string; name: string } | null = null;
  let savedSnapshot = '';
  let saving = false;

  /* ── List ──────────────────────────────────────────────────────── */

  function render() {
    const source = orderDraft ?? certificates;
    $('#cert-count').textContent = String(certificates.length);
    $('#cert-empty').hidden = certificates.length > 0;
    $('[data-orderbar="certificates"]').hidden = !orderChanged();
    grid.replaceChildren(
      ...source.map((certificate, index) => {
        const edit = h('button', { type: 'button', class: 'db-btn db-btn-sm pop-yellow flex-1' }, 'Edit');
        const remove = h('button', { type: 'button', class: 'db-btn db-btn-sm db-btn-plain', ariaLabel: `Hapus ${certificate.title}` }, 'Hapus');
        edit.addEventListener('click', () => ctx.go(`cert/edit/${certificate.id}`));
        remove.addEventListener('click', () => removeCertificate(certificate));
        const src = typeof certificate.image?.src === 'string' ? certificate.image.src : undefined;
        const link = certificate.file ?? certificate.credentialUrl;
        return h(
          'li',
          {},
          h(
            'article',
            { class: `db-card${certificate.private ? ' is-private' : ''}` },
            h(
              'div',
              { class: 'relative' },
              h('div', { class: 'db-card-cover db-cert-cover' }, src ? thumbnail(src) : h('span', {}, certificate.issuer)),
              source.length > 1 &&
                moveButtons(index, source.length, certificate.title, (delta) => {
                  orderDraft = moveItem(source, index, delta);
                  render();
                }),
            ),
            h(
              'div',
              { class: 'db-card-body' },
              h(
                'div',
                { class: 'flex flex-wrap items-center gap-1.5' },
                h('span', { class: 'nb-box-sm eyebrow pop-yellow px-1.5 py-0.5 tabular-nums' }, String(index + 1).padStart(2, '0')),
                h('span', { class: 'nb-box-sm eyebrow bg-elevated px-1.5 py-0.5' }, certificate.issuer),
                h('span', { class: 'eyebrow' }, certificate.date),
                visibilityPill(certificate.private, () => toggleVisibility(certificate)),
              ),
              h('h2', { class: 'text-lg leading-snug font-bold text-balance' }, certificate.title),
              certificate.kind && h('p', { class: 'db-hint mt-0' }, certificate.kind),
              h(
                'div',
                { class: 'db-card-actions' },
                edit,
                link && h('a', { href: link, target: '_blank', rel: 'noopener', class: 'db-btn db-btn-sm db-btn-plain' }, certificate.file ? 'PDF ↗' : 'Link ↗'),
                remove,
              ),
            ),
          ),
        );
      }),
    );
  }

  async function load() {
    const result = await ctx.request<{ certificates: Certificate[] }>('GET', '', undefined, API);
    certificates = result.certificates;
    render();
  }

  $('[data-order-cancel="certificates"]').addEventListener('click', () => {
    orderDraft = null;
    render();
  });
  $<HTMLButtonElement>('[data-order-save="certificates"]').addEventListener('click', async (event) => {
    if (!orderDraft) return;
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = 'Menyimpan…';
    orderSavedNote.set('certificates');
    try {
      await ctx.request('PATCH', '', { order: orderDraft.map((certificate) => certificate.id) }, API);
      orderDraft = null;
      await load();
      ctx.toast('success', `Urutan sertifikat disimpan.${ctx.mode() === 'github' ? ' Situs diperbarui dalam ±1–3 menit.' : ''}`);
    } catch (error) {
      orderSavedNote.take();
      ctx.toast('error', (error as Error).message);
    } finally {
      button.disabled = false;
      button.textContent = 'Simpan urutan';
    }
  });

  async function toggleVisibility(certificate: Certificate) {
    const next = { ...certificate, private: !certificate.private };
    const pending: Pending = { action: 'edit', id: certificate.id!, title: certificate.title, at: Date.now() };
    session.set(pending);
    try {
      await ctx.request('PUT', '', { certificate: next }, API);
      await load();
      session.set(null);
      const later = ctx.mode() === 'github' ? ' Situs diperbarui dalam ±1–3 menit.' : '';
      ctx.toast('success', `"${certificate.title}" sekarang ${next.private ? 'Private (disembunyikan dari situs)' : 'Public (tampil di situs)'}.${later}`);
    } catch (error) {
      session.set(null);
      ctx.toast('error', (error as Error).message);
    }
  }

  async function removeCertificate(certificate: Certificate) {
    if (!confirm(`Hapus sertifikat "${certificate.title}" beserta gambar dan PDF-nya?\n\nTindakan ini tidak bisa dibatalkan dari dashboard.`)) return;
    const pending: Pending = { action: 'delete', id: certificate.id!, title: certificate.title, at: Date.now() };
    session.set(pending);
    try {
      await ctx.request('DELETE', `?id=${encodeURIComponent(certificate.id!)}`, undefined, API);
      await load();
      showResult(pending);
    } catch (error) {
      session.set(null);
      ctx.toast('error', (error as Error).message);
    }
  }

  function showResult({ action, title }: Pending) {
    setTimeout(() => session.set(null), 3000);
    const later = ctx.mode() === 'github' ? ' Situs diperbarui dalam ±1–3 menit.' : '';
    const verb = action === 'delete' ? 'dihapus' : action === 'edit' ? 'diperbarui' : 'ditambahkan';
    ctx.toast('success', `Sertifikat "${title}" ${verb}.${later}`);
  }

  /** After a dev reload: true when a just-saved certificate should be announced. */
  function consumePending(): Pending | undefined {
    const pending = session.get();
    session.set(null);
    if (!pending || Date.now() - pending.at > 30_000) return undefined;
    const exists = certificates.some((certificate) => certificate.id === pending.id);
    return exists === (pending.action !== 'delete') ? pending : undefined;
  }

  /* ── Form ──────────────────────────────────────────────────────── */

  const imageFile = $<HTMLInputElement>('[data-cert-image-file]');
  const pdfFile = $<HTMLInputElement>('[data-cert-pdf-file]');

  function paintImage() {
    $('[data-cert-image-thumb]').replaceChildren(image ? h('img', { src: image.src, alt: '' }) : 'Belum ada gambar');
    $('[data-cert-image-pick]').textContent = image ? 'Ganti gambar' : 'Pilih gambar';
    $('[data-cert-image-remove]').hidden = !image;
    $('[data-cert-alt-required]').hidden = !image;
    updatePreview();
  }

  function paintPdf() {
    const status = $('[data-cert-pdf-status]');
    if (!pdf) status.textContent = 'Belum ada PDF';
    else if (pdf.src.startsWith('data:')) status.textContent = `${pdf.name} (baru)`;
    else status.replaceChildren(h('a', { href: pdf.src, target: '_blank', rel: 'noopener', class: 'underline' }, pdf.name));
    $('[data-cert-pdf-pick]').textContent = pdf ? 'Ganti PDF' : 'Pilih PDF';
    $('[data-cert-pdf-remove]').hidden = !pdf;
  }

  imageFile.addEventListener('change', async () => {
    const chosen = imageFile.files?.[0];
    if (!chosen) return;
    try {
      image = await compressImage(chosen);
      paintImage();
    } catch {
      ctx.toast('error', 'Gambar tidak bisa dibaca.');
    }
    imageFile.value = '';
  });
  $('[data-cert-image-remove]').addEventListener('click', () => {
    image = null;
    paintImage();
  });

  pdfFile.addEventListener('change', () => {
    const chosen = pdfFile.files?.[0];
    pdfFile.value = '';
    if (!chosen) return;
    if (chosen.type !== 'application/pdf' && !/\.pdf$/i.test(chosen.name)) return ctx.toast('error', 'File harus berupa PDF.');
    if (chosen.size > MAX_PDF_BYTES) {
      return ctx.toast('error', `PDF terlalu besar (${formatSize(chosen.size)}). Maksimal 2,5 MB — kompres dulu.`);
    }
    const reader = new FileReader();
    reader.onload = () => {
      pdf = { src: (reader.result as string).replace(/^data:[^;]*;base64,/, 'data:application/pdf;base64,'), name: chosen.name };
      paintPdf();
      updatePreview();
    };
    reader.onerror = () => ctx.toast('error', 'File tidak bisa dibaca.');
    reader.readAsDataURL(chosen);
  });
  $('[data-cert-pdf-remove]').addEventListener('click', () => {
    pdf = null;
    paintPdf();
    updatePreview();
  });

  form.addEventListener('input', (event) => {
    const target = event.target as HTMLElement;
    target.classList.remove('is-invalid');
    if (target instanceof HTMLTextAreaElement) autogrow(target);
    updatePreview();
  });
  form.addEventListener('change', updatePreview);

  function collect(): Certificate {
    const text = (name: string) => field(name).value.trim();
    const title = text('title');
    const issuer = text('issuer');
    return {
      id: editing ?? uniqueId(slugify(`${issuer} ${title}`) || 'sertifikat'),
      title,
      issuer,
      kind: text('kind') || undefined,
      date: fromInputDate(text('date')),
      validUntil: fromInputDate(text('validUntil')) || undefined,
      credentialId: text('credentialId') || undefined,
      credentialUrl: text('credentialUrl') || undefined,
      description: text('description') || undefined,
      image: image ? ({ src: image.src, variants: image.variants, alt: text('imageAlt') } as Certificate['image']) : undefined,
      file: pdf?.src,
      tags: splitList(text('tags')),
      private: form.querySelector<HTMLInputElement>('input[name="visibility"]:checked')?.value === 'private',
    };
  }

  function uniqueId(base: string) {
    let id = base;
    for (let n = 2; certificates.some((certificate) => certificate.id === id); n++) id = `${base}-${n}`;
    return id;
  }

  const snapshot = () => JSON.stringify({ ...collect(), id: '' });

  function validate(certificate: Certificate): { message: string; target: HTMLElement } | undefined {
    if (!certificate.title) return { message: 'Judul sertifikat wajib diisi.', target: field('title') };
    if (!certificate.issuer) return { message: 'Penerbit wajib diisi.', target: field('issuer') };
    if (!certificate.date) return { message: 'Tanggal terbit wajib diisi.', target: field('date') };
    if (certificate.image && !certificate.image.alt) return { message: 'Isi alt text gambar sertifikat.', target: field('imageAlt') };
    const link = field('credentialUrl');
    if (link.value && !link.checkValidity()) return { message: 'Link verifikasi bukan URL yang valid (diawali https://).', target: link };
    return undefined;
  }

  function reset() {
    form.reset();
    form.querySelectorAll('.is-invalid').forEach((element) => element.classList.remove('is-invalid'));
    editing = null;
    image = null;
    pdf = null;
    $('#cert-form-title').textContent = 'Sertifikat baru';
    submit.textContent = 'Simpan sertifikat';
    paintImage();
    paintPdf();
    form.querySelectorAll<HTMLTextAreaElement>('textarea').forEach(autogrow);
  }

  function fill(certificate: Certificate) {
    reset();
    editing = certificate.id!;
    const set = (name: string, value?: string) => (field(name).value = value ?? '');
    set('title', certificate.title);
    set('issuer', certificate.issuer);
    set('kind', certificate.kind);
    set('date', toInputDate(certificate.date));
    set('validUntil', toInputDate(certificate.validUntil));
    set('credentialId', certificate.credentialId);
    set('credentialUrl', certificate.credentialUrl);
    set('description', certificate.description);
    set('tags', (certificate.tags ?? []).join(', '));
    setVisibility(form, !!certificate.private);
    if (typeof certificate.image?.src === 'string') {
      image = { src: certificate.image.src };
      set('imageAlt', certificate.image.alt);
    }
    if (certificate.file) pdf = { src: certificate.file, name: certificate.file.split('/').pop() ?? 'PDF' };
    $('#cert-form-title').textContent = `Edit: ${certificate.title}`;
    submit.textContent = 'Simpan perubahan';
    paintImage();
    paintPdf();
    requestAnimationFrame(() => form.querySelectorAll<HTMLTextAreaElement>('textarea').forEach(autogrow));
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const certificate = collect();
    const problem = validate(certificate);
    if (problem) {
      problem.target.classList.add('is-invalid');
      problem.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      problem.target.focus({ preventScroll: true });
      return ctx.toast('error', problem.message);
    }
    const body = { certificate };
    if (JSON.stringify(body).length > MAX_PAYLOAD) {
      return ctx.toast('error', 'Gambar + PDF terlalu besar untuk sekali simpan. Kompres PDF-nya dulu.');
    }
    saving = true;
    submit.disabled = true;
    submit.textContent = 'Menyimpan…';
    const pending: Pending = { action: editing ? 'edit' : 'add', id: certificate.id!, title: certificate.title, at: Date.now() };
    session.set(pending);
    try {
      await ctx.request(editing ? 'PUT' : 'POST', '', body, API);
      await load();
      savedSnapshot = '';
      ctx.go('certificates');
      showResult(pending);
    } catch (error) {
      session.set(null);
      ctx.toast('error', (error as Error).message);
    } finally {
      saving = false;
      submit.disabled = false;
      submit.textContent = editing ? 'Simpan perubahan' : 'Simpan sertifikat';
    }
  });

  /* ── Preview ───────────────────────────────────────────────────── */

  function updatePreview() {
    const text = (name: string) => field(name).value.trim();
    $('[data-cert-preview-image]').replaceChildren(image ? h('img', { src: image.src, alt: '' }) : h('span', {}, 'Gambar sertifikat'));
    $('[data-cert-preview-meta]').textContent = [text('issuer') || 'Penerbit', text('kind')].filter(Boolean).join(' · ');
    $('[data-cert-preview-title]').textContent = text('title') || 'Judul sertifikat';
    $('[data-cert-private-note]').hidden = form.querySelector<HTMLInputElement>('input[name="visibility"]:checked')?.value !== 'private';
    $('[data-cert-preview-date]').textContent = fromInputDate(text('date')) || 'Tanggal terbit';
    $('[data-cert-preview-desc]').textContent = text('description');
    $('[data-cert-preview-tags]').replaceChildren(...splitList(text('tags')).map((tag) => h('li', { class: 'db-chip' }, tag)));
    if (savedSnapshot) $('#cert-dirty-label').hidden = !isDirty();
  }

  /* ── Routing hooks ─────────────────────────────────────────────── */

  const isDirty = () => !$('#cert-form-view').hidden && savedSnapshot !== '' && snapshot() !== savedSnapshot;

  /** Handles #cert/new and #cert/edit/<id>; returns false for other routes. */
  function route(hash: string): boolean {
    if (hash === 'cert/new') {
      reset();
    } else if (hash.startsWith('cert/edit/')) {
      const certificate = certificates.find((item) => item.id === hash.slice('cert/edit/'.length));
      if (!certificate) {
        ctx.toast('error', 'Sertifikat tidak ditemukan.');
        ctx.go('certificates');
        return true;
      }
      fill(certificate);
    } else {
      return false;
    }
    ctx.showForm();
    savedSnapshot = snapshot();
    $('#cert-dirty-label').hidden = true;
    if (hash === 'cert/new') field('title').focus({ preventScroll: true });
    return true;
  }

  return {
    load,
    route,
    isDirty,
    isSaving: () => saving,
    clearSnapshot: () => (savedSnapshot = ''),
    orderChanged,
    discardOrder: () => {
      if (!orderDraft) return;
      orderDraft = null;
      render();
    },
    consumePending,
    showResult,
  };
}
