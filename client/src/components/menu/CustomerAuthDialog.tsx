'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { Loader2, UtensilsCrossed, UserCircle2, ChevronLeft, MailCheck } from 'lucide-react';
import { useCustomerStore } from '@/store/customer-store';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from '@/components/ui/input-otp';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const emailSchema = z.object({
  email: z.string().email('Geçerli bir e-posta adresi giriniz'),
});

const codeSchema = z.object({
  code: z.string().length(6, 'Doğrulama kodu 6 haneli olmalıdır'),
});

type AuthView = 'welcome' | 'email' | 'code';

interface CustomerAuthDialogProps {
  variant?: 'default' | 'premium' | 'bistro' | 'modern' | 'classic' | 'minimal';
}

interface ThemeStyle {
  headerTitleColor?: string;
  headerTextColor?: string;
  titleColor: string;
  textColor: string;
  labelColor: string;
  inputBg: string;
  inputBorder: string;
  inputFocus: string;
  primaryBtn: string;
  secondaryBtn: string;
  link: string;
  iconBox: string;
  iconColor: string;
  divider: string;
  successIconBg: string;
  successIconColor: string;
  gradient: string;
  contentBg: string;
  [key: string]: string | undefined;
}

type ApiError = { response?: { data?: { message?: string } } };

const RESEND_SECONDS = 30;

export function CustomerAuthDialog({ variant = 'default' }: CustomerAuthDialogProps) {
  const { isAuthDialogOpen, setAuthDialogOpen, setCustomer, setGuest } = useCustomerStore();
  const [view, setView] = useState<AuthView>('welcome');
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const theme: Record<string, ThemeStyle> = {
    default: {
      gradient: "bg-white",
      contentBg: "bg-white",
      headerTitleColor: "text-primary text-3xl",
      headerTextColor: "text-muted-foreground/80",
      titleColor: "text-foreground",
      textColor: "text-muted-foreground",
      labelColor: "text-foreground/80",
      inputBg: "bg-secondary/30",
      inputBorder: "border-border/40",
      inputFocus: "focus:border-primary focus:ring-primary",
      primaryBtn: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-xl shadow-primary/20 rounded-xl h-12",
      secondaryBtn: "bg-white text-foreground hover:bg-secondary/50 border border-input/50 rounded-xl h-12",
      link: "text-primary font-medium hover:text-primary/80",
      iconBox: "bg-primary/5 border-primary/10",
      iconColor: "text-primary",
      divider: "bg-border/40 text-muted-foreground/60",
      successIconBg: "bg-primary/10",
      successIconColor: "text-primary"
    },
    premium: {
      gradient: "bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900",
      contentBg: "bg-slate-900/95 border-slate-700/50",
      headerTitleColor: "text-white text-3xl",
      headerTextColor: "text-slate-400",
      titleColor: "text-white",
      textColor: "text-slate-400",
      labelColor: "text-slate-300",
      inputBg: "bg-slate-800/50",
      inputBorder: "border-slate-700",
      inputFocus: "focus:border-amber-500/50 focus:ring-amber-500/20",
      primaryBtn: "bg-gradient-to-r from-amber-500 to-amber-600 text-white hover:from-amber-400 hover:to-amber-500 shadow-lg shadow-amber-900/20 rounded-xl h-12",
      secondaryBtn: "bg-transparent text-slate-300 hover:bg-slate-800/50 border border-slate-700 rounded-xl h-12",
      link: "text-amber-500 font-medium hover:text-amber-400",
      iconBox: "bg-amber-500/10 border-amber-500/20",
      iconColor: "text-amber-500",
      divider: "bg-slate-700 text-slate-500",
      successIconBg: "bg-amber-500/10",
      successIconColor: "text-amber-500"
    },
    bistro: {
      gradient: "bg-stone-50",
      contentBg: "bg-[#FDFBF7] border-stone-200",
      headerTitleColor: "text-stone-800 text-3xl font-serif",
      headerTextColor: "text-stone-600",
      titleColor: "text-stone-800",
      textColor: "text-stone-600",
      labelColor: "text-stone-700",
      inputBg: "bg-white",
      inputBorder: "border-stone-200",
      inputFocus: "focus:border-orange-500/50 focus:ring-orange-500/20",
      primaryBtn: "bg-orange-600 text-white hover:bg-orange-700 shadow-md shadow-orange-900/10 rounded-xl h-12 font-medium",
      secondaryBtn: "bg-white text-stone-700 hover:bg-stone-50 border border-stone-200 rounded-xl h-12",
      link: "text-orange-600 font-medium hover:text-orange-700",
      iconBox: "bg-orange-100 border-orange-200",
      iconColor: "text-orange-600",
      divider: "bg-stone-200 text-stone-400",
      successIconBg: "bg-orange-100",
      successIconColor: "text-orange-600"
    },
    modern: {
      gradient: "bg-white",
      contentBg: "bg-white/80 backdrop-blur-xl border-white/20",
      headerTitleColor: "text-gray-900 text-3xl tracking-tight",
      headerTextColor: "text-gray-500",
      titleColor: "text-gray-900",
      textColor: "text-gray-500",
      labelColor: "text-gray-700",
      inputBg: "bg-gray-50/50",
      inputBorder: "border-gray-200",
      inputFocus: "focus:border-blue-500/50 focus:ring-blue-500/20",
      primaryBtn: "bg-gray-900 text-white hover:bg-gray-800 shadow-xl shadow-gray-900/10 rounded-2xl h-12",
      secondaryBtn: "bg-white text-gray-700 hover:bg-gray-50 border border-gray-200 rounded-2xl h-12",
      link: "text-blue-600 font-medium hover:text-blue-700",
      iconBox: "bg-blue-50 border-blue-100",
      iconColor: "text-blue-600",
      divider: "bg-gray-100 text-gray-400",
      successIconBg: "bg-blue-50",
      successIconColor: "text-blue-600"
    },
    classic: {
      gradient: "bg-gray-50",
      contentBg: "bg-white border-gray-200 shadow-2xl",
      headerTitleColor: "text-gray-900 text-3xl font-serif",
      headerTextColor: "text-gray-600",
      titleColor: "text-gray-900",
      textColor: "text-gray-600",
      labelColor: "text-gray-700",
      inputBg: "bg-white",
      inputBorder: "border-gray-300",
      inputFocus: "focus:border-gray-900 focus:ring-gray-900/10",
      primaryBtn: "bg-gray-900 text-white hover:bg-gray-800 rounded-md h-12 uppercase tracking-wide text-sm font-semibold",
      secondaryBtn: "bg-white text-gray-900 hover:bg-gray-50 border border-gray-300 rounded-md h-12 uppercase tracking-wide text-sm font-semibold",
      link: "text-gray-900 font-semibold hover:underline decoration-2 underline-offset-4",
      iconBox: "bg-gray-100 border-gray-200",
      iconColor: "text-gray-900",
      divider: "bg-gray-200 text-gray-400",
      successIconBg: "bg-gray-100",
      successIconColor: "text-gray-900"
    },
    minimal: {
      gradient: "bg-white",
      contentBg: "bg-white border-0 shadow-none",
      headerTitleColor: "text-black text-4xl font-light tracking-tight",
      headerTextColor: "text-gray-400",
      titleColor: "text-black",
      textColor: "text-gray-500",
      labelColor: "text-black font-medium",
      inputBg: "bg-gray-50",
      inputBorder: "border-transparent",
      inputFocus: "focus:bg-white focus:border-black focus:ring-0",
      primaryBtn: "bg-black text-white hover:bg-gray-900 rounded-full h-12 font-medium",
      secondaryBtn: "bg-white text-black hover:bg-gray-50 border border-gray-200 rounded-full h-12 font-medium",
      link: "text-black font-medium border-b border-black hover:border-gray-500 pb-0.5",
      iconBox: "bg-gray-50",
      iconColor: "text-black",
      divider: "bg-gray-100 text-gray-300",
      successIconBg: "bg-gray-50",
      successIconColor: "text-black"
    }
  };

  const styles = theme[variant] || theme.default;
  const headerTitleColor = styles.headerTitleColor || styles.titleColor;
  const headerTextColor = styles.headerTextColor || styles.textColor;
  const inputClass = cn('h-11', styles.inputBg, styles.inputBorder, styles.inputFocus);

  const emailForm = useForm<z.infer<typeof emailSchema>>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  });

  const codeForm = useForm<z.infer<typeof codeSchema>>({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (!isAuthDialogOpen) {
      setView('welcome');
      codeForm.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthDialogOpen]);

  async function requestCode(address: string) {
    setLoading(true);
    try {
      await api.post('/auth/customer/send-code', { email: address });
      setEmail(address);
      setCooldown(RESEND_SECONDS);
      codeForm.reset();
      setView('code');
      toast.success('Giriş kodu e-posta adresinize gönderildi');
    } catch (error: unknown) {
      const err = error as ApiError;
      toast.error(err.response?.data?.message || 'Kod gönderilemedi');
    } finally {
      setLoading(false);
    }
  }

  async function onEmail(values: z.infer<typeof emailSchema>) {
    await requestCode(values.email.trim());
  }

  async function onVerify(values: z.infer<typeof codeSchema>) {
    setLoading(true);
    try {
      const res = await api.post('/auth/customer/verify-code', { email, code: values.code });
      setCustomer(res.data.customer, res.data.token);
      setAuthDialogOpen(false);
      toast.success('Giriş başarılı');
    } catch (error: unknown) {
      const err = error as ApiError;
      toast.error(err.response?.data?.message || 'Doğrulama başarısız');
    } finally {
      setLoading(false);
    }
  }

  const handleGuestContinue = () => {
    setGuest(true);
    setAuthDialogOpen(false);
  };

  const slotClass = cn('h-10 w-10', styles.inputBorder);

  return (
    <Dialog open={isAuthDialogOpen} onOpenChange={setAuthDialogOpen}>
      <DialogContent
        aria-describedby={undefined}
        className={cn(
          'w-[calc(100%-2rem)] max-w-[380px] p-0 overflow-hidden border-0 shadow-2xl gap-0 duration-200',
          styles.contentBg,
        )}
      >
        <DialogTitle className="sr-only">Müşteri Girişi</DialogTitle>
        <div className="relative">
          <div className={cn('absolute top-0 inset-x-0 h-24 opacity-50 pointer-events-none', styles.gradient)} />

          <div className="relative px-5 pt-6 pb-5">
            {view === 'welcome' && (
              <div className="space-y-5">
                <div className="text-center space-y-1.5">
                  <div className={cn('mx-auto w-12 h-12 rounded-xl flex items-center justify-center mb-3 border', styles.iconBox)}>
                    <UtensilsCrossed className={cn('w-6 h-6', styles.iconColor)} />
                  </div>
                  <h2 className={cn('font-bold tracking-tight !text-2xl', headerTitleColor)}>Hoş Geldiniz</h2>
                  <p className={cn('text-sm', headerTextColor)}>
                    Sipariş vermek için e-posta ile giriş yapın veya misafir olarak devam edin.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <Button
                    onClick={() => setView('email')}
                    className={cn('w-full h-11 text-sm font-semibold active:scale-[0.98]', styles.primaryBtn)}
                  >
                    <UserCircle2 className="mr-2 h-4 w-4" />
                    E-posta ile Giriş
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleGuestContinue}
                    className={cn('w-full h-11 text-sm font-medium', styles.secondaryBtn)}
                  >
                    Misafir Olarak Devam Et
                  </Button>
                </div>
              </div>
            )}

            {view === 'email' && (
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <h3 className={cn('text-xl font-semibold', styles.titleColor)}>Giriş / Kayıt</h3>
                  <p className={cn('text-sm', styles.textColor)}>
                    E-posta adresinize 6 haneli bir kod göndereceğiz. Hesabınız yoksa otomatik oluşturulur.
                  </p>
                </div>

                <Form {...emailForm}>
                  <form onSubmit={emailForm.handleSubmit(onEmail)} className="space-y-3">
                    <FormField
                      control={emailForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              type="email"
                              inputMode="email"
                              autoComplete="email"
                              autoFocus
                              placeholder="ornek@email.com"
                              {...field}
                              className={inputClass}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <Button type="submit" className={cn('w-full h-11 text-sm font-semibold', styles.primaryBtn)} disabled={loading}>
                      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Kod Gönder'}
                    </Button>
                  </form>
                </Form>
              </div>
            )}

            {view === 'code' && (
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <div className={cn('mx-auto w-12 h-12 rounded-full flex items-center justify-center mb-2', styles.successIconBg)}>
                    <MailCheck className={cn('w-6 h-6', styles.successIconColor)} />
                  </div>
                  <h3 className={cn('text-xl font-semibold', styles.titleColor)}>Kodu Girin</h3>
                  <p className={cn('text-sm break-all', styles.textColor)}>
                    <span className="font-medium">{email}</span> adresine gönderilen 6 haneli kodu giriniz.
                  </p>
                </div>

                <Form {...codeForm}>
                  <form onSubmit={codeForm.handleSubmit(onVerify)} className="space-y-3">
                    <FormField
                      control={codeForm.control}
                      name="code"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <div className="flex justify-center">
                              <InputOTP
                                maxLength={6}
                                value={field.value}
                                onChange={(v) => {
                                  field.onChange(v);
                                  if (v.length === 6) codeForm.handleSubmit(onVerify)();
                                }}
                                autoFocus
                                containerClassName={cn('justify-center', styles.inputFocus)}
                              >
                                <InputOTPGroup className={styles.inputBg}>
                                  <InputOTPSlot index={0} className={slotClass} />
                                  <InputOTPSlot index={1} className={slotClass} />
                                  <InputOTPSlot index={2} className={slotClass} />
                                </InputOTPGroup>
                                <InputOTPSeparator />
                                <InputOTPGroup className={styles.inputBg}>
                                  <InputOTPSlot index={3} className={slotClass} />
                                  <InputOTPSlot index={4} className={slotClass} />
                                  <InputOTPSlot index={5} className={slotClass} />
                                </InputOTPGroup>
                              </InputOTP>
                            </div>
                          </FormControl>
                          <FormMessage className="text-center" />
                        </FormItem>
                      )}
                    />
                    <Button type="submit" className={cn('w-full h-11 text-sm font-semibold', styles.primaryBtn)} disabled={loading}>
                      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Giriş Yap'}
                    </Button>
                  </form>
                </Form>

                <div className="text-center">
                  <Button
                    type="button"
                    variant="link"
                    disabled={cooldown > 0 || loading}
                    onClick={() => requestCode(email)}
                    className={cn('h-auto p-0 text-sm', styles.link)}
                  >
                    {cooldown > 0 ? `Kodu tekrar gönder (${cooldown})` : 'Kodu tekrar gönder'}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {view !== 'welcome' && (
            <div className={cn('px-4 py-2 border-t bg-muted/5', styles.divider)}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setView(view === 'code' ? 'email' : 'welcome')}
                className={cn('w-full text-muted-foreground hover:text-foreground', styles.textColor)}
              >
                <ChevronLeft className="mr-1 h-4 w-4" />
                Geri
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
