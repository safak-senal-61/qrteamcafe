'use server';

import { z } from 'zod';

const contactSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  subject: z.string().min(5, 'Subject must be at least 5 characters'),
  message: z.string().min(10, 'Message must be at least 10 characters'),
});

export type ContactState = {
  success?: boolean;
  message?: string;
  errors?: {
    name?: string[];
    email?: string[];
    subject?: string[];
    message?: string[];
  };
};

export async function sendContactEmail(prevState: ContactState, formData: FormData): Promise<ContactState> {
  const validatedFields = contactSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    subject: formData.get('subject'),
    message: formData.get('message'),
  });

  if (!validatedFields.success) {
    return {
      success: false,
      errors: validatedFields.error.flatten().fieldErrors,
      message: 'Lütfen form alanlarını kontrol ediniz.',
    };
  }

  const { name, email, subject, message } = validatedFields.data;

  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'https://api.qrders.com.tr';
    const res = await fetch(`${apiUrl.replace(/\/$/, '')}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, subject, message }),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      return {
        success: false,
        message: data?.message || 'Bir hata oluştu. Lütfen daha sonra tekrar deneyiniz.',
      };
    }

    return {
      success: true,
      message: 'Mesajınız başarıyla gönderildi!',
    };
  } catch (error) {
    console.error('Contact form error:', error);
    return {
      success: false,
      message: 'Bir hata oluştu. Lütfen daha sonra tekrar deneyiniz.',
    };
  }
}
