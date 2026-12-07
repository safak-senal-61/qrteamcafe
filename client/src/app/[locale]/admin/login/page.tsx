'use client';

import { useState, useEffect } from 'react';
import { Link, useRouter } from '@/navigation';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { toast } from 'sonner';
import { API_URL } from '@/lib/api';
import { ArrowRight, ArrowLeft, Loader2, Lock, Mail, KeyRound } from 'lucide-react';

export default function AdminLoginPage() {
  const t = useTranslations('Auth');
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [view, setView] = useState<'login' | 'forgot'>('login');

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        if (user.role === 'SUPER_ADMIN') {
          router.push('/admin/super/dashboard');
        } else {
          router.push('/admin/dashboard');
        }
      } catch {
        localStorage.removeItem('user');
      }
    }
  }, [router]);

  const [formData, setFormData] = useState({ email: '', password: '' });

  // 2FA State
  const [is2FARequired, setIs2FARequired] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  // Password reset state
  const [resetStep, setResetStep] = useState(1);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isResetLoading, setIsResetLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.id]: e.target.value });
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsResetLoading(true);

    try {
      if (resetStep === 1) {
        const response = await fetch(`${API_URL}/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: resetEmail }),
        });
        const data = await response.json();
        if (response.ok) {
          toast.success(data.message);
          setResetStep(2);
        } else {
          toast.error(data.message || 'Bir hata oluştu.');
        }
      } else if (resetStep === 2) {
        const response = await fetch(`${API_URL}/auth/verify-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: resetEmail, code: resetCode }),
        });
        const data = await response.json();
        if (response.ok) {
          toast.success(data.message);
          setResetStep(3);
        } else {
          toast.error(data.message || 'Kod hatalı.');
        }
      } else {
        const response = await fetch(`${API_URL}/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: resetEmail, code: resetCode, newPassword }),
        });
        const data = await response.json();
        if (response.ok) {
          toast.success(data.message);
          setView('login');
          setResetStep(1);
          setResetEmail('');
          setResetCode('');
          setNewPassword('');
        } else {
          toast.error(data.message || 'Şifre sıfırlanamadı.');
        }
      }
    } catch (error) {
      console.error('Reset password error:', error);
      toast.error('Bir hata oluştu.');
    } finally {
      setIsResetLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const body: { [key: string]: string } = { ...formData };
      if (is2FARequired) {
        body.twoFactorCode = twoFactorCode;
      }

      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (response.ok) {
        localStorage.setItem('user', JSON.stringify(data.user));
        if (data.token) {
          localStorage.setItem('token', data.token);
        }

        if (data.user.role === 'SUPER_ADMIN') {
          toast.success('Süper admin girişi algılandı. Yönlendiriliyorsunuz...');
          setTimeout(() => router.push('/admin/super/dashboard'), 900);
        } else {
          toast.success('Giriş başarılı. Yönlendiriliyorsunuz...');
          setTimeout(() => router.push('/admin/dashboard'), 900);
        }
      } else {
        if (data.message === '2FA_REQUIRED' || data.code === '2FA_REQUIRED') {
          setIs2FARequired(true);
          toast.info('Lütfen 2FA kodunuzu girin.');
        } else {
          toast.error(data.message || 'Giriş başarısız.');
        }
      }
    } catch (error) {
      console.error('Login error:', error);
      toast.error('Sunucuya bağlanılamadı. Lütfen internet bağlantınızı kontrol edin.');
    } finally {
      setIsLoading(false);
    }
  };

  const resetSteps = [
    { no: '01', label: 'E-posta' },
    { no: '02', label: 'Kod' },
    { no: '03', label: 'Yeni şifre' },
  ];

  return (
    <div className="qrd-auth">
      <header className="qrd-auth__top">
        <Link href="/" className="qrd-auth__brand" aria-label="qrders">
          <Image src="/logo/logo.svg" alt="" width={34} height={34} unoptimized />
          <span>
            qrders<i>.</i>
          </span>
        </Link>
        <Link href="/" className="qrd-auth__leave">
          Siteye dön
        </Link>
      </header>

      <main className="qrd-auth__main">
        <div className="qrd-auth__card">
          {view === 'login' ? (
            <>
              <p className="qrd-auth__kicker">{is2FARequired ? 'Ek güvenlik kontrolü' : 'İşletme paneli'}</p>
              <h1 className="qrd-auth__title">{is2FARequired ? t('2fa.title') : t('login.title')}</h1>
              <p className="qrd-auth__desc">{is2FARequired ? t('2fa.desc') : t('login.desc')}</p>

              <form onSubmit={handleSubmit} className="qrd-auth__form">
                {is2FARequired ? (
                  <label className="qrd-field">
                    <span>{t('common.verificationCode')}</span>
                    <div className="qrd-field__wrap">
                      <KeyRound aria-hidden="true" />
                      <input
                        id="twoFactorCode"
                        value={twoFactorCode}
                        onChange={(e) => setTwoFactorCode(e.target.value)}
                        placeholder="123456"
                        maxLength={6}
                        autoFocus
                        required
                        inputMode="numeric"
                      />
                    </div>
                  </label>
                ) : (
                  <>
                    <label className="qrd-field">
                      <span>{t('common.email')}</span>
                      <div className="qrd-field__wrap">
                        <Mail aria-hidden="true" />
                        <input
                          id="email"
                          value={formData.email}
                          onChange={handleChange}
                          placeholder="ornek@isletme.com"
                          type="email"
                          autoComplete="email"
                          required
                        />
                      </div>
                    </label>
                    <label className="qrd-field">
                      <span>{t('common.password')}</span>
                      <div className="qrd-field__wrap">
                        <Lock aria-hidden="true" />
                        <input
                          id="password"
                          value={formData.password}
                          onChange={handleChange}
                          type="password"
                          placeholder="••••••••"
                          autoComplete="current-password"
                          required
                        />
                      </div>
                    </label>
                  </>
                )}

                <button type="submit" className="qrd-auth__submit" disabled={isLoading}>
                  {isLoading ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      {t('login.loggingIn')}
                    </>
                  ) : (
                    <>
                      {is2FARequired ? t('common.verifyAndLogin') : t('login.submit')}
                      <ArrowRight size={15} />
                    </>
                  )}
                </button>

                {is2FARequired ? (
                  <button
                    type="button"
                    className="qrd-auth__link"
                    onClick={() => {
                      setIs2FARequired(false);
                      setTwoFactorCode('');
                    }}
                  >
                    {t('common.back')}
                  </button>
                ) : (
                  <div className="qrd-auth__row">
                    <button type="button" className="qrd-auth__link" onClick={() => setView('forgot')}>
                      {t('forgotPassword.link')}
                    </button>
                    <Link href="/admin/register" className="qrd-auth__link">
                      {t('login.registerLink')}
                    </Link>
                  </div>
                )}
              </form>
            </>
          ) : (
            <>
              <button type="button" className="qrd-auth__back" onClick={() => { setView('login'); setResetStep(1); }}>
                <ArrowLeft size={14} /> Giriş
              </button>
              <p className="qrd-auth__kicker">Şifre sıfırlama</p>
              <h1 className="qrd-auth__title">{t('forgotPassword.title')}</h1>
              <p className="qrd-auth__desc">
                {resetStep === 1 && (t('forgotPassword.step1Desc') || 'Hesabınıza bağlı e-posta adresini girin.')}
                {resetStep === 2 && (t('forgotPassword.step2Desc') || 'E-postanıza gelen 6 haneli kodu girin.')}
                {resetStep === 3 && (t('forgotPassword.step3Desc') || 'Yeni şifrenizi belirleyin.')}
              </p>

              <ol className="qrd-auth__steps">
                {resetSteps.map((step, index) => (
                  <li
                    key={step.no}
                    className={index + 1 === resetStep ? 'is-active' : index + 1 < resetStep ? 'is-done' : ''}
                  >
                    <b>{step.no}</b>
                    {step.label}
                  </li>
                ))}
              </ol>

              <form onSubmit={handleForgotPassword} className="qrd-auth__form">
                {resetStep === 1 && (
                  <label className="qrd-field">
                    <span>{t('common.email')}</span>
                    <div className="qrd-field__wrap">
                      <Mail aria-hidden="true" />
                      <input
                        id="resetEmail"
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="ornek@isletme.com"
                        autoComplete="email"
                        required
                      />
                    </div>
                  </label>
                )}
                {resetStep === 2 && (
                  <label className="qrd-field">
                    <span>{t('common.verificationCode')}</span>
                    <div className="qrd-field__wrap">
                      <KeyRound aria-hidden="true" />
                      <input
                        id="resetCode"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="123456"
                        maxLength={6}
                        inputMode="numeric"
                        required
                      />
                    </div>
                  </label>
                )}
                {resetStep === 3 && (
                  <label className="qrd-field">
                    <span>{t('forgotPassword.newPassword')}</span>
                    <div className="qrd-field__wrap">
                      <Lock aria-hidden="true" />
                      <input
                        id="newPassword"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        required
                        minLength={6}
                      />
                    </div>
                  </label>
                )}

                <button type="submit" className="qrd-auth__submit" disabled={isResetLoading}>
                  {isResetLoading ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      {t('common.verifying')}
                    </>
                  ) : (
                    <>
                      {resetStep === 1 && t('forgotPassword.sendCode')}
                      {resetStep === 2 && t('common.verify')}
                      {resetStep === 3 && t('forgotPassword.updatePassword')}
                      <ArrowRight size={15} />
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </main>

      <footer className="qrd-auth__foot">
        <span>Güvenli oturum</span>
        <span>© {new Date().getFullYear()} qrders</span>
      </footer>
    </div>
  );
}
