'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { API_URL } from '@/lib/api';
import { DEFAULT_COOKIE_POLICY, COOKIE_POLICY_SLUG, type CookiePolicySection } from '@/lib/cookie-policy';
import { toast } from 'sonner';
import { ArrowLeft, ArrowDown, ArrowUp, Eye, Loader2, Plus, Save, Trash2 } from 'lucide-react';

/**
 * Pazarlama sitesi metin düzenleyicisi (süper admin).
 *
 * Şu an çerez politikasını düzenler; kaydedilen içerik `/site/pages/cookie-policy`
 * üzerinden siteye yayınlanır. Kayıt yoksa varsayılan metin gösterilir.
 */

interface Draft {
  title: string;
  summary: string;
  updatedAt: string;
  sections: CookiePolicySection[];
}

const inputClass =
  'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';

export default function SiteEditorPage() {
  const [draft, setDraft] = useState<Draft>(() => ({
    ...DEFAULT_COOKIE_POLICY.tr,
    sections: DEFAULT_COOKIE_POLICY.tr.sections.map((section) => ({ ...section })),
  }));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [custom, setCustom] = useState(false);

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}) => ({
      Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('token') || '' : ''}`,
      ...extra,
    }),
    [],
  );

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch(`${API_URL}/site/pages/${COOKIE_POLICY_SLUG}`, { cache: 'no-store' });
        const data = response.ok ? await response.json() : null;
        const page = data?.page;
        if (page?.content?.sections?.length) {
          setDraft({
            title: page.title || page.content.title,
            summary: page.content.summary ?? '',
            updatedAt: page.content.updatedAt ?? '',
            sections: page.content.sections,
          });
          setCustom(true);
        }
      } catch {
        // Varsayılan metinle devam.
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const updateSection = (index: number, patch: Partial<CookiePolicySection>) => {
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((section, position) =>
        position === index ? { ...section, ...patch } : section,
      ),
    }));
  };

  const addSection = () => {
    setDraft((current) => ({
      ...current,
      sections: [
        ...current.sections,
        { id: `bolum-${current.sections.length + 1}`, title: 'Yeni bölüm', body: '', bullets: [] },
      ],
    }));
  };

  const removeSection = (index: number) => {
    setDraft((current) => ({ ...current, sections: current.sections.filter((_, position) => position !== index) }));
  };

  const move = (index: number, direction: -1 | 1) => {
    setDraft((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.sections.length) return current;
      const next = [...current.sections];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, sections: next };
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/site/pages/${COOKIE_POLICY_SLUG}`, {
        method: 'PUT',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(draft),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message ?? 'Kaydedilemedi');
      setCustom(true);
      toast.success('Çerez politikası yayınlandı');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  const resetDefaults = () => {
    setDraft({
      ...DEFAULT_COOKIE_POLICY.tr,
      sections: DEFAULT_COOKIE_POLICY.tr.sections.map((section) => ({ ...section })),
    });
    toast.message('Varsayılan metin yüklendi; yayınlamak için kaydedin.');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Yükleniyor
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4">
          <button
            type="button"
            onClick={() => history.back()}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" /> Geri
          </button>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Site İçeriği</p>
            <p className="text-[11px] text-slate-500">Çerez politikası · {custom ? 'özel metin' : 'varsayılan metin'}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/cerez-politikasi"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              <Eye className="h-3.5 w-3.5" /> Önizle
            </Link>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Yayınla
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <section className="grid gap-4 rounded-xl border border-slate-800 bg-slate-900/50 p-4 md:grid-cols-3">
          <label className="md:col-span-3">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400">Başlık</span>
            <input
              className={inputClass}
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            />
          </label>
          <label className="md:col-span-2">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400">Özet</span>
            <textarea
              className={`${inputClass} min-h-[84px]`}
              value={draft.summary}
              onChange={(event) => setDraft((current) => ({ ...current, summary: event.target.value }))}
            />
          </label>
          <label>
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Son güncelleme
            </span>
            <input
              className={inputClass}
              value={draft.updatedAt}
              onChange={(event) => setDraft((current) => ({ ...current, updatedAt: event.target.value }))}
              placeholder="10 Aralık 2026"
            />
          </label>
        </section>

        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-300">Bölümler ({draft.sections.length})</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={resetDefaults}
              className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Varsayılana dön
            </button>
            <button
              type="button"
              onClick={addSection}
              className="inline-flex items-center gap-1 rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Bölüm ekle
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {draft.sections.map((section, index) => (
            <section key={`${section.id}-${index}`} className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">{String(index + 1).padStart(2, '0')}</span>
                <input
                  className={inputClass}
                  value={section.title}
                  onChange={(event) => updateSection(index, { title: event.target.value })}
                  placeholder="Bölüm başlığı"
                />
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  aria-label="Yukarı taşı"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  aria-label="Aşağı taşı"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => removeSection(index)}
                  className="rounded-md p-1.5 text-rose-400 hover:bg-rose-500/10"
                  aria-label="Bölümü sil"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <textarea
                className={`${inputClass} mt-2 min-h-[92px]`}
                value={section.body}
                onChange={(event) => updateSection(index, { body: event.target.value })}
                placeholder="Paragrafları boş satırla ayırın."
              />
              <textarea
                className={`${inputClass} mt-2 min-h-[64px]`}
                value={(section.bullets ?? []).join('\n')}
                onChange={(event) =>
                  updateSection(index, {
                    bullets: event.target.value
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="Madde işaretleri (her satır bir madde, isteğe bağlı)"
              />
            </section>
          ))}
        </div>

        <p className="text-[11.5px] text-slate-500">
          Kaydedilen metin siteye anında yansır. Bölüm içeriği boş bırakılırsa yayın reddedilir.
        </p>
      </main>
    </div>
  );
}
