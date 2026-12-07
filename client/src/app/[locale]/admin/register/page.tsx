'use client';

import { useState, useRef } from 'react';
import { Link } from '@/navigation';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { toast } from 'sonner';
import { API_URL, getMediaUrl } from '@/lib/api';
import Cropper, { Area } from 'react-easy-crop';
import getCroppedImg from '@/lib/imageUtils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowRight, ArrowLeft, CheckCircle2, Loader2, Mail, Upload } from 'lucide-react';

interface CroppedAreaPixels {
  x: number;
  y: number;
  width: number;
  height: number;
}

export default function RegisterPage() {
  const t = useTranslations('Auth');
  const [formData, setFormData] = useState({
    cafeName: '',
    fullName: '',
    phone: '',
    email: '',
    password: '',
  });
  const [verificationCode, setVerificationCode] = useState('');
  const [step, setStep] = useState<'form' | 'verify'>('form');
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // Cropper State
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<CroppedAreaPixels | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.id]: e.target.value });
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (!file.type.startsWith('image/')) {
        toast.error(t('register.invalidImage'));
        return;
      }
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setSelectedImage(reader.result as string);
        setIsCropperOpen(true);
      });
      reader.readAsDataURL(file);
    }
  };

  const onCropComplete = (_croppedArea: Area, croppedAreaPixels: CroppedAreaPixels) => {
    setCroppedAreaPixels(croppedAreaPixels);
  };

  const onCropSave = async () => {
    if (!selectedImage || !croppedAreaPixels) return;

    try {
      const mimeType = 'image/png';
      const croppedBlob = await getCroppedImg(
        selectedImage,
        croppedAreaPixels,
        0,
        { horizontal: false, vertical: false },
        mimeType
      );
      if (!croppedBlob) {
        toast.error(t('register.cropError'));
        return;
      }

      const file = new File([croppedBlob], 'logo.png', { type: mimeType });
      setLogoPreview(URL.createObjectURL(croppedBlob));
      setSelectedFile(file);

      setIsCropperOpen(false);
      setZoom(1);
      setCrop({ x: 0, y: 0 });
    } catch (e) {
      console.error(e);
      toast.error(t('register.cropFailed'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (step === 'form') {
        const passwordRegex = /((?=.*\d)|(?=.*\W+))(?![.\n])(?=.*[A-Z])(?=.*[a-z]).*$/;
        if (formData.password.length < 8) {
          toast.error('Şifre en az 8 karakter olmalıdır.');
          setIsLoading(false);
          return;
        }
        if (!passwordRegex.test(formData.password)) {
          toast.error('Şifre en az 1 büyük harf, 1 küçük harf ve 1 rakam veya özel karakter içermelidir.');
          setIsLoading(false);
          return;
        }

        const response = await fetch(`${API_URL}/auth/send-verification-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: formData.email, cafeName: formData.cafeName }),
        });

        if (response.ok) {
          setStep('verify');
          toast.success(t('register.codeSent'));
        } else {
          const error = await response.json();
          toast.error(error.message || t('register.failMessage'));
        }
      } else {
        const formDataUpload = new FormData();
        formDataUpload.append('cafeName', formData.cafeName);
        formDataUpload.append('fullName', formData.fullName);
        formDataUpload.append('phone', formData.phone);
        formDataUpload.append('email', formData.email);
        formDataUpload.append('password', formData.password);
        formDataUpload.append('verificationCode', verificationCode);

        if (selectedFile) {
          formDataUpload.append('file', selectedFile);
        }

        const response = await fetch(`${API_URL}/auth/register`, {
          method: 'POST',
          body: formDataUpload,
        });

        if (response.ok) {
          setIsSuccess(true);
          toast.success(t('register.successTitle'));
        } else {
          const error = await response.json();
          let errorMessage = t('register.failMessage');
          if (error.message === 'Bu e-posta adresi zaten kullanımda.') {
            errorMessage = t('register.emailInUse');
          } else if (Array.isArray(error.message)) {
            errorMessage = error.message.join(', ');
          } else {
            errorMessage = error.message || t('register.failMessage');
          }
          toast.error(errorMessage);
        }
      }
    } catch (error) {
      console.error('Registration error:', error);
      toast.error(t('register.errorGeneric'));
    } finally {
      setIsLoading(false);
    }
  };

  const fieldWrap = 'qrd-field__wrap';

  if (isSuccess) {
    return (
      <div className="qrd-auth">
        <header className="qrd-auth__top">
          <Link href="/" className="qrd-auth__brand" aria-label="qrders">
            <Image src="/logo/logo.svg" alt="" width={34} height={34} unoptimized />
            <span>
              qrders<i>.</i>
            </span>
          </Link>
        </header>
        <main className="qrd-auth__main">
          <div className="qrd-auth__card">
            <CheckCircle2 className="qrd-auth__done-icon" />
            <p className="qrd-auth__kicker">Kayıt tamamlandı</p>
            <h1 className="qrd-auth__title">{t('register.successHeading')}</h1>
            <p className="qrd-auth__desc">{t('register.successDesc')}</p>
            <Link href="/admin/login" className="qrd-auth__submit">
              {t('register.backToLogin')}
              <ArrowRight size={15} />
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="qrd-auth qrd-auth--wide">
      <header className="qrd-auth__top">
        <Link href="/" className="qrd-auth__brand" aria-label="qrders">
          <Image src="/logo/logo.svg" alt="" width={34} height={34} unoptimized />
          <span>
            qrders<i>.</i>
          </span>
        </Link>
        <Link href="/admin/login" className="qrd-auth__leave">
          Giriş
        </Link>
      </header>

      <main className="qrd-auth__main">
        <div className="qrd-auth__card">
          {step === 'verify' ? (
            <button type="button" className="qrd-auth__back" onClick={() => setStep('form')}>
              <ArrowLeft size={14} /> Bilgiler
            </button>
          ) : null}

          <p className="qrd-auth__kicker">
            {step === 'verify' ? 'E-posta doğrulama' : 'Yeni işletme'}
          </p>
          <h1 className="qrd-auth__title">{t('register.title')}</h1>
          <p className="qrd-auth__desc">
            {step === 'verify'
              ? t('register.verifyEmailDesc', { email: formData.email })
              : t('register.desc')}
          </p>

          <form onSubmit={handleSubmit} className="qrd-auth__form">
            {step === 'form' ? (
              <>
                <label className="qrd-field">
                  <span>{t('register.cafeName')}</span>
                  <div className={fieldWrap}>
                    <input
                      id="cafeName"
                      value={formData.cafeName}
                      onChange={handleChange}
                      placeholder={t('register.cafeNamePlaceholder')}
                      autoComplete="organization"
                      required
                    />
                  </div>
                </label>

                <div className="qrd-field">
                  <span>{t('register.cafeLogo')}</span>
                  <div className="qrd-auth__upload">
                    <button
                      type="button"
                      className="qrd-auth__upload-box"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label={t('register.selectLogo')}
                    >
                      {logoPreview ? (
                        <Image
                          src={logoPreview.startsWith('blob:') ? logoPreview : getMediaUrl(logoPreview)}
                          alt="Logo"
                          fill
                          unoptimized
                          style={{ objectFit: 'cover' }}
                        />
                      ) : (
                        <Upload size={18} />
                      )}
                    </button>
                    <div>
                      <button type="button" className="qrd-auth__link" onClick={() => fileInputRef.current?.click()}>
                        {t('register.selectLogo')}
                      </button>
                      <p className="qrd-auth__hint">{t('register.logoHint')}</p>
                    </div>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={onFileChange} />
                  </div>
                </div>

                <div className="qrd-auth__grid">
                  <label className="qrd-field">
                    <span>{t('register.fullName')}</span>
                    <div className={fieldWrap}>
                      <input
                        id="fullName"
                        value={formData.fullName}
                        onChange={handleChange}
                        placeholder={t('register.fullNamePlaceholder')}
                        autoComplete="name"
                        required
                      />
                    </div>
                  </label>
                  <label className="qrd-field">
                    <span>{t('register.phone')}</span>
                    <div className={fieldWrap}>
                      <input
                        id="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        placeholder={t('register.phonePlaceholder')}
                        type="tel"
                        autoComplete="tel"
                        required
                      />
                    </div>
                  </label>
                </div>

                <label className="qrd-field">
                  <span>{t('common.email')}</span>
                  <div className={fieldWrap}>
                    <input
                      id="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder={t('register.emailPlaceholder')}
                      type="email"
                      autoComplete="email"
                      required
                    />
                  </div>
                </label>

                <label className="qrd-field">
                  <span>{t('register.setPassword')}</span>
                  <div className={fieldWrap}>
                    <input
                      id="password"
                      value={formData.password}
                      onChange={handleChange}
                      type="password"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                  <p className="qrd-auth__hint">En az 8 karakter, bir büyük harf ve bir rakam.</p>
                </label>
              </>
            ) : (
              <label className="qrd-field">
                <span>{t('register.verificationCode')}</span>
                <div className={fieldWrap}>
                  <Mail aria-hidden="true" />
                  <input
                    id="code"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    placeholder="123456"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    required
                  />
                </div>
              </label>
            )}

            <button type="submit" className="qrd-auth__submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  {t('register.sending')}
                </>
              ) : (
                <>
                  {step === 'form' ? t('register.continue') : t('register.complete')}
                  <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>

          {step === 'form' && (
            <p className="qrd-auth__switch">
              {t('register.hasAccount')}{' '}
              <Link href="/admin/login">{t('register.loginLink')}</Link>
            </p>
          )}
        </div>
      </main>

      <footer className="qrd-auth__foot">
        <span>Güvenli kayıt</span>
        <span>© {new Date().getFullYear()} qrders</span>
      </footer>

      <Dialog open={isCropperOpen} onOpenChange={setIsCropperOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('register.editLogo')}</DialogTitle>
            <DialogDescription>{t('register.cropDesc')}</DialogDescription>
          </DialogHeader>
          <div className="relative h-80 w-full overflow-hidden rounded-md bg-black/5">
            {selectedImage && (
              <Cropper
                image={selectedImage}
                crop={crop}
                zoom={zoom}
                aspect={1}
                onCropChange={setCrop}
                onCropComplete={onCropComplete}
                onZoomChange={setZoom}
              />
            )}
          </div>
          <div className="space-y-2 py-4">
            <div className="flex justify-between text-xs">
              <span>{t('register.zoom')}</span>
              <span>{Math.round(zoom * 100)}%</span>
            </div>
            <input
              type="range"
              value={zoom}
              min={1}
              max={3}
              step={0.1}
              aria-label={t('register.zoom')}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-secondary accent-primary"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCropperOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={onCropSave}>{t('common.cropAndSave')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
