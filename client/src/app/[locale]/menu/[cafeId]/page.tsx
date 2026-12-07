import { API_URL } from '@/lib/api';
import { DEMO_CAFE_ID, demoCafe, demoCategories, demoProducts } from '@/lib/demo-menu';
import MenuClient from './MenuClient';

async function getCafe(id: string) {
  try {
    const res = await fetch(`${API_URL}/cafes/${id}`, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    return res.json();
  } catch (error) {
    console.error('Error fetching cafe:', error);
    return null;
  }
}

async function getCategories(cafeId: string) {
  try {
    const res = await fetch(`${API_URL}/categories?cafeId=${cafeId}`, { next: { revalidate: 60 } });
    if (!res.ok) return [];
    return res.json();
  } catch (error) {
    console.error('Error fetching categories:', error);
    return [];
  }
}

async function getProducts(cafeId: string) {
  try {
    const res = await fetch(`${API_URL}/products?cafeId=${cafeId}`, { next: { revalidate: 60 } });
    if (!res.ok) return [];
    const data = await res.json();
    // Filter available products on server side as well
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return data.filter((p: any) => p.isAvailable);
  } catch (error) {
    console.error('Error fetching products:', error);
    return [];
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

  const cafeData = await getCafe(cafeId);
  // Kafe slug ile de açılabilir (örn. "demo-cafe"); kategori ve ürünler gerçek id ile çekilmeli.
  const resolvedCafeId = cafeData?.id ?? cafeId;

  const [categoriesData, productsData] = await Promise.all([
    getCategories(resolvedCafeId),
    getProducts(resolvedCafeId),
  ]);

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
          <a
            href="/"
            className="inline-flex items-center gap-2 bg-[#1c231e] px-6 py-3 text-[12.5px] font-semibold text-[#f4f1e9]"
          >
            qrders ana sayfa
          </a>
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