'use client';

import { useState, useEffect } from 'react';
import { Link, useRouter } from '@/navigation';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter as DialogFooterUI,
} from "@/components/ui/dialog";
import { Lock, Mail, ArrowRight, Loader2, KeyRound } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { API_URL } from '@/lib/api';

export default function AdminLoginPage() {
  const t = useTranslations('Auth');
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  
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

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });

  // 2FA State
  const [is2FARequired, setIs2FARequired] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  // Forgot Password State
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [forgotPasswordStep, setForgotPasswordStep] = useState(1);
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
      if (forgotPasswordStep === 1) {
        // Step 1: Send Code
        const response = await fetch(`${API_URL}/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: resetEmail }),
        });
        const data = await response.json();
        if (response.ok) {
          toast.success(data.message);
          setForgotPasswordStep(2);
        } else {
          toast.error(data.message || 'Bir hata oluştu.');
        }
      } else if (forgotPasswordStep === 2) {
        // Step 2: Verify Code
        const response = await fetch(`${API_URL}/auth/verify-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: resetEmail, code: resetCode }),
        });
        const data = await response.json();
        if (response.ok) {
          toast.success(data.message);
          setForgotPasswordStep(3);
        } else {
          toast.error(data.message || 'Kod hatalı.');
        }
      } else if (forgotPasswordStep === 3) {
        // Step 3: Reset Password
        const response = await fetch(`${API_URL}/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: resetEmail, code: resetCode, newPassword }),
        });
        const data = await response.json();
        if (response.ok) {
          toast.success(data.message);
          setIsForgotPasswordOpen(false);
          setForgotPasswordStep(1);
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
        // Store user data and token
        localStorage.setItem('user', JSON.stringify(data.user));
        if (data.token) {
            localStorage.setItem('token', data.token);
        }

        if (data.user.role === 'SUPER_ADMIN') {
          toast.success('Süper Admin girişi algılandı. Yönlendiriliyorsunuz...');
          setTimeout(() => {
            router.push('/admin/super/dashboard');
          }, 1000);
        } else {
          toast.success('Giriş başarılı! Yönlendiriliyorsunuz...');
          setTimeout(() => {
            router.push('/admin/dashboard');
          }, 1000);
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

  return (
    <main className="qrd-login min-h-screen w-full relative overflow-hidden">
      <div className="qrd-login__grain" aria-hidden="true" />
      <div className="qrd-login__topbar">
        <Link href="/" className="qrd-login__brand">
          <Image src="/logo/logo.svg" alt="QrDers" width={42} height={42} />
          <span>qrders<span className="qrd-login__brand-dot">.</span></span>
        </Link>
        <span className="qrd-login__topnote">İŞLETME YÖNETİMİ <span> / </span> GÜVENLİ GİRİŞ</span>
      </div>

      <div className="qrd-login__layout">
        <section className="qrd-login__story">
          <div className="qrd-login__eyebrow"><span className="qrd-login__eyebrow-line" /> MASANIN ARKASINDAKİ GÜÇ</div>
          <h1>İşletmenizin<br /><em>ritmini</em> yönetin.</h1>
          <p className="qrd-login__intro">Siparişten mutfağa, masadan kasaya. Günün akışını tek bir yerden takip edin.</p>
          <div className="qrd-login__manifesto">
            <div className="qrd-login__manifesto-number">01</div>
            <div><strong>Her şey yerli yerinde.</strong><span>Ekibiniz, masalarınız ve siparişleriniz aynı akışta.</span></div>
          </div>
          <div className="qrd-login__manifesto">
            <div className="qrd-login__manifesto-number">02</div>
            <div><strong>Kararlar veriye dayanır.</strong><span>Günün temposunu ve işletmenizin performansını görün.</span></div>
          </div>
          <div className="qrd-login__story-foot"><span>QRDERS / OPERASYON PANELİ</span><span>01 — 02</span></div>
        </section>

        <section className="qrd-login__form-side">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="qrd-login__form-wrap"
          >
            <div className="qrd-login__form-heading">
              <span className="qrd-login__form-kicker">{is2FARequired ? "EK GÜVENLİK KONTROLÜ" : "HOŞ GELDİNİZ"}</span>
              <h2>{is2FARequired ? t('2fa.title') : t('login.title')}</h2>
              <p>{is2FARequired ? t('2fa.desc') : t('login.desc')}</p>
            </div>

            <form onSubmit={handleSubmit} className="qrd-login__fields">
              {is2FARequired ? (
                <div className="space-y-3">
                  <Label htmlFor="twoFactorCode">{t('common.verificationCode')}</Label>
                  <div className="qrd-login__input-shell">
                    <KeyRound aria-hidden="true" />
                    <Input id="twoFactorCode" value={twoFactorCode} onChange={(e) => setTwoFactorCode(e.target.value)} placeholder="123456" maxLength={6} autoFocus required className="qrd-login__input" />
                  </div>
                  <Button type="button" variant="ghost" className="qrd-login__back" onClick={() => { setIs2FARequired(false); setTwoFactorCode(''); }}>{t('common.back')}</Button>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <Label htmlFor="email">{t('common.email')}</Label>
                    <div className="qrd-login__input-shell">
                      <Mail aria-hidden="true" />
                      <Input id="email" value={formData.email} onChange={handleChange} placeholder="ornek@isletme.com" type="email" required className="qrd-login__input" />
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <Label htmlFor="password">{t('common.password')}</Label>
                      <button type="button" className="qrd-login__forgot" onClick={() => { setForgotPasswordStep(1); setIsForgotPasswordOpen(true); }}>{t('forgotPassword.link')}</button>
                    </div>
                    <div className="qrd-login__input-shell">
                      <Lock aria-hidden="true" />
                      <Input id="password" value={formData.password} onChange={handleChange} type="password" placeholder="••••••••" required className="qrd-login__input" />
                    </div>
                  </div>
                </>
              )}
              <Button type="submit" className="qrd-login__submit" disabled={isLoading}>
                {isLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('login.loggingIn')}</> : <>{is2FARequired ? t('common.verifyAndLogin') : t('login.submit')} <ArrowRight className="ml-auto h-4 w-4" /></>}
              </Button>
            </form>

            <div className="qrd-login__register">{t('login.noAccount')} <Link href="/admin/register">{t('login.registerLink')}</Link></div>
            <div className="qrd-login__secure"><Lock className="h-3.5 w-3.5" /> GÜVENLİ OTURUM <span>•</span> QRDERS</div>
          </motion.div>
        </section>
      </div>

      <Dialog open={isForgotPasswordOpen} onOpenChange={setIsForgotPasswordOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('forgotPassword.title')}</DialogTitle>
            <DialogDescription>
              {forgotPasswordStep === 1 && (t('forgotPassword.step1Desc') || 'E-posta adresinizi giriniz.')}
              {forgotPasswordStep === 2 && (t('forgotPassword.step2Desc') || 'Doğrulama kodunu giriniz.')}
              {forgotPasswordStep === 3 && (t('forgotPassword.step3Desc') || 'Yeni şifrenizi belirleyiniz.')}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {forgotPasswordStep === 1 && <div className="space-y-2"><Label htmlFor="resetEmail">{t('common.email')}</Label><Input id="resetEmail" type="email" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} placeholder="ornek@isletme.com" required /></div>}
            {forgotPasswordStep === 2 && <div className="space-y-2"><Label htmlFor="resetCode">{t('common.verificationCode')}</Label><Input id="resetCode" value={resetCode} onChange={(e) => setResetCode(e.target.value)} placeholder="123456" maxLength={6} required /></div>}
            {forgotPasswordStep === 3 && <div className="space-y-2"><Label htmlFor="newPassword">{t('forgotPassword.newPassword')}</Label><Input id="newPassword" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" required minLength={6} /></div>}
            <DialogFooterUI><Button type="submit" disabled={isResetLoading} className="bg-amber-700 hover:bg-amber-800 text-white">{isResetLoading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t('common.verifying')}</> : <>{forgotPasswordStep === 1 && t('forgotPassword.sendCode')}{forgotPasswordStep === 2 && t('common.verify')}{forgotPasswordStep === 3 && t('forgotPassword.updatePassword')}</>}</Button></DialogFooterUI>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
