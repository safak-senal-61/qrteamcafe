'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import { ChevronDown, Cookie, Plus, Minus, Settings2, ShieldCheck } from 'lucide-react';
import { API_URL } from '@/lib/api';
import {
  COOKIE_CATEGORIES,
  COOKIE_POLICY_SLUG,
  defaultCookiePolicy,
  type CookiePolicyContent,
  type CookiePolicySection,
} from '@/lib/cookie-policy';
import { openCookieSettings } from '@/components/cookie-consent';

/**
 * Kompakt çerez politikası.
 *
 * İçerik sunucudan (`/site/pages/cookie-policy`) gelir; kayıt yoksa yerleşik
 * varsayılan metin gösterilir. Bölümler kapalı başlar, tek dokunuşla açılır.
 */
export default function CookiePolicyPage() {
  const locale = useLocale();
  const [content, setContent] = useState<CookiePolicyContent>(() => defaultCookiePolicy(locale));
  const [openSections, setOpenSections] = useState<string[]>([]);
  const [allOpen, setAllOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${API_URL}/site/pages/${COOKIE_POLICY_SLUG}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        const page = data?.page;
        if (!page?.content?.sections?.length) return;
        if (cancelled) return;
        setContent({
          title: page.title || page.content.title,
          summary: page.content.summary ?? '',
          updatedAt: page.content.updatedAt ?? '',
          sections: page.content.sections as CookiePolicySection[],
        });
      } catch {
        // Varsayılan metinle devam.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = (id: string) =>
    setOpenSections((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const toggleAll = () => {
    if (allOpen) {
      setOpenSections([]);
      setAllOpen(false);
    } else {
      setOpenSections(content.sections.map((section) => section.id));
      setAllOpen(true);
    }
  };

  return (
    <main className="qrd-cookie">
      <div className="qrd-cookie__wrap">
        <header className="qrd-cookie__head">
          <div className="qrd-cookie__eyebrow">
            <Cookie size={13} /> YASAL · ÇEREZ
          </div>
          <h1>{content.title}</h1>
          <p className="qrd-cookie__summary">{content.summary}</p>
          <div className="qrd-cookie__meta">
            <span>Son güncelleme: {content.updatedAt}</span>
            <span className="qrd-cookie__dot" aria-hidden="true" />
            <button type="button" onClick={openCookieSettings} className="qrd-cookie__pref">
              <Settings2 size={13} /> Çerez tercihleri
            </button>
          </div>
        </header>

        <section className="qrd-cookie__cats" aria-label="Çerez kategorileri">
          {COOKIE_CATEGORIES.map((category) => (
            <article key={category.key} className={category.key === 'necessary' ? 'is-locked' : ''}>
              <div className="qrd-cookie__cat-head">
                <strong>{category.label}</strong>
                {category.key === 'necessary' ? (
                  <span className="qrd-cookie__badge">
                    <ShieldCheck size={11} /> Zorunlu
                  </span>
                ) : (
                  <span className="qrd-cookie__badge is-soft">İsteğe bağlı</span>
                )}
              </div>
              <p>{category.description}</p>
              <small>
                {category.examples} · {category.duration}
              </small>
            </article>
          ))}
        </section>

        <div className="qrd-cookie__toolbar">
          <p>
            {content.sections.length} bölüm · okumak için başlığa dokunun
          </p>
          <button type="button" onClick={toggleAll}>
            {allOpen ? <Minus size={13} /> : <Plus size={13} />}
            {allOpen ? 'Tümünü kapat' : 'Tümünü aç'}
          </button>
        </div>

        <div className="qrd-cookie__list">
          {content.sections.map((section, index) => {
            const open = openSections.includes(section.id);
            return (
              <section key={section.id} className={`qrd-cookie__item${open ? ' is-open' : ''}`}>
                <button
                  type="button"
                  className="qrd-cookie__trigger"
                  aria-expanded={open}
                  aria-controls={`cerez-${section.id}`}
                  onClick={() => toggle(section.id)}
                >
                  <span className="qrd-cookie__num">{String(index + 1).padStart(2, '0')}</span>
                  <span className="qrd-cookie__title">{section.title}</span>
                  <ChevronDown size={16} className="qrd-cookie__chevron" />
                </button>
                <div id={`cerez-${section.id}`} className="qrd-cookie__panel" hidden={!open}>
                  {section.body.split('\n\n').map((paragraph, paragraphIndex) => (
                    <p key={paragraphIndex}>{paragraph}</p>
                  ))}
                  {section.bullets && section.bullets.length > 0 && (
                    <ul>
                      {section.bullets.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <footer className="qrd-cookie__foot">
          <p>Çerez tercihlerinizi dilediğiniz zaman değiştirebilirsiniz.</p>
          <div>
            <Link href="/privacy">Gizlilik Politikası</Link>
            <Link href="/kvkk">KVKK Aydınlatma Metni</Link>
            <a href="mailto:info@qrders.com.tr">info@qrders.com.tr</a>
          </div>
        </footer>
      </div>
    </main>
  );
}
