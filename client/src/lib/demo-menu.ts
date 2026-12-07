import type { Cafe, Category, Product } from '@/components/menu/templates/types';

/**
 * Demo menü verisi.
 * `demo-cafe` slug'ı API'de bulunamazsa bu sabit veri gösterilir; böylece
 * tanıtım bağlantıları her ortamda (seed çalışmamış olsa bile) çalışır.
 */
export const DEMO_CAFE_ID = 'demo-cafe';

export const demoCafe: Cafe = {
  id: DEMO_CAFE_ID,
  name: 'qrders Demo Cafe',
  description: 'Trabzon sahilinde küçük bir üçüncü nesil kahveci. Menü qrders ile yönetiliyor.',
  welcomeMessage: 'Hoş geldiniz. Masanızdaki karekod üzerinden sipariş verebilir, garson çağırabilirsiniz.',
  brandColor: '#b4603c',
  menuViewMode: 'card',
  showProductRatings: false,
  templateId: 'classic',
  wifiSsid: 'qrders-demo',
  wifiPassword: 'demomenu',
  instagramUrl: 'https://www.instagram.com/qrders_app',
};

export const demoCategories: Category[] = [
  { id: 'cat-kahve', name: 'Kahve' },
  { id: 'cat-kahvalti', name: 'Kahvaltı' },
  { id: 'cat-tatli', name: 'Tatlı' },
  { id: 'cat-soguk', name: 'Soğuk İçecek' },
];

const img = {
  coffee: '/images/hero-table.jpg',
  kitchen: '/images/kitchen-pass.jpg',
  interior: '/images/cafe-interior.jpg',
  table: '/images/qr-table-detail.jpg',
};

export const demoProducts: Product[] = [
  {
    id: 'demo-1',
    name: 'Flat White',
    description: 'Çift shot espresso, ipeksi süt köpüğü.',
    price: 85,
    imageUrl: img.coffee,
    categoryId: 'cat-kahve',
    isAvailable: true,
    stock: 100,
    isChefRecommended: true,
    averageRating: 4.8,
    reviewCount: 42,
  },
  {
    id: 'demo-2',
    name: 'Türk Kahvesi',
    description: 'Bakır cezvede, orta şekerli. Yanında lokum.',
    price: 60,
    imageUrl: img.table,
    categoryId: 'cat-kahve',
    isAvailable: true,
    stock: 100,
    averageRating: 4.7,
    reviewCount: 88,
  },
  {
    id: 'demo-3',
    name: 'Filtre Kahve',
    description: 'Günün çekirdeği, V60 demleme.',
    price: 75,
    imageUrl: img.interior,
    categoryId: 'cat-kahve',
    isAvailable: true,
    stock: 100,
  },
  {
    id: 'demo-4',
    name: 'Menemen',
    description: 'Tereyağında domates, biber ve yumurta. Sıcak ekmekle.',
    price: 145,
    imageUrl: img.kitchen,
    categoryId: 'cat-kahvalti',
    isAvailable: true,
    stock: 40,
    isChefRecommended: true,
    averageRating: 4.6,
    reviewCount: 31,
  },
  {
    id: 'demo-5',
    name: 'Serpme Kahvaltı',
    description: 'İki kişilik. Peynirler, zeytin, bal kaymak, börek.',
    price: 420,
    imageUrl: img.table,
    categoryId: 'cat-kahvalti',
    isAvailable: true,
    stock: 20,
    averageRating: 4.9,
    reviewCount: 57,
  },
  {
    id: 'demo-6',
    name: 'Avokado Tost',
    description: 'Ekşi maya ekmek, avokado, poşe yumurta, pul biber.',
    price: 165,
    imageUrl: img.interior,
    categoryId: 'cat-kahvalti',
    isAvailable: true,
    stock: 30,
  },
  {
    id: 'demo-7',
    name: 'San Sebastian Cheesecake',
    description: 'Dışı karamelize, içi akışkan. Dilim.',
    price: 120,
    imageUrl: img.kitchen,
    categoryId: 'cat-tatli',
    isAvailable: true,
    stock: 18,
    isChefRecommended: true,
    averageRating: 4.9,
    reviewCount: 64,
  },
  {
    id: 'demo-8',
    name: 'Brownie',
    description: 'Cevizli, sıcak servis. Yanında dondurma.',
    price: 95,
    imageUrl: img.coffee,
    categoryId: 'cat-tatli',
    isAvailable: true,
    stock: 25,
  },
  {
    id: 'demo-9',
    name: 'Cold Brew',
    description: '18 saat soğuk demleme, tonik ile.',
    price: 90,
    imageUrl: img.table,
    categoryId: 'cat-soguk',
    isAvailable: true,
    stock: 40,
  },
  {
    id: 'demo-10',
    name: 'Limonata',
    description: 'Taze sıkılmış limon, nane.',
    price: 70,
    imageUrl: img.interior,
    categoryId: 'cat-soguk',
    isAvailable: true,
    stock: 50,
  },
];
