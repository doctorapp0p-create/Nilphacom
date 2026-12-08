import React, { useState, useEffect, useMemo } from 'react';
import { 
  collection, 
  getDocs, 
  addDoc, 
  query, 
  orderBy,
  doc,
  deleteDoc
} from 'firebase/firestore';
import {
  resolveEmployeeProfile,
  STAFF_ORDER_COMMISSION_PERCENT
} from '../services/staffCommissionService';
import { 
  ShoppingBag, 
  Store, 
  Plus, 
  Minus, 
  Trash2, 
  MapPin, 
  Phone, 
  CheckCircle2, 
  Check,
  Search, 
  CreditCard, 
  ChevronRight, 
  PlusCircle,
  ThumbsUp,
  ThumbsDown,
  Star,
  MessageSquare,
  ExternalLink,
  Navigation,
  Tag,
  Coins,
  Palette,
  Copy,
  Pill,
  ArrowLeft,
  Clock
} from 'lucide-react';
import { Coupon, Order, PharmacyProductItem, PharmacyStore } from '../../types';
import { fetchCoupons, validateCoupon } from '../services/couponService';
import { buildOrderWhatsAppMessage, buildWhatsAppHref } from '../utils/orderWhatsApp';
import { generateShopCouponCode, getShopDirectionsUrl, getShopMapUrl, getShopTheme, SHOP_THEMES } from '../utils/pharmacyMaps';
import { PharmacyOwnerPanel } from './PharmacyOwnerPanel';
import { DISTRICTS } from '../../constants';
import { ALL_DISTRICTS_DATA } from '../data/addressData';
import { 
  ALL_MEDICINES_DATA, 
  TOP_PHARMA_COMPANIES, 
  MEDICINE_TYPES, 
  DetailedMedicine 
} from '../data/medicineData';

// Local helper to generate a virtual email for users without one
function toVirtualEmail(phone: string) {
  const cleanPhone = phone.replace(/\D/g, '');
  return `${cleanPhone || 'user'}@phone.virtual`;
}

// Maps for English keys/IDs to Bengali names for address proximity sorting
const DISTRICT_MAP: Record<string, string> = {
  'Nilphamari': 'নীলফামারী',
  'Dhaka': 'ঢাকা',
  'Chattogram': 'চট্টগ্রাম',
  'Sylhet': 'সিলেট',
  'Rajshahi': 'রাজশাহী',
  'Khulna': 'খুলনা',
  'Barishal': 'বরিশাল',
  'Rangpur': 'রংপুর',
  'Mymensingh': 'ময়মনসিংহ'
};

const UPAZILA_MAP: Record<string, string> = {
  'sadar': 'নীলফামারী সদর উপজেলা',
  'saidpur': 'সৈয়দপুর উপজেলা',
  'dimla': 'ডিমলা উপজেলা',
  'domar': 'ডোমার উপজেলা',
  'jaldhaka': 'জলঢাকা উপজেলা',
  'kishoreganj': 'কিশোরগঞ্জ উপজেলা'
};

interface BuyMedicineSectionProps {
  user: any;
  profile: any;
  db: any;
  onOpenAuth: () => void;
  initialCategory?: 'all' | 'medicine' | 'equipment';
  initialSubTab?: 'browse' | 'shops' | 'my_shop' | 'register';
  onOpenWhatsAppOrder?: (type: 'medicine' | 'accessories', itemName?: string) => void;
}

export type ProductItem = DetailedMedicine;

interface CartItem {
  product: ProductItem;
  quantity: number;
}

export function BuyMedicineSection({ user, profile, db, onOpenAuth, initialCategory = 'all', initialSubTab = 'browse', onOpenWhatsAppOrder }: BuyMedicineSectionProps) {
  // Navigation tabs within Section
  const [subTab, setSubTab] = useState<'browse' | 'shops' | 'my_shop' | 'register'>(initialSubTab);
  
  // Filtering states
  const [productFilter, setProductFilter] = useState<'all' | 'medicine' | 'equipment'>(initialCategory);
  const [selectedCompany, setSelectedCompany] = useState<string>('all'); // Show all medicines & shop products by default
  const [selectedType, setSelectedType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('ALL');

  // Storefront view state (visiting a specific registered shop)
  const [activeStorefrontShopId, setActiveStorefrontShopId] = useState<string | null>(null);
  const [storefrontSearch, setStorefrontSearch] = useState('');

  // Update productFilter when initialCategory changes from parent
  useEffect(() => {
    if (initialCategory) {
      setProductFilter(initialCategory);
    }
  }, [initialCategory]);

  // Sync subTab when parent switches between ঔষধ পণ্য & ঔষধের দোকান
  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      if (initialSubTab === 'shops') {
        setActiveStorefrontShopId(null);
      }
      setIsCheckingOut(false);
      setOrderConfirmed(null);
    }
  }, [initialSubTab]);

  // Cart & Orders
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [orderConfirmed, setOrderConfirmed] = useState<string | null>(null);
  const [confirmedOrderRecord, setConfirmedOrderRecord] = useState<{ order: Order; shop: PharmacyStore | null } | null>(null);

  // Registered Shops
  const [shops, setShops] = useState<PharmacyStore[]>([]);
  const [loadingShops, setLoadingShops] = useState(false);

  // Coupons list (admin + shop coupons)
  const [couponsList, setCouponsList] = useState<Coupon[]>([]);
  const [checkoutCouponInput, setCheckoutCouponInput] = useState('');
  const [appliedCouponInfo, setAppliedCouponInfo] = useState<{
    code: string;
    discountPercent: number;
    title: string;
    shop?: PharmacyStore;
  } | null>(null);
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  // Shop registration state
  const [registering, setRegistering] = useState(false);
  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopWhatsapp, setShopWhatsapp] = useState('');
  const [shopBkash, setShopBkash] = useState('');
  const [shopNagad, setShopNagad] = useState('');
  const [shopCodEnabled, setShopCodEnabled] = useState(true);
  const [shopDeliveryFee, setShopDeliveryFee] = useState('30');
  const [shopTagline, setShopTagline] = useState('');
  const [shopThemeColor, setShopThemeColor] = useState<NonNullable<PharmacyStore['theme_color']>>('blue');
  const [shopCouponCode, setShopCouponCode] = useState('');
  const [shopDistrict, setShopDistrict] = useState('Nilphamari');
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const [shopMapUrl, setShopMapUrl] = useState('');
  const [shopLatitude, setShopLatitude] = useState('');
  const [shopLongitude, setShopLongitude] = useState('');
  const [detectingRegGps, setDetectingRegGps] = useState(false);

  // Custom structured address states for Shop Registration
  const [shopUpazila, setShopUpazila] = useState('');
  const [shopUnion, setShopUnion] = useState('');
  const [shopVillage, setShopVillage] = useState('');

  // Checkout info state
  const [buyerName, setBuyerName] = useState(profile?.full_name || '');
  const [buyerPhone, setBuyerPhone] = useState(profile?.phone || '');
  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'cod' | 'shop_mobile'>('cod');
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [senderNumber, setSenderNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [staffReferralCode, setStaffReferralCode] = useState<string>(() => (profile?.referred_by_code || localStorage.getItem('prefilled_referral_code') || '').trim().toUpperCase());
  const [deliverySpeed, setDeliverySpeed] = useState<'standard_12_24h' | 'express_2h'>('standard_12_24h');
  const [placingOrder, setPlacingOrder] = useState(false);

  // Custom structured address states for Delivery Checkout
  const [deliveryDistrict, setDeliveryDistrict] = useState('Nilphamari');
  const [deliveryUpazila, setDeliveryUpazila] = useState('');
  const [deliveryUnion, setDeliveryUnion] = useState('');
  const [deliveryVillage, setDeliveryVillage] = useState('');

  // Review System states
  const [reviews, setReviews] = useState<any[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [expandedShopReviewsId, setExpandedShopReviewsId] = useState<string | null>(null);
  
  // Submit Review Form states
  const [submittingReview, setSubmittingReview] = useState(false);
  const [newReviewIsGood, setNewReviewIsGood] = useState<boolean>(true); // true = Good, false = Bad
  const [newReviewRating, setNewReviewRating] = useState<number>(5);
  const [newReviewComment, setNewReviewComment] = useState<string>('');

  // Sync profile address when loaded
  useEffect(() => {
    if (profile) {
      if (profile.district) {
        const mapBnToId: Record<string, string> = {
          'নীলফামারী': 'Nilphamari',
          'পঞ্চগড়': 'Panchagarh',
          'ঢাকা': 'Dhaka',
          'চট্টগ্রাম': 'Chattogram',
          'সিলেট': 'Sylhet',
          'রাজশাহী': 'Rajshahi',
          'খুলনা': 'Khulna',
          'বরিশাল': 'Barishal',
          'রংপুর': 'Rangpur',
          'ময়মনসিংহ': 'Mymensingh',
          'ময়মনসিংহ': 'Mymensingh'
        };
        const districtId = mapBnToId[profile.district] || profile.district;
        setDeliveryDistrict(districtId);
      }
      if (profile.upazila) {
        const mapBnToId: Record<string, string> = {
          'নীলফামারী সদর উপজেলা': 'sadar',
          'সৈয়দপুর উপজেলা': 'saidpur',
          'ডিমলা উপজেলা': 'dimla',
          'ডোমার উপজেলা': 'domar',
          'জলঢাকা উপজেলা': 'jaldhaka',
          'কিশোরগঞ্জ উপজেলা': 'kishoreganj'
        };
        const upazilaId = mapBnToId[profile.upazila] || profile.upazila;
        setDeliveryUpazila(upazilaId);
      }
      if (profile.union) {
        setDeliveryUnion(profile.union);
      }
      if (profile.village) {
        setDeliveryVillage(profile.village);
      }
      if (profile.referred_by_code && !staffReferralCode) {
        setStaffReferralCode(profile.referred_by_code.trim().toUpperCase());
      }
    }
  }, [profile]);

  // Fetch registered shops & coupons on load
  const fetchShops = async () => {
    setLoadingShops(true);
    try {
      const q = query(collection(db, 'pharmacy_stores'), orderBy('created_at', 'desc'));
      const snap = await getDocs(q);
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as PharmacyStore));
      setShops(list);
      if (list.length > 0 && !selectedShopId) {
        setSelectedShopId(list[0].id);
      }
    } catch (e) {
      console.error("Error fetching pharmacy stores:", e);
    } finally {
      setLoadingShops(false);
    }
  };

  const fetchReviews = async () => {
    setLoadingReviews(true);
    try {
      const q = query(collection(db, 'shop_reviews'), orderBy('created_at', 'desc'));
      const snap = await getDocs(q);
      const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setReviews(list);
    } catch (e) {
      console.error("Error fetching reviews:", e);
    } finally {
      setLoadingReviews(false);
    }
  };

  const handleSubmitReview = async (shopId: string) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!newReviewComment.trim()) {
      alert("দয়া করে আপনার মতামত লিখুন!");
      return;
    }
    setSubmittingReview(true);
    try {
      const reviewData = {
        shop_id: shopId,
        user_id: user.uid,
        user_name: profile?.full_name || 'Anonymous User',
        is_good: newReviewIsGood,
        rating: Number(newReviewRating),
        comment: newReviewComment.trim(),
        created_at: new Date().toISOString()
      };
      
      const docRef = await addDoc(collection(db, 'shop_reviews'), reviewData);
      
      // Update local state
      setReviews(prev => [{ id: docRef.id, ...reviewData }, ...prev]);
      
      // Clear form
      setNewReviewComment('');
      setNewReviewRating(5);
      setNewReviewIsGood(true);
      alert("রিভিউটি সফলভাবে সাবমিট হয়েছে!");
    } catch (e) {
      console.error("Error submitting review:", e);
      alert("রিভিউ সাবমিট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!window.confirm("আপনি কি নিশ্চিতভাবে এই রিভিউটি ডিলিট করতে চান?")) return;
    try {
      await deleteDoc(doc(db, 'shop_reviews', reviewId));
      setReviews(prev => prev.filter(r => r.id !== reviewId));
      alert("রিভিউটি সফলভাবে ডিলিট করা হয়েছে।");
    } catch (e) {
      console.error("Error deleting review:", e);
      alert("রিভিউ ডিলিট করতে সমস্যা হয়েছে।");
    }
  };

  useEffect(() => {
    fetchShops();
    fetchReviews();
    fetchCoupons().then(setCouponsList).catch(() => {});
  }, [db]);

  // Sync profile data when loaded
  useEffect(() => {
    if (profile) {
      setBuyerName(profile.full_name || '');
      setBuyerPhone(profile.phone || '');
    }
  }, [profile]);

  // Filter products based on category, company, type, and bilingual search query
  const filteredProducts = useMemo(() => {
    return ALL_MEDICINES_DATA.filter(p => {
      // Category match
      const matchesCategory = productFilter === 'all' || p.category === productFilter;

      // Company match (Only apply company filter to medicines)
      let matchesCompany = true;
      if (p.category === 'medicine' && selectedCompany !== 'all') {
        if (selectedCompany === 'square') {
          matchesCompany = p.company.includes('Square') || (p.companyBn && p.companyBn.includes('স্কয়ার'));
        } else if (selectedCompany === 'incepta') {
          matchesCompany = p.company.includes('Incepta') || (p.companyBn && p.companyBn.includes('ইনসেপ্টা'));
        } else if (selectedCompany === 'beximco') {
          matchesCompany = p.company.includes('Beximco') || (p.companyBn && p.companyBn.includes('বেক্সিমকো'));
        } else if (selectedCompany === 'opsonin') {
          matchesCompany = p.company.includes('Opsonin') || (p.companyBn && p.companyBn.includes('অপসোনিন'));
        } else if (selectedCompany === 'renata') {
          matchesCompany = p.company.includes('Renata') || (p.companyBn && p.companyBn.includes('রেনাটা'));
        } else if (selectedCompany === 'healthcare') {
          matchesCompany = p.company.includes('Healthcare') || (p.companyBn && p.companyBn.includes('হেলথকেয়ার'));
        } else if (selectedCompany === 'aci') {
          matchesCompany = p.company.includes('ACI') || (p.companyBn && p.companyBn.includes('এসিআই'));
        } else if (selectedCompany === 'aristopharma') {
          matchesCompany = p.company.includes('Aristopharma') || (p.companyBn && p.companyBn.includes('অ্যারিস্টোফার্মা'));
        } else if (selectedCompany === 'drug_intl') {
          matchesCompany = p.company.includes('Drug International') || (p.companyBn && p.companyBn.includes('ড্রাগ'));
        } else if (selectedCompany === 'skf') {
          matchesCompany = p.company.includes('Eskayef') || (p.companyBn && (p.companyBn.includes('এসকে+এফ') || p.companyBn.includes('এসকেএফ')));
        }
      }

      // Type / Form match
      const matchesType = selectedType === 'all' || p.type === selectedType;

      // Bilingual Search (English & Bangla)
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch = q === '' || 
        p.name.toLowerCase().includes(q) ||
        p.bnName.toLowerCase().includes(q) ||
        (p.generic && p.generic.toLowerCase().includes(q)) ||
        (p.company && p.company.toLowerCase().includes(q)) ||
        (p.companyBn && p.companyBn.toLowerCase().includes(q)) ||
        p.description.toLowerCase().includes(q) ||
        p.bnDescription.toLowerCase().includes(q) ||
        (p.type && p.type.toLowerCase().includes(q)) ||
        (p.typeBn && p.typeBn.toLowerCase().includes(q)) ||
        (p.unit && p.unit.toLowerCase().includes(q));

      return matchesCategory && matchesCompany && matchesType && matchesSearch;
    });
  }, [productFilter, selectedCompany, selectedType, searchQuery]);

  // Filter registered shops by district
  const filteredShopsByDistrict = useMemo(() => {
    return shops.filter(s => s.district === selectedDistrict);
  }, [shops, selectedDistrict]);

  // Sort shops by proximity to delivery address
  const sortedShopsByProximity = useMemo(() => {
    if (!shops || shops.length === 0) return [];
    
    return [...shops].map(shop => {
      let score = 0;
      
      const delDistrictBn = DISTRICT_MAP[deliveryDistrict] || deliveryDistrict;
      const shopDistrictBn = DISTRICT_MAP[shop.district] || shop.district;
      
      if (delDistrictBn && shopDistrictBn && delDistrictBn.trim().toLowerCase() === shopDistrictBn.trim().toLowerCase()) {
        score += 10; // District Match
        
        const delUpazilaBn = UPAZILA_MAP[deliveryUpazila] || deliveryUpazila;
        const shopUpazilaBn = UPAZILA_MAP[shop.upazila] || shop.upazila;
        
        if (delUpazilaBn && shopUpazilaBn && (
          delUpazilaBn.trim().toLowerCase() === shopUpazilaBn.trim().toLowerCase() ||
          deliveryUpazila.trim().toLowerCase() === shop.upazila?.trim().toLowerCase()
        )) {
          score += 50; // Upazila Match
          
          if (deliveryUnion && shop.union && deliveryUnion.trim().toLowerCase() === shop.union.trim().toLowerCase()) {
            score += 200; // Union Match
          }
        }
      }
      return { ...shop, proximityScore: score };
    }).sort((a, b) => b.proximityScore - a.proximityScore);
  }, [shops, deliveryDistrict, deliveryUpazila, deliveryUnion]);

  // Sort registered shops in the directory tab based on user's address matching
  const sortedShopsByDirectoryProximity = useMemo(() => {
    const list = selectedDistrict === 'ALL'
      ? shops
      : shops.filter(s => s.district === selectedDistrict || s.district === DISTRICT_MAP[selectedDistrict]);
    
    return list.map(shop => {
      let score = 0;
      
      const delDistrictBn = DISTRICT_MAP[deliveryDistrict] || deliveryDistrict;
      const shopDistrictBn = DISTRICT_MAP[shop.district] || shop.district;
      
      if (delDistrictBn && shopDistrictBn && delDistrictBn.trim().toLowerCase() === shopDistrictBn.trim().toLowerCase()) {
        score += 10;
        
        const delUpazilaBn = UPAZILA_MAP[deliveryUpazila] || deliveryUpazila;
        const shopUpazilaBn = UPAZILA_MAP[shop.upazila] || shop.upazila;
        
        if (delUpazilaBn && shopUpazilaBn && (
          delUpazilaBn.trim().toLowerCase() === shopUpazilaBn.trim().toLowerCase() ||
          deliveryUpazila.trim().toLowerCase() === (shop.upazila || '').trim().toLowerCase()
        )) {
          score += 50;
          
          if (deliveryUnion && shop.union && deliveryUnion.trim().toLowerCase() === shop.union.trim().toLowerCase()) {
            score += 200;
          }
        }
      }
      return { ...shop, proximityScore: score };
    }).sort((a, b) => b.proximityScore - a.proximityScore);
  }, [shops, selectedDistrict, deliveryDistrict, deliveryUpazila, deliveryUnion]);

  const activeStorefrontShop = useMemo(
    () => shops.find(s => s.id === activeStorefrontShopId) || null,
    [shops, activeStorefrontShopId]
  );

  const selectedShopObj = useMemo(
    () => shops.find(s => s.id === selectedShopId) || null,
    [shops, selectedShopId]
  );

  // Auto-select closest shop only if user isn't inside a specific shop storefront and hasn't explicitly picked a valid shop
  useEffect(() => {
    if (activeStorefrontShopId && shops.some(s => s.id === activeStorefrontShopId)) {
      setSelectedShopId(activeStorefrontShopId);
      return;
    }
    if (selectedShopId && shops.some(s => s.id === selectedShopId)) {
      return;
    }
    if (sortedShopsByProximity.length > 0) {
      setSelectedShopId(sortedShopsByProximity[0].id);
    } else {
      setSelectedShopId('');
    }
  }, [activeStorefrontShopId, sortedShopsByProximity, shops]);

  // All custom medicines added by local shop owners (discoverable & searchable in browse too)
  const localShopMedicines = useMemo(() => {
    const items: Array<{ med: PharmacyProductItem; shop: PharmacyStore }> = [];
    const q = searchQuery.trim().toLowerCase();
    shops.forEach(shop => {
      const meds = Array.isArray(shop.medicines) ? shop.medicines : [];
      meds.forEach(med => {
        if (productFilter !== 'all' && med.category !== productFilter) return;
        if (selectedType !== 'all' && med.type && med.type !== selectedType) return;
        const matchesQ = !q ||
          med.name.toLowerCase().includes(q) ||
          (med.bnName && med.bnName.toLowerCase().includes(q)) ||
          med.generic.toLowerCase().includes(q) ||
          med.unit.toLowerCase().includes(q) ||
          (med.company && med.company.toLowerCase().includes(q)) ||
          (med.description && med.description.toLowerCase().includes(q)) ||
          (med.type && med.type.toLowerCase().includes(q)) ||
          shop.shop_name.toLowerCase().includes(q) ||
          (shop.district && shop.district.toLowerCase().includes(q)) ||
          (shop.address && shop.address.toLowerCase().includes(q));
        if (matchesQ) {
          items.push({ med, shop });
        }
      });
    });
    return items;
  }, [shops, searchQuery, productFilter, selectedType]);

  const addToCart = (product: ProductItem) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev =>
      prev
        .map(item =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter(item => item.quantity > 0)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const cartTotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  }, [cart]);

  const toCartProduct = (med: PharmacyProductItem, shopName?: string): ProductItem => ({
    id: med.id,
    name: med.name,
    bnName: med.bnName || med.name,
    generic: med.generic,
    company: med.company || shopName || 'Local Pharmacy',
    companyBn: med.company || shopName || 'স্থানীয় ফার্মেসি',
    type: (med.type as ProductItem['type']) || 'Tablet',
    typeBn: med.type || 'ঔষধ',
    unit: med.unit,
    price: med.price,
    originalPrice: med.originalPrice,
    category: med.category,
    image: med.image || 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&q=80&w=300',
    description: med.description || `${med.generic} (${med.unit})`,
    bnDescription: med.description || `${med.generic} • প্যাকেট: ${med.unit}`
  });

  const handleApplyCheckoutCoupon = (overrideCode?: string) => {
    setCouponError('');
    setCouponSuccess('');
    const cleanCode = (overrideCode || checkoutCouponInput).trim().toUpperCase();
    if (!cleanCode) {
      setCouponError('অনুগ্রহ করে কুপন কোড লিখুন।');
      return;
    }

    // 1. Check Pharmacy Shop coupon codes first
    const matchedShop = shops.find(
      s => s.coupon_code && s.coupon_code.trim().toUpperCase() === cleanCode
    );
    if (matchedShop) {
      const pct = Math.min(20, Math.max(0, Number(matchedShop.coupon_discount_percent ?? 5)));
      setAppliedCouponInfo({
        code: cleanCode,
        discountPercent: pct,
        title: `${matchedShop.shop_name} অনুমোদিত স্টোর কুপন`,
        shop: matchedShop
      });
      setCouponSuccess(
        pct > 0
          ? `🏪 "${matchedShop.shop_name}" কুপন (${cleanCode}) যুক্ত হয়েছে! আপনি ${pct}% ছাড় পেয়েছেন।`
          : `🏪 "${matchedShop.shop_name}" কোড (${cleanCode}) সফলভাবে যুক্ত হয়েছে!`
      );
      return;
    }

    // 2. Fallback to system Coupons
    const result = validateCoupon(cleanCode, cartTotal, 'medicines', couponsList, profile);
    if (result.valid && result.coupon) {
      setAppliedCouponInfo({
        code: result.coupon.code,
        discountPercent: result.coupon.discount_percent,
        title: result.coupon.title
      });
      setCouponSuccess(result.message);
    } else {
      setCouponError(result.message);
    }
  };

  const handleRemoveCheckoutCoupon = () => {
    setAppliedCouponInfo(null);
    setCheckoutCouponInput('');
    setCouponError('');
    setCouponSuccess('');
  };

  const handleDetectRegistrationGps = () => {
    if (!navigator.geolocation) {
      alert('আপনার ব্রাউজারে GPS লোকেশন সাপোর্ট নেই।');
      return;
    }
    setDetectingRegGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setShopLatitude(String(lat));
        setShopLongitude(String(lng));
        if (!shopMapUrl) {
          setShopMapUrl(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
        }
        setDetectingRegGps(false);
      },
      () => {
        setDetectingRegGps(false);
        alert('GPS লোকেশন পাওয়া যায়নি। ব্রাউজার লোকেশন অনুমতি দিন অথবা Google Maps লিংক দিন।');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Handle Shop Registration Submit
  const handleRegisterShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }

    const districtMap: Record<string, string> = {
      'Nilphamari': 'নীলফামারী',
      'Panchagarh': 'পঞ্চগড়',
      'Dhaka': 'ঢাকা',
      'Chattogram': 'চট্টগ্রাম',
      'Sylhet': 'সিলেট',
      'Rajshahi': 'রাজশাহী',
      'Khulna': 'খুলনা',
      'Barishal': 'বরিশাল',
      'Rangpur': 'রংপুর',
      'Mymensingh': 'ময়মনসিংহ'
    };
    const mappedDistrictBn = districtMap[shopDistrict] || shopDistrict;

    if (!shopName || !shopPhone || !shopUpazila || !shopUnion || !shopVillage) {
      alert("দয়া করে সকল তথ্য সঠিকভাবে পূরণ করুন।");
      return;
    }
    const upazilaNameBn = ALL_DISTRICTS_DATA[shopDistrict]?.upazilas.find(u => u.id === shopUpazila)?.name || shopUpazila;
    const fullShopAddress = `${shopVillage}, ইউনিয়ন: ${shopUnion}, উপজেলা: ${upazilaNameBn}, জেলা: ${mappedDistrictBn}`;
    const cleanCoupon = (shopCouponCode || generateShopCouponCode(shopName)).trim().toUpperCase().replace(/\s+/g, '');
    const parsedLat = shopLatitude.trim() ? Number(shopLatitude.trim()) : undefined;
    const parsedLng = shopLongitude.trim() ? Number(shopLongitude.trim()) : undefined;

    setRegistering(true);
    try {
      const newShop: Record<string, any> = {
        owner_id: user.uid,
        owner_name: profile?.full_name || '',
        shop_name: shopName.trim(),
        tagline: shopTagline.trim(),
        theme_color: shopThemeColor,
        opening_hours: 'সকাল ৮টা - রাত ১১টা (প্রতিদিন)',
        phone: shopPhone.trim(),
        whatsapp_number: (shopWhatsapp || shopPhone).trim(),
        bkash_number: shopBkash.trim(),
        nagad_number: shopNagad.trim(),
        cod_enabled: shopCodEnabled,
        delivery_fee: Math.max(0, Number(shopDeliveryFee) || 30),
        district: mappedDistrictBn,
        address: fullShopAddress,
        upazila: shopUpazila,
        union: shopUnion,
        village: shopVillage,
        map_url: shopMapUrl.trim(),
        coupon_code: cleanCoupon,
        coupon_discount_percent: 5,
        commission_rate: 5,
        medicines: [],
        status: 'approved',
        created_at: new Date().toISOString()
      };
      if (parsedLat !== undefined && !Number.isNaN(parsedLat)) newShop.latitude = parsedLat;
      if (parsedLng !== undefined && !Number.isNaN(parsedLng)) newShop.longitude = parsedLng;

      await addDoc(collection(db, 'pharmacy_stores'), newShop);
      setRegisterSuccess(true);
      setShopName('');
      setShopPhone('');
      setShopWhatsapp('');
      setShopBkash('');
      setShopNagad('');
      setShopTagline('');
      setShopCouponCode('');
      setShopMapUrl('');
      setShopLatitude('');
      setShopLongitude('');
      setShopUpazila('');
      setShopUnion('');
      setShopVillage('');
      await fetchShops();
    } catch (e) {
      console.error("Error registering shop:", e);
      alert("রেজিস্ট্রেশন করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।");
    } finally {
      setRegistering(false);
    }
  };

  // Pricing & Commission memos for Checkout
  const activeDeliveryFee = useMemo(() => {
    if (selectedShopObj && typeof selectedShopObj.delivery_fee === 'number') {
      return selectedShopObj.delivery_fee;
    }
    return 50;
  }, [selectedShopObj]);

  const expressDeliveryFee = deliverySpeed === 'express_2h' ? 50 : 0;
  const totalDeliveryFee = activeDeliveryFee + expressDeliveryFee;

  const checkoutDiscountAmount = useMemo(() => {
    if (!appliedCouponInfo || appliedCouponInfo.discountPercent <= 0) return 0;
    return Math.round((cartTotal * appliedCouponInfo.discountPercent) / 100);
  }, [cartTotal, appliedCouponInfo]);

  const netProductAmount = Math.max(0, cartTotal - checkoutDiscountAmount);
  const grandTotalPayable = netProductAmount + totalDeliveryFee;

  // Handle Order Submit
  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }

    if (!buyerName || !buyerPhone || !selectedShopId) {
      alert("ক্রেতা ও নিকটবর্তী দোকানের তথ্য সম্পূর্ণ পূরণ করুন।");
      return;
    }
    if (paymentMode === 'shop_mobile' && (!senderNumber || !transactionId)) {
      alert("অনলাইন পেমেন্টের জন্য সেন্ডার নাম্বার ও ট্রানজেকশন আইডি প্রদান করুন।");
      return;
    }

    const districtMap: Record<string, string> = {
      'Nilphamari': 'নীলফামারী',
      'Panchagarh': 'পঞ্চগড়',
      'Dhaka': 'ঢাকা',
      'Chattogram': 'চট্টগ্রাম',
      'Sylhet': 'সিলেট',
      'Rajshahi': 'রাজশাহী',
      'Khulna': 'খুলনা',
      'Barishal': 'বরিশাল',
      'Rangpur': 'রংপুর',
      'Mymensingh': 'ময়মনসিংহ'
    };
    const mappedDeliveryDistrictBn = districtMap[deliveryDistrict] || deliveryDistrict;

    if (!deliveryUpazila || !deliveryUnion || !deliveryVillage) {
      alert("ডেলিভারি ঠিকানা ও তথ্য সম্পূর্ণ পূরণ করুন।");
      return;
    }
    const upazilaNameBn = ALL_DISTRICTS_DATA[deliveryDistrict]?.upazilas.find(u => u.id === deliveryUpazila)?.name || deliveryUpazila;
    const finalDeliveryAddress = `${deliveryVillage}, ইউনিয়ন: ${deliveryUnion}, উপজেলা: ${upazilaNameBn}, জেলা: ${mappedDeliveryDistrictBn}`;

    setPlacingOrder(true);
    try {
      const shopObj = shops.find(s => s.id === selectedShopId) || null;
      const storeName = shopObj ? shopObj.shop_name : "General Pharmacy Store";

      // Resolve 5% commission beneficiary shop
      const userRefCode = (staffReferralCode || profile?.referred_by_code || localStorage.getItem('prefilled_referral_code') || '').trim().toUpperCase();
      const refMatchedShop = userRefCode
        ? shops.find(s => s.coupon_code && s.coupon_code.trim().toUpperCase() === userRefCode)
        : null;

      const commissionShop = appliedCouponInfo?.shop || shopObj || refMatchedShop || null;
      const commissionSource: Order['commission_source'] = appliedCouponInfo?.shop
        ? 'coupon_code'
        : activeStorefrontShopId === shopObj?.id
          ? 'shop_storefront'
          : shopObj
            ? 'registered_location'
            : 'referral_code';
      const commissionAmount = commissionShop ? Math.round(netProductAmount * 0.05) : 0;

      const itemsDescription = cart
        .map(item => `${item.product.bnName || item.product.name}${item.product.unit ? ` (${item.product.unit})` : ''} x ${item.quantity}`)
        .join(', ');

      const hasEquipment = cart.some(i => i.product.category === 'equipment');
      const isCod = paymentMode === 'cod';
      const generatedTrx = isCod
        ? `COD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
        : transactionId.trim().toUpperCase();

      // Resolve any referring Staff member (from user referral code or profile role) for 5% staff commission
      const matchedStaff = await resolveEmployeeProfile({
        staffId: profile?.role === 'EMPLOYEE' ? profile.id : undefined,
        staffCode: profile?.role === 'EMPLOYEE' ? profile.referral_code : undefined,
        referredByCode: userRefCode || undefined
      });
      const staffCommAmount = matchedStaff
        ? Math.round(netProductAmount * (STAFF_ORDER_COMMISSION_PERCENT / 100))
        : 0;

      const orderData: Order = {
        user_id: user.uid,
        user_email: user.email || toVirtualEmail(buyerPhone),
        item_name: `ঔষধ ও মেডিকেল পণ্য: ${itemsDescription} (${storeName})`,
        order_type: hasEquipment && cart.every(i => i.product.category === 'equipment') ? 'accessory' : 'medicine',
        amount: netProductAmount,
        original_amount: cartTotal,
        shipping: totalDeliveryFee,
        delivery_speed: deliverySpeed,
        delivery_speed_label:
          deliverySpeed === 'express_2h'
            ? 'অর্ডার করা থেকে ২ ঘণ্টার মধ্যে দ্রুত ডেলিভারি (+৳৫০)'
            : 'অর্ডার শুরুর ১২ থেকে ২৪ ঘণ্টার মধ্যে (অতিরিক্ত চার্জ নেই)',
        express_delivery_fee: expressDeliveryFee,
        delivery_distance_label:
          deliverySpeed === 'express_2h'
            ? `দোকান ডেলিভারি (৳${activeDeliveryFee}) + ২ ঘণ্টার মধ্যে জরুরি ডেলিভারি (+৳৫০)`
            : `দোকান ডেলিভারি (৳${activeDeliveryFee}) • ১২-২৪ ঘণ্টার মধ্যে (অতিরিক্ত ৳০)`,
        payment_method: isCod
          ? `ক্যাশ অন ডেলিভারি (দোকান: ${shopObj?.phone || ''})`
          : `${paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} (দোকানের নাম্বার: ${
              paymentMethod === 'bkash'
                ? (shopObj?.bkash_number || shopObj?.phone || '01518395772')
                : (shopObj?.nagad_number || shopObj?.phone || '01846800973')
            })`,
        payment_type: isCod ? 'offline' : 'online',
        sender_name: buyerName,
        sender_contact: buyerPhone,
        patient_name: buyerName,
        trx_id: generatedTrx,
        status: 'pending',
        pharmacy_store_id: selectedShopId,
        pharmacy_store_name: storeName,
        pharmacy_store_phone: shopObj?.phone || '',
        commission_shop_id: commissionShop?.id,
        commission_shop_name: commissionShop?.shop_name,
        commission_shop_owner_id: commissionShop?.owner_id,
        commission_shop_code: commissionShop?.coupon_code,
        commission_rate: commissionShop ? 5 : undefined,
        commission_amount: commissionAmount,
        commission_source: commissionShop ? commissionSource : undefined,
        coupon_code: appliedCouponInfo?.code,
        coupon_discount_percent: appliedCouponInfo?.discountPercent,
        coupon_discount_amount: checkoutDiscountAmount > 0 ? checkoutDiscountAmount : undefined,
        items: cart.map(item => ({
          id: item.product.id,
          name: `${item.product.bnName || item.product.name}${item.product.unit ? ` (${item.product.unit})` : ''}`,
          price: item.product.price,
          quantity: item.quantity,
          category: item.product.category
        })),
        delivery_address: finalDeliveryAddress,
        referred_by_code: userRefCode || undefined,
        staff_id: matchedStaff?.id,
        staff_name: matchedStaff?.full_name,
        staff_code: matchedStaff?.referral_code?.toUpperCase(),
        staff_commission_rate: matchedStaff ? STAFF_ORDER_COMMISSION_PERCENT : undefined,
        staff_commission_amount: matchedStaff ? staffCommAmount : undefined,
        staff_commission_credited: false,
        created_at: new Date().toISOString()
      };

      const cleanOrderDoc = Object.fromEntries(Object.entries(orderData).filter(([, v]) => v !== undefined));
      const docRef = await addDoc(collection(db, 'orders'), cleanOrderDoc);
      setOrderConfirmed(docRef.id);
      setConfirmedOrderRecord({
        order: { ...orderData, id: docRef.id },
        shop: shopObj
      });
      setCart([]);
      setIsCheckingOut(false);
      setSenderNumber('');
      setTransactionId('');
      setDeliverySpeed('standard_12_24h');
      handleRemoveCheckoutCoupon();
    } catch (e) {
      console.error("Error creating order:", e);
      alert("অর্ডার সম্পন্ন করতে সমস্যা হয়েছে। দয়া করে পুনরায় চেষ্টা করুন।");
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <div className="space-y-6 text-left">
      {/* Sub tabs inside Buy Medicine category */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-slate-100 p-1 rounded-2xl gap-1">
        <button
          onClick={() => { setSubTab('browse'); setOrderConfirmed(null); setIsCheckingOut(false); }}
          className={`py-2.5 px-2 text-center text-[11px] font-black tracking-tight rounded-xl transition-all ${subTab === 'browse' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'}`}
        >
          💊 ঔষধ ও পণ্য
        </button>
        <button
          onClick={() => { setSubTab('shops'); setOrderConfirmed(null); setIsCheckingOut(false); }}
          className={`py-2.5 px-2 text-center text-[11px] font-black tracking-tight rounded-xl transition-all ${subTab === 'shops' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'}`}
        >
          🏪 ওষুধের দোকান ({shops.length})
        </button>
        <button
          onClick={() => { setSubTab('my_shop'); setOrderConfirmed(null); setIsCheckingOut(false); }}
          className={`py-2.5 px-2 text-center text-[11px] font-black tracking-tight rounded-xl transition-all ${subTab === 'my_shop' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500'}`}
        >
          ⚙️ আমার দোকান
        </button>
        <button
          onClick={() => { setSubTab('register'); setOrderConfirmed(null); setIsCheckingOut(false); setRegisterSuccess(false); }}
          className={`py-2.5 px-2 text-center text-[11px] font-black tracking-tight rounded-xl transition-all ${subTab === 'register' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'}`}
        >
          ➕ দোকান নিবন্ধন
        </button>
      </div>

      {/* 1. BROWSE & SHOPPING TAB */}
      {subTab === 'browse' && !isCheckingOut && !orderConfirmed && (
        <div className="space-y-6 animate-in fade-in-50 duration-300">

          {/* WhatsApp Prescription Order Banner */}
          <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white p-5 rounded-3xl shadow-lg relative overflow-hidden space-y-3 border border-emerald-500/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-xl">
                <div className="inline-flex items-center gap-1.5 bg-emerald-500/30 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-emerald-100 border border-emerald-400/30">
                  <span>📸</span> প্রেসক্রিপশন বা প্রয়োজনীয় ঔষধ অর্ডার
                </div>
                <h4 className="text-sm sm:text-base font-black text-white tracking-wide">
                  ওয়েবসাইটে কাঙ্ক্ষিত ঔষধ বা মেডিকেল পণ্য পাচ্ছেন না?
                </h4>
                <p className="text-[11px] text-emerald-100 font-medium leading-relaxed">
                  আমাদের তালিকায় আপনার প্রয়োজনীয় ঔষধ না থাকলে চিন্তার কিছু নেই! আপনার প্রেসক্রিপশন বা পণ্যের ছবি তুলে হোয়াটসঅ্যাপে পাঠিয়ে দিন। আমরা আপনার সুবিধার্থে দ্রুত হোম ডেলিভারির ব্যবস্থা করব।
                </p>
              </div>
              
              <button
                type="button"
                onClick={() => {
                  if (onOpenWhatsAppOrder) {
                    onOpenWhatsAppOrder(initialCategory === 'equipment' ? 'accessories' : 'medicine');
                  } else {
                    window.open("https://wa.me/8801352669100", "_blank");
                  }
                }}
                className="inline-flex items-center justify-center gap-2 bg-white hover:bg-emerald-50 text-emerald-800 px-4 py-3 rounded-2xl text-xs font-black uppercase tracking-wide shadow-md hover:scale-[1.02] active:scale-95 transition-all shrink-0 border border-emerald-100 cursor-pointer"
              >
                <span className="text-base">💬</span>
                <span>{initialCategory === 'equipment' ? 'হোয়াটসঅ্যাপে এক্সেসরিজ অর্ডার ফর্ম' : 'প্রেসক্রিপশন/ওষুধ অর্ডার ফর্ম'}</span>
              </button>
            </div>
          </div>
          
          {/* Shop Owner Prominent Callout */}
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 p-4 rounded-3xl flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-[12px] font-black text-slate-800 uppercase tracking-wide">ওষুধের দোকান অ্যাড করতে চান?</h4>
              <p className="text-[10px] text-slate-500 font-bold">আপনার এলাকার ফার্মেসি নিবন্ধিত করে ওষুধ অর্ডার সংগ্রহ শুরু করুন সহজে!</p>
            </div>
            <button 
              onClick={() => setSubTab('register')}
              className="bg-blue-600 text-white px-3.5 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider shadow-md hover:bg-blue-700 transition-all shrink-0"
            >
              নিবন্ধন করুন
            </button>
          </div>

          {/* Search Bar with Dual Language Support */}
          <div className="space-y-3">
            <div className="relative">
              <input
                type="text"
                placeholder="ঔষধের নাম, জেনেরিক বা কোম্পানির নাম দিয়ে খুঁজুন (বাংলা বা English)..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200/80 rounded-2xl py-3.5 pl-11 pr-4 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 transition-all text-slate-800 shadow-sm"
              />
              <Search size={18} className="absolute left-4 top-3.5 text-slate-400" />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-3 text-[10px] bg-slate-200 hover:bg-slate-300 text-slate-600 rounded-full w-5 h-5 flex items-center justify-center font-bold"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Category Toggle Bar (সব / ওষুধ / মেডিকেল পণ্য) */}
            <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-black text-slate-500 px-2 uppercase tracking-wider">ক্যাটাগরি:</span>
              <div className="flex gap-1">
                <button
                  onClick={() => setProductFilter('all')}
                  className={`px-3 py-1.5 text-[10px] font-black rounded-xl transition-all ${productFilter === 'all' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200/60'}`}
                >
                  সব
                </button>
                <button
                  onClick={() => setProductFilter('medicine')}
                  className={`px-3 py-1.5 text-[10px] font-black rounded-xl transition-all ${productFilter === 'medicine' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200/60'}`}
                >
                  💊 ওষুধ
                </button>
                <button
                  onClick={() => setProductFilter('equipment')}
                  className={`px-3 py-1.5 text-[10px] font-black rounded-xl transition-all ${productFilter === 'equipment' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200/60'}`}
                >
                  🩺 মেডিকেল পণ্য
                </button>
              </div>
            </div>

            {/* Top 10 Bangladeshi Pharma Companies Horizontal Filter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">ঔষধ কোম্পানি নির্বাচন করুন (Top Companies):</p>
                {selectedCompany !== 'all' && (
                  <button 
                    onClick={() => setSelectedCompany('all')}
                    className="text-[9px] font-bold text-blue-600 hover:underline"
                  >
                    সকল কোম্পানি দেখান
                  </button>
                )}
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                {TOP_PHARMA_COMPANIES.map(company => (
                  <button
                    key={company.id}
                    onClick={() => setSelectedCompany(company.id)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-black whitespace-nowrap transition-all flex items-center gap-1 shrink-0 ${
                      selectedCompany === company.id 
                        ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300' 
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>🏢</span>
                    <span>{company.bnName}</span>
                    {company.id === 'square' && (
                      <span className="ml-1 bg-amber-400 text-slate-900 text-[8px] px-1.5 py-0.2 rounded-full font-black">১ম ব্যাচ</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Medicine Form / Type Filter (Tablets, Capsules, Injections, Eye Drops, Syrups, etc.) */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">ঔষধের ধরন (Form/Type):</p>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                {MEDICINE_TYPES.map(typeItem => (
                  <button
                    key={typeItem.id}
                    onClick={() => setSelectedType(typeItem.id)}
                    className={`px-3 py-1 rounded-xl text-[10px] font-black whitespace-nowrap transition-all shrink-0 ${
                      selectedType === typeItem.id
                        ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {typeItem.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Active Filters Summary Indicator */}
          {(selectedCompany !== 'all' || selectedType !== 'all' || searchQuery !== '') && (
            <div className="flex items-center justify-between bg-blue-50/80 border border-blue-100 px-3 py-2 rounded-2xl text-[10px] font-bold text-blue-800">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span>ফিল্টার চালু:</span>
                {selectedCompany !== 'all' && (
                  <span className="bg-blue-200/80 text-blue-900 px-2 py-0.5 rounded-lg">
                    {TOP_PHARMA_COMPANIES.find(c => c.id === selectedCompany)?.bnName}
                  </span>
                )}
                {selectedType !== 'all' && (
                  <span className="bg-emerald-200/80 text-emerald-900 px-2 py-0.5 rounded-lg">
                    {MEDICINE_TYPES.find(t => t.id === selectedType)?.label}
                  </span>
                )}
                {searchQuery && (
                  <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded-lg">
                    সার্চ: "{searchQuery}"
                  </span>
                )}
              </div>
              <button 
                onClick={() => { setSelectedCompany('all'); setSelectedType('all'); setSearchQuery(''); }}
                className="text-[9px] font-black text-rose-600 underline hover:text-rose-700 shrink-0"
              >
                সব রিসেট করুন
              </button>
            </div>
          )}

          {/* Search Results Count Banner */}
          {searchQuery.trim() !== '' && (localShopMedicines.length > 0 || filteredProducts.length > 0) && (
            <div className="bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-[11px] font-black text-emerald-900">
              <span>🔍 "{searchQuery}" অনুসন্ধানে মোট {localShopMedicines.length + filteredProducts.length}টি পণ্য পাওয়া গেছে</span>
              <span className="text-[10px] font-bold text-emerald-700">
                (দোকানদারের যোগকৃত: {localShopMedicines.length}টি • মূল তালিকা: {filteredProducts.length}টি)
              </span>
            </div>
          )}

          {/* Local Registered Shop Medicines Section */}
          {localShopMedicines.length > 0 && (
            <div className="bg-gradient-to-br from-emerald-50 via-teal-50/60 to-white border-2 border-emerald-200 p-4 rounded-3xl space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-emerald-950 flex items-center gap-1.5">
                    <Store size={15} className="text-emerald-600" />
                    দোকানদারদের যোগকৃত সকল ঔষধ ও পণ্য ({localShopMedicines.length}টি)
                  </h4>
                  <p className="text-[10px] font-bold text-emerald-700">
                    এখান থেকেই সরাসরি ওয়েবসাইটে অর্ডার করুন অথবা দোকানের লোকেশন ম্যাপ দেখুন
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('shops')}
                  className="text-[10px] font-black text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-xl shadow-xs transition-all"
                >
                  🏪 সব ঔষধের দোকান ({shops.length}) →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {localShopMedicines.map(({ med, shop }) => (
                  <div key={`${shop.id}_${med.id}`} className="bg-white p-3.5 rounded-2xl border border-emerald-100 hover:border-emerald-300 shadow-xs space-y-2.5 flex flex-col justify-between transition-all">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveStorefrontShopId(shop.id);
                            setSelectedShopId(shop.id);
                            setSubTab('shops');
                          }}
                          className="text-[9px] font-black bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md hover:underline inline-flex items-center gap-1"
                        >
                          <Store size={10} /> {shop.shop_name}
                        </button>
                        <div className="flex items-center gap-1">
                          {med.type && (
                            <span className="text-[8px] font-black text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                              {med.type}
                            </span>
                          )}
                          <a
                            href={getShopMapUrl(shop)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[9px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md inline-flex items-center gap-0.5 hover:bg-emerald-100"
                          >
                            <MapPin size={9} /> ম্যাপ
                          </a>
                        </div>
                      </div>
                      <h5 className="text-xs font-black text-slate-900">{med.bnName || med.name}</h5>
                      {med.bnName && med.name !== med.bnName && (
                        <p className="text-[10px] text-slate-500 font-semibold">{med.name}</p>
                      )}
                      <p className="text-[10px] font-bold text-indigo-700">🧬 {med.generic} • 📦 {med.unit}</p>
                      {(med.company || med.description) && (
                        <p className="text-[9px] text-slate-500 font-medium line-clamp-2">
                          {med.company ? `🏢 ${med.company}` : ''}{med.company && med.description ? ' — ' : ''}{med.description || ''}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
                      <div>
                        <span className="text-sm font-black text-slate-900">৳{med.price}</span>
                        {med.originalPrice && med.originalPrice > med.price && (
                          <span className="text-[9px] line-through text-slate-400 ml-1">৳{med.originalPrice}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={med.inStock === false}
                          onClick={() => {
                            setSelectedShopId(shop.id);
                            addToCart(toCartProduct(med, shop.shop_name));
                          }}
                          className="bg-slate-100 hover:bg-slate-200 disabled:bg-slate-200 text-slate-800 px-2.5 py-1.5 rounded-xl text-[10px] font-black inline-flex items-center gap-1"
                        >
                          <Plus size={11} /> {med.inStock === false ? 'স্টক নেই' : 'কার্টে'}
                        </button>
                        <button
                          type="button"
                          disabled={med.inStock === false}
                          onClick={() => {
                            setSelectedShopId(shop.id);
                            addToCart(toCartProduct(med, shop.shop_name));
                            if (!user) {
                              onOpenAuth();
                            } else {
                              setIsCheckingOut(true);
                            }
                          }}
                          className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white px-3 py-1.5 rounded-xl text-[10px] font-black inline-flex items-center gap-1 shadow-sm"
                        >
                          🛒 অর্ডার করুন
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Products Grid */}
          {filteredProducts.length === 0 && localShopMedicines.length === 0 ? (
            <div className="text-center py-10 px-4 bg-slate-50 rounded-3xl border border-dashed border-slate-300 space-y-3">
              <div className="text-3xl">🔍</div>
              <p className="text-sm font-black text-slate-700">কাঙ্ক্ষিত ঔষধ বা মেডিকেল এক্সেসরিজ তালিকায় পাওয়া যায়নি!</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                ওয়েবসাইটে সব ওষুধের তালিকা না থাকলেও কোনো সমস্যা নেই! আপনার প্রয়োজনীয় ওষুধের বিবরণ বা প্রেসক্রিপশনের ছবি সরাসরি আমাদের হোয়াটসঅ্যাপে পাঠিয়ে দিন।
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenWhatsAppOrder) {
                      onOpenWhatsAppOrder(initialCategory === 'equipment' ? 'accessories' : 'medicine', searchQuery || '');
                    } else {
                      window.open("https://wa.me/8801352669100", "_blank");
                    }
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                >
                  <span>💬</span>
                  <span>{initialCategory === 'equipment' ? 'হোয়াটসঅ্যাপে এক্সেসরিজ অর্ডার ফর্ম' : 'হোয়াটসঅ্যাপে ঔষধ অর্ডার ফর্ম'} (01352669100)</span>
                </button>
                <button 
                  onClick={() => { setSelectedCompany('all'); setSelectedType('all'); setSearchQuery(''); }}
                  className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
                >
                  সকল ওষুধ দেখুন
                </button>
              </div>
            </div>
          ) : filteredProducts.length === 0 ? null : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredProducts.map(prod => (
                <div key={prod.id} className="bg-white p-4 border border-slate-100 rounded-3xl hover:shadow-xl transition-all space-y-2.5 flex flex-col justify-between">
                  <div className="flex gap-3 items-start">
                    <img 
                      src={prod.image} 
                      alt={prod.name} 
                      className="w-20 h-20 rounded-2xl object-cover bg-slate-50 border shadow-inner shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      {/* Badges: Company & Type */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {prod.companyBn && (
                          <span className="text-[8px] font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100/80">
                            🏢 {prod.companyBn}
                          </span>
                        )}
                        {prod.typeBn && (
                          <span className="text-[8px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100/80">
                            {prod.typeBn}
                          </span>
                        )}
                      </div>

                      {/* Medicine Name (Bangla & English) */}
                      <h4 className="text-xs font-black text-slate-800 tracking-tight leading-tight">{prod.bnName}</h4>
                      <p className="text-[10px] text-slate-500 font-semibold">{prod.name}</p>

                      {/* Generic Name */}
                      {prod.generic && (
                        <p className="text-[9px] font-bold text-amber-700 bg-amber-50/80 px-2 py-0.5 rounded-md inline-block">
                          🧬 {prod.generic}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-[10px] text-slate-600 font-medium leading-relaxed bg-slate-50 p-2 rounded-xl border border-slate-100">
                    {prod.bnDescription}
                  </p>

                  {/* Unit & Price & Add to Cart */}
                  <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                    <div>
                      {prod.unit && (
                        <span className="text-[9px] font-bold text-slate-400 block leading-none">{prod.unit}</span>
                      )}
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-sm font-black text-slate-900">৳{prod.price}</span>
                        {prod.originalPrice && (
                          <span className="text-[9px] line-through text-slate-400 font-bold">৳{prod.originalPrice}</span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => addToCart(prod)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
                    >
                      <Plus size={12} /> কার্টে যোগ করুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Cart Section Floating / Inline */}
          {cart.length > 0 && (
            <div className="bg-slate-900 text-white p-6 rounded-[32px] shadow-2xl space-y-4 animate-in slide-in-from-bottom-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag size={18} className="text-blue-400" />
                  <h4 className="text-[12px] font-black uppercase tracking-wider">আপনার শপিং কার্ট ({cart.reduce((a, b) => a + b.quantity, 0)})</h4>
                </div>
                <button 
                  onClick={() => setCart([])} 
                  className="text-[9px] font-black uppercase tracking-wider text-rose-400 hover:text-rose-500 transition-colors"
                >
                  সব মুছুন
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-white/5 space-y-2.5 pr-1">
                {cart.map(item => (
                  <div key={item.product.id} className="flex items-center justify-between pt-2.5 first:pt-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black tracking-tight truncate leading-none">{item.product.bnName}</p>
                      <p className="text-[9px] text-slate-400 mt-1">৳{item.product.price} × {item.quantity}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center bg-white/10 rounded-xl px-1">
                        <button 
                          onClick={() => updateQuantity(item.product.id, -1)} 
                          className="p-1.5 text-slate-300 hover:text-white transition-colors"
                        >
                          <Minus size={11} />
                        </button>
                        <span className="px-2 text-xs font-black">{item.quantity}</span>
                        <button 
                          onClick={() => addToCart(item.product)} 
                          className="p-1.5 text-slate-300 hover:text-white transition-colors"
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                      <button 
                        onClick={() => removeFromCart(item.product.id)} 
                        className="text-rose-400 hover:text-rose-500 p-1 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-white/10 pt-4 flex items-center justify-between">
                <div>
                  <p className="text-[9px] text-slate-400 uppercase font-black tracking-wider leading-none">সর্বমোট মূল্য</p>
                  <p className="text-lg font-black text-blue-400 mt-1">৳{cartTotal}</p>
                </div>
                <button
                  onClick={() => {
                    if (!user) {
                      onOpenAuth();
                    } else {
                      setIsCheckingOut(true);
                    }
                  }}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3.5 rounded-2xl text-[11px] font-black uppercase tracking-widest shadow-xl shadow-blue-500/20 active:scale-95 transition-all flex items-center gap-2"
                >
                  অর্ডার করুন <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. CHECKOUT STEP (works from Browse OR Storefront) */}
      {isCheckingOut && !orderConfirmed && (
        <div className="bg-white border border-slate-100 p-6 rounded-[32px] shadow-xl space-y-6 animate-in slide-in-from-bottom-6">
          <div className="flex justify-between items-center border-b pb-4">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <ShoppingBag size={16} className="text-blue-600" />
              অর্ডার চেকআউট (Delivery Info)
            </h3>
            <button 
              onClick={() => setIsCheckingOut(false)}
              className="text-[9px] font-black uppercase tracking-wider bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-xl transition-all"
            >
              ফিরে যান
            </button>
          </div>

          <form onSubmit={handlePlaceOrder} className="space-y-5">
            
            {/* Itemized Cart Items Summary (Medicines & Medical Accessories combined) */}
            <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                  <span>📦</span> অর্ডারকৃত ঔষধ ও মেডিকেল এক্সেসরিজ তালিকা ({cart.reduce((sum, item) => sum + item.quantity, 0)} টি)
                </h4>
                <span className="text-[9px] bg-blue-100 text-blue-800 font-extrabold px-2 py-0.5 rounded-md">একত্রিত তালিকা</span>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {cart.map(item => (
                  <div key={item.product.id} className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-slate-100 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <img src={item.product.image} alt={item.product.name} className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0 border" referrerPolicy="no-referrer" />
                      <div className="min-w-0">
                        <p className="font-black text-slate-800 truncate leading-tight">{item.product.bnName}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className={`text-[8px] font-black px-1.5 py-0.2 rounded ${item.product.category === 'equipment' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                            {item.product.category === 'equipment' ? '🩺 এক্সেসরিজ' : '💊 ঔষধ'}
                          </span>
                          <span className="text-[10px] text-slate-500 font-bold">৳{item.product.price} × {item.quantity}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right pl-2">
                      <span className="font-black text-slate-900 text-xs">৳{item.product.price * item.quantity}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center text-xs font-black text-slate-700 pt-2 border-t">
                <span>পণ্যসমূহের মোট মূল্য:</span>
                <span className="text-blue-600 font-mono">৳{cartTotal}</span>
              </div>
            </div>

            {/* Buyer Info */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">ক্রেতার নাম</label>
                <input
                  type="text"
                  required
                  value={buyerName}
                  onChange={e => setBuyerName(e.target.value)}
                  placeholder="আপনার সম্পূর্ণ নাম"
                  className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">মোবাইল নাম্বার</label>
                <input
                  type="tel"
                  required
                  value={buyerPhone}
                  onChange={e => setBuyerPhone(e.target.value)}
                  placeholder="আপনার সচল মোবাইল নাম্বার"
                  className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                />
              </div>
            </div>

            {/* Delivery Address (Structured) */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* District */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">জেলা (District)</label>
                  <select
                    required
                    value={deliveryDistrict}
                    onChange={e => {
                      setDeliveryDistrict(e.target.value);
                      setDeliveryUpazila('');
                      setDeliveryUnion('');
                    }}
                    className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                  >
                    <option value="Nilphamari">নীলফামারী (Nilphamari)</option>
                    <option value="Panchagarh">পঞ্চগড় (Panchagarh)</option>
                    <option value="Dhaka">ঢাকা (Dhaka)</option>
                    <option value="Chattogram">চট্টগ্রাম (Chattogram)</option>
                    <option value="Sylhet">সিলেট (Sylhet)</option>
                    <option value="Rajshahi">রাজশাহী (Rajshahi)</option>
                    <option value="Khulna">খুলনা (Khulna)</option>
                    <option value="Barishal">বরিশাল (Barishal)</option>
                    <option value="Rangpur">রংপুর (Rangpur)</option>
                    <option value="Mymensingh">ময়মনসিংহ (Mymensingh)</option>
                  </select>
                </div>

                {/* Upazila */}
                {(() => {
                  const upazilas = ALL_DISTRICTS_DATA[deliveryDistrict]?.upazilas || [];
                  const selectedUpaObj = upazilas.find(u => u.id === deliveryUpazila || u.name === deliveryUpazila);
                  const selectedUpazilaName = selectedUpaObj?.name || deliveryUpazila;

                  return (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">উপজেলা (Upazila)</label>
                        {selectedUpazilaName && (
                          <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Check size={10} /> {selectedUpazilaName}
                          </span>
                        )}
                      </div>

                      <select
                        required
                        value={deliveryUpazila}
                        onChange={e => {
                          setDeliveryUpazila(e.target.value);
                          setDeliveryUnion('');
                        }}
                        className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                      >
                        <option value="">উপজেলা নির্বাচন করুন (অথবা নিচের ফিল্টারে ক্লিক করুন)</option>
                        {upazilas.map(u => (
                          <option key={u.id} value={u.id}>{u.name}</option>
                        ))}
                      </select>

                      {/* Clickable Upazila Pill Badges */}
                      {upazilas.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {upazilas.map(u => {
                            const isSelected = deliveryUpazila === u.id || deliveryUpazila === u.name;
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  setDeliveryUpazila(u.id);
                                  setDeliveryUnion('');
                                }}
                                className={`text-[11px] font-bold px-3 py-1.5 rounded-xl border transition-all flex items-center gap-1 cursor-pointer active:scale-95 ${
                                  isSelected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {isSelected && <Check size={11} />}
                                {u.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Union */}
                {(() => {
                  const upazilas = ALL_DISTRICTS_DATA[deliveryDistrict]?.upazilas || [];
                  const selectedUpaObj = upazilas.find(u => u.id === deliveryUpazila || u.name === deliveryUpazila);
                  const unions = selectedUpaObj?.unions || [];

                  return (
                    <div className="space-y-1.5 col-span-1 sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">ইউনিয়ন / পৌরসভা (Union/Municipality)</label>
                        {deliveryUnion && (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Check size={10} /> {deliveryUnion}
                          </span>
                        )}
                      </div>

                      <select
                        required
                        value={deliveryUnion}
                        onChange={e => setDeliveryUnion(e.target.value)}
                        disabled={!deliveryUpazila}
                        className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800 disabled:opacity-50"
                      >
                        <option value="">
                          {deliveryUpazila ? 'ইউনিয়ন/পৌরসভা নির্বাচন করুন (অথবা ফিল্টার বাটন চাপুন)' : 'প্রথমে উপজেলা নির্বাচন করুন'}
                        </option>
                        {unions.map(un => (
                          <option key={un.id} value={un.name}>{un.name}</option>
                        ))}
                      </select>

                      {/* Clickable Union Pills */}
                      {unions.length > 0 && (
                        <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 p-2 bg-slate-50 border border-slate-100 rounded-xl">
                          {unions.map(un => {
                            const isSelected = deliveryUnion === un.name;
                            return (
                              <button
                                key={un.id}
                                type="button"
                                onClick={() => setDeliveryUnion(un.name)}
                                className={`text-[10.5px] font-bold px-2.5 py-1.5 rounded-lg border transition-all flex items-center gap-1 cursor-pointer active:scale-95 ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {isSelected && <Check size={11} />}
                                {un.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Village / Area / House */}
                <div className="space-y-1.5 col-span-1 sm:col-span-2">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">গ্রাম / পাড়া / বাড়ি নং (Village/Area/Road)</label>
                  <input
                    type="text"
                    required
                    value={deliveryVillage}
                    onChange={e => setDeliveryVillage(e.target.value)}
                    placeholder="যেমন: কলেজ পাড়া বা চৌধুরী বাড়ি"
                    className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Shop Selection (Fulfillment) */}
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-wide">যে দোকান থেকে ঔষধ নিতে চান (দোকানের নাম্বারে সরাসরি অর্ডার)</label>
              <select
                required
                value={selectedShopId}
                onChange={e => setSelectedShopId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
              >
                <option value="">দোকান নির্বাচন করুন</option>
                {sortedShopsByProximity.map(shop => {
                  let proximityLabel = '';
                  if (shop.proximityScore >= 200) proximityLabel = ' - আপনার ইউনিয়নে 📍';
                  else if (shop.proximityScore >= 50) proximityLabel = ' - আপনার উপজেলায় 🏢';
                  else if (shop.proximityScore >= 10) proximityLabel = ' - আপনার জেলায় 🗺️';
                  
                  return (
                    <option key={shop.id} value={shop.id}>
                      {shop.shop_name} ({shop.district}){proximityLabel} - {shop.phone}
                    </option>
                  );
                })}
              </select>

              {selectedShopObj && (
                <div className="bg-blue-50/70 border border-blue-200 p-3.5 rounded-2xl space-y-2 text-[11px] font-bold text-slate-700">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-black text-blue-950 flex items-center gap-1.5">
                      <Store size={13} className="text-blue-600" /> {selectedShopObj.shop_name}
                    </span>
                    <a
                      href={getShopMapUrl(selectedShopObj)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-white border border-blue-200 text-blue-700 px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 hover:bg-blue-100"
                    >
                      <MapPin size={11} /> ম্যাপে লোকেশন দেখুন <ExternalLink size={9} />
                    </a>
                  </div>
                  <p className="text-[10px] text-slate-600">{selectedShopObj.address}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[10px]">
                    <span className="text-blue-700 font-black">📞 দোকানের নাম্বার: {selectedShopObj.phone}</span>
                    {selectedShopObj.cod_enabled !== false && (
                      <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md font-black">💵 ক্যাশ অন ডেলিভারি চালু</span>
                    )}
                    <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-black">💰 ডেলিভারি চার্জ: ৳{activeDeliveryFee}</span>
                  </div>
                </div>
              )}

              <p className="text-[9px] text-slate-400 font-bold leading-none mt-1">
                * কোনো দোকান পাওয়া না গেলে প্রথমে 'দোকান নিবন্ধন' ট্যাব থেকে আপনার আশেপাশের ওষুধের দোকান যোগ করুন।
              </p>
            </div>

            {/* Coupon Code / Shop 5% Commission Code */}
            <div className="bg-gradient-to-r from-amber-50/80 via-pink-50/60 to-blue-50/60 border border-amber-200 p-4 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                  <Tag size={13} className="text-amber-600" /> দোকানের কুপন / প্রোমো কোড (যদি থাকে)
                </label>
                {selectedShopObj?.coupon_code && !appliedCouponInfo && (
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutCouponInput(selectedShopObj.coupon_code || '');
                      handleApplyCheckoutCoupon(selectedShopObj.coupon_code || '');
                    }}
                    className="text-[10px] font-black bg-amber-200/80 hover:bg-amber-300 text-amber-950 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    🎟️ {selectedShopObj.coupon_code} ব্যবহার করুন
                  </button>
                )}
              </div>

              {appliedCouponInfo ? (
                <div className="bg-white border border-emerald-300 p-3 rounded-xl flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-black text-emerald-800">
                      ✓ {appliedCouponInfo.code} ({appliedCouponInfo.discountPercent}% ছাড়)
                    </p>
                    <p className="text-[10px] text-slate-500 font-bold">{appliedCouponInfo.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveCheckoutCoupon}
                    className="text-[10px] font-black text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg"
                  >
                    ✕ বাতিল
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={checkoutCouponInput}
                    onChange={e => { setCheckoutCouponInput(e.target.value.toUpperCase()); setCouponError(''); }}
                    placeholder="দোকানের কুপন কোড লিখুন (যেমন: SHOP123)"
                    className="flex-1 bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-mono font-black uppercase outline-none focus:border-amber-500 text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCheckoutCoupon()}
                    className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl text-xs font-black shrink-0"
                  >
                    প্রয়োগ
                  </button>
                </div>
              )}
              {couponError && <p className="text-[11px] font-bold text-rose-600">{couponError}</p>}
              {couponSuccess && <p className="text-[11px] font-bold text-emerald-700">{couponSuccess}</p>}
            </div>

            {/* Optional Field Staff Referral Code */}
            <div className="bg-indigo-50/70 border border-indigo-200 p-4 rounded-2xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-black text-indigo-950 flex items-center gap-1.5">
                  💼 ফিল্ড কর্মী / স্টাফ রেফারেল কোড (যদি থাকে)
                </label>
                <span className="text-[9px] font-black bg-indigo-600 text-white px-2 py-0.5 rounded-full">
                  রেফারেল আইডি
                </span>
              </div>
              <input
                type="text"
                value={staffReferralCode}
                onChange={e => setStaffReferralCode(e.target.value.toUpperCase())}
                placeholder="স্টাফ রেফার কোড লিখুন (যেমন: STF1234)"
                className="w-full bg-white border border-indigo-200 rounded-xl py-2 px-3 text-xs font-mono font-black uppercase outline-none focus:border-indigo-500 text-slate-800"
              />
            </div>

            {/* Delivery Speed Selection (2 Hours +50 BDT vs 12-24 Hours Standard) */}
            <div className="bg-amber-50/70 border border-amber-200 p-4 rounded-2xl space-y-2.5">
              <label className="text-[11px] font-black text-slate-900 flex items-center gap-1.5">
                <Clock size={14} className="text-amber-600" />
                পণ্য / ঔষধ ডেলিভারির সময় নির্বাচন করুন (অর্ডার কনফার্ম অপশন) *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeliverySpeed('standard_12_24h')}
                  className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                    deliverySpeed === 'standard_12_24h'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black">🕛 ১২ থেকে ২৪ ঘণ্টার মধ্যে</span>
                    <span className="text-[10px] font-black bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                      অতিরিক্ত ৳০
                    </span>
                  </div>
                  <p className="text-[10px] font-bold text-slate-600 mt-1">
                    অর্ডার শুরুর ১২ থেকে ২৪ ঘণ্টার মধ্যে পেতে চাইলে অতিরিক্ত কোনো টাকা লাগবে না
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliverySpeed('express_2h')}
                  className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                    deliverySpeed === 'express_2h'
                      ? 'border-amber-600 bg-amber-100/80 text-amber-950 shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black">⚡ ২ ঘণ্টার মধ্যে ডেলিভারি</span>
                    <span className="text-[10px] font-black bg-amber-600 text-white px-2 py-0.5 rounded-full">
                      +৳৫০
                    </span>
                  </div>
                  <p className="text-[10px] font-bold text-slate-600 mt-1">
                    অর্ডার করা থেকে ২ ঘণ্টার মধ্যে দ্রুত পেতে চাইলে অতিরিক্ত ৫০ টাকা যুক্ত হবে
                  </p>
                </button>
              </div>
            </div>

            {/* Payment options (Cash on Delivery OR Direct Shop Mobile Payment) */}
            <div className="bg-slate-50 border p-5 rounded-2xl space-y-4">
              <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <CreditCard size={14} className="text-blue-600" />
                পেমেন্ট মাধ্যম নির্বাচন করুন
              </h4>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMode('cod')}
                  className={`py-3 px-3 rounded-xl border-2 transition-all flex flex-col items-center justify-center gap-1 ${paymentMode === 'cod' ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-black shadow-sm' : 'border-slate-200 bg-white text-slate-600 font-bold'}`}
                >
                  <span className="text-base">💵 ক্যাশ অন ডেলিভারি</span>
                  <span className="text-[9px] opacity-80">ওষুধ হাতে পেয়ে দোকানে পরিশোধ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('shop_mobile')}
                  className={`py-3 px-3 rounded-xl border-2 transition-all flex flex-col items-center justify-center gap-1 ${paymentMode === 'shop_mobile' ? 'border-blue-600 bg-blue-50 text-blue-800 font-black shadow-sm' : 'border-slate-200 bg-white text-slate-600 font-bold'}`}
                >
                  <span className="text-base">📱 মোবাইল পেমেন্ট</span>
                  <span className="text-[9px] opacity-80">দোকানের বিকাশ / নগদ নাম্বারে</span>
                </button>
              </div>

              {paymentMode === 'cod' ? (
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl space-y-2 text-xs">
                  <p className="font-black text-emerald-900">
                    ✓ সরাসরি {selectedShopObj?.shop_name || 'নির্বাচিত দোকানের'} নাম্বারে ({selectedShopObj?.phone || 'N/A'}) ক্যাশ অন ডেলিভারি অর্ডার!
                  </p>
                  <p className="text-[11px] text-emerald-800 font-bold">
                    কোনো অগ্রিম পেমেন্ট বা TrxID লাগবে না। ডেলিভারির সময় সর্বমোট ৳{grandTotalPayable} টাকা পরিশোধ করবেন।
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('bkash')}
                      className={`py-2.5 rounded-xl border-2 transition-all flex items-center justify-center gap-2 ${paymentMethod === 'bkash' ? 'border-pink-500 bg-pink-50/80 text-pink-700 font-black shadow-sm' : 'border-slate-200 bg-white text-slate-600 font-bold'}`}
                    >
                      <span>🌸</span> bKash (বিকাশ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('nagad')}
                      className={`py-2.5 rounded-xl border-2 transition-all flex items-center justify-center gap-2 ${paymentMethod === 'nagad' ? 'border-orange-500 bg-orange-50/80 text-orange-700 font-black shadow-sm' : 'border-slate-200 bg-white text-slate-600 font-bold'}`}
                    >
                      <span>🍊</span> Nagad (নগদ)
                    </button>
                  </div>

                  {(() => {
                    const shopBkashNum = selectedShopObj?.bkash_number || selectedShopObj?.phone || '01518395772';
                    const shopNagadNum = selectedShopObj?.nagad_number || selectedShopObj?.phone || '01846800973';
                    const isShopOwnNum = Boolean(selectedShopObj?.bkash_number || selectedShopObj?.nagad_number || selectedShopObj?.phone);
                    return (
                      <div className="bg-white border border-slate-200 p-4 rounded-xl space-y-3">
                        <p className="text-[11px] text-slate-800 font-bold">
                          ১. {isShopOwnNum ? `${selectedShopObj?.shop_name}-এর নিজস্ব নাম্বারে` : 'নিচের নাম্বারে'} সর্বমোট <strong className="text-blue-700">৳{grandTotalPayable}</strong> টাকা Send Money / Payment করুন:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className={`p-2.5 rounded-xl border transition-all ${paymentMethod === 'bkash' ? 'bg-pink-50 border-pink-300 ring-2 ring-pink-300/50' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="text-[10px] font-black text-pink-700 flex items-center justify-between">
                              <span>🌸 বিকাশ ({selectedShopObj?.shop_name || 'Personal'}):</span>
                            </div>
                            <div className="text-xs font-mono font-black text-slate-900 mt-1 select-all tracking-wider">
                              {shopBkashNum}
                            </div>
                          </div>

                          <div className={`p-2.5 rounded-xl border transition-all ${paymentMethod === 'nagad' ? 'bg-orange-50 border-orange-300 ring-2 ring-orange-300/50' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="text-[10px] font-black text-orange-700 flex items-center justify-between">
                              <span>🍊 নগদ ({selectedShopObj?.shop_name || 'Personal'}):</span>
                            </div>
                            <div className="text-xs font-mono font-black text-slate-900 mt-1 select-all tracking-wider">
                              {shopNagadNum}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">যে নাম্বার থেকে টাকা পাঠিয়েছেন *</label>
                      <input
                        type="tel"
                        required={paymentMode === 'shop_mobile'}
                        value={senderNumber}
                        onChange={e => setSenderNumber(e.target.value)}
                        placeholder="০১৭XXXXXXXX"
                        className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">ট্রানজেকশন আইডি (TrxID) *</label>
                      <input
                        type="text"
                        required={paymentMode === 'shop_mobile'}
                        value={transactionId}
                        onChange={e => setTransactionId(e.target.value.toUpperCase())}
                        placeholder="E.g. XM98KSD13"
                        className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-mono font-bold outline-none focus:border-blue-500 text-slate-800"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Totals Breakdown */}
              <div className="bg-white border border-slate-200 p-3.5 rounded-xl space-y-1.5 text-[11px] font-bold text-slate-600">
                <div className="flex justify-between">
                  <span>পণ্য মূল্য:</span>
                  <span>৳{cartTotal}</span>
                </div>
                {checkoutDiscountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>কুপন ছাড় ({appliedCouponInfo?.code}):</span>
                    <span>-৳{checkoutDiscountAmount}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>ডেলিভারি চার্জ (দোকান):</span>
                  <span>৳{activeDeliveryFee}</span>
                </div>
                <div className={`flex justify-between ${expressDeliveryFee > 0 ? 'text-amber-700 font-black' : 'text-emerald-700'}`}>
                  <span>
                    ⏱️ ডেলিভারির সময় ({deliverySpeed === 'express_2h' ? '২ ঘণ্টার মধ্যে' : '১২-২৪ ঘণ্টার মধ্যে'}):
                  </span>
                  <span>{expressDeliveryFee > 0 ? `+৳${expressDeliveryFee}` : '৳০ (অতিরিক্ত চার্জ নেই)'}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-slate-900 pt-1.5 border-t border-slate-100">
                  <span>সর্বমোট বিল:</span>
                  <span className="text-blue-600">৳{grandTotalPayable}</span>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={placingOrder}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-2xl text-[11px] font-black uppercase tracking-widest shadow-xl shadow-blue-500/10 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {placingOrder
                ? "অর্ডার সাবমিট হচ্ছে..."
                : paymentMode === 'cod'
                  ? `💵 ৳${grandTotalPayable} ক্যাশ অন ডেলিভারিতে অর্ডার কনফার্ম করুন`
                  : `৳${grandTotalPayable} পেমেন্ট করে অর্ডার সম্পূর্ণ করুন`}
            </button>
          </form>
        </div>
      )}

      {/* 3. ORDER CONFIRMATION SCREEN */}
      {orderConfirmed && (
        <div className="bg-white border border-slate-100 p-6 sm:p-8 rounded-[32px] shadow-xl text-center space-y-5 animate-in zoom-in-95 duration-300">
          <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-500 mx-auto border-2 border-emerald-100">
            <CheckCircle2 size={36} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-black text-slate-800 uppercase tracking-wide">অর্ডারটি সফলভাবে সাবমিট হয়েছে!</h3>
            <p className="text-[11px] text-slate-500 font-bold max-w-sm mx-auto leading-relaxed">
              {confirmedOrderRecord?.shop
                ? `আপনার অর্ডারটি "${confirmedOrderRecord.shop.shop_name}" দোকানে পাঠানো হয়েছে। নিচের বাটনে চাপ দিয়ে সরাসরি দোকানদারের WhatsApp নাম্বারেও অর্ডার কপি পাঠাতে পারেন।`
                : 'আপনার অর্ডারটি প্রসেস করা হচ্ছে এবং দ্রুততম সময়ে ডেলিভারি করা হবে।'}
            </p>
          </div>

          <div className="bg-slate-50 p-4 rounded-2xl inline-block max-w-md w-full border text-left space-y-2">
            <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 uppercase tracking-wide border-b pb-2">
              <span>অর্ডার আইডি (Order ID):</span>
              <span className="font-black text-blue-600 tracking-wider font-mono">{orderConfirmed}</span>
            </div>
            {confirmedOrderRecord?.shop && (
              <div className="space-y-1 text-[11px] font-bold text-slate-700">
                <p>🏪 দোকান: <strong className="text-slate-900">{confirmedOrderRecord.shop.shop_name}</strong></p>
                <p>📞 দোকানের নাম্বার: <a href={`tel:${confirmedOrderRecord.shop.phone}`} className="text-blue-600 underline">{confirmedOrderRecord.shop.phone}</a></p>
                <a
                  href={getShopMapUrl(confirmedOrderRecord.shop)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-black pt-0.5"
                >
                  <MapPin size={12} /> ম্যাপে দোকানের লোকেশন দেখুন <ExternalLink size={10} />
                </a>
              </div>
            )}
            {confirmedOrderRecord?.order?.delivery_speed_label && (
              <div className="bg-amber-50 border border-amber-200 p-2.5 rounded-xl text-[11px] font-black text-amber-900">
                ⏱️ ডেলিভারির সময়: {confirmedOrderRecord.order.delivery_speed_label}
              </div>
            )}
            {confirmedOrderRecord?.order && (
              <div className="flex justify-between items-center text-xs font-black text-slate-800 pt-1">
                <span>সর্বমোট বিল (ডেলিভারি সহ):</span>
                <span className="text-emerald-700">৳{(confirmedOrderRecord.order.amount || 0) + (confirmedOrderRecord.order.shipping || 0)}</span>
              </div>
            )}
            <p className="text-[10px] text-slate-500 font-bold leading-normal pt-1 border-t">
              সহায়তা হটলাইন: ০১৩৫২৬৬৯১০০
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {confirmedOrderRecord?.shop && (
              <a
                href={buildWhatsAppHref(
                  confirmedOrderRecord.shop.whatsapp_number || confirmedOrderRecord.shop.phone,
                  buildOrderWhatsAppMessage(confirmedOrderRecord.order, undefined, 'clinic_confirmation'),
                  true
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3.5 rounded-2xl text-xs font-black inline-flex items-center gap-2 shadow-lg active:scale-95 transition-all"
              >
                <MessageSquare size={15} /> দোকানদারের WhatsApp-এ অর্ডার পাঠান ({confirmedOrderRecord.shop.phone})
              </a>
            )}
            <button
              onClick={() => { setOrderConfirmed(null); setConfirmedOrderRecord(null); setSubTab('browse'); }}
              className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-blue-500/10 active:scale-95 transition-all"
            >
              নতুন ঔষধ কিনুন
            </button>
          </div>
        </div>
      )}

      {/* 4. SHOPS LIST TAB & INDIVIDUAL SHOP STOREFRONT */}
      {subTab === 'shops' && !isCheckingOut && !orderConfirmed && (
        activeStorefrontShop ? (
          (() => {
            const theme = getShopTheme(activeStorefrontShop.theme_color);
            const customMeds: PharmacyProductItem[] = Array.isArray(activeStorefrontShop.medicines)
              ? activeStorefrontShop.medicines
              : [];
            const q = storefrontSearch.trim().toLowerCase();
            const filteredCustomMeds = customMeds.filter(
              m =>
                !q ||
                m.name.toLowerCase().includes(q) ||
                (m.bnName && m.bnName.toLowerCase().includes(q)) ||
                m.generic.toLowerCase().includes(q) ||
                m.unit.toLowerCase().includes(q)
            );
            const filteredMasterMeds = ALL_MEDICINES_DATA.filter(
              m =>
                !q ||
                m.name.toLowerCase().includes(q) ||
                m.bnName.toLowerCase().includes(q) ||
                (m.generic && m.generic.toLowerCase().includes(q))
            ).slice(0, q ? 24 : 8);

            return (
              <div className="space-y-5 animate-in fade-in duration-300">
                <button
                  type="button"
                  onClick={() => { setActiveStorefrontShopId(null); setStorefrontSearch(''); }}
                  className="inline-flex items-center gap-1.5 text-xs font-black text-slate-600 hover:text-blue-600 bg-slate-100 hover:bg-blue-50 px-3.5 py-2 rounded-xl transition-colors"
                >
                  <ArrowLeft size={14} /> সকল দোকানের তালিকায় ফিরে যান
                </button>

                {/* Customized Shop Header Banner */}
                <div className={`bg-gradient-to-br ${theme.gradient} text-white p-6 rounded-[32px] shadow-xl space-y-4`}>
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="bg-white/20 px-2.5 py-0.5 rounded-full text-[10px] font-black">
                          🏪 নিবন্ধিত ফার্মেসি স্টোর
                        </span>
                        {activeStorefrontShop.cod_enabled !== false && (
                          <span className="bg-emerald-400/25 border border-emerald-200/40 px-2.5 py-0.5 rounded-full text-[10px] font-black">
                            💵 ক্যাশ অন ডেলিভারি
                          </span>
                        )}
                      </div>
                      <h3 className="text-xl font-black tracking-tight">{activeStorefrontShop.shop_name}</h3>
                      {activeStorefrontShop.tagline && (
                        <p className="text-xs text-white/90 font-bold">{activeStorefrontShop.tagline}</p>
                      )}
                      {activeStorefrontShop.banner_note && (
                        <p className="text-[11px] bg-white/15 border border-white/20 px-3 py-1.5 rounded-xl font-bold inline-block">
                          📢 {activeStorefrontShop.banner_note}
                        </p>
                      )}
                    </div>

                    {activeStorefrontShop.coupon_code && (
                      <div className="bg-white/15 backdrop-blur-sm border border-white/25 p-3 rounded-2xl text-center shrink-0 space-y-1">
                        <p className="text-[9px] font-black uppercase text-white/80">দোকানের কুপন কোড</p>
                        <p className="text-sm font-mono font-black tracking-wider text-amber-300">
                          {activeStorefrontShop.coupon_code}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutCouponInput(activeStorefrontShop.coupon_code || '');
                            handleApplyCheckoutCoupon(activeStorefrontShop.coupon_code || '');
                          }}
                          className="bg-amber-400 hover:bg-amber-300 text-slate-900 text-[10px] font-black px-2.5 py-1 rounded-lg w-full"
                        >
                          🎟️ কুপন অ্যাপ্লাই করুন
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Clickable Location & Direct Numbers */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-white/20 text-xs font-bold">
                    <a
                      href={getShopMapUrl(activeStorefrontShop)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-white/15 hover:bg-white/25 p-2.5 rounded-xl flex items-start justify-between gap-2 transition-colors"
                    >
                      <span className="flex items-start gap-1.5">
                        <MapPin size={14} className="shrink-0 mt-0.5 text-amber-300" />
                        <span className="text-[11px] leading-snug">{activeStorefrontShop.address}</span>
                      </span>
                      <span className="bg-white text-slate-900 px-2 py-0.5 rounded-lg text-[9px] font-black shrink-0 inline-flex items-center gap-0.5">
                        ম্যাপ <ExternalLink size={9} />
                      </span>
                    </a>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`tel:${activeStorefrontShop.phone}`}
                        className="flex-1 bg-white/15 hover:bg-white/25 p-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-[11px] font-black"
                      >
                        <Phone size={13} /> {activeStorefrontShop.phone}
                      </a>
                      <a
                        href={buildWhatsAppHref(
                          activeStorefrontShop.whatsapp_number || activeStorefrontShop.phone,
                          `আসসালামু আলাইকুম, আমি ${activeStorefrontShop.shop_name} থেকে ঔষধ অর্ডার করতে চাই।`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 bg-emerald-500 hover:bg-emerald-600 p-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-[11px] font-black shadow-sm"
                      >
                        <MessageSquare size={13} /> WhatsApp
                      </a>
                      <a
                        href={getShopDirectionsUrl(activeStorefrontShop)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-white text-slate-900 hover:bg-blue-50 py-2 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-[11px] font-black"
                      >
                        <Navigation size={12} /> গুগল ম্যাপে সরাসরি দোকানে যাওয়ার রাস্তা দেখুন
                      </a>
                    </div>
                  </div>

                  {activeStorefrontShop.opening_hours && (
                    <p className="text-[10px] font-bold text-white/85 flex items-center gap-1">
                      <Clock size={11} /> খোলা: {activeStorefrontShop.opening_hours} • ডেলিভারি চার্জ: ৳{activeStorefrontShop.delivery_fee ?? 30}
                    </p>
                  )}
                </div>

                {/* Search Inside Shop */}
                <div className="relative">
                  <Search size={16} className="absolute left-4 top-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={storefrontSearch}
                    onChange={e => setStorefrontSearch(e.target.value)}
                    placeholder={`${activeStorefrontShop.shop_name} এর ঔষধ, জেনেরিক বা এক্সেসরিজ খুঁজুন...`}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-3 pl-10 pr-4 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>

                {/* Shop Owner's Self-Managed Medicines */}
                <div className="space-y-3">
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Pill size={14} className="text-blue-600" />
                    দোকানের নিজস্ব ঔষধ ও পণ্যের তালিকা ({filteredCustomMeds.length})
                  </h4>

                  {filteredCustomMeds.length === 0 ? (
                    <div className="bg-slate-50 border border-dashed border-slate-200 p-6 rounded-2xl text-center text-xs font-bold text-slate-400">
                      এই দোকানে এখনো নিজস্ব ঔষধ যোগ করা হয়নি, তবে নিচের ওয়েবসাইটের সকল ঔষধ ও মেডিকেল এক্সেসরিজ এই দোকান থেকে অর্ডার করা যাবে।
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredCustomMeds.map(med => (
                        <div key={med.id} className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm space-y-2 flex flex-col justify-between">
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className={`text-[9px] font-black px-2 py-0.5 rounded-md ${med.category === 'equipment' ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700'}`}>
                                  {med.category === 'equipment' ? '🩺 এক্সেসরিজ' : '💊 ঔষধ'}
                                </span>
                                <h5 className="text-sm font-black text-slate-900 mt-1">{med.bnName || med.name}</h5>
                              </div>
                              <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${med.inStock !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                                {med.inStock !== false ? 'স্টকে আছে' : 'স্টক শেষ'}
                              </span>
                            </div>
                            <p className="text-[11px] font-bold text-indigo-700">🧬 জেনেরিক: {med.generic}</p>
                            <p className="text-[11px] font-bold text-slate-500">
                              📦 প্যাকেট: {med.unit} {med.company ? `• 🏭 ${med.company}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                            <div>
                              <span className="text-base font-black text-emerald-600">৳{med.price}</span>
                              {med.originalPrice && med.originalPrice > med.price && (
                                <span className="text-[10px] line-through text-slate-400 ml-1">৳{med.originalPrice}</span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={med.inStock === false}
                              onClick={() => {
                                setSelectedShopId(activeStorefrontShop.id);
                                addToCart(toCartProduct(med, activeStorefrontShop.shop_name));
                              }}
                              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white px-3.5 py-2 rounded-xl text-[10px] font-black inline-flex items-center gap-1 shadow-sm"
                            >
                              <Plus size={12} /> {med.inStock === false ? 'স্টক নেই' : 'কার্টে যোগ করুন'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Also Order Any Website Medicine / Medical Accessory Through This Shop */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                    💊 ওয়েবসাইটের অন্যান্য ঔষধ ও মেডিকেল এক্সেসরিজ ({activeStorefrontShop.shop_name} থেকে অর্ডারযোগ্য)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredMasterMeds.map(prod => (
                      <div key={prod.id} className="bg-white border border-slate-100 p-3.5 rounded-2xl flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-black text-slate-900 truncate">{prod.bnName}</p>
                          <p className="text-[10px] font-bold text-slate-500 truncate">
                            {prod.generic} • {prod.unit}
                          </p>
                          <p className="text-xs font-black text-blue-600 mt-1">৳{prod.price}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedShopId(activeStorefrontShop.id);
                            addToCart(prod);
                          }}
                          className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-xl text-[10px] font-black shrink-0 inline-flex items-center gap-1"
                        >
                          <Plus size={11} /> অর্ডার কার্ট
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Floating Cart Inside Shop Storefront */}
                {cart.length > 0 && (
                  <div className="bg-slate-900 text-white p-5 rounded-[28px] shadow-2xl space-y-3 sticky bottom-3 z-20">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[10px] text-emerald-300 font-black">🏪 {activeStorefrontShop.shop_name} • {cart.reduce((a, b) => a + b.quantity, 0)}টি আইটেম</p>
                        <p className="text-base font-black">মোট: ৳{cartTotal}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            onOpenAuth();
                          } else {
                            setSelectedShopId(activeStorefrontShop.id);
                            setIsCheckingOut(true);
                          }
                        }}
                        className="bg-emerald-500 hover:bg-emerald-600 text-white px-5 py-3 rounded-2xl text-xs font-black inline-flex items-center gap-1.5 shadow-lg"
                      >
                        অর্ডার সম্পন্ন করুন <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        ) : (
        <div className="space-y-6 animate-in fade-in-50 duration-300">
          <div className="bg-gradient-to-br from-indigo-50/50 to-blue-50/50 border border-blue-100 p-5 rounded-3xl space-y-3">
            <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin size={14} className="text-blue-600" />
              আপনার নিকটবর্তী এলাকার দোকান নির্বাচন করুন
            </h4>
            
            <div className="relative">
              <select
                value={selectedDistrict}
                onChange={e => setSelectedDistrict(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none text-slate-800 focus:border-blue-500"
              >
                <option value="ALL">সকল জেলা (All Districts)</option>
                {DISTRICTS.map(d => (
                  <option key={d.id} value={d.id}>{d.name} ({d.nameEn})</option>
                ))}
              </select>
            </div>
          </div>

          {loadingShops ? (
            <div className="text-center py-12">
              <p className="text-xs font-bold text-slate-400">দোকান লোড হচ্ছে...</p>
            </div>
          ) : sortedShopsByDirectoryProximity.length === 0 ? (
            <div className="text-center py-12 bg-slate-50 rounded-3xl border border-dashed">
              <p className="text-xs font-bold text-slate-400">এই জেলায় এখনো কোনো ওষুধের দোকান নিবন্ধিত হয়নি।</p>
              <button 
                onClick={() => setSubTab('register')}
                className="mt-3 bg-blue-600 text-white px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider shadow-md hover:bg-blue-700 transition-all"
              >
                আপনার দোকান যোগ করুন
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sortedShopsByDirectoryProximity.map(shop => {
                const theme = getShopTheme(shop.theme_color);
                const customMedCount = Array.isArray(shop.medicines) ? shop.medicines.length : 0;
                const mapHref = getShopMapUrl(shop);

                return (
                <div key={shop.id} className="bg-white border border-slate-100/90 rounded-3xl hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between">
                  {/* Top Theme Strip */}
                  <div className={`bg-gradient-to-r ${theme.gradient} text-white px-5 py-3.5 space-y-1`}>
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <h4 className="text-sm font-black tracking-tight leading-snug">{shop.shop_name}</h4>
                      {shop.proximityScore >= 200 ? (
                        <span className="text-[8px] bg-white/25 text-white font-black px-2 py-0.5 rounded-full">
                          📍 ইউনিয়ন (কাছেই)
                        </span>
                      ) : shop.proximityScore >= 50 ? (
                        <span className="text-[8px] bg-white/25 text-white font-black px-2 py-0.5 rounded-full">
                          🏢 আপনার উপজেলা
                        </span>
                      ) : shop.proximityScore >= 10 ? (
                        <span className="text-[8px] bg-white/25 text-white font-black px-2 py-0.5 rounded-full">
                          🗺️ আপনার জেলা
                        </span>
                      ) : null}
                    </div>
                    {shop.tagline && <p className="text-[10px] text-white/90 font-bold">{shop.tagline}</p>}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[9px] font-black">
                      <span className="bg-white/20 px-2 py-0.5 rounded-md">{shop.district}</span>
                      <span className="bg-white/20 px-2 py-0.5 rounded-md">💊 {customMedCount}টি নিজস্ব পণ্য</span>
                      {shop.coupon_code && (
                        <span className="bg-amber-400 text-slate-900 px-2 py-0.5 rounded-md">🎟️ {shop.coupon_code}</span>
                      )}
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                  {/* Clickable Location Link (Opens Google Maps directly) */}
                  <div className="space-y-2">
                    <a
                      href={mapHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start justify-between gap-2 p-2.5 rounded-xl bg-blue-50/70 hover:bg-blue-100/80 border border-blue-100 transition-colors"
                      title="ম্যাপে দোকানটি দেখতে ক্লিক করুন"
                    >
                      <span className="text-[10.5px] text-slate-700 font-bold flex items-start gap-1.5">
                        <MapPin size={13} className="text-blue-600 mt-0.5 shrink-0" />
                        <span className="group-hover:text-blue-800">{shop.address}</span>
                      </span>
                      <span className="bg-blue-600 text-white text-[9px] font-black px-2 py-1 rounded-lg shrink-0 inline-flex items-center gap-0.5 shadow-xs">
                        ম্যাপ <ExternalLink size={9} />
                      </span>
                    </a>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a 
                        href={`tel:${shop.phone}`}
                        className="text-[11px] text-blue-600 font-black flex items-center gap-1 hover:underline"
                      >
                        <Phone size={12} className="text-blue-500 shrink-0" />
                        <span>{shop.phone}</span>
                      </a>
                      <div className="flex items-center gap-1.5">
                        {shop.cod_enabled !== false && (
                          <span className="text-[9px] font-black bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-md border border-emerald-200">
                            💵 COD
                          </span>
                        )}
                        <a
                          href={buildWhatsAppHref(
                            shop.whatsapp_number || shop.phone,
                            `আসসালামু আলাইকুম, আমি ${shop.shop_name} থেকে ঔষধ নিতে চাই।`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[9px] font-black bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-lg inline-flex items-center gap-1"
                        >
                          <MessageSquare size={10} /> WhatsApp
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Visit Shop Storefront CTA */}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStorefrontShopId(shop.id);
                      setSelectedShopId(shop.id);
                    }}
                    className={`w-full py-2.5 rounded-xl text-white text-xs font-black bg-gradient-to-r ${theme.gradient} hover:opacity-95 shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5`}
                  >
                    <ShoppingBag size={13} /> দোকানের ঔষধ দেখুন ও সরাসরি অর্ডার করুন
                  </button>

                  {/* Review Summaries */}
                  {(() => {
                    const shopReviews = reviews.filter(r => r.shop_id === shop.id);
                    const goodCount = shopReviews.filter(r => r.is_good).length;
                    const badCount = shopReviews.filter(r => !r.is_good).length;
                    const totalRating = shopReviews.reduce((sum, r) => sum + (r.rating || 0), 0);
                    const avgRating = shopReviews.length > 0 ? (totalRating / shopReviews.length).toFixed(1) : '0.0';

                    return (
                      <div className="space-y-3 pt-2.5 border-t border-slate-50">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                          <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg">
                            <Star size={11} className="text-amber-500 fill-amber-500" />
                            <span className="text-slate-800 font-extrabold">{avgRating}</span> ({shopReviews.length} রিভিউ)
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-emerald-600 flex items-center gap-0.5 font-extrabold"><ThumbsUp size={10} /> {goodCount}</span>
                            <span className="text-rose-500 flex items-center gap-0.5 font-extrabold"><ThumbsDown size={10} /> {badCount}</span>
                          </span>
                        </div>

                        <button
                          onClick={() => {
                            if (expandedShopReviewsId === shop.id) {
                              setExpandedShopReviewsId(null);
                            } else {
                              setExpandedShopReviewsId(shop.id);
                              setNewReviewComment('');
                              setNewReviewRating(5);
                              setNewReviewIsGood(true);
                            }
                          }}
                          className="w-full py-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl text-[9px] font-black uppercase tracking-wider text-slate-600 transition-colors flex items-center justify-center gap-1 border border-slate-100"
                        >
                          <MessageSquare size={11} />
                          {expandedShopReviewsId === shop.id ? 'রিভিউ বন্ধ করুন' : 'রিভিউসমূহ ও মতামত দিন'}
                        </button>

                        {expandedShopReviewsId === shop.id && (
                          <div className="bg-slate-50/50 p-3 rounded-2xl border border-slate-100 space-y-4 text-left animate-in fade-in-30 duration-200">
                            {/* New Review Form */}
                            <div className="space-y-3 border-b border-dashed border-slate-200 pb-4">
                              <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">✍️ আপনার মতামত ও রিভিউ দিন</h5>
                              
                              {user ? (
                                <div className="space-y-2.5">
                                  {/* Good/Bad Selectors */}
                                  <div className="grid grid-cols-2 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setNewReviewIsGood(true)}
                                      className={`py-1.5 px-3 rounded-lg text-[9px] font-black uppercase flex items-center justify-center gap-1 transition-all border ${
                                        newReviewIsGood 
                                          ? 'bg-emerald-50 border-emerald-500 text-emerald-700' 
                                          : 'bg-white border-slate-100 text-slate-500 hover:bg-slate-100'
                                      }`}
                                    >
                                      <ThumbsUp size={10} /> ভালো (Good)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setNewReviewIsGood(false)}
                                      className={`py-1.5 px-3 rounded-lg text-[9px] font-black uppercase flex items-center justify-center gap-1 transition-all border ${
                                        !newReviewIsGood 
                                          ? 'bg-rose-50 border-rose-500 text-rose-700' 
                                          : 'bg-white border-slate-100 text-slate-500 hover:bg-slate-100'
                                      }`}
                                    >
                                      <ThumbsDown size={10} /> মন্দ (Bad)
                                    </button>
                                  </div>

                                  {/* Star Rating Selector */}
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[9px] font-black uppercase text-slate-400">রেটিং:</span>
                                    <div className="flex gap-0.5">
                                      {[1, 2, 3, 4, 5].map(star => (
                                        <button
                                          type="button"
                                          key={star}
                                          onClick={() => setNewReviewRating(star)}
                                          className="p-0.5 transition-all active:scale-125"
                                        >
                                          <Star 
                                            size={13} 
                                            className={`${star <= newReviewRating ? 'text-amber-400 fill-amber-400' : 'text-slate-200'}`} 
                                          />
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Comment input */}
                                  <textarea
                                    rows={2}
                                    value={newReviewComment}
                                    onChange={e => setNewReviewComment(e.target.value)}
                                    placeholder="দোকানের সেবা, ঔষধের গুণগত মান ও আচরণ কেমন ছিল? এখানে লিখুন..."
                                    className="w-full bg-white p-2.5 rounded-xl border border-slate-200 text-[11px] font-bold outline-none focus:border-blue-500 text-slate-800"
                                  />

                                  <button
                                    type="button"
                                    disabled={submittingReview}
                                    onClick={() => handleSubmitReview(shop.id)}
                                    className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all disabled:opacity-55 shadow-md flex items-center justify-center gap-1"
                                  >
                                    {submittingReview ? 'সাবমিট হচ্ছে...' : 'রিভিউ সাবমিট করুন'}
                                  </button>
                                </div>
                              ) : (
                                <div className="text-center py-2.5 bg-slate-100/50 rounded-xl border border-slate-200 border-dashed">
                                  <p className="text-[9px] font-bold text-slate-500">মতামত দিতে দয়া করে প্রথমে লগইন করুন।</p>
                                  <button
                                    type="button"
                                    onClick={onOpenAuth}
                                    className="mt-1 bg-blue-50 hover:bg-blue-100 text-blue-600 font-black text-[8px] uppercase tracking-wider px-2.5 py-1 rounded"
                                  >
                                    লগইন করুন
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Reviews List */}
                            <div className="space-y-2.5">
                              <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">💬 গ্রাহকদের মন্তব্যসমূহ ({shopReviews.length})</h5>
                              
                              {shopReviews.length === 0 ? (
                                <p className="text-[10px] text-slate-400 font-bold italic text-center py-2">এখনো কোনো রিভিউ দেওয়া হয়নি।</p>
                              ) : (
                                <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                                  {shopReviews.map(rev => (
                                    <div key={rev.id} className="bg-white p-2.5 rounded-xl border border-slate-100 text-[10px] space-y-1.5 relative">
                                      <div className="flex justify-between items-start gap-1">
                                        <div>
                                          <p className="font-extrabold text-slate-800 leading-none">{rev.user_name}</p>
                                          <p className="text-[8px] text-slate-400 font-bold mt-1">
                                            {(() => {
                                              try {
                                                const d = new Date(rev.created_at);
                                                return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
                                              } catch(e) {
                                                return rev.created_at;
                                              }
                                            })()}
                                          </p>
                                        </div>
                                        <div className="flex flex-col items-end gap-1 shrink-0">
                                          <span className={`text-[8px] px-1.5 py-0.5 rounded-full font-black ${
                                            rev.is_good 
                                              ? 'bg-emerald-50 text-emerald-700' 
                                              : 'bg-rose-50 text-rose-700'
                                          }`}>
                                            {rev.is_good ? '👍 ভালো' : '👎 মন্দ'}
                                          </span>
                                          <span className="flex gap-0.5">
                                            {Array.from({ length: rev.rating || 5 }).map((_, i) => (
                                              <Star key={i} size={8} className="text-amber-400 fill-amber-400" />
                                            ))}
                                          </span>
                                        </div>
                                      </div>
                                      
                                      <p className="text-slate-600 font-medium leading-normal bg-slate-50/50 p-2 rounded-lg mt-1 italic">
                                        "{rev.comment}"
                                      </p>

                                      {user && user.uid === rev.user_id && (
                                        <button
                                          onClick={() => handleDeleteReview(rev.id)}
                                          className="absolute bottom-1 right-1 text-slate-400 hover:text-rose-500 p-1 transition-colors"
                                          title="মুছে ফেলুন"
                                        >
                                          <Trash2 size={11} />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
        )
      )}

      {/* 5. SHOP OWNER CUSTOMIZATION, CATALOG CRUD & 5% COMMISSION PORTAL */}
      {subTab === 'my_shop' && !isCheckingOut && !orderConfirmed && (
        <PharmacyOwnerPanel
          user={user}
          profile={profile}
          db={db}
          shops={shops}
          onRefreshShops={fetchShops}
          onOpenAuth={onOpenAuth}
          onGoToRegister={() => setSubTab('register')}
          onPreviewStorefront={(shopId) => {
            setActiveStorefrontShopId(shopId);
            setSelectedShopId(shopId);
            setSubTab('shops');
          }}
        />
      )}

      {/* 6. SHOP REGISTER TAB */}
      {subTab === 'register' && !isCheckingOut && !orderConfirmed && (
        <div className="bg-white border border-slate-100 p-6 rounded-[32px] shadow-xl space-y-6 animate-in slide-in-from-bottom-6">
          <div className="space-y-1.5 border-b pb-4">
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <PlusCircle size={16} className="text-blue-600" />
              ওষুধের দোকান/ফার্মেসি নিবন্ধন করুন
            </h3>
            <p className="text-[10px] text-slate-400 font-bold leading-normal">
              নিবন্ধনের পর আপনি দোকান নিজের মতো সাজাতে পারবেন, ঔষধের নাম/জেনেরিক/দাম/প্যাকেট সাইজ যুক্ত-এডিট-ডিলিট করতে পারবেন এবং প্রতি পণ্যে ৫% কমিশন পাবেন।
            </p>
          </div>

          {registerSuccess ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-500 mx-auto">
                <CheckCircle2 size={24} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-black text-slate-800">দোকানটি সফলভাবে নিবন্ধিত হয়েছে!</p>
                <p className="text-[10px] text-slate-500 font-bold">এখন 'আমার দোকান' ট্যাব থেকে আপনার দোকান সাজান এবং ঔষধের তালিকা যুক্ত করুন।</p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  onClick={() => { setRegisterSuccess(false); setSubTab('my_shop'); }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-md"
                >
                  ⚙️ দোকান সাজান ও ঔষধ যোগ করুন
                </button>
                <button
                  onClick={() => { setRegisterSuccess(false); setSubTab('shops'); }}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                >
                  দোকান লিস্ট দেখুন
                </button>
                <button
                  onClick={() => setRegisterSuccess(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                >
                  অন্য দোকান যোগ করুন
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleRegisterShop} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">দোকানের নাম (Shop Name)</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={e => setShopName(e.target.value)}
                  placeholder="যেমন: মা ফার্মেসি, সেবা ড্রাগ হাউস"
                  className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">মোবাইল নাম্বার (যোগাযোগের জন্য)</label>
                  <input
                    type="tel"
                    required
                    value={shopPhone}
                    onChange={e => setShopPhone(e.target.value)}
                    placeholder="০১XXXXXXXXX"
                    className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">জেলা নির্বাচন করুন (District)</label>
                  <select
                    required
                    value={shopDistrict}
                    onChange={e => {
                      setShopDistrict(e.target.value);
                      setShopUpazila('');
                      setShopUnion('');
                    }}
                    className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                  >
                    <option value="Nilphamari">নীলফামারী (Nilphamari)</option>
                    <option value="Panchagarh">পঞ্চগড় (Panchagarh)</option>
                    <option value="Dhaka">ঢাকা (Dhaka)</option>
                    <option value="Chattogram">চট্টগ্রাম (Chattogram)</option>
                    <option value="Sylhet">সিলেট (Sylhet)</option>
                    <option value="Rajshahi">রাজশাহী (Rajshahi)</option>
                    <option value="Khulna">খুলনা (Khulna)</option>
                    <option value="Barishal">বরিশাল (Barishal)</option>
                    <option value="Rangpur">রংপুর (Rangpur)</option>
                    <option value="Mymensingh">ময়মনসিংহ (Mymensingh)</option>
                  </select>
                </div>
              </div>

              {/* Upazila Selection */}
              {(() => {
                const upazilas = ALL_DISTRICTS_DATA[shopDistrict]?.upazilas || [];
                const selectedUpaObj = upazilas.find(u => u.id === shopUpazila || u.name === shopUpazila);
                const unions = selectedUpaObj?.unions || [];

                return (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">উপজেলা (Upazila)</label>
                        {selectedUpaObj?.name && (
                          <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Check size={10} /> {selectedUpaObj.name}
                          </span>
                        )}
                      </div>
                      <select
                        required
                        value={shopUpazila}
                        onChange={e => {
                          setShopUpazila(e.target.value);
                          setShopUnion('');
                        }}
                        className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                      >
                        <option value="">উপজেলা নির্বাচন করুন (অথবা ফিল্টার বাটন চাপুন)</option>
                        {upazilas.map(u => (
                          <option key={u.id} value={u.id}>{u.name}</option>
                        ))}
                      </select>

                      {/* Clickable Upazila Pills */}
                      {upazilas.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {upazilas.map(u => {
                            const isSelected = shopUpazila === u.id || shopUpazila === u.name;
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  setShopUpazila(u.id);
                                  setShopUnion('');
                                }}
                                className={`text-[10.5px] font-bold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer active:scale-95 ${
                                  isSelected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {isSelected && <Check size={10} />}
                                {u.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Union Selection */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">ইউনিয়ন / পৌরসভা (Union/Municipality)</label>
                        {shopUnion && (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Check size={10} /> {shopUnion}
                          </span>
                        )}
                      </div>
                      <select
                        required
                        value={shopUnion}
                        onChange={e => setShopUnion(e.target.value)}
                        disabled={!shopUpazila}
                        className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800 disabled:opacity-50"
                      >
                        <option value="">
                          {shopUpazila ? 'ইউনিয়ন/পৌরসভা নির্বাচন করুন (অথবা নিচে ফিল্টার বোতামে চাপুন)' : 'প্রথমে উপজেলা নির্বাচন করুন'}
                        </option>
                        {unions.map(un => (
                          <option key={un.id} value={un.name}>{un.name}</option>
                        ))}
                      </select>

                      {/* Clickable Union Pills */}
                      {unions.length > 0 && (
                        <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 p-2 bg-slate-50 border border-slate-100 rounded-xl">
                          {unions.map(un => {
                            const isSelected = shopUnion === un.name;
                            return (
                              <button
                                key={un.id}
                                type="button"
                                onClick={() => setShopUnion(un.name)}
                                className={`text-[10.5px] font-bold px-2.5 py-1.5 rounded-lg border transition-all flex items-center gap-1 cursor-pointer active:scale-95 ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {isSelected && <Check size={10} />}
                                {un.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Village/Road/Para/Mahalla text input */}
              <div className="space-y-1">
                <label className="text-[9px] font-black text-slate-500 uppercase tracking-wide">গ্রাম, পাড়া বা বাজার এলাকা (Village/Para/Market Area)</label>
                <input
                  type="text"
                  required
                  value={shopVillage}
                  onChange={e => setShopVillage(e.target.value)}
                  placeholder="যেমন: চৌরঙ্গী মোড় (হাসপাতাল সড়ক সংলগ্ন) বা সোনারায় বাজার"
                  className="w-full bg-slate-50 border border-slate-200/60 rounded-xl py-2.5 px-3.5 text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-800"
                />
              </div>

              {/* Extra Shop Payment, Coupon, Theme & Map Location Fields */}
              <div className="bg-slate-50 border border-slate-200/80 p-4 rounded-2xl space-y-3">
                <p className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Palette size={13} className="text-blue-600" /> দোকানের পেমেন্ট, কুপন (৫% কমিশন) ও ম্যাপ লোকেশন (ঐচ্ছিক)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={shopTagline}
                    onChange={e => setShopTagline(e.target.value)}
                    placeholder="দোকানের স্লোগান (যেমন: বিশ্বস্ত ঔষধের ভান্ডার)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none text-slate-800"
                  />
                  <input
                    type="text"
                    value={shopCouponCode}
                    onChange={e => setShopCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                    placeholder="নিজস্ব কুপন কোড (ফাঁকা রাখলে অটো তৈরি হবে)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-mono font-black uppercase outline-none text-slate-800"
                  />
                  <input
                    type="tel"
                    value={shopBkash}
                    onChange={e => setShopBkash(e.target.value)}
                    placeholder="নিজস্ব বিকাশ নাম্বার (যদি থাকে)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none text-slate-800"
                  />
                  <input
                    type="tel"
                    value={shopNagad}
                    onChange={e => setShopNagad(e.target.value)}
                    placeholder="নিজস্ব নগদ নাম্বার (যদি থাকে)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none text-slate-800"
                  />
                  <input
                    type="tel"
                    value={shopWhatsapp}
                    onChange={e => setShopWhatsapp(e.target.value)}
                    placeholder="WhatsApp নাম্বার (ফাঁকা রাখলে মূল নাম্বার)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none text-slate-800"
                  />
                  <input
                    type="number"
                    min="0"
                    value={shopDeliveryFee}
                    onChange={e => setShopDeliveryFee(e.target.value)}
                    placeholder="ডেলিভারি চার্জ (৳৩০)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none text-slate-800"
                  />
                </div>

                {/* Theme color mini picker */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black text-slate-600 mr-1">দোকানের থিম:</span>
                  {Object.values(SHOP_THEMES).map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShopThemeColor(t.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition-all ${
                        shopThemeColor === t.id ? 'border-slate-900 bg-white shadow-sm' : 'border-slate-200 bg-slate-100 opacity-75'
                      }`}
                    >
                      <span className={`inline-block w-2.5 h-2.5 rounded-full bg-gradient-to-r ${t.gradient} mr-1 align-middle`} />
                      {t.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-xs font-black text-emerald-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shopCodEnabled}
                    onChange={e => setShopCodEnabled(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  💵 ক্যাশ অন ডেলিভারি (হাতে পেয়ে টাকা) চালু রাখুন
                </label>

                {/* Map location */}
                <div className="bg-blue-50/70 border border-blue-200 p-3 rounded-xl space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black text-blue-900 flex items-center gap-1">
                      <MapPin size={12} /> দোকানের ম্যাপ লোকেশন পিন করুন
                    </span>
                    <button
                      type="button"
                      onClick={handleDetectRegistrationGps}
                      disabled={detectingRegGps}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1"
                    >
                      <Navigation size={11} /> {detectingRegGps ? 'লোকেশন নেওয়া হচ্ছে...' : '📍 বর্তমান GPS লোকেশন নিন'}
                    </button>
                  </div>
                  <input
                    type="url"
                    value={shopMapUrl}
                    onChange={e => setShopMapUrl(e.target.value)}
                    placeholder="Google Maps শেয়ার লিংক দিন (অথবা উপরের GPS বাটনে চাপুন)"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none text-slate-800"
                  />
                  {(shopLatitude || shopLongitude) && (
                    <p className="text-[10px] font-mono font-bold text-emerald-700">
                      ✓ GPS সংযুক্ত: {shopLatitude}, {shopLongitude}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={registering}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl shadow-blue-500/10 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                {registering ? "নিবন্ধন হচ্ছে..." : "ফার্মেসি নিবন্ধন সম্পন্ন করুন"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
