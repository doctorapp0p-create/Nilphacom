import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  updateDoc
} from 'firebase/firestore';
import {
  CheckCircle2,
  Coins,
  Copy,
  Edit3,
  ExternalLink,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Palette,
  Phone,
  Pill,
  Plus,
  Save,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import { Order, PharmacyProductItem, PharmacyStore, UserRole } from '../../types';
import { runWithServiceOperatorFirestore } from '../../services/firebase';
import { generateShopCouponCode, getShopMapUrl, getShopTheme, SHOP_THEMES } from '../utils/pharmacyMaps';
import { buildOrderWhatsAppMessage, buildWhatsAppHref } from '../utils/orderWhatsApp';

interface PharmacyOwnerPanelProps {
  user: any;
  profile: any;
  db: any;
  shops: PharmacyStore[];
  onRefreshShops: () => Promise<void> | void;
  onOpenAuth: () => void;
  onGoToRegister: () => void;
  onPreviewStorefront: (shopId: string) => void;
}

const MEDICINE_FORM_TYPES = [
  'Tablet (ট্যাবলেট)',
  'Capsule (ক্যাপসুল)',
  'Syrup (সিরাপ)',
  'Injection (ইনজেকশন)',
  'Drop (ড্রপ)',
  'Ointment / Cream (মলম)',
  'Inhaler (ইনহেলার)',
  'Powder / Saline (পাউডার)',
  'Medical Accessories (মেডিকেল সামগ্রী)',
  'Other (অন্যান্য)'
];

export function PharmacyOwnerPanel({
  user,
  profile,
  db,
  shops,
  onRefreshShops,
  onOpenAuth,
  onGoToRegister,
  onPreviewStorefront
}: PharmacyOwnerPanelProps) {
  const isAdmin = profile?.role === UserRole.ADMIN || profile?.role === UserRole.MODERATOR;

  const manageableShops = useMemo(() => {
    if (!user) return [];
    if (isAdmin) return shops;
    return shops.filter((s) => s.owner_id === user.uid);
  }, [shops, user, isAdmin]);

  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [innerTab, setInnerTab] = useState<'customize' | 'medicines' | 'orders'>('medicines');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (manageableShops.length > 0 && !manageableShops.some((s) => s.id === selectedShopId)) {
      setSelectedShopId(manageableShops[0].id);
    }
  }, [manageableShops, selectedShopId]);

  const activeShop = useMemo(
    () => manageableShops.find((s) => s.id === selectedShopId) || null,
    [manageableShops, selectedShopId]
  );

  // --- Shop Customization State ---
  const [editName, setEditName] = useState('');
  const [editTagline, setEditTagline] = useState('');
  const [editBannerNote, setEditBannerNote] = useState('');
  const [editThemeColor, setEditThemeColor] = useState<NonNullable<PharmacyStore['theme_color']>>('blue');
  const [editOpeningHours, setEditOpeningHours] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editBkash, setEditBkash] = useState('');
  const [editNagad, setEditNagad] = useState('');
  const [editCodEnabled, setEditCodEnabled] = useState(true);
  const [editDeliveryFee, setEditDeliveryFee] = useState('30');
  const [editAddress, setEditAddress] = useState('');
  const [editMapUrl, setEditMapUrl] = useState('');
  const [editLatitude, setEditLatitude] = useState('');
  const [editLongitude, setEditLongitude] = useState('');
  const [editCouponCode, setEditCouponCode] = useState('');
  const [editCouponDiscount, setEditCouponDiscount] = useState('5');
  const [savingShop, setSavingShop] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);

  useEffect(() => {
    if (!activeShop) return;
    setEditName(activeShop.shop_name || '');
    setEditTagline(activeShop.tagline || '');
    setEditBannerNote(activeShop.banner_note || '');
    setEditThemeColor(activeShop.theme_color || 'blue');
    setEditOpeningHours(activeShop.opening_hours || 'সকাল ৮টা - রাত ১১টা (প্রতিদিন)');
    setEditPhone(activeShop.phone || '');
    setEditWhatsapp(activeShop.whatsapp_number || activeShop.phone || '');
    setEditBkash(activeShop.bkash_number || '');
    setEditNagad(activeShop.nagad_number || '');
    setEditCodEnabled(activeShop.cod_enabled !== false);
    setEditDeliveryFee(String(activeShop.delivery_fee ?? 30));
    setEditAddress(activeShop.address || '');
    setEditMapUrl(activeShop.map_url || '');
    setEditLatitude(activeShop.latitude !== undefined ? String(activeShop.latitude) : '');
    setEditLongitude(activeShop.longitude !== undefined ? String(activeShop.longitude) : '');
    setEditCouponCode(activeShop.coupon_code || generateShopCouponCode(activeShop.shop_name, activeShop.id.slice(-4)));
    setEditCouponDiscount(String(activeShop.coupon_discount_percent ?? 5));
  }, [activeShop]);

  // --- Medicine Catalog CRUD State ---
  const [medSearch, setMedSearch] = useState('');
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [showMedForm, setShowMedForm] = useState(false);
  const [medName, setMedName] = useState('');
  const [medBnName, setMedBnName] = useState('');
  const [medGeneric, setMedGeneric] = useState('');
  const [medPrice, setMedPrice] = useState('');
  const [medOriginalPrice, setMedOriginalPrice] = useState('');
  const [medUnit, setMedUnit] = useState('১০ পিস পাতা');
  const [medCompany, setMedCompany] = useState('');
  const [medCategory, setMedCategory] = useState<'medicine' | 'equipment'>('medicine');
  const [medType, setMedType] = useState(MEDICINE_FORM_TYPES[0]);
  const [medDescription, setMedDescription] = useState('');
  const [medInStock, setMedInStock] = useState(true);
  const [savingMed, setSavingMed] = useState(false);

  // --- Orders & 5% Commission State ---
  const [shopOrders, setShopOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const updateShopDoc = async (shopId: string, payload: Record<string, any>) => {
    const cleanPayload = Object.fromEntries(
      Object.entries({ ...payload, updated_at: new Date().toISOString() }).filter(([, v]) => v !== undefined)
    );
    try {
      await updateDoc(doc(db, 'pharmacy_stores', shopId), cleanPayload);
    } catch (err) {
      await runWithServiceOperatorFirestore(async (serviceDb) => {
        await updateDoc(doc(serviceDb, 'pharmacy_stores', shopId), cleanPayload);
      });
    }
    await onRefreshShops();
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      showToast('error', 'আপনার ব্রাউজারে GPS লোকেশন সাপোর্ট নেই।');
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setEditLatitude(String(lat));
        setEditLongitude(String(lng));
        if (!editMapUrl) {
          setEditMapUrl(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
        }
        setDetectingGps(false);
        showToast('success', 'বর্তমান GPS লোকেশন সফলভাবে যুক্ত হয়েছে! সেভ বাটনে ক্লিক করুন।');
      },
      () => {
        setDetectingGps(false);
        showToast('error', 'GPS লোকেশন পাওয়া যায়নি। দয়া করে ব্রাউজার লোকেশন পারমিশন দিন অথবা Google Maps লিংক দিন।');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    if (!editName.trim() || !editPhone.trim()) {
      showToast('error', 'দোকানের নাম ও মোবাইল নাম্বার আবশ্যক।');
      return;
    }

    setSavingShop(true);
    try {
      const parsedLat = editLatitude.trim() ? Number(editLatitude.trim()) : undefined;
      const parsedLng = editLongitude.trim() ? Number(editLongitude.trim()) : undefined;
      const cleanCoupon = (editCouponCode || generateShopCouponCode(editName, activeShop.id.slice(-4)))
        .trim()
        .toUpperCase()
        .replace(/\s+/g, '');

      await updateShopDoc(activeShop.id, {
        shop_name: editName.trim(),
        tagline: editTagline.trim(),
        banner_note: editBannerNote.trim(),
        theme_color: editThemeColor,
        opening_hours: editOpeningHours.trim(),
        phone: editPhone.trim(),
        whatsapp_number: (editWhatsapp || editPhone).trim(),
        bkash_number: editBkash.trim(),
        nagad_number: editNagad.trim(),
        cod_enabled: editCodEnabled,
        delivery_fee: Math.max(0, Number(editDeliveryFee) || 0),
        address: editAddress.trim(),
        map_url: editMapUrl.trim(),
        latitude: parsedLat !== undefined && !Number.isNaN(parsedLat) ? parsedLat : null,
        longitude: parsedLng !== undefined && !Number.isNaN(parsedLng) ? parsedLng : null,
        coupon_code: cleanCoupon,
        coupon_discount_percent: Math.min(20, Math.max(0, Number(editCouponDiscount) || 0)),
        commission_rate: 5
      });
      showToast('success', 'দোকানের সাজসজ্জা, পেমেন্ট ও ম্যাপ লোকেশন সেভ হয়েছে!');
    } catch (err) {
      console.error('Error saving shop customization:', err);
      showToast('error', 'দোকানের তথ্য আপডেট করতে সমস্যা হয়েছে।');
    } finally {
      setSavingShop(false);
    }
  };

  // --- Medicine Form Helpers ---
  const resetMedForm = () => {
    setEditingMedId(null);
    setShowMedForm(false);
    setMedName('');
    setMedBnName('');
    setMedGeneric('');
    setMedPrice('');
    setMedOriginalPrice('');
    setMedUnit('১০ পিস পাতা');
    setMedCompany('');
    setMedCategory('medicine');
    setMedType(MEDICINE_FORM_TYPES[0]);
    setMedDescription('');
    setMedInStock(true);
  };

  const openEditMedicine = (item: PharmacyProductItem) => {
    setEditingMedId(item.id);
    setMedName(item.name || '');
    setMedBnName(item.bnName || '');
    setMedGeneric(item.generic || '');
    setMedPrice(String(item.price || ''));
    setMedOriginalPrice(item.originalPrice ? String(item.originalPrice) : '');
    setMedUnit(item.unit || '১০ পিস পাতা');
    setMedCompany(item.company || '');
    setMedCategory(item.category || 'medicine');
    setMedType(item.type || MEDICINE_FORM_TYPES[0]);
    setMedDescription(item.description || '');
    setMedInStock(item.inStock !== false);
    setShowMedForm(true);
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    if (!medName.trim() || !medGeneric.trim() || !medPrice || !medUnit.trim()) {
      showToast('error', 'ওষুধের নাম, জেনেরিক নাম, দাম ও প্যাকেটের সাইজ লিখুন।');
      return;
    }

    const numericPrice = Math.max(1, Number(medPrice) || 0);
    const numericOriginal = medOriginalPrice ? Math.max(numericPrice, Number(medOriginalPrice) || 0) : undefined;
    const nowIso = new Date().toISOString();

    const currentMeds: PharmacyProductItem[] = Array.isArray(activeShop.medicines) ? [...activeShop.medicines] : [];

    let updatedMeds: PharmacyProductItem[];
    if (editingMedId) {
      updatedMeds = currentMeds.map((m) =>
        m.id === editingMedId
          ? {
              ...m,
              name: medName.trim(),
              bnName: (medBnName || medName).trim(),
              generic: medGeneric.trim(),
              price: numericPrice,
              ...(numericOriginal ? { originalPrice: numericOriginal } : {}),
              unit: medUnit.trim(),
              company: medCompany.trim() || 'স্থানীয় স্টক',
              category: medCategory,
              type: medType,
              description: medDescription.trim(),
              inStock: medInStock,
              updatedAt: nowIso
            }
          : m
      );
    } else {
      const newItem: PharmacyProductItem = {
        id: `med_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: medName.trim(),
        bnName: (medBnName || medName).trim(),
        generic: medGeneric.trim(),
        price: numericPrice,
        ...(numericOriginal ? { originalPrice: numericOriginal } : {}),
        unit: medUnit.trim(),
        company: medCompany.trim() || 'স্থানীয় স্টক',
        category: medCategory,
        type: medType,
        description: medDescription.trim(),
        inStock: medInStock,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      updatedMeds = [newItem, ...currentMeds];
    }

    setSavingMed(true);
    try {
      await updateShopDoc(activeShop.id, { medicines: updatedMeds });
      showToast('success', editingMedId ? 'ওষুধের তথ্য আপডেট হয়েছে!' : 'নতুন ওষুধ আপনার দোকানে যুক্ত হয়েছে!');
      resetMedForm();
    } catch (err) {
      console.error('Error saving shop medicine:', err);
      showToast('error', 'ওষুধ সেভ করতে সমস্যা হয়েছে।');
    } finally {
      setSavingMed(false);
    }
  };

  const handleDeleteMedicine = async (medId: string) => {
    if (!activeShop) return;
    if (!window.confirm('আপনি কি নিশ্চিতভাবে এই ওষুধ/পণ্যটি আপনার দোকান থেকে ডিলিট করতে চান?')) return;
    const currentMeds: PharmacyProductItem[] = Array.isArray(activeShop.medicines) ? activeShop.medicines : [];
    const updatedMeds = currentMeds.filter((m) => m.id !== medId);
    try {
      await updateShopDoc(activeShop.id, { medicines: updatedMeds });
      showToast('success', 'ওষুধটি সফলভাবে ডিলিট করা হয়েছে।');
    } catch (err) {
      console.error('Error deleting shop medicine:', err);
      showToast('error', 'ডিলিট করতে সমস্যা হয়েছে।');
    }
  };

  // --- Fetch Orders & Commission for Active Shop ---
  const fetchShopOrders = async () => {
    if (!activeShop || !user) return;
    setLoadingOrders(true);
    try {
      const snap = await getDocs(collection(db, 'orders'));
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Order));
      const shopCode = (activeShop.coupon_code || '').trim().toUpperCase();
      const matched = all
        .filter((ord) => {
          if (ord.pharmacy_store_id === activeShop.id) return true;
          if (ord.commission_shop_id === activeShop.id) return true;
          if (shopCode && ord.coupon_code?.trim().toUpperCase() === shopCode) return true;
          if (shopCode && ord.referred_by_code?.trim().toUpperCase() === shopCode) return true;
          if (shopCode && ord.commission_shop_code?.trim().toUpperCase() === shopCode) return true;
          return false;
        })
        .sort((a, b) => {
          const tA = new Date(a.created_at || 0).getTime();
          const tB = new Date(b.created_at || 0).getTime();
          return tB - tA;
        });
      setShopOrders(matched);
    } catch (err) {
      console.error('Error loading shop orders:', err);
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (innerTab === 'orders' && activeShop) {
      fetchShopOrders();
    }
  }, [innerTab, activeShop?.id]);

  const handleUpdateOrderStatus = async (orderId: string, newStatus: Order['status']) => {
    setUpdatingOrderId(orderId);
    try {
      try {
        await updateDoc(doc(db, 'orders', orderId), { status: newStatus });
      } catch {
        await runWithServiceOperatorFirestore(async (serviceDb) => {
          await updateDoc(doc(serviceDb, 'orders', orderId), { status: newStatus });
        });
      }
      setShopOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
      showToast('success', 'অর্ডারের স্ট্যাটাস আপডেট হয়েছে।');
    } catch (err) {
      console.error('Error updating shop order:', err);
      showToast('error', 'স্ট্যাটাস আপডেট করা যায়নি।');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const shopMedsList = useMemo(() => {
    const list: PharmacyProductItem[] = Array.isArray(activeShop?.medicines) ? activeShop.medicines : [];
    const q = medSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.bnName && m.bnName.toLowerCase().includes(q)) ||
        m.generic.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q) ||
        (m.company && m.company.toLowerCase().includes(q))
    );
  }, [activeShop?.medicines, medSearch]);

  const commissionStats = useMemo(() => {
    const validOrders = shopOrders.filter((o) => o.status !== 'cancelled');
    const totalSales = validOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    const totalCommission = validOrders.reduce((sum, o) => {
      const explicit = Number(o.commission_amount);
      if (!Number.isNaN(explicit) && explicit > 0) return sum + explicit;
      return sum + Math.round((Number(o.amount) || 0) * 0.05);
    }, 0);
    return {
      totalOrders: shopOrders.length,
      activeOrders: validOrders.length,
      totalSales,
      totalCommission
    };
  }, [shopOrders]);

  if (!user) {
    return (
      <div className="bg-white border border-slate-100 p-8 rounded-[32px] shadow-md text-center space-y-4">
        <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
          <Store size={28} />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-black text-slate-800">আপনার ওষুধের দোকান পরিচালনা করুন</h3>
          <p className="text-xs text-slate-500 font-bold max-w-md mx-auto">
            দোকান সাজাতে, ইচ্ছামতো ঔষধের নাম, জেনেরিক, দাম ও প্যাকেট সাইজ এড/এডিট/ডিলিট করতে এবং ৫% কমিশন আয় দেখতে প্রথমে লগইন করুন।
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAuth}
          className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg"
        >
          লগইন করুন
        </button>
      </div>
    );
  }

  if (manageableShops.length === 0) {
    return (
      <div className="bg-white border border-slate-100 p-8 rounded-[32px] shadow-md text-center space-y-4">
        <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
          <Store size={28} />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-black text-slate-800">আপনার নামে এখনো কোনো দোকান নিবন্ধিত নেই</h3>
          <p className="text-xs text-slate-500 font-bold max-w-md mx-auto">
            একবার দোকান নিবন্ধন করলেই আপনি আপনার দোকান নিজের মতো সাজাতে পারবেন, ঔষধ যোগ/এডিট/ডিলিট করতে পারবেন এবং প্রতিটি অর্ডারে ও কুপন বিক্রয়ে ৫% কমিশন পাবেন।
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToRegister}
          className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg inline-flex items-center gap-2"
        >
          <Plus size={16} /> এখনই দোকান নিবন্ধন করুন
        </button>
      </div>
    );
  }

  const theme = getShopTheme(editThemeColor);

  return (
    <div className="space-y-5 text-left animate-in fade-in duration-300">
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-black flex items-center justify-between gap-2 shadow-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Active Shop Selector + Quick Storefront Preview Header */}
      {activeShop && (
        <div className={`bg-gradient-to-r ${theme.gradient} text-white p-5 rounded-[28px] shadow-lg space-y-3`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-white/20 backdrop-blur-sm text-white text-[10px] font-black px-2.5 py-0.5 rounded-full">
                  🏪 আমার দোকান ড্যাশবোর্ড
                </span>
                {activeShop.coupon_code && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeShop.coupon_code || '');
                      showToast('success', `কুপন কোড "${activeShop.coupon_code}" কপি হয়েছে!`);
                    }}
                    className="bg-amber-400 text-slate-900 text-[10px] font-black px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 hover:bg-amber-300 transition-colors"
                  >
                    <Tag size={10} /> কুপন: {activeShop.coupon_code} (৫% কমিশন) <Copy size={10} />
                  </button>
                )}
              </div>
              <h3 className="text-lg font-black tracking-tight">{activeShop.shop_name}</h3>
              {activeShop.tagline && <p className="text-xs text-white/90 font-bold">{activeShop.tagline}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {manageableShops.length > 1 && (
                <select
                  value={selectedShopId}
                  onChange={(e) => setSelectedShopId(e.target.value)}
                  className="bg-white/95 text-slate-900 rounded-xl px-3 py-2 text-xs font-black outline-none"
                >
                  {manageableShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shop_name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => onPreviewStorefront(activeShop.id)}
                className="bg-white text-slate-900 hover:bg-blue-50 px-3.5 py-2 rounded-xl text-[11px] font-black inline-flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
              >
                <ShoppingBag size={13} /> ক্রেতাদের মতো দোকান দেখুন
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-white/90 pt-2 border-t border-white/15">
            <span className="inline-flex items-center gap-1">
              <Phone size={12} /> {activeShop.phone}
            </span>
            <a
              href={getShopMapUrl(activeShop)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-lg transition-colors"
            >
              <MapPin size={12} /> ম্যাপ লোকেশন দেখুন <ExternalLink size={10} />
            </a>
            <span className="inline-flex items-center gap-1">
              <Pill size={12} /> নিজস্ব পণ্য: {(activeShop.medicines || []).length}টি
            </span>
          </div>
        </div>
      )}

      {/* Inner Navigation */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setInnerTab('medicines')}
          className={`py-2.5 px-2 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
            innerTab === 'medicines' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Pill size={14} /> ঔষধ ম্যানেজ ({(activeShop?.medicines || []).length})
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('customize')}
          className={`py-2.5 px-2 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
            innerTab === 'customize' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Palette size={14} /> দোকান সাজান ও ম্যাপ
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('orders')}
          className={`py-2.5 px-2 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
            innerTab === 'orders' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Coins size={14} /> অর্ডার ও ৫% কমিশন
        </button>
      </div>

      {/* TAB 1: MEDICINES CRUD */}
      {innerTab === 'medicines' && activeShop && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-100 p-4 rounded-3xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="আপনার দোকানের ঔষধ বা জেনেরিক নাম দিয়ে খুঁজুন..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (showMedForm && !editingMedId) {
                  resetMedForm();
                } else {
                  resetMedForm();
                  setShowMedForm(true);
                }
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all shrink-0"
            >
              <Plus size={15} /> নতুন ঔষধ / পণ্য যোগ করুন
            </button>
          </div>

          {showMedForm && (
            <form
              onSubmit={handleSaveMedicine}
              className="bg-white border-2 border-blue-100 p-5 rounded-3xl shadow-md space-y-4 animate-in fade-in duration-200"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="text-sm font-black text-slate-800 flex items-center gap-2">
                  {editingMedId ? <Edit3 size={15} className="text-amber-600" /> : <Plus size={15} className="text-blue-600" />}
                  {editingMedId ? 'ওষুধের তথ্য এডিট করুন' : 'দোকানে নতুন ঔষধ / মেডিকেল পণ্য যোগ করুন'}
                </h4>
                <button
                  type="button"
                  onClick={resetMedForm}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg bg-slate-50"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">ওষুধ / পণ্যের নাম (English/Main) *</label>
                  <input
                    type="text"
                    required
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="যেমন: Napa 500mg বা Digital BP Machine"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">বাংলা নাম (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={medBnName}
                    onChange={(e) => setMedBnName(e.target.value)}
                    placeholder="যেমন: নাপা ৫০০ মি.গ্রা."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">জেনেরিক নাম (Generic Name) *</label>
                  <input
                    type="text"
                    required
                    value={medGeneric}
                    onChange={(e) => setMedGeneric(e.target.value)}
                    placeholder="যেমন: Paracetamol 500mg / Omeprazole 20mg"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">প্যাকেটের সাইজ / পরিমাণ (Pack Size) *</label>
                  <input
                    type="text"
                    required
                    value={medUnit}
                    onChange={(e) => setMedUnit(e.target.value)}
                    placeholder="যেমন: ১০ পিস পাতা / ১০০ মি.লি. বোতল / ১টি বক্স"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">বিক্রয় মূল্য (৳ টাকা) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={medPrice}
                    onChange={(e) => setMedPrice(e.target.value)}
                    placeholder="যেমন: 120"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">পূর্বের মূল্য / MRP (ঐচ্ছিক)</label>
                  <input
                    type="number"
                    min="0"
                    value={medOriginalPrice}
                    onChange={(e) => setMedOriginalPrice(e.target.value)}
                    placeholder="যেমন: 150"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">কোম্পানির নাম</label>
                  <input
                    type="text"
                    value={medCompany}
                    onChange={(e) => setMedCompany(e.target.value)}
                    placeholder="যেমন: Square, Beximco, Incepta"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">ক্যাটাগরি ও ধরন</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={medCategory}
                      onChange={(e) => setMedCategory(e.target.value as 'medicine' | 'equipment')}
                      className="bg-slate-50 border border-slate-200 rounded-xl py-2 px-2 text-xs font-bold text-slate-800 outline-none"
                    >
                      <option value="medicine">💊 ঔষধ</option>
                      <option value="equipment">🩺 এক্সেসরিজ</option>
                    </select>
                    <select
                      value={medType}
                      onChange={(e) => setMedType(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-xl py-2 px-2 text-xs font-bold text-slate-800 outline-none"
                    >
                      {MEDICINE_FORM_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">সংক্ষিপ্ত বিবরণ / ব্যবহার (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={medDescription}
                    onChange={(e) => setMedDescription(e.target.value)}
                    placeholder="যেমন: জ্বর ও ব্যথার জন্য"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <label className="flex items-center gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 cursor-pointer mt-3 sm:mt-4">
                  <input
                    type="checkbox"
                    checked={medInStock}
                    onChange={(e) => setMedInStock(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span className="text-xs font-black text-slate-700">বর্তমানে দোকানে স্টকে আছে (In Stock)</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetMedForm}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-black"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingMed}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-md disabled:opacity-50"
                >
                  <Save size={14} /> {savingMed ? 'সেভ হচ্ছে...' : editingMedId ? 'আপডেট সেভ করুন' : 'দোকানে যোগ করুন'}
                </button>
              </div>
            </form>
          )}

          {shopMedsList.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-200 rounded-3xl p-8 text-center space-y-2">
              <Pill size={28} className="mx-auto text-slate-300" />
              <p className="text-xs font-black text-slate-500">
                আপনার দোকানে এখনো কোনো নিজস্ব ঔষধ বা পণ্য যোগ করা হয়নি।
              </p>
              <p className="text-[11px] font-bold text-slate-400">
                উপরের "+ নতুন ঔষধ / পণ্য যোগ করুন" বাটনে ক্লিক করে ওষুধের নাম, জেনেরিক, দাম ও প্যাকেট সাইজ যুক্ত করুন।
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {shopMedsList.map((med) => (
                <div
                  key={med.id}
                  className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block text-[9px] font-black px-2 py-0.5 rounded-md mb-1 ${
                            med.category === 'equipment'
                              ? 'bg-purple-50 text-purple-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {med.category === 'equipment' ? '🩺 এক্সেসরিজ' : '💊 ঔষধ'} {med.type ? `• ${med.type}` : ''}
                        </span>
                        <h5 className="text-sm font-black text-slate-900 leading-tight">{med.bnName || med.name}</h5>
                        {med.bnName && med.bnName !== med.name && (
                          <p className="text-[11px] text-slate-500 font-bold">{med.name}</p>
                        )}
                      </div>
                      <span
                        className={`text-[9px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                          med.inStock !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {med.inStock !== false ? 'স্টকে আছে' : 'স্টক শেষ'}
                      </span>
                    </div>

                    <p className="text-[11px] font-bold text-indigo-700 bg-indigo-50/70 px-2.5 py-1 rounded-lg">
                      🧬 জেনেরিক: {med.generic}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600 pt-1">
                      <span>📦 প্যাকেট সাইজ: <strong className="text-slate-900">{med.unit}</strong></span>
                      {med.company && <span>🏭 {med.company}</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-base font-black text-emerald-600">৳{med.price}</span>
                      {med.originalPrice && med.originalPrice > med.price && (
                        <span className="text-[10px] text-slate-400 line-through ml-1.5">৳{med.originalPrice}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditMedicine(med)}
                        className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-black inline-flex items-center gap-1"
                      >
                        <Edit3 size={12} /> এডিট
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMedicine(med.id)}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-black inline-flex items-center gap-1"
                      >
                        <Trash2 size={12} /> ডিলিট
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CUSTOMIZE SHOP, PAYMENT NUMBERS & MAP LOCATION */}
      {innerTab === 'customize' && activeShop && (
        <form onSubmit={handleSaveCustomization} className="bg-white border border-slate-100 p-5 rounded-3xl shadow-sm space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-3">
            <h4 className="text-sm font-black text-slate-800 flex items-center gap-2">
              <Sparkles size={15} className="text-blue-600" /> আপনার দোকান নিজের মতো সাজান, পেমেন্ট ও লোকেশন সেট করুন
            </h4>
            <p className="text-[11px] text-slate-500 font-bold">
              এখানে দেওয়া নাম্বার, পেমেন্ট মাধ্যম, কুপন কোড ও ম্যাপ লোকেশন অনুযায়ী ক্রেতারা সরাসরি আপনার দোকান থেকে অর্ডার করতে পারবেন।
            </p>
          </div>

          {/* Theme Color Picker */}
          <div className="space-y-2">
            <label className="text-[11px] font-black text-slate-700">দোকানের থিম ও ব্যানার রঙ নির্বাচন করুন</label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {Object.values(SHOP_THEMES).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditThemeColor(t.id)}
                  className={`p-2 rounded-2xl border-2 text-center transition-all ${
                    editThemeColor === t.id ? 'border-slate-900 shadow-md scale-105' : 'border-slate-200 opacity-80'
                  }`}
                >
                  <div className={`h-6 rounded-lg bg-gradient-to-r ${t.gradient} mb-1`} />
                  <span className="text-[10px] font-black text-slate-800 block truncate">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Shop Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-600">দোকানের নাম *</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-600">দোকানের স্লোগান / পরিচিতি (Tagline)</label>
              <input
                type="text"
                value={editTagline}
                onChange={(e) => setEditTagline(e.target.value)}
                placeholder="যেমন: ১০০% আসল ঔষধ ও দ্রুত হোম ডেলিভারি"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-600">খোলা থাকার সময়</label>
              <input
                type="text"
                value={editOpeningHours}
                onChange={(e) => setEditOpeningHours(e.target.value)}
                placeholder="যেমন: সকাল ৮টা - রাত ১১টা"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-600">বিশেষ অফার / নোটিশ ব্যানার (ঐচ্ছিক)</label>
              <input
                type="text"
                value={editBannerNote}
                onChange={(e) => setEditBannerNote(e.target.value)}
                placeholder="যেমন: জরুরি ঔষধ ৩০ মিনিটে ডেলিভারি"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
              />
            </div>
          </div>

          {/* Direct Numbers & Payments */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
            <h5 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Phone size={13} className="text-blue-600" /> দোকানের নিজস্ব অর্ডার নাম্বার ও পেমেন্ট সেটিংস
            </h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600">দোকানের মূল মোবাইল নাম্বার *</label>
                <input
                  type="tel"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600">WhatsApp অর্ডার নাম্বার</label>
                <input
                  type="tel"
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value)}
                  placeholder="০১XXXXXXXXX"
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-pink-700">নিজস্ব বিকাশ (bKash) নাম্বার</label>
                <input
                  type="tel"
                  value={editBkash}
                  onChange={(e) => setEditBkash(e.target.value)}
                  placeholder="ক্রেতা এই নাম্বারে বিকাশ পেমেন্ট করবে"
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-pink-500 text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-orange-700">নিজস্ব নগদ (Nagad) নাম্বার</label>
                <input
                  type="tel"
                  value={editNagad}
                  onChange={(e) => setEditNagad(e.target.value)}
                  placeholder="ক্রেতা এই নাম্বারে নগদ পেমেন্ট করবে"
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-orange-500 text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600">এলাকার ডেলিভারি চার্জ (৳ টাকা)</label>
                <input
                  type="number"
                  min="0"
                  value={editDeliveryFee}
                  onChange={(e) => setEditDeliveryFee(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                />
              </div>
              <label className="flex items-center gap-2 bg-white p-3 rounded-xl border border-slate-200 cursor-pointer mt-3 sm:mt-4">
                <input
                  type="checkbox"
                  checked={editCodEnabled}
                  onChange={(e) => setEditCodEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span className="text-xs font-black text-emerald-700">💵 ক্যাশ অন ডেলিভারি (COD) চালু রাখুন</span>
              </label>
            </div>
          </div>

          {/* 5% Commission & Coupon Code */}
          <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 space-y-3">
            <h5 className="text-xs font-black text-amber-900 flex items-center gap-1.5">
              <Tag size={13} className="text-amber-700" /> দোকানের নিজস্ব কুপন কোড ও ৫% কমিশন সেটিংস
            </h5>
            <p className="text-[11px] font-bold text-amber-800 leading-relaxed">
              এই কুপন কোড দিয়ে কেউ ওয়েবসাইটের মেডিকেল এক্সেসরিজ, ঔষধ বা যেকোনো পণ্য কিনলে অথবা আপনার নিবন্ধিত দোকান থেকে অর্ডার করলে প্রতিটি পণ্যে আপনি <strong className="underline">৫% কমিশন</strong> পাবেন!
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-700">দোকানের কুপন কোড (Coupon Code)</label>
                <input
                  type="text"
                  value={editCouponCode}
                  onChange={(e) => setEditCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  placeholder="যেমন: MA105"
                  className="w-full bg-white border border-amber-300 rounded-xl py-2 px-3 text-xs font-mono font-black uppercase outline-none focus:border-amber-600 text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-700">ক্রেতার ছাড় (%) (ঐচ্ছিক, ০-২০%)</label>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={editCouponDiscount}
                  onChange={(e) => setEditCouponDiscount(e.target.value)}
                  className="w-full bg-white border border-amber-300 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-amber-600 text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Map Location */}
          <div className="bg-blue-50/70 p-4 rounded-2xl border border-blue-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                <MapPin size={14} className="text-blue-600" /> দোকানের ম্যাপ লোকেশন (চাপ দিলে মানুষ ম্যাপে খুঁজে পাবে)
              </h5>
              <button
                type="button"
                onClick={handleDetectGps}
                disabled={detectingGps}
                className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 shadow-sm disabled:opacity-50"
              >
                <Navigation size={12} /> {detectingGps ? 'লোকেশন নেওয়া হচ্ছে...' : '📍 বর্তমান GPS লোকেশন নিন'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600">দোকানের পূর্ণ ঠিকানা</label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-600">Google Maps লোকেশন লিংক (ঐচ্ছিক)</label>
                <input
                  type="url"
                  value={editMapUrl}
                  onChange={(e) => setEditMapUrl(e.target.value)}
                  placeholder="https://maps.app.goo.gl/... বা https://www.google.com/maps/..."
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold outline-none focus:border-blue-500 text-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">Latitude (অক্ষাংশ)</label>
                  <input
                    type="text"
                    value={editLatitude}
                    onChange={(e) => setEditLatitude(e.target.value)}
                    placeholder="25.9317"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-mono font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600">Longitude (দ্রাঘিমাংশ)</label>
                  <input
                    type="text"
                    value={editLongitude}
                    onChange={(e) => setEditLongitude(e.target.value)}
                    placeholder="88.8560"
                    className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-mono font-bold outline-none focus:border-blue-500 text-slate-800"
                  />
                </div>
              </div>
              <a
                href={getShopMapUrl({
                  shop_name: editName,
                  address: editAddress,
                  district: activeShop.district,
                  map_url: editMapUrl,
                  latitude: editLatitude ? Number(editLatitude) : undefined,
                  longitude: editLongitude ? Number(editLongitude) : undefined
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] font-black text-blue-700 hover:underline pt-1"
              >
                🗺️ ম্যাপে লোকেশন প্রিভিউ চেক করুন <ExternalLink size={11} />
              </a>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingShop}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3.5 rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save size={15} /> {savingShop ? 'সেভ হচ্ছে...' : 'দোকানের সকল পরিবর্তন সেভ করুন'}
          </button>
        </form>
      )}

      {/* TAB 3: ORDERS & 5% COMMISSION TRACKER */}
      {innerTab === 'orders' && activeShop && (
        <div className="space-y-4">
          {/* KPI Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm">
              <p className="text-[10px] font-black text-slate-400 uppercase">মোট অর্ডার</p>
              <p className="text-xl font-black text-slate-900 mt-1">{commissionStats.totalOrders}</p>
            </div>
            <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm">
              <p className="text-[10px] font-black text-slate-400 uppercase">মোট পণ্য বিক্রয়</p>
              <p className="text-xl font-black text-blue-600 mt-1">৳{commissionStats.totalSales}</p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl shadow-sm">
              <p className="text-[10px] font-black text-emerald-700 uppercase">৫% কমিশন আয়</p>
              <p className="text-xl font-black text-emerald-700 mt-1">৳{commissionStats.totalCommission}</p>
            </div>
          </div>

          <div className="bg-indigo-50 border border-indigo-100 p-3.5 rounded-2xl text-[11px] font-bold text-indigo-900">
            💡 আপনার দোকান থেকে সরাসরি অর্ডার বা আপনার কুপন কোড (<strong className="font-mono">{activeShop.coupon_code || 'N/A'}</strong>) ব্যবহার করে ওয়েবসাইটের ঔষধ, মেডিকেল এক্সেসরিজ ও অন্যান্য প্রোডাক্ট কিনলে প্রতি প্রোডাক্ট মূল্যের উপর <strong>৫% কমিশন</strong> এখানে যুক্ত হবে।
          </div>

          {loadingOrders ? (
            <div className="text-center py-10 text-xs font-bold text-slate-400">অর্ডার ও কমিশন লোড হচ্ছে...</div>
          ) : shopOrders.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-200 rounded-3xl p-8 text-center space-y-2">
              <Package size={28} className="mx-auto text-slate-300" />
              <p className="text-xs font-black text-slate-500">এখনো আপনার দোকানে বা কুপন কোডে কোনো অর্ডার আসেনি।</p>
            </div>
          ) : (
            <div className="space-y-3">
              {shopOrders.map((order) => {
                const commAmount =
                  order.commission_amount !== undefined
                    ? order.commission_amount
                    : Math.round((Number(order.amount) || 0) * 0.05);
                const statusColors: Record<string, string> = {
                  pending: 'bg-amber-100 text-amber-800',
                  verified: 'bg-blue-100 text-blue-800',
                  processing: 'bg-indigo-100 text-indigo-800',
                  completed: 'bg-emerald-100 text-emerald-800',
                  cancelled: 'bg-rose-100 text-rose-800'
                };
                const waMsg = buildOrderWhatsAppMessage(order, undefined, 'patient_receipt');

                return (
                  <div key={order.id} className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${statusColors[order.status] || statusColors.pending}`}>
                            {order.status}
                          </span>
                          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            💰 ৫% কমিশন: +৳{commAmount}
                          </span>
                          {order.coupon_code && (
                            <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-pink-50 text-pink-700">
                              🎟️ {order.coupon_code}
                            </span>
                          )}
                        </div>
                        <h5 className="text-xs font-black text-slate-900 mt-1.5">
                          👤 {order.patient_name || order.sender_name} • 📱 {order.sender_contact}
                        </h5>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold text-slate-400">মোট বিল</p>
                        <p className="text-sm font-black text-slate-900">৳{(order.amount || 0) + (order.shipping || 0)}</p>
                      </div>
                    </div>

                    <div className="text-[11px] font-bold text-slate-600 space-y-1">
                      <p className="text-slate-800 font-extrabold">📦 {order.item_name}</p>
                      {order.delivery_address && <p>📍 ঠিকানা: {order.delivery_address}</p>}
                      <p>
                        💳 পেমেন্ট: <strong className="text-slate-900">{order.payment_type === 'offline' ? 'ক্যাশ অন ডেলিভারি (COD)' : `${order.payment_method} (${order.trx_id})`}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap gap-1.5">
                        {order.status !== 'verified' && order.status !== 'completed' && (
                          <button
                            type="button"
                            disabled={updatingOrderId === order.id}
                            onClick={() => order.id && handleUpdateOrderStatus(order.id, 'verified')}
                            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black inline-flex items-center gap-1"
                          >
                            <CheckCircle2 size={12} /> অর্ডার কনফার্ম
                          </button>
                        )}
                        {order.status !== 'completed' && order.status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={updatingOrderId === order.id}
                            onClick={() => order.id && handleUpdateOrderStatus(order.id, 'completed')}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black"
                          >
                            ✓ ডেলিভারি সম্পন্ন
                          </button>
                        )}
                        {order.status !== 'cancelled' && order.status !== 'completed' && (
                          <button
                            type="button"
                            disabled={updatingOrderId === order.id}
                            onClick={() => order.id && handleUpdateOrderStatus(order.id, 'cancelled')}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-black"
                          >
                            বাতিল
                          </button>
                        )}
                      </div>
                      <a
                        href={buildWhatsAppHref(order.sender_contact, waMsg, false)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-black inline-flex items-center gap-1 border border-emerald-200"
                      >
                        <MessageSquare size={12} /> ক্রেতাকে WhatsApp করুন
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
