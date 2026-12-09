'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
} from 'lucide-react';
import { sendContactEmail } from '@/actions/contact';
import PublicHeader from '@/components/public-header';
import ScrollFX from '@/components/motion/scroll-fx';

const fieldClass =
  'w-full border border-[rgba(28,35,30,.24)] bg-transparent px-4 py-3.5 text-sm text-[#1c231e] outline-none transition-colors placeholder:text-[#9aa093] focus:border-[#b4603c]';

export default function ContactPage() {
  const t = useTranslations('ContactPage');
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [formData, setFormData] = useState({ name: '', email: '', subject: '', message: '' });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const formDataObj = new FormData();
      formDataObj.append('name', formData.name);
      formDataObj.append('email', formData.email);
      formDataObj.append('subject', formData.subject);
      formDataObj.append('message', formData.message);

      const result = await sendContactEmail({}, formDataObj);

      if (result.success) {
        setIsSuccess(true);
        toast.success(result.message);
      } else {
        let errorMessage = result.message || 'Bir hata oluştu.';
        if (result.errors) {
          const errorMessages = Object.values(result.errors).flat().join(', ');
          if (errorMessages) errorMessage = errorMessages;
        }
        toast.error(errorMessage);
      }
    } catch (error) {
      console.error('Contact form error:', error);
      toast.error('Bir hata oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setIsLoading(false);
    }
  };

  const socials = [
    { href: 'https://www.facebook.com/profile.php?id=61587807744622', label: 'Facebook', icon: <Facebook /> },
    { href: 'https://twitter.com/qrders_app', label: 'Twitter', icon: <Twitter /> },
    { href: 'https://www.instagram.com/qrders_app', label: 'Instagram', icon: <Instagram /> },
    { href: 'https://www.linkedin.com/company/qrders', label: 'LinkedIn', icon: <Linkedin /> },
  ];

  return (
    <div className="qrd-page">
      <PublicHeader />
      <ScrollFX variant="page" />

      <main>
        <section className="qrd-wrap qrd-hero" style={{ alignItems: 'center' }}>
          <div>
            <div className="qrd-kicker">{t('badge')}</div>
            <h1 className="qrd-display" style={{ fontSize: 'clamp(42px,5.4vw,76px)' }}>
              {t('title')} <em>{t('titleHighlight')}</em>
            </h1>
            <p className="qrd-lede">{t('subtitle')}</p>

            <div className="mt-9 grid gap-0 border-t border-[rgba(28,35,30,.16)]">
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[rgba(28,35,30,.16)] py-4">
                <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('emailTitle')}</span>
                <a href="mailto:info@qrders.com.tr" className="text-sm font-semibold text-[#1c231e] hover:text-[#b4603c]">
                  info@qrders.com.tr
                </a>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[rgba(28,35,30,.16)] py-4">
                <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('phoneTitle')}</span>
                <a href="tel:+905013609961" className="text-sm font-semibold text-[#1c231e] hover:text-[#b4603c]">
                  +90 501 360 99 61
                </a>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[rgba(28,35,30,.16)] py-4">
                <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('officeTitle')}</span>
                <p
                  className="m-0 max-w-[36ch] text-right text-sm font-semibold text-[#1c231e]"
                  dangerouslySetInnerHTML={{ __html: t.raw('address') }}
                />
              </div>
            </div>

            <div className="mt-8 flex items-center gap-3">
              {socials.map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.label}
                  className="grid h-10 w-10 place-items-center border border-[rgba(28,35,30,.2)] text-[#4a544a] transition-colors hover:border-[#b4603c] hover:text-[#b4603c]"
                >
                  <span className="[&>svg]:h-4 [&>svg]:w-4">{social.icon}</span>
                </a>
              ))}
            </div>
          </div>

          <figure className="qrd-figure">
            <div className="qrd-figure__frame" style={{ aspectRatio: '4 / 5' }}>
              <Image
                src="/images/qr-table-detail.jpg"
                alt="Masa kartındaki karekod ve menü ekranı"
                fill
                sizes="(max-width:1000px) 92vw, 42vw"
                priority
              />
            </div>
            <figcaption>
              <span><b>01</b> — {t('quickResponse')}</span>
              <span>{t('avgTime')}</span>
            </figcaption>
          </figure>
        </section>

        <section className="qrd-section qrd-section--tint">
          <div className="qrd-wrap qrd-split" style={{ alignItems: 'start' }}>
            <div>
              <div className="qrd-kicker">02 — Mesaj</div>
              <h2 className="qrd-display" style={{ fontSize: 'clamp(30px,3.6vw,46px)', marginTop: 18 }}>
                {t('formTitle')}
              </h2>
              <p className="qrd-lede" style={{ marginTop: 16 }}>
                {t('subtitle')}
              </p>
            </div>

            <div className="bg-[#f4f1e9] p-6 sm:p-9 border border-[rgba(28,35,30,.14)]">
              {isSuccess ? (
                <div className="flex flex-col items-start gap-4 py-8">
                  <CheckCircle2 className="h-9 w-9 text-[#5b6a58]" />
                  <h3 className="qrd-display m-0 text-2xl">Mesajınız alındı.</h3>
                  <p className="m-0 text-sm leading-relaxed text-[#6f776c]">
                    En kısa sürede size dönüş yapacağız.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="grid gap-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-2">
                      <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('formName')}</span>
                      <input id="name" value={formData.name} onChange={handleChange} required className={fieldClass} autoComplete="name" />
                    </label>
                    <label className="grid gap-2">
                      <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('formEmail')}</span>
                      <input id="email" type="email" value={formData.email} onChange={handleChange} required className={fieldClass} autoComplete="email" />
                    </label>
                  </div>
                  <label className="grid gap-2">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('formSubject')}</span>
                    <input id="subject" value={formData.subject} onChange={handleChange} required className={fieldClass} placeholder={t('formSubjectPlaceholder')} />
                  </label>
                  <label className="grid gap-2">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">{t('formMessage')}</span>
                    <textarea id="message" value={formData.message} onChange={handleChange} required rows={6} className={fieldClass} placeholder={t('formMessagePlaceholder')} />
                  </label>
                  <button type="submit" disabled={isLoading} className="qrd-btn mt-2 w-fit disabled:opacity-60">
                    {isLoading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                    {t('formSubmit')}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
