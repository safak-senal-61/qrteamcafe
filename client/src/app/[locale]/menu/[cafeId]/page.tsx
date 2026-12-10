/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from 'next/link';
import { API_URL } from '@/lib/api';
import { DEMO_CAFE_ID, demoCafe, demoCategories, demoProducts } from '@/lib/demo-menu';
import MenuClient from './MenuClient';

/**
 * Menü için gereken kafe, kategori ve ürün verisi tek istekte alınır.
 * (Önceden 3 ayrı API çağrısı yapılıyordu.)
 */
async function getMenuBootstrap(key: string) {
  try {
    const res = await fetch(`${API_URL}/menu/bootstrap?cafe=${encodeURIComponent(key)}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      cafe: any;
      categories: any[];
      products: any[];
    };
  } catch (error) {
    console.error('Error fetching menu bootstrap:', error);
    return null;
  }
}

interface PageProps {
  params: Promise<{ cafeId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function Page({ params, searchParams }: PageProps) {
  const { cafeId } = await params;
  const resolvedSearchParams = await searchParams;
  const table = resolvedSearchParams.table;
  const demo = resolvedSearchParams.demo;

  // Kafe slug veya id ile açılabilir; tek istek üç veriyi de döner.
  const bootstrap = await getMenuBootstrap(cafeId);
  const cafeData = bootstrap?.cafe ?? null;
  const resolvedCafeId = cafeData?.id ?? cafeId;
  const categoriesData = bootstrap?.categories ?? [];
  // Stokta olmayan ürünler istemciye hiç gönderilmez.
  const productsData = (bootstrap?.products ?? []).filter((p: any) => p.isAvailable);

  const tableNumber = typeof table === 'string' ? table : null;
  const isDemo = demo === 'true';

  if (!cafeData && (cafeId === DEMO_CAFE_ID || demo === 'true')) {
    return (
      <MenuClient
        cafeId={DEMO_CAFE_ID}
        tableNumber={tableNumber}
        initialCafe={demoCafe}
        initialCategories={demoCategories}
        initialProducts={demoProducts}
        isDemo
      />
    );
  }

  if (!cafeData) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f1e9] px-6 text-center">
        <div>
          <p className="mb-3 text-[9.5px] font-extrabold uppercase tracking-[2px] text-[#5f675c]">Menü</p>
          <h1 className="mb-4 font-serif text-3xl font-extrabold tracking-tight text-[#1c231e]">
            Bu menü bulunamadı
          </h1>
          <p className="mx-auto mb-6 max-w-sm text-sm leading-relaxed text-[#6f776c]">
            Bağlantı hatalı olabilir veya işletme menüsünü yayından kaldırmış olabilir.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 bg-[#1c231e] px-6 py-3 text-[12.5px] font-semibold text-[#f4f1e9]"
          >
            qrders ana sayfa
          </Link>
        </div>
      </main>
    );
  }

  return (
    <MenuClient 
      cafeId={resolvedCafeId} 
      tableNumber={tableNumber}
      initialCafe={cafeData}
      initialCategories={categoriesData}
      initialProducts={productsData}
      isDemo={isDemo}
    />
  );
}