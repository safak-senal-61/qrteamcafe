import { TemplateProps } from './types';
import { useRouter } from '@/navigation';
import { CategoryNav } from '@/components/menu/CategoryNav';
import { ProductCard } from '@/components/menu/ProductCard';
import { CartSheet } from '@/components/menu/CartSheet';
import { CallWaiterButton } from '@/components/menu/CallWaiterButton';
import { CustomerAuthDialog } from '@/components/menu/CustomerAuthDialog';
import { Badge } from '@/components/ui/badge';
import { Search, Wifi, Instagram, Facebook, Twitter, Info, User } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import { getMediaUrl } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

import { useTranslations } from 'next-intl';

export function ClassicTemplate({
  cafe,
  cafeId,
  categories,
  chefProducts,
  popularProducts,
  filteredProducts,
  activeCategory,
  searchQuery,
  scrolled,
  tableNumber,
  customer,
  activeOrders,
  isCartOpen,
  welcomeOpen,
  onCategorySelect,
  setSearchQuery,
  setAuthDialogOpen,
  setWelcomeOpen,
  setIsCartOpen,
  handleCancelOrder,
  fetchActiveOrders,
  currentTableId,
  copyWifi,
  getSocialUrl,
  isDemoMode
}: TemplateProps) {
  const t = useTranslations('Menu');
  const router = useRouter();

  return (
    <div className="min-h-screen bg-background pb-24 relative font-sans overflow-x-hidden">
      {/* Dialogs */}
      <CustomerAuthDialog variant="default" />


      {/* Header Image */}
      <div className="relative h-64 md:h-80 w-full overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-background z-10" />
        
        {/* Profile/Login Button */}
        {!isDemoMode && (
        <div className="absolute top-4 right-4 z-50 flex gap-2">
          {customer ? (
            <div 
              onClick={() => router.push(`/menu/${cafe.id}/profile`)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md shadow-lg border border-white/50 cursor-pointer active:scale-95 transition-all hover:bg-white text-primary font-medium"
            >
              <User className="h-4 w-4" />
              <span className="text-sm">{customer.name || t('myAccount')}</span>
            </div>
          ) : (
            <div 
              onClick={() => setAuthDialogOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md shadow-lg border border-white/50 cursor-pointer active:scale-95 transition-all hover:bg-white text-primary font-medium"
            >
              <User className="h-4 w-4" />
              <span className="text-sm">{t('login')}</span>
            </div>
          )}
        </div>
        )}

        <motion.div
          initial={{ scale: 1.1 }}
          animate={{ scale: 1 }}
          transition={{ duration: 10, repeat: Infinity, repeatType: "reverse" }}
          className="absolute inset-0 w-full h-full"
        >
          <Image
            src={getMediaUrl(cafe.coverImage) || 'https://images.unsplash.com/photo-1504754524776-8f4f37790ca0?q=80&w=2078&auto=format&fit=crop'}
            alt={cafe.name}
            fill
            className="object-cover"
            priority={true}
            sizes="100vw"
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            {...({ fetchPriority: "high" } as any)}
          />
        </motion.div>
        <div className="absolute bottom-0 left-0 right-0 z-20 p-6 bg-gradient-to-t from-background to-transparent pt-24">
          <div className="container mx-auto px-5 flex items-end space-x-4">
            <motion.div 
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="h-24 w-24 rounded-2xl border-4 border-background overflow-hidden bg-white shadow-2xl relative"
            >
              <Image
                src={getMediaUrl(cafe.logo) || 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?q=80&w=200&h=200&auto=format&fit=crop'}
                alt={cafe.name}
                fill
                className="object-cover"
                priority={true}
                sizes="(max-width: 768px) 96px, 96px"
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                {...({ fetchPriority: "high" } as any)}
              />
            </motion.div>
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="mb-2 flex flex-col items-start gap-2"
            >
              <h1 className="text-3xl md:text-4xl font-extrabold text-foreground mb-1 shadow-sm">{cafe.name}</h1>
              <div className="flex flex-wrap gap-2">
                {tableNumber && (
                  <Badge variant="secondary" className="text-lg px-4 py-1 font-bold bg-white/90 text-primary backdrop-blur-md shadow-lg border-2 border-primary/20">
                    {t('table')} {tableNumber}
                  </Badge>
                )}
                {cafe.wifiSsid && (
                  <div 
                    onClick={copyWifi}
                    className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/90 backdrop-blur-md shadow-lg border border-white/50 cursor-pointer active:scale-95 transition-all hover:bg-white"
                  >
                    <Wifi className="h-4 w-4 text-primary" />
                    <div className="flex flex-col leading-none">
                      <span className="text-[10px] text-muted-foreground font-bold">{t('wifi')}: {cafe.wifiSsid}</span>
                      <span className="text-xs font-bold text-foreground">{t('connect')}</span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Search Area */}
      <div className="container mx-auto p-5 pb-2">
        <div className="relative group">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
          <Input
            placeholder={t('searchPlaceholder')}
            className="pl-10 bg-secondary/50 border-transparent focus:border-primary/50 focus:bg-background rounded-2xl h-12 text-base transition-all shadow-sm"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Sticky Navigation Area */}
      <div className={cn(
        "sticky top-0 z-30 bg-background/80 backdrop-blur-xl border-b transition-all duration-300",
        scrolled ? "shadow-md" : ""
      )}>
        <div className="container mx-auto">
          <CategoryNav
            categories={[
              { id: 'all', name: t('all') },
              ...(chefProducts.length > 0 ? [{ id: 'chef', name: t('chefChoice') }] : []),
              ...(popularProducts.length > 0 ? [{ id: 'popular', name: t('popular') }] : []),
              ...categories
            ]}
            activeCategory={activeCategory}
            onSelectCategory={onCategorySelect}
          />
        </div>
      </div>

      {/* Product List */}
      <div className="container mx-auto px-5 py-8 space-y-12">
        {/* Chef's Recommendations */}
        {chefProducts.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            id="chef"
            className="scroll-mt-48"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <span className="w-1.5 h-8 bg-orange-500 rounded-full inline-block" />
                {t('chefChoice')}
              </h2>
            </div>
            <div className="flex overflow-x-auto pb-6 -mx-5 px-5 gap-4 scrollbar-hide snap-x snap-mandatory">
              {chefProducts.map((product, index) => (
                <div key={product.id} className="w-[280px] flex-shrink-0 snap-center">
                  <ProductCard product={{
                    ...product,
                    category: product.categoryId,
                    image: product.imageUrl
                  }} index={index} showRating={cafe?.showProductRatings} variant="card" isReadOnly={isDemoMode} />
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* Popular Products */}
        {popularProducts.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            id="popular"
            className="scroll-mt-48"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <span className="w-1.5 h-8 bg-yellow-400 rounded-full inline-block" />
                {t('popular')}
              </h2>
            </div>
            <div className="flex overflow-x-auto pb-6 -mx-5 px-5 gap-4 scrollbar-hide snap-x snap-mandatory">
              {popularProducts.map((product, index) => (
                <div key={product.id} className="w-[280px] flex-shrink-0 snap-center">
                  <ProductCard product={{
                    ...product,
                    category: product.categoryId,
                    image: product.imageUrl
                  }} index={index} showRating={cafe?.showProductRatings} variant="card" isReadOnly={isDemoMode} />
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {categories.map((category, catIndex) => {
          const categoryProducts = filteredProducts.filter(
            (p) => p.categoryId === category.id
          );

          if (categoryProducts.length === 0) return null;

          return (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.5, delay: catIndex * 0.1 }}
              key={category.id}
              id={category.id}
              className="scroll-mt-48"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
                  <span className="w-1.5 h-8 bg-primary rounded-full inline-block" />
                  {category.name}
                </h2>
                <Badge variant="outline" className="text-sm px-3 py-1 border-primary/20 text-muted-foreground bg-primary/5">
                  {categoryProducts.length} {t('products')}
                </Badge>
              </div>
              <div className={cn(
                "grid gap-6",
                cafe.menuViewMode === 'list' 
                  ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3" 
                  : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              )}>
                {categoryProducts.map((product, index) => (
                  <ProductCard key={product.id} product={{
                    ...product,
                    category: category.id,
                    image: product.imageUrl
                  }} index={index} showRating={cafe?.showProductRatings} variant={cafe.menuViewMode || 'card'} isReadOnly={isDemoMode} />
                ))}
              </div>
            </motion.div>
          );
        })}
        
        {/* If searching and no results */}
        {filteredProducts.length === 0 && (
          <div className="text-center py-20 animate-in fade-in zoom-in duration-500">
            <div className="bg-secondary/50 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-4">
              <Search className="h-10 w-10 text-muted-foreground" />
            </div>
            <h3 className="text-xl font-bold text-foreground mb-2">{t('noResultsTitle')}</h3>
            <p className="text-muted-foreground">{t('noResultsDesc', { query: searchQuery })}</p>
          </div>
        )}
      </div>

      {!isDemoMode && <CallWaiterButton options={cafe.waiterCallOptions} />}

      {/* Footer with Social Links */}
      <footer className="mt-20 py-10 bg-secondary/30 border-t">
        <div className="container mx-auto px-5 flex flex-col items-center gap-6">
          <div className="flex gap-4">
            {cafe.instagramUrl && (
              <a href={getSocialUrl('instagram', cafe.instagramUrl)} target="_blank" rel="noopener noreferrer" className="p-3 rounded-full bg-white shadow-md hover:scale-110 transition-transform text-pink-600">
                <Instagram className="h-6 w-6" />
              </a>
            )}
            {cafe.facebookUrl && (
              <a href={getSocialUrl('facebook', cafe.facebookUrl)} target="_blank" rel="noopener noreferrer" className="p-3 rounded-full bg-white shadow-md hover:scale-110 transition-transform text-blue-600">
                <Facebook className="h-6 w-6" />
              </a>
            )}
            {cafe.twitterUrl && (
              <a href={getSocialUrl('twitter', cafe.twitterUrl)} target="_blank" rel="noopener noreferrer" className="p-3 rounded-full bg-white shadow-md hover:scale-110 transition-transform text-sky-500">
                <Twitter className="h-6 w-6" />
              </a>
            )}
            {cafe.website && (
              <a href={getSocialUrl('website', cafe.website)} target="_blank" rel="noopener noreferrer" className="p-3 rounded-full bg-white shadow-md hover:scale-110 transition-transform text-gray-700">
                <Info className="h-6 w-6" />
              </a>
            )}
          </div>
          <div className="text-center text-muted-foreground text-sm">
            <p>&copy; {new Date().getFullYear()} {cafe.name}</p>
            <p className="mt-1">{t('poweredBy')}</p>
          </div>
        </div>
      </footer>

      {!isDemoMode && (
        <CartSheet 
          cafeId={cafeId || cafe.id}
          tableId={currentTableId || undefined}
          themeConfig={cafe.themeConfig}
          onOrderSuccess={() => {
            setIsCartOpen(true);
            fetchActiveOrders();
          }}
          activeOrders={activeOrders}
          onCancelOrder={handleCancelOrder}
          isOpen={isCartOpen}
          onOpenChange={setIsCartOpen}
        />
      )}

      {/* Welcome Message Dialog */}
      <Dialog open={welcomeOpen} onOpenChange={setWelcomeOpen}>
        <DialogContent className="sm:max-w-md text-center">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold flex flex-col items-center gap-4 pt-4">
              {cafe.logo && (
                <div className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-primary/20">
                  <Image
                    src={getMediaUrl(cafe.logo)}
                    alt={cafe.name}
                    fill
                    className="object-cover"
                    sizes="64px"
                    priority
                  />
                </div>
              )}
              <span>{t('welcome')}</span>
            </DialogTitle>
            <DialogDescription className="text-lg pt-2 text-foreground/80">
              {cafe.welcomeMessage}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-center pt-4 pb-2">
            <Badge variant="outline" className="text-primary border-primary/50 py-1 px-4 cursor-pointer hover:bg-primary/5" onClick={() => setWelcomeOpen(false)}>
              {t('viewMenu')}
            </Badge>
          </div>
        </DialogContent>
      </Dialog>
      <CustomerAuthDialog variant="default" />
    </div>
  );
}
