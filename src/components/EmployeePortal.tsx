import React, { useState, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  Key,
  UserPlus,
  Search,
  Copy,
  Check,
  Lock,
  TestTube,
  Gift,
  Users,
  Pill,
  CalendarCheck,
  LogOut,
  AlertCircle,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Tag,
  RefreshCw,
  CheckCircle2,
  Calendar,
  Package,
  Building2,
  Phone,
  MapPin,
  CreditCard,
  Sparkles,
  X,
  Stethoscope,
  PlusCircle,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  BadgeCheck,
  Wallet,
  TrendingUp,
  Coins,
  ArrowUpRight,
  Info,
  Clock,
  Droplet,
  Ambulance,
  HeartHandshake,
  Link2
} from 'lucide-react';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth as getTempAuth, createUserWithEmailAndPassword, signOut as signTempOut } from 'firebase/auth';
import { doc, setDoc, addDoc, updateDoc, collection } from 'firebase/firestore';
import { auth, db, ensureFirebaseAuthSession, runWithServiceOperatorFirestore } from '../../services/firebase';
import { Profile, UserRole, LabTest, Order, Doctor, Clinic, Coupon, Subscription, SubscriptionPlanType, Withdrawal } from '../../types';
import { SUBSCRIPTION_PLANS } from './SubscriptionSection';
import { FreeDoctorClaimSection } from './FreeDoctorClaimSection';
import { BloodDonationSection } from './BloodDonationSection';
import { AmbulanceCalculator } from './AmbulanceCalculator';
import { DonationPortalSection } from './DonationPortalSection';
import {
  creditOrderCommissionToStaff,
  submitStaffWithdrawalRequest,
  STAFF_MIN_WITHDRAWAL_BDT,
  STAFF_ORDER_COMMISSION_PERCENT,
  STAFF_SUBSCRIPTION_COMMISSION_BDT
} from '../services/staffCommissionService';
import { buildLabOrderItemsWithTubes, calculateRequiredLabTubes } from '../utils/labSpecimenTubes';
import {
  ALL_MEDICINES_DATA,
  TOP_PHARMA_COMPANIES,
  MEDICINE_TYPES
} from '../data/medicineData';
import { EMERGENCY_SERVICES } from '../../constants';
import {
  fetchCoupons,
  validateCoupon,
  isCouponAssignedToStaff
} from '../services/couponService';
import {
  buildOrderWhatsAppMessage,
  buildWhatsAppHref,
  getOrderBreakdown,
  getOrderStatusLabelBn
} from '../utils/orderWhatsApp';

interface EmployeePortalProps {
  currentProfile: Profile;
  profiles: Profile[];
  labTests: LabTest[];
  orders: Order[];
  doctors: Doctor[];
  hospitals: Clinic[];
  appointments: any[];
  coupons?: Coupon[];
  subscriptions?: Subscription[];
  withdrawals?: Withdrawal[];
  onBalanceUpdated?: (newBalance: number) => void;
  onLogout: () => void;
  onRefreshData?: () => Promise<void>;
  onRefreshCoupons?: () => Promise<void>;
  onNavigateHome?: () => void;
}

interface CartLineItem {
  id: string;
  name: string;
  subLabel?: string;
  price: number;
  quantity: number;
  category: 'medicine' | 'accessory' | 'service' | 'lab_test';
}

const getTodayDateKey = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const extractDateKey = (app: any): string => {
  const rawDate = (app.date || app.appointment_date || '').toString().trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
    return rawDate.slice(0, 10);
  }
  const created = app.created_at;
  if (created) {
    try {
      let dt: Date | null = null;
      if (typeof created === 'string') {
        const parsed = new Date(created);
        if (!isNaN(parsed.getTime())) dt = parsed;
      } else if (typeof created?.seconds === 'number') {
        dt = new Date(created.seconds * 1000);
      } else if (typeof created?.toDate === 'function') {
        dt = created.toDate();
      }
      if (dt) {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    } catch {
      // Fallback below
    }
  }
  return 'তারিখ অজানা';
};

const formatBnDateHeader = (dateKey: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  try {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('bn-BD', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch {
    return dateKey;
  }
};

export const EmployeePortal: React.FC<EmployeePortalProps> = ({
  currentProfile,
  profiles,
  labTests,
  orders,
  doctors,
  hospitals,
  appointments,
  coupons = [],
  subscriptions = [],
  withdrawals = [],
  onBalanceUpdated,
  onLogout,
  onRefreshData,
  onRefreshCoupons,
  onNavigateHome
}) => {
  const permissions = currentProfile.permissions || {};
  const myStaffCode = (currentProfile.referral_code || '').trim().toUpperCase();
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const isSuspended = currentProfile.status === 'suspended';

  // Admin-configured Role-Based Access flags (supports explicit true/false while keeping legacy defaults working)
  const canAppointments = permissions.manage_appointments !== false;
  const canMedicines = permissions.manage_medicine_orders !== false;
  const canLabTests = permissions.manage_lab_tests !== false;
  const canSubscriptions = permissions.manage_subscriptions !== false;
  const canDailyWallet = permissions.field_commission_wallet !== false;
  const canCreateUser = Boolean(permissions.create_user_with_code);
  const canViewMyUsers = Boolean(permissions.view_my_referred_users);
  const canFreeDoctor = Boolean(permissions.free_doctor_consultation);
  const canBloodDonors = Boolean(permissions.manage_blood_donors);
  const canEmergency = Boolean(permissions.manage_ambulance_emergency);
  const canDonations = Boolean(permissions.manage_donations);

  const myReferralShareUrl = useMemo(() => {
    if (typeof window === 'undefined' || !myStaffCode) return '';
    return `${window.location.origin}/?ref=${encodeURIComponent(myStaffCode)}`;
  }, [myStaffCode]);

  const [localWalletBalanceOverride, setLocalWalletBalanceOverride] = useState<number | null>(null);
  useEffect(() => {
    setLocalWalletBalanceOverride(null);
  }, [currentProfile.id, currentProfile.taka_balance]);

  const liveWalletBalance = useMemo(() => {
    if (localWalletBalanceOverride !== null) return localWalletBalanceOverride;
    return Math.max(0, Number(currentProfile.taka_balance || 0));
  }, [localWalletBalanceOverride, currentProfile.taka_balance]);

  const [localCoupons, setLocalCoupons] = useState<Coupon[]>(coupons);
  useEffect(() => {
    if (coupons && coupons.length > 0) {
      setLocalCoupons(coupons);
    } else {
      fetchCoupons().then(setLocalCoupons).catch(() => {});
    }
  }, [coupons]);

  const effectiveCoupons = localCoupons.length > 0 ? localCoupons : coupons;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await ensureFirebaseAuthSession();
      if (onRefreshData) await onRefreshData();
      if (onRefreshCoupons) await onRefreshCoupons();
      const latestCoupons = await fetchCoupons();
      setLocalCoupons(latestCoupons);
    } catch (e) {
      console.warn('Refresh error:', e);
    } finally {
      setIsRefreshing(false);
    }
  };

  type StaffTabId =
    | 'appointments'
    | 'medicines'
    | 'lab_tests'
    | 'subscriptions'
    | 'daily_wallet'
    | 'my_orders'
    | 'create_user'
    | 'my_users'
    | 'free_doctor'
    | 'blood_donors'
    | 'emergency'
    | 'donations';

  const getFirstAllowedTab = (): StaffTabId => {
    if (canAppointments) return 'appointments';
    if (canMedicines) return 'medicines';
    if (canLabTests) return 'lab_tests';
    if (canSubscriptions) return 'subscriptions';
    if (canDailyWallet) return 'daily_wallet';
    if (canCreateUser) return 'create_user';
    if (canViewMyUsers) return 'my_users';
    if (canFreeDoctor) return 'free_doctor';
    if (canBloodDonors) return 'blood_donors';
    if (canEmergency) return 'emergency';
    if (canDonations) return 'donations';
    return 'daily_wallet';
  };

  // Default tab prioritizes Serial List -> Medicine Order -> Lab Tests -> Subscriptions -> Daily Wallet -> Other Allowed Access
  const [activeTab, setActiveTab] = useState<StaffTabId>(getFirstAllowedTab);

  useEffect(() => {
    const allowedMap: Record<StaffTabId, boolean> = {
      appointments: canAppointments,
      medicines: canMedicines,
      lab_tests: canLabTests,
      subscriptions: canSubscriptions,
      daily_wallet: canDailyWallet,
      my_orders: canMedicines || canLabTests,
      create_user: canCreateUser,
      my_users: canViewMyUsers,
      free_doctor: canFreeDoctor,
      blood_donors: canBloodDonors,
      emergency: canEmergency,
      donations: canDonations
    };
    if (!allowedMap[activeTab]) {
      setActiveTab(getFirstAllowedTab());
    }
  }, [
    activeTab,
    canAppointments,
    canMedicines,
    canLabTests,
    canSubscriptions,
    canDailyWallet,
    canCreateUser,
    canViewMyUsers,
    canFreeDoctor,
    canBloodDonors,
    canEmergency,
    canDonations
  ]);

  // Copied text helper
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // --- MY REFERRED USERS LIST ---
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const myReferredUsers = useMemo(() => {
    return profiles.filter(p => {
      const isReferredByMe = Boolean(myStaffCode && p.referred_by_code?.trim().toUpperCase() === myStaffCode);
      const isCreatedByMe = p.created_by === currentProfile.id;
      return isReferredByMe || isCreatedByMe;
    });
  }, [profiles, myStaffCode, currentProfile.id]);

  const myReferredIds = useMemo(() => new Set(myReferredUsers.map(u => u.id)), [myReferredUsers]);
  const myReferredPhones = useMemo(
    () => new Set(myReferredUsers.map(u => (u.phone || '').trim()).filter(Boolean)),
    [myReferredUsers]
  );

  const filteredMyUsers = useMemo(() => {
    if (!userSearchQuery.trim()) return myReferredUsers;
    const q = userSearchQuery.toLowerCase().trim();
    return myReferredUsers.filter(
      u =>
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q) ||
        (u.village || '').toLowerCase().includes(q) ||
        (u.upazila || '').toLowerCase().includes(q)
    );
  }, [myReferredUsers, userSearchQuery]);

  // --- ADMIN-ASSIGNED PROMO CODES FOR THIS STAFF ---
  const myAssignedPromos = useMemo(() => {
    return effectiveCoupons.filter(c => {
      if (c.is_active === false) return false;
      return isCouponAssignedToStaff(c, currentProfile);
    });
  }, [effectiveCoupons, currentProfile]);

  const generalActivePromos = useMemo(() => {
    return effectiveCoupons.filter(c => {
      if (c.is_active === false) return false;
      const hasStaffList = Boolean(
        c.staff_only ||
        (c.assigned_staff_ids && c.assigned_staff_ids.length > 0) ||
        (c.assigned_staff_codes && c.assigned_staff_codes.length > 0)
      );
      return !hasStaffList;
    });
  }, [effectiveCoupons]);

  // --- STAFF SERIALS / APPOINTMENTS (DATE-WISE & BOOKING FORM) ---
  const [appScope, setAppScope] = useState<'mine' | 'all'>('mine');
  const [appDateFilter, setAppDateFilter] = useState<string>(''); // '' = all dates, YYYY-MM-DD = specific date
  const [appSearch, setAppSearch] = useState('');

  // Staff Patient Appointment Booking Form State
  const [showBookingForm, setShowBookingForm] = useState<boolean>(true);
  const [locallyBookedAppointments, setLocallyBookedAppointments] = useState<any[]>([]);
  const [bookingDoctorSearch, setBookingDoctorSearch] = useState('');
  const [bookingHospitalFilter, setBookingHospitalFilter] = useState<string>('all');
  const [selectedBookingDoctorId, setSelectedBookingDoctorId] = useState<string>(doctors[0]?.id || '');
  const [bookingClinicName, setBookingClinicName] = useState<string>('');
  const [bookingType, setBookingType] = useState<'chamber_serial' | 'live_consultation'>('chamber_serial');
  const [bookingDate, setBookingDate] = useState<string>(todayKey);
  const [bookingPatientId, setBookingPatientId] = useState<string>('');
  const [bookingPatientName, setBookingPatientName] = useState('');
  const [bookingPatientPhone, setBookingPatientPhone] = useState('');
  const [bookingPatientAge, setBookingPatientAge] = useState('');
  const [bookingPatientAddress, setBookingPatientAddress] = useState('');
  const [bookingProblem, setBookingProblem] = useState('');
  const [bookingPaymentMethod, setBookingPaymentMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [bookingTrxId, setBookingTrxId] = useState('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState<any | null>(null);

  const tomorrowKey = useMemo(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 1);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const filteredDoctorsForBooking = useMemo(() => {
    const q = bookingDoctorSearch.toLowerCase().trim();
    return doctors.filter(docItem => {
      if (bookingHospitalFilter !== 'all') {
        const matchesClinic = (docItem.clinics || []).includes(bookingHospitalFilter);
        if (!matchesClinic) return false;
      }
      if (q) {
        return (
          (docItem.name || '').toLowerCase().includes(q) ||
          (docItem.specialty || '').toLowerCase().includes(q) ||
          (docItem.degree || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [doctors, bookingHospitalFilter, bookingDoctorSearch]);

  const selectedBookingDoctor = useMemo(() => {
    return (
      filteredDoctorsForBooking.find(d => d.id === selectedBookingDoctorId) ||
      filteredDoctorsForBooking[0] ||
      null
    );
  }, [filteredDoctorsForBooking, selectedBookingDoctorId]);

  const doctorClinicsList = useMemo(() => {
    if (!selectedBookingDoctor) return hospitals;
    const matched = hospitals.filter(h => (selectedBookingDoctor.clinics || []).includes(h.id));
    return matched.length > 0 ? matched : hospitals;
  }, [selectedBookingDoctor, hospitals]);

  useEffect(() => {
    if (doctorClinicsList.length > 0) {
      setBookingClinicName(prev =>
        prev && doctorClinicsList.some(c => c.name === prev) ? prev : doctorClinicsList[0].name
      );
    }
  }, [doctorClinicsList]);

  const handleConfirmPatientAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);
    setBookingSuccess(null);

    if (!selectedBookingDoctor) {
      setBookingError('অনুগ্রহ করে একজন ডাক্তার নির্বাচন করুন।');
      return;
    }
    if (!bookingDate) {
      setBookingError('অনুগ্রহ করে অ্যাপয়েন্টমেন্টের তারিখ নির্ধারণ করুন।');
      return;
    }
    if (!bookingPatientName.trim() || bookingPatientName.trim().length < 2) {
      setBookingError('অনুগ্রহ করে রোগীর পূর্ণ নাম লিখুন।');
      return;
    }
    const cleanPhone = bookingPatientPhone.trim().replace(/[^0-9]/g, '');
    if (cleanPhone.length < 11) {
      setBookingError('অনুগ্রহ করে সঠিক ১১-ডিজিটের মোবাইল নম্বর দিন।');
      return;
    }
    if (!bookingPatientAddress.trim() || bookingPatientAddress.trim().length < 2) {
      setBookingError('অনুগ্রহ করে রোগীর ঠিকানা লিখুন।');
      return;
    }

    setIsSubmittingBooking(true);
    try {
      await ensureFirebaseAuthSession();

      const matchedProfile =
        (bookingPatientId && profiles.find(p => p.id === bookingPatientId)) ||
        profiles.find(p => (p.phone || '').trim() === cleanPhone);

      const resolvedPatientId = matchedProfile?.id || `staff_pat_${cleanPhone}`;
      const isLive = bookingType === 'live_consultation';
      const feeAmount = selectedBookingDoctor.consultationFee || (isLive ? 50 : 0);

      const appRecord = {
        patient_id: resolvedPatientId,
        patient_name: bookingPatientName.trim(),
        patient_age: bookingPatientAge.trim() || 'উল্লিখিত নেই',
        patient_address: bookingPatientAddress.trim(),
        patient_phone: cleanPhone,
        doctor_id: selectedBookingDoctor.id,
        doctor_name: selectedBookingDoctor.name,
        doctor_specialty: selectedBookingDoctor.specialty || '',
        clinic_name: bookingClinicName || '',
        hospital_name: bookingClinicName || '',
        date: bookingDate,
        problems: bookingProblem.trim() || 'উল্লিখিত নেই',
        status: 'pending',
        referred_by_code: myStaffCode,
        referred_by_name: currentProfile.full_name,
        staff_id: currentProfile.id,
        created_by: currentProfile.id,
        consultation_fee: feeAmount,
        booking_type: bookingType,
        payment_method: isLive ? bookingPaymentMethod : 'chamber_payment',
        payment_trx_id: isLive ? bookingTrxId.trim() : '',
        payment_sender_phone: isLive ? cleanPhone : '',
        payment_status: isLive ? (bookingTrxId.trim() ? 'paid' : 'pending') : 'chamber_payable',
        created_at: new Date().toISOString()
      };

      const docRef = await addDoc(collection(db, 'appointments'), appRecord);
      const savedApp = { id: docRef.id, ...appRecord };
      setLocallyBookedAppointments(prev => [savedApp, ...prev]);
      setBookingSuccess(savedApp);

      setBookingPatientId('');
      setBookingPatientName('');
      setBookingPatientPhone('');
      setBookingPatientAge('');
      setBookingPatientAddress('');
      setBookingProblem('');
      setBookingTrxId('');

      if (onRefreshData) {
        onRefreshData().catch(() => {});
      }
    } catch (err) {
      console.error('Staff appointment booking error:', err);
      setBookingError('অ্যাপয়েন্টমেন্ট বুকিং সম্পন্ন করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ যাচাই করে পুনরায় চেষ্টা করুন।');
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const mergedAppointments = useMemo(() => {
    const merged = [...locallyBookedAppointments, ...appointments];
    const seen = new Set<string>();
    const unique: any[] = [];
    merged.forEach(a => {
      const key = a.id || `${a.patient_phone}_${a.doctor_name}_${a.date}_${a.created_at}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(a);
      }
    });
    return unique;
  }, [locallyBookedAppointments, appointments]);

  const myAppointments = useMemo(() => {
    return mergedAppointments.filter(a => {
      const refCode = (a.referred_by_code || '').trim().toUpperCase();
      const matchRef = Boolean(myStaffCode && refCode === myStaffCode);
      const matchCreator = a.created_by === currentProfile.id || a.staff_id === currentProfile.id;
      const matchPatientId = Boolean(a.patient_id && myReferredIds.has(a.patient_id));
      const matchPhone = Boolean(a.patient_phone && myReferredPhones.has(a.patient_phone.trim()));
      return matchRef || matchCreator || matchPatientId || matchPhone;
    });
  }, [mergedAppointments, myStaffCode, currentProfile.id, myReferredIds, myReferredPhones]);

  const baseAppointmentsList = useMemo(() => {
    if (appScope === 'all' && permissions.manage_appointments) return mergedAppointments;
    return myAppointments;
  }, [appScope, permissions.manage_appointments, mergedAppointments, myAppointments]);

  const todayMySerialCount = useMemo(
    () => myAppointments.filter(a => extractDateKey(a) === todayKey).length,
    [myAppointments, todayKey]
  );

  const filteredScopedAppointments = useMemo(() => {
    return baseAppointmentsList.filter(a => {
      if (appDateFilter && extractDateKey(a) !== appDateFilter) {
        return false;
      }
      if (appSearch.trim()) {
        const q = appSearch.toLowerCase().trim();
        return (
          (a.patient_name || '').toLowerCase().includes(q) ||
          (a.patient_phone || '').toLowerCase().includes(q) ||
          (a.doctor_name || '').toLowerCase().includes(q) ||
          (a.referred_by_code || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [baseAppointmentsList, appDateFilter, appSearch]);

  const dateGroupedAppointments = useMemo(() => {
    const map = new Map<string, any[]>();
    filteredScopedAppointments.forEach(app => {
      const key = extractDateKey(app);
      const arr = map.get(key) || [];
      arr.push(app);
      map.set(key, arr);
    });
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === 'তারিখ অজানা') return 1;
      if (b[0] === 'তারিখ অজানা') return -1;
      return b[0].localeCompare(a[0]);
    });
  }, [filteredScopedAppointments]);

  // --- ALL ORDERS & STAFF CONFIRMATION WITH STAFF ID ---
  const [locallyCreatedOrders, setLocallyCreatedOrders] = useState<Order[]>([]);
  const [locallyUpdatedOrders, setLocallyUpdatedOrders] = useState<Record<string, Partial<Order>>>({});
  const [orderScope, setOrderScope] = useState<'all' | 'mine'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'verified' | 'completed'>('all');
  const [orderHistoryFilter, setOrderHistoryFilter] = useState<'all' | 'medicine' | 'lab_test'>('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [orderConfirmFeedback, setOrderConfirmFeedback] = useState<{ type: 'ok' | 'err'; orderId?: string; text: string } | null>(null);
  const [expandedWhatsAppPreviewId, setExpandedWhatsAppPreviewId] = useState<string | null>(null);
  const [orderDiscountEdits, setOrderDiscountEdits] = useState<Record<string, string>>({});

  const allMergedOrders = useMemo(() => {
    const merged = [...locallyCreatedOrders, ...orders];
    const seen = new Set<string>();
    const unique: Order[] = [];
    merged.forEach(o => {
      const key = o.id || `${o.created_at}_${o.item_name}_${o.sender_contact}`;
      if (!seen.has(key)) {
        seen.add(key);
        const patch = o.id && locallyUpdatedOrders[o.id] ? locallyUpdatedOrders[o.id] : {};
        unique.push({ ...o, ...patch });
      }
    });
    return unique;
  }, [locallyCreatedOrders, locallyUpdatedOrders, orders]);

  const myStaffOrders = useMemo(() => {
    return allMergedOrders.filter(o => {
      const matchStaffId =
        o.staff_id === currentProfile.id ||
        o.user_id === currentProfile.id ||
        o.confirmed_by_staff_id === currentProfile.id;
      const matchStaffCode = Boolean(
        myStaffCode &&
          ((o.staff_code || '').trim().toUpperCase() === myStaffCode ||
            (o.confirmed_by_staff_code || '').trim().toUpperCase() === myStaffCode ||
            (o.referred_by_code || '').trim().toUpperCase() === myStaffCode)
      );
      return matchStaffId || matchStaffCode;
    });
  }, [allMergedOrders, currentProfile.id, myStaffCode]);

  const pendingOrdersCount = useMemo(
    () => allMergedOrders.filter(o => !o.status || o.status === 'pending').length,
    [allMergedOrders]
  );

  const filteredStaffPanelOrders = useMemo(() => {
    const baseList = orderScope === 'all' ? allMergedOrders : myStaffOrders;
    const q = orderSearchQuery.toLowerCase().trim();
    return baseList.filter(o => {
      if (orderHistoryFilter === 'lab_test' && o.order_type !== 'lab_test') return false;
      if (orderHistoryFilter === 'medicine' && o.order_type === 'lab_test') return false;
      if (orderStatusFilter === 'pending' && o.status !== 'pending') return false;
      if (orderStatusFilter === 'verified' && o.status !== 'verified') return false;
      if (orderStatusFilter === 'completed' && o.status !== 'completed') return false;
      if (q) {
        const hit =
          (o.id || '').toLowerCase().includes(q) ||
          (o.patient_name || '').toLowerCase().includes(q) ||
          (o.sender_name || '').toLowerCase().includes(q) ||
          (o.sender_contact || '').toLowerCase().includes(q) ||
          (o.item_name || '').toLowerCase().includes(q) ||
          (o.coupon_code || '').toLowerCase().includes(q) ||
          (o.confirmed_by_staff_code || '').toLowerCase().includes(q) ||
          (o.confirmed_by_staff_name || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [allMergedOrders, myStaffOrders, orderScope, orderHistoryFilter, orderStatusFilter, orderSearchQuery]);

  const handleConfirmOrderWithStaffId = async (order: Order, nextStatus: 'verified' | 'completed' = 'verified') => {
    if (!order.id) return;
    setConfirmingOrderId(order.id);
    setOrderConfirmFeedback(null);

    try {
      await ensureFirebaseAuthSession();

      const breakdown = getOrderBreakdown(order);
      const rawDiscountInput = orderDiscountEdits[order.id];
      const hasCustomDiscount = rawDiscountInput !== undefined && rawDiscountInput.trim() !== '';
      const parsedDiscount = hasCustomDiscount ? Math.max(0, Math.round(Number(rawDiscountInput) || 0)) : null;

      const updatePayload: Record<string, any> = {
        status: nextStatus,
        confirmed_by_staff_id: currentProfile.id,
        confirmed_by_staff_name: currentProfile.full_name,
        confirmed_by_staff_code: myStaffCode || currentProfile.id,
        confirmed_by_staff_designation: currentProfile.designation || 'Staff',
        confirmed_at: new Date().toISOString(),
        ...(order.staff_id ? {} : { staff_id: currentProfile.id }),
        ...(order.staff_name ? {} : { staff_name: currentProfile.full_name }),
        ...(order.staff_code ? {} : { staff_code: myStaffCode || currentProfile.id })
      };

      if (parsedDiscount !== null) {
        const clampedDiscount = Math.min(parsedDiscount, breakdown.originalAmount);
        updatePayload.original_amount = breakdown.originalAmount;
        updatePayload.manual_discount_amount = clampedDiscount;
        updatePayload.coupon_discount_amount = clampedDiscount;
        if (breakdown.originalAmount > 0) {
          updatePayload.coupon_discount_percent = Math.round((clampedDiscount / breakdown.originalAmount) * 100);
        }
        updatePayload.amount = Math.max(0, breakdown.originalAmount - clampedDiscount);
      }

      try {
        await updateDoc(doc(db, 'orders', order.id), updatePayload);
      } catch (primaryErr: any) {
        const msg = String(primaryErr?.code || primaryErr?.message || '');
        if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED') || msg.includes('unauthenticated')) {
          await runWithServiceOperatorFirestore(async serviceDb => {
            await updateDoc(doc(serviceDb, 'orders', order.id!), updatePayload);
          });
        } else {
          throw primaryErr;
        }
      }

      setLocallyUpdatedOrders(prev => ({
        ...prev,
        [order.id!]: { ...prev[order.id!], ...updatePayload }
      }));

      // Automatically credit 5% staff commission to wallet on verified/completed
      let commissionBanner = '';
      const commResult = await creditOrderCommissionToStaff(
        order.id,
        { ...order, ...updatePayload } as Order,
        profiles
      );
      if (commResult.credited && commResult.amount > 0) {
        setLocallyUpdatedOrders(prev => ({
          ...prev,
          [order.id!]: {
            ...prev[order.id!],
            staff_commission_credited: true,
            staff_commission_amount: commResult.amount,
            staff_commission_rate: STAFF_ORDER_COMMISSION_PERCENT
          }
        }));
        if (!commResult.staffId || commResult.staffId === currentProfile.id) {
          const updatedBal = liveWalletBalance + commResult.amount;
          setLocalWalletBalanceOverride(updatedBal);
          onBalanceUpdated?.(updatedBal);
        }
        commissionBanner = ` 🎉 ৫% কমিশন (+৳${commResult.amount}) ওয়ালেটে যুক্ত হয়েছে!`;
      }

      setOrderConfirmFeedback({
        type: 'ok',
        orderId: order.id,
        text: `অর্ডার (${order.patient_name || order.sender_name}) আপনার স্টাফ আইডি (${myStaffCode || currentProfile.id}) দিয়ে সফলভাবে ${
          nextStatus === 'completed' ? 'সম্পন্ন (Completed)' : 'কনফার্ম (Verified)'
        } করা হয়েছে!${commissionBanner} এখন নিচের হোয়াটসঅ্যাপ বাটনে ক্লিক করে রোগীকে সম্পূর্ণ বিবরণ পাঠান।`
      });

      if (onRefreshData) {
        onRefreshData().catch(() => {});
      }
    } catch (err: any) {
      console.error('Staff order confirmation error:', err);
      setOrderConfirmFeedback({
        type: 'err',
        orderId: order.id,
        text: 'অর্ডার কনফার্ম করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ যাচাই করে পুনরায় চেষ্টা করুন।'
      });
    } finally {
      setConfirmingOrderId(null);
    }
  };

  // --- SUBSCRIPTIONS (৳50 COMMISSION PER APPROVED PACKAGE) ---
  const [locallyCreatedSubscriptions, setLocallyCreatedSubscriptions] = useState<Subscription[]>([]);
  const [subPlanType, setSubPlanType] = useState<SubscriptionPlanType>('tier1_test_discount');
  const [subDuration, setSubDuration] = useState<3 | 5>(3);
  const [subCustName, setSubCustName] = useState('');
  const [subCustPhone, setSubCustPhone] = useState('');
  const [subCustDistrict, setSubCustDistrict] = useState('নীলফামারী');
  const [subCustAddress, setSubCustAddress] = useState('');
  const [subPayMethod, setSubPayMethod] = useState<'bkash' | 'nagad' | 'rocket'>('bkash');
  const [subSenderPhone, setSubSenderPhone] = useState('');
  const [subTrxId, setSubTrxId] = useState('');
  const [isSubmittingSub, setIsSubmittingSub] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [subSuccess, setSubSuccess] = useState<Subscription | null>(null);

  const mergedSubscriptions = useMemo(() => {
    const merged = [...locallyCreatedSubscriptions, ...subscriptions];
    const seen = new Set<string>();
    const unique: Subscription[] = [];
    merged.forEach(s => {
      const key = s.id || `${s.card_number}_${s.user_phone}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(s);
      }
    });
    return unique;
  }, [locallyCreatedSubscriptions, subscriptions]);

  const mySubscriptions = useMemo(() => {
    return mergedSubscriptions.filter(s => {
      const matchId = s.staff_id === currentProfile.id || s.commission_to_id === currentProfile.id;
      const matchCode = Boolean(
        myStaffCode &&
          ((s.staff_code || '').trim().toUpperCase() === myStaffCode ||
            (s.referred_by_code || '').trim().toUpperCase() === myStaffCode)
      );
      const matchUser = Boolean(s.user_id && myReferredIds.has(s.user_id));
      return matchId || matchCode || matchUser;
    });
  }, [mergedSubscriptions, currentProfile.id, myStaffCode, myReferredIds]);

  const handleSubmitFieldSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubError(null);
    setSubSuccess(null);

    if (!subCustName.trim() || subCustName.trim().length < 2) {
      setSubError('গ্রাহক / রোগীর পূর্ণ নাম লিখুন।');
      return;
    }
    const cleanPhone = subCustPhone.trim().replace(/[^0-9]/g, '');
    if (cleanPhone.length !== 11) {
      setSubError('সঠিক ১১-ডিজিটের মোবাইল নম্বর দিন।');
      return;
    }
    const cleanSender = subSenderPhone.trim().replace(/[^0-9]/g, '');
    if (cleanSender.length < 11) {
      setSubError('যে নম্বর থেকে পেমেন্ট করা হয়েছে সেই নম্বরটি দিন।');
      return;
    }
    if (!subTrxId.trim() || subTrxId.trim().length < 4) {
      setSubError('সঠিক পেমেন্ট TrxID প্রদান করুন।');
      return;
    }

    setIsSubmittingSub(true);
    try {
      await ensureFirebaseAuthSession();
      const planObj = SUBSCRIPTION_PLANS.find(p => p.id === subPlanType) || SUBSCRIPTION_PLANS[0];
      const pricingObj = planObj.pricing.find(pr => pr.durationYears === subDuration) || planObj.pricing[0];
      const matchedPatient = profiles.find(
        p => (p.phone || '').replace(/[^0-9]/g, '') === cleanPhone
      );
      const cardNumber = `NIL-SUB-${Math.floor(100000 + Math.random() * 900000)}`;

      const subPayload: Omit<Subscription, 'id'> = {
        user_id: matchedPatient?.id || `staff_pat_${cleanPhone}`,
        user_name: subCustName.trim(),
        user_phone: cleanPhone,
        user_email: matchedPatient?.virtual_email || `${cleanPhone}@nilpha.com`,
        district: subCustDistrict.trim() || 'নীলফামারী',
        address: subCustAddress.trim(),
        plan_type: subPlanType,
        plan_name: planObj.title,
        duration_years: subDuration,
        fee: pricingObj.price,
        payment_method: subPayMethod,
        payment_sender_phone: cleanSender,
        trx_id: subTrxId.trim().toUpperCase(),
        card_number: cardNumber,
        status: 'pending',
        created_at: new Date().toISOString(),
        referred_by_code: myStaffCode || currentProfile.id,
        staff_id: currentProfile.id,
        staff_name: currentProfile.full_name,
        staff_code: myStaffCode || currentProfile.id,
        commission_amount: STAFF_SUBSCRIPTION_COMMISSION_BDT,
        commission_credited: false
      };

      let savedId = '';
      try {
        const docRef = await addDoc(collection(db, 'subscriptions'), subPayload);
        savedId = docRef.id;
      } catch (primErr: any) {
        const msg = String(primErr?.code || primErr?.message || '');
        if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED') || msg.includes('unauthenticated')) {
          await runWithServiceOperatorFirestore(async serviceDb => {
            const docRef = await addDoc(collection(serviceDb, 'subscriptions'), subPayload);
            savedId = docRef.id;
          });
        } else {
          throw primErr;
        }
      }

      const createdSub: Subscription = { id: savedId || `sub_${Date.now()}`, ...subPayload };
      setLocallyCreatedSubscriptions(prev => [createdSub, ...prev]);
      setSubSuccess(createdSub);
      setSubCustName('');
      setSubCustPhone('');
      setSubCustAddress('');
      setSubSenderPhone('');
      setSubTrxId('');

      if (onRefreshData) {
        onRefreshData().catch(() => {});
      }
    } catch (err) {
      console.error('Staff subscription creation error:', err);
      setSubError('সাবস্ক্রিপশন আবেদন জমা দিতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setIsSubmittingSub(false);
    }
  };

  // --- STAFF COMMISSION WALLET, DAILY LEDGER & BKASH/NAGAD WITHDRAWAL ---
  const [locallyCreatedWithdrawals, setLocallyCreatedWithdrawals] = useState<Withdrawal[]>([]);
  const [dailyDateFilter, setDailyDateFilter] = useState<string>(''); // '' = all dates
  const [wdMethod, setWdMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [wdAccount, setWdAccount] = useState<string>(currentProfile.phone || '');
  const [wdAmount, setWdAmount] = useState<string>('');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);
  const [wdFeedback, setWdFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const mergedWithdrawals = useMemo(() => {
    const merged = [...locallyCreatedWithdrawals, ...withdrawals];
    const seen = new Set<string>();
    const unique: Withdrawal[] = [];
    merged.forEach(w => {
      const key = w.id || `${w.created_at}_${w.amount}_${w.account_number}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(w);
      }
    });
    return unique.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }, [locallyCreatedWithdrawals, withdrawals]);

  const myWithdrawals = useMemo(() => {
    return mergedWithdrawals.filter(
      w =>
        w.user_id === currentProfile.id ||
        (myStaffCode && (w.staff_code || '').trim().toUpperCase() === myStaffCode)
    );
  }, [mergedWithdrawals, currentProfile.id, myStaffCode]);

  const commissionStats = useMemo(() => {
    let earnedFromSubs = 0;
    let pendingFromSubs = 0;
    mySubscriptions.forEach(s => {
      const amt = s.commission_amount ?? STAFF_SUBSCRIPTION_COMMISSION_BDT;
      if (s.commission_credited || s.status === 'approved') {
        earnedFromSubs += amt;
      } else if (s.status === 'pending') {
        pendingFromSubs += amt;
      }
    });

    let earnedFromOrders = 0;
    let pendingFromOrders = 0;
    myStaffOrders.forEach(o => {
      const amt = o.staff_commission_amount ?? Math.round((o.amount || 0) * (STAFF_ORDER_COMMISSION_PERCENT / 100));
      if (o.staff_commission_credited || o.status === 'verified' || o.status === 'completed') {
        earnedFromOrders += amt;
      } else if (o.status === 'pending') {
        pendingFromOrders += amt;
      }
    });

    const withdrawnPaid = myWithdrawals
      .filter(w => w.status === 'completed')
      .reduce((s, w) => s + (w.amount || 0), 0);
    const withdrawnPending = myWithdrawals
      .filter(w => w.status === 'pending')
      .reduce((s, w) => s + (w.amount || 0), 0);

    return {
      earnedFromSubs,
      pendingFromSubs,
      earnedFromOrders,
      pendingFromOrders,
      totalEarned: earnedFromSubs + earnedFromOrders,
      totalPending: pendingFromSubs + pendingFromOrders,
      withdrawnPaid,
      withdrawnPending
    };
  }, [mySubscriptions, myStaffOrders, myWithdrawals]);

  interface DailyLedgerRow {
    dateKey: string;
    registrationsCount: number;
    appointmentsCount: number;
    labTestsCount: number;
    labTestsCommission: number;
    subscriptionsCount: number;
    subscriptionsCommission: number;
    productsCount: number;
    productsCommission: number;
    totalCommission: number;
  }

  const dailyLedgerRows = useMemo<DailyLedgerRow[]>(() => {
    const map = new Map<string, DailyLedgerRow>();
    const ensureRow = (dateKey: string) => {
      const cleanKey = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : 'পূর্বের রেকর্ড';
      if (!map.has(cleanKey)) {
        map.set(cleanKey, {
          dateKey: cleanKey,
          registrationsCount: 0,
          appointmentsCount: 0,
          labTestsCount: 0,
          labTestsCommission: 0,
          subscriptionsCount: 0,
          subscriptionsCommission: 0,
          productsCount: 0,
          productsCommission: 0,
          totalCommission: 0
        });
      }
      return map.get(cleanKey)!;
    };

    myReferredUsers.forEach(u => {
      const k = extractDateKey({ created_at: u.created_at });
      const row = ensureRow(k);
      row.registrationsCount += 1;
    });

    myAppointments.forEach(app => {
      const k = extractDateKey(app);
      const row = ensureRow(k);
      row.appointmentsCount += 1;
    });

    myStaffOrders.forEach(o => {
      if (o.status === 'cancelled') return;
      const k = extractDateKey({ created_at: o.created_at });
      const row = ensureRow(k);
      const comm = o.staff_commission_amount ?? Math.round((o.amount || 0) * (STAFF_ORDER_COMMISSION_PERCENT / 100));
      if (o.order_type === 'lab_test') {
        row.labTestsCount += 1;
        row.labTestsCommission += comm;
      } else {
        row.productsCount += 1;
        row.productsCommission += comm;
      }
      row.totalCommission += comm;
    });

    mySubscriptions.forEach(s => {
      if (s.status === 'rejected') return;
      const k = extractDateKey({ created_at: s.created_at });
      const row = ensureRow(k);
      const comm = s.commission_amount ?? STAFF_SUBSCRIPTION_COMMISSION_BDT;
      row.subscriptionsCount += 1;
      row.subscriptionsCommission += comm;
      row.totalCommission += comm;
    });

    // Always ensure today's row exists so staff immediately sees Today's ledger
    ensureRow(todayKey);

    return Array.from(map.values()).sort((a, b) => {
      const aDated = /^\d{4}-\d{2}-\d{2}$/.test(a.dateKey);
      const bDated = /^\d{4}-\d{2}-\d{2}$/.test(b.dateKey);
      if (aDated && bDated) return b.dateKey.localeCompare(a.dateKey);
      if (aDated) return -1;
      if (bDated) return 1;
      return 0;
    });
  }, [myReferredUsers, myAppointments, myStaffOrders, mySubscriptions, todayKey]);

  const todayLedgerRow = useMemo(
    () =>
      dailyLedgerRows.find(r => r.dateKey === todayKey) || {
        dateKey: todayKey,
        registrationsCount: 0,
        appointmentsCount: 0,
        labTestsCount: 0,
        labTestsCommission: 0,
        subscriptionsCount: 0,
        subscriptionsCommission: 0,
        productsCount: 0,
        productsCommission: 0,
        totalCommission: 0
      },
    [dailyLedgerRows, todayKey]
  );

  const filteredDailyLedgerRows = useMemo(() => {
    if (!dailyDateFilter) return dailyLedgerRows;
    return dailyLedgerRows.filter(r => r.dateKey === dailyDateFilter);
  }, [dailyLedgerRows, dailyDateFilter]);

  const handleStaffWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdFeedback(null);
    const numAmt = Number(wdAmount);

    setIsSubmittingWd(true);
    try {
      const res = await submitStaffWithdrawalRequest(
        { ...currentProfile, taka_balance: liveWalletBalance },
        wdMethod,
        wdAccount,
        numAmt
      );
      if (!res.ok) {
        setWdFeedback({ type: 'err', text: res.error || 'উইথড্র সম্পন্ন করা যায়নি।' });
        return;
      }
      if (res.withdrawal) {
        setLocallyCreatedWithdrawals(prev => [res.withdrawal!, ...prev]);
      }
      if (typeof res.newBalance === 'number') {
        setLocalWalletBalanceOverride(res.newBalance);
        onBalanceUpdated?.(res.newBalance);
      }
      setWdAmount('');
      setWdFeedback({
        type: 'ok',
        text: `✓ আপনার ৳${numAmt} টাকার ${wdMethod === 'bkash' ? 'বিকাশ' : 'নগদ'} উইথড্র রিকোয়েস্ট (${wdAccount}) সফলভাবে জমা হয়েছে! অ্যাডমিন পেমেন্ট সম্পন্ন করলে আপনার নম্বরে টাকা পৌঁছে যাবে।`
      });
      if (onRefreshData) {
        onRefreshData().catch(() => {});
      }
    } catch (err: any) {
      console.error('Staff withdrawal submit error:', err);
      setWdFeedback({ type: 'err', text: 'উইথড্র সাবমিট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।' });
    } finally {
      setIsSubmittingWd(false);
    }
  };

  // --- CREATE USER WITH STAFF CODE ---
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [newPatientPassword, setNewPatientPassword] = useState('123456');
  const [newPatientDistrict, setNewPatientDistrict] = useState('নীলফামারী');
  const [newPatientUpazila, setNewPatientUpazila] = useState('ডোমার');
  const [newPatientVillage, setNewPatientVillage] = useState('');
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);
  const [patientCreateError, setPatientCreateError] = useState<string | null>(null);
  const [createdPatientSuccess, setCreatedPatientSuccess] = useState<{
    name: string;
    phone: string;
    pass: string;
    code: string;
  } | null>(null);

  const generateRandomUserPass = () => {
    const num = Math.floor(100000 + Math.random() * 900000);
    setNewPatientPassword(String(num));
  };

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setPatientCreateError(null);

    const name = newPatientName.trim();
    const phone = newPatientPhone.trim().replace(/[^0-9]/g, '');
    const pass = newPatientPassword.trim();

    if (!name) {
      setPatientCreateError('রোগী/গ্রাহকের পূর্ণ নাম লিখুন।');
      return;
    }
    if (phone.length !== 11 || !phone.startsWith('01')) {
      setPatientCreateError('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017xxxxxxxx)।');
      return;
    }
    if (pass.length < 6) {
      setPatientCreateError('পাসওয়ার্ড ন্যূনতম ৬ ডিজিট হতে হবে।');
      return;
    }

    const phoneExists = profiles.some(p => p.phone === phone);
    if (phoneExists) {
      setPatientCreateError(`এই মোবাইল নম্বর (${phone}) ইতিমধ্যে অ্যাকাউন্টে রয়েছে।`);
      return;
    }

    setIsCreatingPatient(true);
    let tempAppRef: any = null;

    try {
      await ensureFirebaseAuthSession();
      const appOptions = auth.app.options;
      const tempAppName = `TempPatientApp-${Date.now()}`;
      tempAppRef = initializeApp(appOptions, tempAppName);
      const tempAuth = getTempAuth(tempAppRef);

      const normalizedEmail = `${phone}@nilpha.com`;
      let userId = '';

      try {
        const credential = await createUserWithEmailAndPassword(tempAuth, normalizedEmail, pass);
        userId = credential.user.uid;
      } catch (authErr: any) {
        console.warn('TempAuth createUser error, fallback to custom ID:', authErr?.message || authErr);
        userId = 'pat_' + phone + '_' + Date.now();
      }

      const cleanName = name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'USER';
      const userRefCode = `${cleanName}${phone.slice(-4)}`;

      const newProfile: Profile = {
        id: userId,
        full_name: name,
        phone: phone,
        virtual_email: normalizedEmail,
        role: UserRole.PATIENT,
        status: 'active',
        referral_code: userRefCode,
        referred_by_code: myStaffCode,
        created_password: pass,
        district: newPatientDistrict,
        upazila: newPatientUpazila,
        village: newPatientVillage,
        reward_points: 0,
        taka_balance: 0,
        created_by: currentProfile.id,
        created_at: new Date().toISOString()
      };

      await setDoc(doc(db, 'profiles', userId), newProfile);
      await signTempOut(tempAuth);

      setCreatedPatientSuccess({
        name,
        phone,
        pass,
        code: myStaffCode
      });

      setNewPatientName('');
      setNewPatientPhone('');
      setNewPatientPassword('123456');
      setNewPatientVillage('');

      if (onRefreshData) {
        await onRefreshData();
      }
    } catch (err: any) {
      console.error('Create patient error:', err);
      setPatientCreateError(err.message || 'ইউজার অ্যাকাউন্ট তৈরিতে সমস্যা হয়েছে।');
    } finally {
      if (tempAppRef) {
        try {
          await deleteApp(tempAppRef);
        } catch (delErr) {
          console.error('Temp app delete error:', delErr);
        }
      }
      setIsCreatingPatient(false);
    }
  };

  // --- MEDICINE & OTHER PRODUCTS CATALOG + CART + CHECKOUT ---
  const [medSearch, setMedSearch] = useState('');
  const [medCategoryTab, setMedCategoryTab] = useState<'all' | 'medicine' | 'equipment' | 'service'>('all');
  const [medCompanyFilter, setMedCompanyFilter] = useState('all');
  const [medTypeFilter, setMedTypeFilter] = useState('all');
  const [medVisibleLimit, setMedVisibleLimit] = useState(24);

  // Custom / Manual Item Add
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState<string>('');
  const [customItemQty, setCustomItemQty] = useState<number>(1);
  const [customItemCategory, setCustomItemCategory] = useState<'medicine' | 'accessory' | 'service'>('accessory');

  const [medCart, setMedCart] = useState<CartLineItem[]>([]);
  const [medCustomerName, setMedCustomerName] = useState('');
  const [medCustomerPhone, setMedCustomerPhone] = useState('');
  const [medDeliveryAddress, setMedDeliveryAddress] = useState('');
  const [medDeliveryFee, setMedDeliveryFee] = useState<number>(30);
  const [medDeliverySpeed, setMedDeliverySpeed] = useState<'standard_12_24h' | 'express_2h'>('standard_12_24h');
  const [medPaymentType, setMedPaymentType] = useState<'offline' | 'online'>('offline');
  const [medPaymentMethod, setMedPaymentMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [medTrxId, setMedTrxId] = useState('');
  const [medPromoInput, setMedPromoInput] = useState('');
  const [medAppliedCoupon, setMedAppliedCoupon] = useState<Coupon | null>(null);
  const [medPromoMsg, setMedPromoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSubmittingMedOrder, setIsSubmittingMedOrder] = useState(false);
  const [medOrderSuccess, setMedOrderSuccess] = useState<Order | null>(null);
  const [medOrderError, setMedOrderError] = useState<string | null>(null);

  const filteredCatalogItems = useMemo(() => {
    const q = medSearch.toLowerCase().trim();
    const list: Array<{
      id: string;
      name: string;
      bnName: string;
      subtitle: string;
      badge: string;
      price: number;
      unit: string;
      itemCategory: 'medicine' | 'accessory' | 'service';
    }> = [];

    if (medCategoryTab === 'all' || medCategoryTab === 'medicine' || medCategoryTab === 'equipment') {
      ALL_MEDICINES_DATA.forEach(item => {
        if (medCategoryTab === 'medicine' && item.category !== 'medicine') return;
        if (medCategoryTab === 'equipment' && item.category !== 'equipment') return;
        if (medCompanyFilter !== 'all') {
          const compObj = TOP_PHARMA_COMPANIES.find(c => c.id === medCompanyFilter);
          if (compObj && item.company !== compObj.name) return;
        }
        if (medTypeFilter !== 'all' && item.type !== medTypeFilter) return;
        if (q) {
          const hit =
            item.name.toLowerCase().includes(q) ||
            item.bnName.toLowerCase().includes(q) ||
            item.generic.toLowerCase().includes(q) ||
            item.company.toLowerCase().includes(q);
          if (!hit) return;
        }
        list.push({
          id: item.id,
          name: `${item.bnName} (${item.name})`,
          bnName: item.bnName,
          subtitle: `${item.generic} • ${item.companyBn || item.company}`,
          badge: item.category === 'equipment' ? '🩺 মেডিকেল এক্সেসরিজ' : `💊 ${item.typeBn || item.type}`,
          price: item.price,
          unit: item.unit,
          itemCategory: item.category === 'equipment' ? 'accessory' : 'medicine'
        });
      });
    }

    if (medCategoryTab === 'all' || medCategoryTab === 'service') {
      EMERGENCY_SERVICES.forEach(srv => {
        if (q) {
          const hit =
            srv.name.toLowerCase().includes(q) || srv.description.toLowerCase().includes(q);
          if (!hit) return;
        }
        list.push({
          id: srv.id,
          name: srv.name,
          bnName: srv.name,
          subtitle: srv.description,
          badge: `${srv.icon} অন্যান্য / হোম সেবা`,
          price: srv.price,
          unit: '১ বার সার্ভিস',
          itemCategory: 'service'
        });
      });
    }

    return list;
  }, [medSearch, medCategoryTab, medCompanyFilter, medTypeFilter]);

  const addToMedCart = (item: {
    id: string;
    name: string;
    subLabel?: string;
    price: number;
    category: 'medicine' | 'accessory' | 'service';
  }) => {
    setMedOrderSuccess(null);
    setMedOrderError(null);
    setMedCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => (i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const updateMedCartQty = (id: string, delta: number) => {
    setMedCart(prev =>
      prev
        .map(item => (item.id === id ? { ...item, quantity: item.quantity + delta } : item))
        .filter(item => item.quantity > 0)
    );
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customItemName.trim();
    const numericPrice = Number(customItemPrice);
    if (!cleanName || !numericPrice || numericPrice <= 0) {
      return;
    }
    const id = `custom_${Date.now()}`;
    setMedCart(prev => [
      ...prev,
      {
        id,
        name: cleanName,
        subLabel: 'কাস্টম / অন্যান্য আইটেম',
        price: numericPrice,
        quantity: Math.max(1, customItemQty || 1),
        category: customItemCategory
      }
    ]);
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty(1);
    setShowCustomItemForm(false);
  };

  const medCartSubtotal = useMemo(
    () => medCart.reduce((sum, i) => sum + i.price * i.quantity, 0),
    [medCart]
  );

  const medDiscountAmount = useMemo(() => {
    if (!medAppliedCoupon) return 0;
    return Math.round((medCartSubtotal * medAppliedCoupon.discount_percent) / 100);
  }, [medAppliedCoupon, medCartSubtotal]);

  const medExpressFee = medDeliverySpeed === 'express_2h' ? 50 : 0;
  const medFinalPayable = Math.max(0, medCartSubtotal - medDiscountAmount) + medDeliveryFee + medExpressFee;

  const handleApplyMedPromo = (overrideCode?: string) => {
    const code = (overrideCode ?? medPromoInput).trim().toUpperCase();
    if (!code) {
      setMedPromoMsg({ type: 'err', text: 'প্রোমো কোড লিখুন অথবা তালিকা থেকে সিলেক্ট করুন।' });
      return;
    }
    const res = validateCoupon(code, medCartSubtotal, 'medicines', effectiveCoupons, currentProfile);
    if (res.valid && res.coupon) {
      setMedPromoInput(res.coupon.code);
      setMedAppliedCoupon(res.coupon);
      setMedPromoMsg({ type: 'ok', text: res.message });
    } else {
      setMedAppliedCoupon(null);
      setMedPromoMsg({ type: 'err', text: res.message });
    }
  };

  const handleConfirmMedicineOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setMedOrderError(null);
    if (medCart.length === 0) {
      setMedOrderError('অনুগ্রহ করে অন্তত একটি ঔষধ বা পণ্য কার্টে যোগ করুন।');
      return;
    }
    if (!medCustomerName.trim() || medCustomerName.trim().length < 2) {
      setMedOrderError('অনুগ্রহ করে ক্রেতা / রোগীর নাম লিখুন।');
      return;
    }
    if (!medCustomerPhone.trim() || medCustomerPhone.trim().length < 11) {
      setMedOrderError('সঠিক ১১-ডিজিটের মোবাইল নম্বর দিন।');
      return;
    }
    if (!medDeliveryAddress.trim() || medDeliveryAddress.trim().length < 3) {
      setMedOrderError('ডেলিভারির সম্পূর্ণ ঠিকানা উল্লেখ করুন।');
      return;
    }
    if (medPaymentType === 'online' && !medTrxId.trim()) {
      setMedOrderError('অনলাইন পেমেন্টের জন্য TrxID প্রদান করুন।');
      return;
    }

    setIsSubmittingMedOrder(true);
    try {
      await ensureFirebaseAuthSession();
      const itemsText = medCart.map(i => `${i.name} x ${i.quantity} (৳${i.price * i.quantity})`).join(', ');
      const discountedAmount = Math.max(0, medCartSubtotal - medDiscountAmount);
      const hasMedicine = medCart.some(i => i.category === 'medicine');
      const deliveryLabel =
        medDeliveryFee === 0
          ? 'সরাসরি অফিস/স্টোর (৳০)'
          : medDeliveryFee === 30
          ? 'নীলফামারী শহর ২ কিমি (৳৩০)'
          : medDeliveryFee === 50
          ? '৫ কিমি এরিয়া (৳৫০)'
          : '১০ কিমি এরিয়া (৳৮০)';

      const deliverySpeedLabel =
        medDeliverySpeed === 'express_2h'
          ? 'অর্ডার করা থেকে ২ ঘণ্টার মধ্যে দ্রুত ডেলিভারি (+৳৫০)'
          : 'অর্ডার শুরুর ১২ থেকে ২৪ ঘণ্টার মধ্যে (অতিরিক্ত চার্জ নেই)';
      const fullDeliveryLabel = `${deliveryLabel} • ${
        medDeliverySpeed === 'express_2h' ? '২ ঘণ্টার মধ্যে (+৳৫০)' : '১২-২৪ ঘণ্টায় (অতিরিক্ত ৳০)'
      }`;

      const cleanCustomerPhone = medCustomerPhone.trim().replace(/[^0-9]/g, '');
      const matchedPatient = profiles.find(
        p => (p.phone || '').replace(/[^0-9]/g, '') === cleanCustomerPhone
      );

      const newOrder: Order = {
        user_id: matchedPatient?.id || currentProfile.id,
        user_email: matchedPatient?.virtual_email || currentProfile.virtual_email || `${currentProfile.phone || 'staff'}@nilpha.com`,
        item_name: `স্টাফ অর্ডার (${hasMedicine ? 'ঔষধ ও পণ্য' : 'মেডিকেল পণ্য/সেবা'}): ${itemsText}`,
        order_type: hasMedicine ? 'medicine' : 'accessory',
        amount: discountedAmount,
        original_amount: medCartSubtotal,
        shipping: medDeliveryFee + medExpressFee,
        delivery_speed: medDeliverySpeed,
        delivery_speed_label: deliverySpeedLabel,
        express_delivery_fee: medExpressFee,
        delivery_distance_label: fullDeliveryLabel,
        payment_method: medPaymentType === 'offline' ? 'Cash on Delivery (Staff)' : medPaymentMethod,
        payment_type: medPaymentType,
        sender_name: `${currentProfile.full_name} (স্টাফ)`,
        sender_contact: medCustomerPhone.trim(),
        patient_name: medCustomerName.trim(),
        delivery_address: medDeliveryAddress.trim(),
        trx_id:
          medPaymentType === 'offline'
            ? `STAFF-COD-${Math.random().toString(36).substring(2, 7).toUpperCase()}`
            : medTrxId.trim(),
        referred_by_code: myStaffCode,
        staff_id: currentProfile.id,
        staff_name: currentProfile.full_name,
        staff_code: myStaffCode,
        confirmed_by_staff_id: currentProfile.id,
        confirmed_by_staff_name: currentProfile.full_name,
        confirmed_by_staff_code: myStaffCode || currentProfile.id,
        confirmed_by_staff_designation: currentProfile.designation || 'Staff',
        confirmed_at: new Date().toISOString(),
        items: medCart.map(i => ({
          id: i.id,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          category: i.category
        })),
        coupon_code: medAppliedCoupon ? medAppliedCoupon.code : undefined,
        coupon_discount_percent: medAppliedCoupon ? medAppliedCoupon.discount_percent : undefined,
        coupon_discount_amount: medDiscountAmount > 0 ? medDiscountAmount : undefined,
        staff_commission_rate: STAFF_ORDER_COMMISSION_PERCENT,
        staff_commission_amount: Math.round(discountedAmount * (STAFF_ORDER_COMMISSION_PERCENT / 100)),
        staff_commission_credited: false,
        status: 'verified',
        created_at: new Date().toISOString()
      };

      const cleanMedOrder = Object.fromEntries(Object.entries(newOrder).filter(([, v]) => v !== undefined));
      const docRef = await addDoc(collection(db, 'orders'), cleanMedOrder);
      let savedOrder: Order = { ...newOrder, id: docRef.id };

      // Credit 5% commission directly to staff wallet
      const commRes = await creditOrderCommissionToStaff(docRef.id, savedOrder, profiles);
      if (commRes.credited && commRes.amount > 0) {
        savedOrder = { ...savedOrder, staff_commission_credited: true, staff_commission_amount: commRes.amount };
        const updatedBal = liveWalletBalance + commRes.amount;
        setLocalWalletBalanceOverride(updatedBal);
        onBalanceUpdated?.(updatedBal);
      }

      setLocallyCreatedOrders(prev => [savedOrder, ...prev]);
      setMedOrderSuccess(savedOrder);
      setMedCart([]);
      setMedTrxId('');
      setMedDeliverySpeed('standard_12_24h');
      setMedAppliedCoupon(null);
      setMedPromoInput('');
      setMedPromoMsg(null);

      if (onRefreshData) {
        onRefreshData().catch(() => {});
      }
    } catch (err: any) {
      console.error('Staff medicine order error:', err);
      setMedOrderError('অর্ডার কনফার্ম করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।');
    } finally {
      setIsSubmittingMedOrder(false);
    }
  };

  // --- LAB TEST CATALOG + CART + CHECKOUT ---
  const [labSearch, setLabSearch] = useState('');
  const [labCategoryFilter, setLabCategoryFilter] = useState<string>('all');
  const [labCart, setLabCart] = useState<LabTest[]>([]);
  const [labHospitalName, setLabHospitalName] = useState<string>(hospitals[0]?.name || 'নির্দিষ্ট কোনো হাসপাতাল নেই');
  const [labPatientName, setLabPatientName] = useState('');
  const [labPatientPhone, setLabPatientPhone] = useState('');
  const [labPatientAddress, setLabPatientAddress] = useState('');
  const [labCollectionFee, setLabCollectionFee] = useState<number>(0);
  const [labIncludeReportDelivery, setLabIncludeReportDelivery] = useState<boolean>(true);
  const [labPaymentType, setLabPaymentType] = useState<'offline' | 'online'>('offline');
  const [labPaymentMethod, setLabPaymentMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [labTrxId, setLabTrxId] = useState('');
  const [labPromoInput, setLabPromoInput] = useState('');
  const [labAppliedCoupon, setLabAppliedCoupon] = useState<Coupon | null>(null);
  const [labPromoMsg, setLabPromoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSubmittingLabOrder, setIsSubmittingLabOrder] = useState(false);
  const [labOrderSuccess, setLabOrderSuccess] = useState<Order | null>(null);
  const [labOrderError, setLabOrderError] = useState<string | null>(null);

  const filteredLabTests = useMemo(() => {
    return labTests.filter(t => {
      if (t.isActive === false) return false;
      if (labCategoryFilter !== 'all' && (t.category || 'Other') !== labCategoryFilter) return false;
      if (labSearch.trim()) {
        const q = labSearch.toLowerCase().trim();
        return (
          (t.name || '').toLowerCase().includes(q) ||
          (t.category || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [labTests, labCategoryFilter, labSearch]);

  const toggleLabTestInCart = (test: LabTest) => {
    setLabOrderSuccess(null);
    setLabOrderError(null);
    setLabCart(prev => {
      const exists = prev.some(item => item.id === test.id);
      if (exists) return prev.filter(item => item.id !== test.id);
      return [...prev, test];
    });
  };

  const labTestsBaseSubtotal = useMemo(
    () => labCart.reduce((sum, t) => sum + (t.discountPrice || t.price || 0), 0),
    [labCart]
  );

  const labSpecimenTubes = useMemo(
    () =>
      calculateRequiredLabTubes(
        labCart.map(t => ({ id: t.id, name: t.name, category: t.category || 'Pathology' }))
      ),
    [labCart]
  );

  const labTubesSubtotal = useMemo(
    () => labSpecimenTubes.reduce((sum, tb) => sum + tb.price * tb.quantity, 0),
    [labSpecimenTubes]
  );

  const labCartSubtotal = labTestsBaseSubtotal + labTubesSubtotal;

  const labDiscountAmount = useMemo(() => {
    if (!labAppliedCoupon) return 0;
    return Math.round((labCartSubtotal * labAppliedCoupon.discount_percent) / 100);
  }, [labAppliedCoupon, labCartSubtotal]);

  const labReportDeliveryFee = labIncludeReportDelivery ? 50 : 0;
  const labFinalPayable = Math.max(0, labCartSubtotal - labDiscountAmount) + labCollectionFee + labReportDeliveryFee;

  const handleApplyLabPromo = (overrideCode?: string) => {
    const code = (overrideCode ?? labPromoInput).trim().toUpperCase();
    if (!code) {
      setLabPromoMsg({ type: 'err', text: 'প্রোমো কোড লিখুন অথবা তালিকা থেকে সিলেক্ট করুন।' });
      return;
    }
    const res = validateCoupon(code, labCartSubtotal, 'tests', effectiveCoupons, currentProfile);
    if (res.valid && res.coupon) {
      setLabPromoInput(res.coupon.code);
      setLabAppliedCoupon(res.coupon);
      setLabPromoMsg({ type: 'ok', text: res.message });
    } else {
      setLabAppliedCoupon(null);
      setLabPromoMsg({ type: 'err', text: res.message });
    }
  };

  const handleConfirmLabOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setLabOrderError(null);
    if (labCart.length === 0) {
      setLabOrderError('অনুগ্রহ করে অন্তত একটি ল্যাব টেস্ট সিলেক্ট করুন।');
      return;
    }
    if (!labPatientName.trim() || labPatientName.trim().length < 2) {
      setLabOrderError('অনুগ্রহ করে রোগীর নাম লিখুন।');
      return;
    }
    if (!labPatientPhone.trim() || labPatientPhone.trim().length < 11) {
      setLabOrderError('সঠিক ১১-ডিজিটের মোবাইল নম্বর দিন।');
      return;
    }
    if (!labPatientAddress.trim() || labPatientAddress.trim().length < 3) {
      setLabOrderError('রোগীর ঠিকানা লিখুন।');
      return;
    }
    if (labPaymentType === 'online' && !labTrxId.trim()) {
      setLabOrderError('অনলাইন পেমেন্টের জন্য TrxID প্রদান করুন।');
      return;
    }

    setIsSubmittingLabOrder(true);
    try {
      await ensureFirebaseAuthSession();
      const labItemsBreakdown = buildLabOrderItemsWithTubes(
        labCart.map(t => ({
          id: t.id,
          name: t.name,
          price: t.discountPrice || t.price,
          quantity: 1,
          category: t.category || 'lab_test'
        }))
      );
      const testNames = labItemsBreakdown.itemsWithTubes.map(it => `${it.name} (৳${it.price})`).join(', ');
      const discountedAmount = Math.max(0, labCartSubtotal - labDiscountAmount);
      const baseCollectionLabel =
        labCollectionFee === 0
          ? 'ডায়াগনস্টিক সেন্টারে উপস্থিত হয়ে টেস্ট (৳০)'
          : `বাসা থেকে স্যাম্পল সংগ্রহ (৳${labCollectionFee})`;
      const collectionLabel = labReportDeliveryFee > 0
        ? `${baseCollectionLabel} + রিপোর্ট ডেলিভারি (৳${labReportDeliveryFee})`
        : baseCollectionLabel;

      const cleanLabPhone = labPatientPhone.trim().replace(/[^0-9]/g, '');
      const matchedLabPatient = profiles.find(
        p => (p.phone || '').replace(/[^0-9]/g, '') === cleanLabPhone
      );

      const newOrder: Order = {
        user_id: matchedLabPatient?.id || currentProfile.id,
        user_email: matchedLabPatient?.virtual_email || currentProfile.virtual_email || `${currentProfile.phone || 'staff'}@nilpha.com`,
        item_name: `ল্যাব টেস্ট অর্ডার (স্টাফ): ${testNames}`,
        order_type: 'lab_test',
        amount: discountedAmount,
        original_amount: labCartSubtotal,
        shipping: labCollectionFee + labReportDeliveryFee,
        sample_collection_fee: labCollectionFee,
        report_delivery_fee: labReportDeliveryFee,
        include_report_delivery: labIncludeReportDelivery,
        delivery_distance_label: collectionLabel,
        hospital_name: labHospitalName || 'নির্দিষ্ট কোনো হাসপাতাল নেই',
        payment_method: labPaymentType === 'offline' ? 'Cash at Lab / Sample Collection' : labPaymentMethod,
        payment_type: labPaymentType,
        sender_name: `${currentProfile.full_name} (স্টাফ)`,
        sender_contact: labPatientPhone.trim(),
        patient_name: labPatientName.trim(),
        delivery_address: labPatientAddress.trim(),
        trx_id:
          labPaymentType === 'offline'
            ? `LAB-STAFF-${Math.random().toString(36).substring(2, 7).toUpperCase()}`
            : labTrxId.trim(),
        referred_by_code: myStaffCode,
        staff_id: currentProfile.id,
        staff_name: currentProfile.full_name,
        staff_code: myStaffCode,
        confirmed_by_staff_id: currentProfile.id,
        confirmed_by_staff_name: currentProfile.full_name,
        confirmed_by_staff_code: myStaffCode || currentProfile.id,
        confirmed_by_staff_designation: currentProfile.designation || 'Staff',
        confirmed_at: new Date().toISOString(),
        items: labItemsBreakdown.itemsWithTubes,
        coupon_code: labAppliedCoupon ? labAppliedCoupon.code : undefined,
        coupon_discount_percent: labAppliedCoupon ? labAppliedCoupon.discount_percent : undefined,
        coupon_discount_amount: labDiscountAmount > 0 ? labDiscountAmount : undefined,
        staff_commission_rate: STAFF_ORDER_COMMISSION_PERCENT,
        staff_commission_amount: Math.round(discountedAmount * (STAFF_ORDER_COMMISSION_PERCENT / 100)),
        staff_commission_credited: false,
        status: 'verified',
        created_at: new Date().toISOString()
      };

      const cleanLabOrder = Object.fromEntries(Object.entries(newOrder).filter(([, v]) => v !== undefined));
      const docRef = await addDoc(collection(db, 'orders'), cleanLabOrder);
      let savedOrder: Order = { ...newOrder, id: docRef.id };

      // Credit 5% commission directly to staff wallet
      const commRes = await creditOrderCommissionToStaff(docRef.id, savedOrder, profiles);
      if (commRes.credited && commRes.amount > 0) {
        savedOrder = { ...savedOrder, staff_commission_credited: true, staff_commission_amount: commRes.amount };
        const updatedBal = liveWalletBalance + commRes.amount;
        setLocalWalletBalanceOverride(updatedBal);
        onBalanceUpdated?.(updatedBal);
      }

      setLocallyCreatedOrders(prev => [savedOrder, ...prev]);
      setLabOrderSuccess(savedOrder);
      setLabCart([]);
      setLabTrxId('');
      setLabAppliedCoupon(null);
      setLabPromoInput('');
      setLabPromoMsg(null);

      if (onRefreshData) {
        onRefreshData().catch(() => {});
      }
    } catch (err) {
      console.error('Staff lab test order error:', err);
      setLabOrderError('ল্যাব টেস্ট অর্ডার কনফার্ম করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setIsSubmittingLabOrder(false);
    }
  };

  if (isSuspended) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white max-w-md w-full p-8 rounded-[32px] border border-rose-200 text-center space-y-4 shadow-lg">
          <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-2xl mx-auto flex items-center justify-center">
            <Lock size={30} />
          </div>
          <h2 className="text-lg font-black text-slate-900">স্টাফ একাউন্ট সাময়িকভাবে স্থগিত</h2>
          <p className="text-xs text-slate-500 font-bold leading-relaxed">
            আপনার স্টাফ আইডিটি বর্তমানে এডমিন কর্তৃক স্থগিত (Suspended) রয়েছে। বিস্তারিত জানতে এডমিনের সাথে যোগাযোগ করুন।
          </p>
          <button
            onClick={onLogout}
            className="w-full py-3 bg-rose-600 text-white rounded-2xl text-xs font-black cursor-pointer"
          >
            লগআউট করুন
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-left font-sans">
      {/* Top Header */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-40 shadow-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center font-black text-white shadow-md">
              <ShieldCheck size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-black text-base text-white">স্টাফ ওয়ার্কস্পেস (Staff Dashboard)</h1>
                <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-full font-black uppercase">
                  🟢 কর্মী আইডি
                </span>
              </div>
              <p className="text-xs text-slate-400 font-bold flex flex-wrap items-center gap-2">
                <span>{currentProfile.full_name}</span>
                <span>•</span>
                <span className="text-violet-300 font-medium">{currentProfile.designation || 'মেডিকেল এসিস্ট্যান্ট'}</span>
                <span>•</span>
                <span className="font-mono text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800">
                  কোড: {myStaffCode || 'N/A'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('daily_wallet')}
              className="text-xs bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/40 px-3 py-2 rounded-xl font-black flex items-center gap-1.5 transition-all cursor-pointer"
              title="কমিশন ওয়ালেট ও বিকাশ/নগদ উইথড্র"
            >
              <Wallet size={14} className="text-emerald-300" />
              <span>ওয়ালেট: ৳{liveWalletBalance}</span>
            </button>
            <button
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="text-xs bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer border border-indigo-500/30"
              title="ডাটা সতেজ করুন"
            >
              <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">রিফ্রেশ</span>
            </button>
            {onNavigateHome && (
              <button
                onClick={onNavigateHome}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                🌐 মূল ওয়েবসাইট
              </button>
            )}
            <button
              onClick={onLogout}
              className="text-xs bg-rose-600/90 hover:bg-rose-600 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            >
              <LogOut size={14} /> লগআউট
            </button>
          </div>
        </div>

        {/* Navigation Tabs Bar */}
        <div className="max-w-7xl mx-auto px-4 flex gap-1 overflow-x-auto no-scrollbar border-t border-slate-800/80 pt-1">
          {canAppointments && (
            <button
              onClick={() => setActiveTab('appointments')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'appointments'
                  ? 'border-teal-400 text-teal-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <CalendarCheck size={14} />
              রোগীর সিরিয়াল (তারিখ অনুযায়ী)
              <span className="bg-teal-500/20 text-teal-300 text-[10px] px-1.5 py-0.5 rounded-md font-mono">
                {myAppointments.length}
              </span>
            </button>
          )}

          {canMedicines && (
            <button
              onClick={() => setActiveTab('medicines')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'medicines'
                  ? 'border-sky-400 text-sky-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Pill size={14} />
              ঔষধ ও পণ্য অর্ডার
              {medCart.length > 0 && (
                <span className="bg-sky-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-mono">
                  {medCart.reduce((s, i) => s + i.quantity, 0)}
                </span>
              )}
            </button>
          )}

          {canLabTests && (
            <button
              onClick={() => setActiveTab('lab_tests')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'lab_tests'
                  ? 'border-indigo-400 text-indigo-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <TestTube size={14} />
              ল্যাব টেস্ট অর্ডার
              {labCart.length > 0 && (
                <span className="bg-indigo-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-mono">
                  {labCart.length}
                </span>
              )}
            </button>
          )}

          {(canMedicines || canLabTests) && (
            <button
              onClick={() => setActiveTab('my_orders')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'my_orders'
                  ? 'border-amber-400 text-amber-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Package size={14} />
              অর্ডার কনফার্ম ও প্রোমো ({allMergedOrders.length})
              {pendingOrdersCount > 0 && (
                <span className="bg-amber-500 text-slate-950 text-[10px] px-1.5 py-0.5 rounded-full font-mono font-black">
                  {pendingOrdersCount} পেন্ডিং
                </span>
              )}
            </button>
          )}

          {canSubscriptions && (
            <button
              onClick={() => setActiveTab('subscriptions')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'subscriptions'
                  ? 'border-blue-400 text-blue-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <CreditCard size={14} />
              সাবস্ক্রিপশন (৳৫০/টি)
              <span className="bg-blue-500/20 text-blue-300 text-[10px] px-1.5 py-0.5 rounded-md font-mono">
                {mySubscriptions.length}
              </span>
            </button>
          )}

          {canDailyWallet && (
            <button
              onClick={() => setActiveTab('daily_wallet')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'daily_wallet'
                  ? 'border-emerald-400 text-emerald-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wallet size={14} />
              ডেইলি হিসাব ও ওয়ালেট
              <span className="bg-emerald-500 text-slate-950 text-[10px] px-1.5 py-0.5 rounded-md font-mono font-black">
                ৳{liveWalletBalance}
              </span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('create_user')}
            className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
              activeTab === 'create_user'
                ? 'border-violet-400 text-violet-300 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserPlus size={14} />
            নতুন রোগী তৈরি
            {!canCreateUser && <Lock size={11} className="text-rose-400 ml-0.5" />}
          </button>

          <button
            onClick={() => setActiveTab('my_users')}
            className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
              activeTab === 'my_users'
                ? 'border-violet-400 text-violet-300 bg-slate-800/60'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users size={14} />
            আমার রোগী ({myReferredUsers.length})
            {!canViewMyUsers && <Lock size={11} className="text-rose-400 ml-0.5" />}
          </button>

          {canFreeDoctor && (
            <button
              onClick={() => setActiveTab('free_doctor')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'free_doctor'
                  ? 'border-amber-400 text-amber-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Gift size={14} />
              ফ্রি ডক্টর
            </button>
          )}

          {canBloodDonors && (
            <button
              onClick={() => setActiveTab('blood_donors')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'blood_donors'
                  ? 'border-rose-400 text-rose-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Droplet size={14} />
              রক্তদাতা ডিরেক্টরি
            </button>
          )}

          {canEmergency && (
            <button
              onClick={() => setActiveTab('emergency')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'emergency'
                  ? 'border-red-400 text-red-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Ambulance size={14} />
              অ্যাম্বুলেন্স ও SOS
            </button>
          )}

          {canDonations && (
            <button
              onClick={() => setActiveTab('donations')}
              className={`px-3.5 py-3 text-xs font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                activeTab === 'donations'
                  ? 'border-emerald-400 text-emerald-300 bg-slate-800/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <HeartHandshake size={14} />
              মানবসেবা ও অনুদান
            </button>
          )}
        </div>
      </header>

      {/* Top Quick KPI Strip + Admin-Assigned Staff Promo Banner */}
      <div className="max-w-7xl w-full mx-auto px-4 md:px-6 pt-4 space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('daily_wallet')}
            className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-3.5 rounded-2xl border border-emerald-500 shadow-sm hover:shadow-md transition-all text-left cursor-pointer col-span-2 lg:col-span-1"
          >
            <p className="text-[10px] font-black uppercase text-emerald-100 flex items-center gap-1">
              <Wallet size={12} /> কমিশন ওয়ালেট ব্যালেন্স
            </p>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-black text-white">৳{liveWalletBalance}</span>
              <span className="text-[10px] font-black text-emerald-950 bg-amber-300 px-2 py-0.5 rounded-md">
                উইথড্র করুন →
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-teal-400 transition-all text-left cursor-pointer"
          >
            <p className="text-[10px] font-black uppercase text-slate-400">আমার মোট রোগীর সিরিয়াল</p>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-black text-teal-700">{myAppointments.length} জন</span>
              <span className="text-[10px] font-black text-teal-600 bg-teal-50 px-2 py-0.5 rounded-md">
                আজ: {todayMySerialCount} জন
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('medicines')}
            className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-sky-400 transition-all text-left cursor-pointer"
          >
            <p className="text-[10px] font-black uppercase text-slate-400">ঔষধ ও প্রডাক্ট (৫%)</p>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-black text-sky-700">
                {myStaffOrders.filter(o => o.order_type !== 'lab_test').length} টি
              </span>
              <span className="text-[10px] font-black text-sky-600 bg-sky-50 px-2 py-0.5 rounded-md">
                অর্ডার করুন →
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('lab_tests')}
            className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-indigo-400 transition-all text-left cursor-pointer"
          >
            <p className="text-[10px] font-black uppercase text-slate-400">ল্যাব টেস্ট (৫%)</p>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-black text-indigo-700">
                {myStaffOrders.filter(o => o.order_type === 'lab_test').length} টি
              </span>
              <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                টেস্ট বুক করুন →
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('subscriptions')}
            className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-blue-400 transition-all text-left cursor-pointer"
          >
            <p className="text-[10px] font-black uppercase text-slate-400">সাবস্ক্রিপশন (৳৫০/টি)</p>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-xl font-black text-blue-700">{mySubscriptions.length} টি</span>
              <span className="text-[10px] font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
                প্যাকেজ করুন →
              </span>
            </div>
          </button>
        </div>

        {/* 1-Click Copyable Staff Referral Link Banner */}
        {myStaffCode && myReferralShareUrl && (
          <div className="bg-white border border-emerald-200 p-3.5 rounded-2xl shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                <Link2 size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900">
                  🔗 আপনার ফিল্ড ট্র্যাকিং রেফারেল লিংক (কোড: <span className="font-mono text-indigo-700">{myStaffCode}</span>)
                </p>
                <p className="text-[11px] font-mono text-slate-500 truncate">{myReferralShareUrl}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyToClipboard(myReferralShareUrl, 'staff_ref_link')}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'staff_ref_link' ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copiedId === 'staff_ref_link' ? 'লিংক কপি হয়েছে' : 'লিংক কপি করুন'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `স্বাস্থ্যসেবা, ডাক্তার সিরিয়াল, ল্যাব টেস্ট ও হেলথ কার্ড সাবস্ক্রিপশনের জন্য নিচের লিংকে ভিজিট করুন (স্টাফ রেফার কোড: ${myStaffCode}):\n${myReferralShareUrl}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
              >
                <MessageCircle size={13} /> হোয়াটসঅ্যাপে শেয়ার
              </a>
            </div>
          </div>
        )}

        {/* Highlight Banner if Admin assigned promo codes specifically for this staff */}
        {myAssignedPromos.length > 0 && (
          <div className="bg-gradient-to-r from-violet-700 via-indigo-700 to-purple-700 text-white p-3.5 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-white/15 shrink-0">
                <Tag size={16} className="text-amber-300" />
              </span>
              <div>
                <p className="text-xs font-black">
                  🎯 আপনার জন্য Admin প্রদত্ত বিশেষ প্রোমো কোড ({myAssignedPromos.length} টি):
                </p>
                <p className="text-[11px] text-indigo-100 font-medium">
                  ঔষধ ও ল্যাব টেস্ট অর্ডারের চেকআউটে কোডে ক্লিক করলেই অটোমেটিক ডিসকাউন্ট যুক্ত হবে।
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {myAssignedPromos.map(promo => (
                <button
                  key={promo.id}
                  type="button"
                  onClick={() => copyToClipboard(promo.code, `top_promo_${promo.id}`)}
                  className="bg-white text-indigo-900 px-3 py-1.5 rounded-xl text-xs font-mono font-black flex items-center gap-1.5 shadow-xs hover:bg-amber-50 transition-all cursor-pointer"
                >
                  <span>{promo.code}</span>
                  <span className="bg-pink-100 text-pink-700 px-1.5 py-0.5 rounded text-[10px] font-sans font-black">
                    -{promo.discount_percent}%
                  </span>
                  {copiedId === `top_promo_${promo.id}` ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 space-y-6">
        {/* TAB 1: PATIENT APPOINTMENT BOOKING FORM & DATE-WISE SERIAL LIST */}
        {activeTab === 'appointments' && (
          <div className="space-y-5 animate-in fade-in">
            <div className="bg-gradient-to-r from-teal-900 via-emerald-900 to-slate-900 text-white p-5 sm:p-6 rounded-[28px] shadow-md flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="bg-teal-500/20 text-teal-200 border border-teal-400/30 text-[10px] font-black uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                  <CalendarCheck size={12} /> রোগীর অ্যাপয়েন্টমেন্ট বুকিং ও সিরিয়াল রিপোর্ট
                </span>
                <h2 className="text-lg sm:text-xl font-black text-white">
                  রোগীর সিরিয়াল বুকিং ও তারিখ অনুযায়ী তালিকা
                </h2>
                <p className="text-xs text-teal-100/80 font-medium mt-0.5">
                  এখান থেকেই সরাসরি রোগীর ডাক্তার অ্যাপয়েন্টমেন্ট বুক করুন এবং তারিখ অনুযায়ী আপনার সকল সিরিয়াল হিসাব দেখুন।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBookingForm(prev => !prev)}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2.5 rounded-2xl text-xs font-black shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                >
                  <PlusCircle size={16} />
                  {showBookingForm ? 'বুকিং ফর্ম লুকান' : '+ নতুন রোগী বুকিং ফর্ম'}
                </button>
                <div className="bg-white/10 backdrop-blur-xs border border-white/15 px-3.5 py-2 rounded-2xl text-center">
                  <p className="text-[10px] text-teal-200 font-bold">আজকের সিরিয়াল</p>
                  <p className="text-base font-black text-white">{todayMySerialCount} জন</p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs border border-white/15 px-3.5 py-2 rounded-2xl text-center">
                  <p className="text-[10px] text-teal-200 font-bold">মোট সিরিয়াল</p>
                  <p className="text-base font-black text-amber-300">{myAppointments.length} জন</p>
                </div>
              </div>
            </div>

            {/* Staff Patient Appointment Booking Form */}
            {showBookingForm && (
              <div className="bg-white rounded-[28px] border-2 border-teal-200 shadow-sm p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2.5 rounded-2xl bg-teal-50 text-teal-700 border border-teal-200">
                      <Stethoscope size={20} />
                    </span>
                    <div>
                      <h3 className="text-base font-black text-slate-900">
                        📋 রোগীর ডাক্তার অ্যাপয়েন্টমেন্ট বুকিং ফর্ম
                      </h3>
                      <p className="text-[11px] text-slate-500 font-bold">
                        ডাক্তার, তারিখ ও রোগীর তথ্য দিয়ে সাবমিট করলে আপনার স্টাফ কোড ({myStaffCode || 'N/A'}) সহ সিরিয়াল কনফার্ম হবে।
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBookingForm(false)}
                    className="text-xs font-bold text-slate-400 hover:text-slate-600 px-2 py-1"
                  >
                    ✕ বন্ধ করুন
                  </button>
                </div>

                {bookingSuccess && (
                  <div className="bg-emerald-50 border-2 border-emerald-300 p-4 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="text-emerald-600" size={18} /> রোগীর অ্যাপয়েন্টমেন্ট সফলভাবে বুকিং হয়েছে!
                      </h4>
                      <button
                        type="button"
                        onClick={() => setBookingSuccess(null)}
                        className="text-xs font-bold text-slate-500 hover:text-slate-700"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="bg-white p-3.5 rounded-xl border border-emerald-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <p><strong>রোগী:</strong> {bookingSuccess.patient_name} ({bookingSuccess.patient_phone})</p>
                      <p><strong>ডাক্তার:</strong> {bookingSuccess.doctor_name}</p>
                      <p><strong>তারিখ:</strong> <span className="font-mono font-black text-teal-700">{bookingSuccess.date}</span></p>
                    </div>
                  </div>
                )}

                {bookingError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{bookingError}</span>
                  </div>
                )}

                <form onSubmit={handleConfirmPatientAppointment} className="space-y-4">
                  {/* Step 1: Doctor & Chamber Selection */}
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-800 uppercase">
                        ১. ডাক্তার ও হাসপাতাল / চেম্বার নির্বাচন করুন *
                      </span>
                      <span className="text-[11px] font-bold text-teal-700">
                        মোট ডাক্তার: {filteredDoctorsForBooking.length} জন
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="relative">
                        <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                        <input
                          type="text"
                          placeholder="ডাক্তারের নাম বা বিশেষজ্ঞ খুঁজুন..."
                          value={bookingDoctorSearch}
                          onChange={e => setBookingDoctorSearch(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs font-bold outline-none focus:border-teal-500"
                        />
                      </div>

                      <select
                        value={bookingHospitalFilter}
                        onChange={e => setBookingHospitalFilter(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-teal-500"
                      >
                        <option value="all">🏥 সকল হাসপাতাল / চেম্বার</option>
                        {hospitals.map(h => (
                          <option key={h.id} value={h.id}>{h.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">ডাক্তার সিলেক্ট করুন *</label>
                        <select
                          value={selectedBookingDoctor?.id || ''}
                          onChange={e => setSelectedBookingDoctorId(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-black text-slate-900 outline-none focus:border-teal-500"
                        >
                          {filteredDoctorsForBooking.length === 0 ? (
                            <option value="">কোনো ডাক্তার পাওয়া যায়নি</option>
                          ) : (
                            filteredDoctorsForBooking.map(d => (
                              <option key={d.id} value={d.id}>
                                {d.name} — {d.specialty}
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">চেম্বার / ডায়াগনস্টিক সেন্টার</label>
                        <select
                          value={bookingClinicName}
                          onChange={e => setBookingClinicName(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 outline-none focus:border-teal-500"
                        >
                          {doctorClinicsList.map(c => (
                            <option key={c.id} value={c.name}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {selectedBookingDoctor && (
                      <div className="bg-white p-3 rounded-xl border border-teal-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-black text-teal-900">{selectedBookingDoctor.name}</p>
                          <p className="text-[11px] font-bold text-slate-600">
                            {selectedBookingDoctor.specialty} {selectedBookingDoctor.degree ? `• ${selectedBookingDoctor.degree}` : ''}
                          </p>
                          <p className="text-[11px] font-bold text-indigo-700 mt-0.5">
                            🕒 সময়সূচী: {selectedBookingDoctor.schedule || 'নির্ধারিত সময়'}
                          </p>
                        </div>
                        {selectedBookingDoctor.consultationFee ? (
                          <span className="px-3 py-1 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 font-black">
                            ভিজিট ফি: ৳{selectedBookingDoctor.consultationFee}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Step 2: Date & Booking Type */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase text-slate-600">২. সাক্ষাতের তারিখ (Appointment Date) *</label>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setBookingDate(todayKey)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                            bookingDate === todayKey
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          আজ ({todayKey})
                        </button>
                        <button
                          type="button"
                          onClick={() => setBookingDate(tomorrowKey)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                            bookingDate === tomorrowKey
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          আগামীকাল ({tomorrowKey})
                        </button>
                        <input
                          type="date"
                          required
                          min={todayKey}
                          value={bookingDate}
                          onChange={e => setBookingDate(e.target.value)}
                          className="flex-1 min-w-[140px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-teal-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase text-slate-600">বুকিংয়ের ধরন</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setBookingType('chamber_serial')}
                          className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                            bookingType === 'chamber_serial'
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          🏥 চেম্বার সিরিয়াল
                        </button>
                        <button
                          type="button"
                          onClick={() => setBookingType('live_consultation')}
                          className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                            bookingType === 'live_consultation'
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          📱 অনলাইন লাইভ
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Patient Info */}
                  <div className="space-y-3 bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-800 uppercase">৩. রোগীর তথ্য পূরণ করুন</span>
                      {myReferredUsers.length > 0 && (
                        <select
                          value={bookingPatientId}
                          onChange={e => {
                            const id = e.target.value;
                            setBookingPatientId(id);
                            const found = myReferredUsers.find(u => u.id === id);
                            if (found) {
                              setBookingPatientName(found.full_name || '');
                              setBookingPatientPhone(found.phone || '');
                              const addr = [found.village, found.upazila, found.district].filter(Boolean).join(', ');
                              if (addr) setBookingPatientAddress(addr);
                            }
                          }}
                          className="px-3 py-1.5 bg-violet-50 border border-violet-200 rounded-xl text-xs font-bold text-violet-900 outline-none max-w-xs"
                        >
                          <option value="">-- আমার নিবন্ধিত রোগী থেকে বাছুন --</option>
                          {myReferredUsers.map(u => (
                            <option key={u.id} value={u.id}>
                              {u.full_name} ({u.phone})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">রোগীর নাম *</label>
                        <input
                          type="text"
                          required
                          placeholder="যেমন: মোঃ রহিম উদ্দিন"
                          value={bookingPatientName}
                          onChange={e => setBookingPatientName(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-teal-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">মোবাইল নম্বর *</label>
                        <input
                          type="tel"
                          required
                          maxLength={11}
                          placeholder="017xxxxxxxx"
                          value={bookingPatientPhone}
                          onChange={e => setBookingPatientPhone(e.target.value.replace(/[^0-9]/g, ''))}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:border-teal-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">রোগীর বয়স</label>
                        <input
                          type="text"
                          placeholder="যেমন: ৩৫ বছর"
                          value={bookingPatientAge}
                          onChange={e => setBookingPatientAge(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-teal-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">ঠিকানা *</label>
                        <input
                          type="text"
                          required
                          placeholder="গ্রাম, উপজেলা, জেলা"
                          value={bookingPatientAddress}
                          onChange={e => setBookingPatientAddress(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-teal-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-black uppercase text-slate-600">রোগের সমস্যা / বিবরণ (ঐচ্ছিক)</label>
                        <input
                          type="text"
                          placeholder="যেমন: জ্বর, ব্যথা, চেকআপ..."
                          value={bookingProblem}
                          onChange={e => setBookingProblem(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-teal-500"
                        />
                      </div>
                    </div>

                    {bookingType === 'live_consultation' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <select
                          value={bookingPaymentMethod}
                          onChange={e => setBookingPaymentMethod(e.target.value as any)}
                          className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none"
                        >
                          <option value="bkash">bKash (বিকাশ)</option>
                          <option value="nagad">Nagad (নগদ)</option>
                        </select>
                        <input
                          type="text"
                          placeholder="পেমেন্ট TrxID (যদি পরিশোধ হয়ে থাকে)"
                          value={bookingTrxId}
                          onChange={e => setBookingTrxId(e.target.value.toUpperCase())}
                          className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] font-bold text-violet-800 bg-violet-50 border border-violet-200 px-3 py-1.5 rounded-xl">
                      অটো যুক্ত হবে স্টাফ কোড: <strong className="font-mono">{myStaffCode || 'N/A'}</strong>
                    </span>
                    <button
                      type="submit"
                      disabled={isSubmittingBooking}
                      className="px-6 py-3 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-2"
                    >
                      <CalendarCheck size={16} />
                      {isSubmittingBooking ? 'বুকিং হচ্ছে...' : '✓ রোগীর অ্যাপয়েন্টমেন্ট কনফার্ম করুন'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Filter & Scope Controls */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAppScope('mine')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      appScope === 'mine' ? 'bg-white text-teal-700 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    আমার দেয়া সিরিয়াল ({myAppointments.length})
                  </button>
                  {permissions.manage_appointments && (
                    <button
                      type="button"
                      onClick={() => setAppScope('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        appScope === 'all' ? 'bg-white text-teal-700 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      সকল সিরিয়াল ({appointments.length})
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAppDateFilter('')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      appDateFilter === ''
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    সকল তারিখ
                  </button>
                  <button
                    type="button"
                    onClick={() => setAppDateFilter(todayKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      appDateFilter === todayKey
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    আজকের ({todayKey})
                  </button>
                  <input
                    type="date"
                    value={appDateFilter}
                    onChange={e => setAppDateFilter(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="রোগীর নাম, মোবাইল নম্বর অথবা ডাক্তারের নাম দিয়ে খুঁজুন..."
                  value={appSearch}
                  onChange={e => setAppSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-bold outline-none focus:border-teal-500 focus:bg-white"
                />
              </div>
            </div>

            {/* Date-wise Grouped List */}
            {dateGroupedAppointments.length === 0 ? (
              <div className="bg-white p-10 rounded-[28px] border border-dashed border-slate-200 text-center space-y-2">
                <Calendar size={32} className="mx-auto text-slate-300" />
                <p className="text-sm font-black text-slate-600">কোনো রোগীর সিরিয়াল পাওয়া যায়নি</p>
                <p className="text-xs text-slate-400 font-medium">
                  আপনার স্টাফ কোড ({myStaffCode}) ব্যবহার করে সিরিয়াল দিলে বা ফিল্টার পরিবর্তন করলে এখানে তারিখ অনুযায়ী দেখা যাবে।
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {dateGroupedAppointments.map(([dateKey, items]) => (
                  <div
                    key={dateKey}
                    className="bg-white rounded-[28px] border border-slate-200/80 shadow-xs overflow-hidden"
                  >
                    {/* Date Header */}
                    <div className="bg-gradient-to-r from-slate-50 to-teal-50/60 px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-teal-600 text-white shadow-2xs">
                          <Calendar size={16} />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-black text-slate-900">
                              {formatBnDateHeader(dateKey)}
                            </h3>
                            {dateKey === todayKey && (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                আজকের তালিকা
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 font-bold">তারিখ: {dateKey}</p>
                        </div>
                      </div>

                      <div className="bg-teal-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-black shadow-2xs">
                        মোট রোগী: {items.length} জন
                      </div>
                    </div>

                    {/* Patient List for that Date */}
                    <div className="divide-y divide-slate-100">
                      {items.map((app, idx) => {
                        const statusColor =
                          app.status === 'visited'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : app.status === 'absent'
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : 'bg-amber-100 text-amber-800 border-amber-200';
                        const statusBn =
                          app.status === 'visited'
                            ? 'দেখানো হয়েছে'
                            : app.status === 'absent'
                            ? 'আসেননি'
                            : 'পেন্ডিং';

                        return (
                          <div
                            key={app.id || `${dateKey}_${idx}`}
                            className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3">
                              <span className="w-7 h-7 rounded-xl bg-slate-100 text-slate-700 font-mono font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                                #{idx + 1}
                              </span>
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="text-sm font-black text-slate-900">
                                    {app.patient_name || 'নাম নেই'}
                                  </h4>
                                  {app.patient_age && (
                                    <span className="text-[10px] text-slate-500 font-bold">
                                      ({app.patient_age} বছর)
                                    </span>
                                  )}
                                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${statusColor}`}>
                                    {statusBn}
                                  </span>
                                </div>
                                <p className="text-xs font-bold text-slate-700">
                                  👨‍⚕️ ডাক্তার: <span className="text-indigo-700">{app.doctor_name || 'উল্লেখ নেই'}</span>
                                  {app.doctor_specialty ? ` (${app.doctor_specialty})` : ''}
                                </p>
                                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-bold">
                                  <span className="font-mono text-blue-700">📞 {app.patient_phone || 'ফোন নেই'}</span>
                                  {app.patient_address && <span>📍 {app.patient_address}</span>}
                                  {app.referred_by_code && (
                                    <span className="font-mono text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded">
                                      কোড: {app.referred_by_code}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {app.consultation_fee ? (
                              <div className="text-left sm:text-right shrink-0">
                                <span className="text-[10px] text-slate-400 font-bold block">ভিজিট / ফি</span>
                                <span className="text-xs font-black text-slate-800">৳{app.consultation_fee}</span>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MEDICINE & OTHER PRODUCTS ORDER + CHECKOUT + CONFIRM */}
        {activeTab === 'medicines' && (
          <div className="space-y-5 animate-in fade-in">
            <div className="bg-gradient-to-r from-sky-900 via-blue-900 to-indigo-900 text-white p-5 sm:p-6 rounded-[28px] shadow-md flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="bg-sky-500/20 text-sky-200 border border-sky-400/30 text-[10px] font-black uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                  <Pill size={12} /> স্টাফ ঔষধ ও মেডিকেল পণ্য অর্ডার প্যানেল
                </span>
                <h2 className="text-lg sm:text-xl font-black text-white">
                  ঔষধ ও অন্যান্য পণ্য অর্ডার, চেকআউট ও কনফার্মেশন
                </h2>
                <p className="text-xs text-sky-100/80 font-medium mt-0.5">
                  রোগীর জন্য যেকোনো ঔষধ, মেডিকেল এক্সেসরিজ বা হোম সেবা কার্টে যোগ করে প্রোমো কোড সহ অর্ডার কনফার্ম করুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomItemForm(!showCustomItemForm)}
                className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-2xl text-xs font-black shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Plus size={15} /> {showCustomItemForm ? 'ফর্ম বন্ধ করুন' : 'অন্যান্য/কাস্টম আইটেম যোগ'}
              </button>
            </div>

            {showCustomItemForm && (
              <form
                onSubmit={handleAddCustomItem}
                className="bg-amber-50 border-2 border-amber-200 p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
              >
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-black text-slate-700">পণ্য বা আইটেমের নাম *</label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: হুইলচেয়ার / গ্লুকোমিটার / বিশেষ ঔষধ"
                    value={customItemName}
                    onChange={e => setCustomItemName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700">ধরন</label>
                  <select
                    value={customItemCategory}
                    onChange={e => setCustomItemCategory(e.target.value as any)}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold outline-none"
                  >
                    <option value="accessory">অন্যান্য / এক্সেসরিজ</option>
                    <option value="medicine">ঔষধ</option>
                    <option value="service">হোম সেবা</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700">দাম (৳) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="দাম"
                    value={customItemPrice}
                    onChange={e => setCustomItemPrice(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="1"
                    value={customItemQty}
                    onChange={e => setCustomItemQty(Number(e.target.value))}
                    className="w-16 px-2 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold outline-none text-center"
                    title="পরিমাণ"
                  />
                  <button
                    type="submit"
                    className="flex-1 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black cursor-pointer"
                  >
                    যোগ করুন
                  </button>
                </div>
              </form>
            )}

            {medOrderSuccess && (() => {
              const staffCtx = {
                staffId: currentProfile.id,
                staffName: currentProfile.full_name,
                staffCode: myStaffCode,
                staffDesignation: currentProfile.designation
              };
              const waMsg = buildOrderWhatsAppMessage(medOrderSuccess, staffCtx, 'patient_receipt');
              const waHref = buildWhatsAppHref(medOrderSuccess.sender_contact, waMsg, false);
              const breakdown = getOrderBreakdown(medOrderSuccess);

              return (
                <div className="bg-emerald-50 border-2 border-emerald-300 p-5 rounded-[28px] shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="text-emerald-600" size={20} />
                      আপনার স্টাফ আইডি ({myStaffCode || currentProfile.id}) দিয়ে অর্ডার সফলভাবে কনফার্ম করা হয়েছে!
                    </h4>
                    <button
                      type="button"
                      onClick={() => setMedOrderSuccess(null)}
                      className="text-xs font-bold text-slate-500 hover:text-slate-700"
                    >
                      ✕ বন্ধ করুন
                    </button>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-emerald-200 text-xs space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2">
                      <span><strong>অর্ডার আইডি:</strong> <span className="font-mono text-indigo-700">{medOrderSuccess.id}</span></span>
                      <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                        ✓ কনফার্ম করেছেন: {currentProfile.full_name} ({myStaffCode || currentProfile.id})
                      </span>
                    </div>
                    <p><strong>রোগী/ক্রেতা:</strong> {medOrderSuccess.patient_name} ({medOrderSuccess.sender_contact})</p>
                    {Array.isArray(medOrderSuccess.items) && medOrderSuccess.items.length > 0 ? (
                      <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 space-y-1">
                        <p className="text-[11px] font-black text-slate-700">📦 রোগীর জন্য অর্ডারকৃত আইটেম:</p>
                        {medOrderSuccess.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between text-[11px] font-bold text-slate-700">
                            <span>{idx + 1}. {it.name} ({it.quantity}টি)</span>
                            <span>৳{it.price * it.quantity}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p><strong>বিবরণ:</strong> {medOrderSuccess.item_name}</p>
                    )}
                    <div className="bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 space-y-1 text-[11px] font-bold">
                      <div className="flex justify-between">
                        <span>মোট মূল মূল্য:</span>
                        <span>৳{breakdown.originalAmount}</span>
                      </div>
                      {breakdown.discountAmount > 0 && (
                        <div className="flex justify-between text-pink-700 font-black">
                          <span>🎟️ ডিসকাউন্ট / ছাড় {medOrderSuccess.coupon_code ? `(${medOrderSuccess.coupon_code})` : ''}:</span>
                          <span>-৳{breakdown.discountAmount} ({breakdown.discountPercent}%)</span>
                        </div>
                      )}
                      {medOrderSuccess.delivery_speed_label && (
                        <div className="flex justify-between text-amber-800">
                          <span>⏱️ ডেলিভারির সময়:</span>
                          <span>{medOrderSuccess.delivery_speed_label}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span>ডেলিভারি চার্জ:</span>
                        <span>+৳{breakdown.shipping}</span>
                      </div>
                      <div className="flex justify-between text-sm font-black text-emerald-800 pt-1 border-t border-emerald-200">
                        <span>সর্বমোট প্রদেয়:</span>
                        <span>৳{breakdown.finalTotal}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[220px] py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-all"
                      >
                        <MessageCircle size={15} /> রোগীর হোয়াটসঅ্যাপে ({medOrderSuccess.sender_contact}) অর্ডার ও ডিসকাউন্ট পাঠান
                      </a>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(waMsg, `med_wa_${medOrderSuccess.id}`)}
                        className="py-2.5 px-4 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === `med_wa_${medOrderSuccess.id}` ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === `med_wa_${medOrderSuccess.id}` ? 'মেসেজ কপি হয়েছে' : 'মেসেজ কপি করুন'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Product Browser */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: '✨ সব পণ্য ও সেবা' },
                      { id: 'medicine', label: '💊 ঔষধ' },
                      { id: 'equipment', label: '🩺 মেডিকেল এক্সেসরিজ' },
                      { id: 'service', label: '🚑 অন্যান্য সেবা' }
                    ].map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setMedCategoryTab(cat.id as any);
                          setMedVisibleLimit(24);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                          medCategoryTab === cat.id
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-1 relative">
                      <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="ঔষধ বা পণ্যের নাম..."
                        value={medSearch}
                        onChange={e => setMedSearch(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs font-bold outline-none focus:border-sky-500"
                      />
                    </div>
                    <select
                      value={medCompanyFilter}
                      onChange={e => setMedCompanyFilter(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                    >
                      {TOP_PHARMA_COMPANIES.map(c => (
                        <option key={c.id} value={c.id}>{c.bnName}</option>
                      ))}
                    </select>
                    <select
                      value={medTypeFilter}
                      onChange={e => setMedTypeFilter(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                    >
                      {MEDICINE_TYPES.map(t => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredCatalogItems.slice(0, medVisibleLimit).map(item => {
                    const inCart = medCart.find(c => c.id === item.id);
                    return (
                      <div
                        key={item.id}
                        className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col justify-between gap-3 hover:border-sky-300 transition-all"
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-100">
                              {item.badge}
                            </span>
                            <span className="text-sm font-black text-emerald-700 font-mono">
                              ৳{item.price}
                            </span>
                          </div>
                          <h4 className="text-xs font-black text-slate-900 leading-snug pt-1">{item.name}</h4>
                          <p className="text-[11px] text-slate-500 font-medium line-clamp-2">{item.subtitle}</p>
                          <p className="text-[10px] text-slate-400 font-bold">ইউনিট: {item.unit}</p>
                        </div>

                        {inCart ? (
                          <div className="flex items-center justify-between bg-sky-50 border border-sky-200 rounded-xl p-1.5">
                            <button
                              type="button"
                              onClick={() => updateMedCartQty(item.id, -1)}
                              className="w-7 h-7 rounded-lg bg-white text-sky-700 font-black flex items-center justify-center border border-sky-200 cursor-pointer"
                            >
                              <Minus size={13} />
                            </button>
                            <span className="text-xs font-black text-sky-900">
                              কার্টে: {inCart.quantity} টি (৳{inCart.price * inCart.quantity})
                            </span>
                            <button
                              type="button"
                              onClick={() => updateMedCartQty(item.id, 1)}
                              className="w-7 h-7 rounded-lg bg-sky-600 text-white font-black flex items-center justify-center cursor-pointer"
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              addToMedCart({
                                id: item.id,
                                name: item.name,
                                subLabel: item.unit,
                                price: item.price,
                                category: item.itemCategory
                              })
                            }
                            className="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-black transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <ShoppingCart size={13} /> কার্টে যোগ করুন
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {filteredCatalogItems.length > medVisibleLimit && (
                  <button
                    type="button"
                    onClick={() => setMedVisibleLimit(v => v + 24)}
                    className="w-full py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-black rounded-2xl cursor-pointer"
                  >
                    আরও পণ্য দেখুন ({filteredCatalogItems.length - medVisibleLimit} টি বাকি)
                  </button>
                )}
              </div>

              {/* Right: Cart, Checkout & Confirm Order */}
              <div className="lg:col-span-5 bg-white rounded-[28px] border border-slate-200 shadow-sm p-5 space-y-4 lg:sticky lg:top-24">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <ShoppingCart size={17} className="text-sky-600" />
                    চেকআউট ও অর্ডার কনফার্মেশন ({medCart.reduce((s, i) => s + i.quantity, 0)})
                  </h3>
                  {medCart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMedCart([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      কার্ট খালি করুন
                    </button>
                  )}
                </div>

                {/* Cart Items */}
                {medCart.length === 0 ? (
                  <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-1">
                    <ShoppingCart size={24} className="mx-auto text-slate-300" />
                    <p className="text-xs font-bold text-slate-500">আপনার অর্ডার কার্ট খালি</p>
                    <p className="text-[10px] text-slate-400">বাম পাশ থেকে ঔষধ বা অন্যান্য পণ্য যোগ করুন।</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {medCart.map(item => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-100 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-black text-slate-800 truncate">{item.name}</p>
                          <p className="text-[10px] font-bold text-slate-500">
                            ৳{item.price} × {item.quantity} = ৳{item.price * item.quantity}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateMedCartQty(item.id, -1)}
                            className="w-6 h-6 bg-white border border-slate-200 rounded-lg flex items-center justify-center font-black cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-5 text-center font-black">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateMedCartQty(item.id, 1)}
                            className="w-6 h-6 bg-white border border-slate-200 rounded-lg flex items-center justify-center font-black cursor-pointer"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => updateMedCartQty(item.id, -item.quantity)}
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleConfirmMedicineOrder} className="space-y-3 pt-1">
                  {/* Quick Pick from My Referred Users */}
                  {myReferredUsers.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-500">
                        আমার নিবন্ধিত রোগী থেকে দ্রুত সিলেক্ট করুন (ঐচ্ছিক)
                      </label>
                      <select
                        onChange={e => {
                          const found = myReferredUsers.find(u => u.id === e.target.value);
                          if (found) {
                            setMedCustomerName(found.full_name || '');
                            setMedCustomerPhone(found.phone || '');
                            const addr = [found.village, found.upazila, found.district].filter(Boolean).join(', ');
                            if (addr) setMedDeliveryAddress(addr);
                          }
                        }}
                        defaultValue=""
                        className="w-full px-3 py-2 bg-violet-50 border border-violet-200 rounded-xl text-xs font-bold text-violet-900 outline-none"
                      >
                        <option value="">-- আমার রোগীর তালিকা থেকে বাছুন --</option>
                        {myReferredUsers.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.full_name} ({u.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-600 flex items-center gap-1">
                        <Users size={11} /> ক্রেতা / রোগীর নাম *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="রোগীর পূর্ণ নাম"
                        value={medCustomerName}
                        onChange={e => setMedCustomerName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-600 flex items-center gap-1">
                        <Phone size={11} /> মোবাইল নম্বর *
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={11}
                        placeholder="017xxxxxxxx"
                        value={medCustomerPhone}
                        onChange={e => setMedCustomerPhone(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-600 flex items-center gap-1">
                      <MapPin size={11} /> ডেলিভারি ঠিকানা *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="গ্রাম/মহল্লা, উপজেলা, জেলা"
                      value={medDeliveryAddress}
                      onChange={e => setMedDeliveryAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-600">ডেলিভারি / ট্রান্সপোর্ট চার্জ</label>
                    <select
                      value={medDeliveryFee}
                      onChange={e => setMedDeliveryFee(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                    >
                      <option value={0}>সরাসরি অফিস/দোকান থেকে সংগ্রহ (৳০)</option>
                      <option value={30}>নীলফামারী শহর ২ কিমি (৳৩০)</option>
                      <option value={50}>নীলফামারী ৫ কিমি এরিয়া (৳৫০)</option>
                      <option value={80}>১০ কিমি এরিয়া (৳৮০)</option>
                    </select>
                  </div>

                  {/* Product/Medicine Delivery Speed Option */}
                  <div className="bg-amber-50/80 border border-amber-200 p-3 rounded-2xl space-y-2">
                    <label className="text-[10px] font-black uppercase text-amber-950 block">
                      ⏱️ ডেলিভারির সময় (অর্ডার কনফার্ম অপশন) *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMedDeliverySpeed('standard_12_24h')}
                        className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          medDeliverySpeed === 'standard_12_24h'
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-950 font-black'
                            : 'bg-white border-slate-200 text-slate-600 font-bold'
                        }`}
                      >
                        <div className="text-[11px]">🕛 ১২-২৪ ঘণ্টার মধ্যে</div>
                        <div className="text-[10px] text-emerald-700 mt-0.5">অতিরিক্ত চার্জ নেই (+৳০)</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMedDeliverySpeed('express_2h')}
                        className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          medDeliverySpeed === 'express_2h'
                            ? 'bg-amber-100 border-amber-600 text-amber-950 font-black'
                            : 'bg-white border-slate-200 text-slate-600 font-bold'
                        }`}
                      >
                        <div className="text-[11px]">⚡ ২ ঘণ্টার মধ্যে</div>
                        <div className="text-[10px] text-amber-700 mt-0.5">অতিরিক্ত +৳৫০</div>
                      </button>
                    </div>
                  </div>

                  {/* Promo Code Section for Staff */}
                  <div className="bg-violet-50/80 border border-violet-200 p-3 rounded-2xl space-y-2">
                    <label className="text-[10px] font-black uppercase text-violet-900 flex items-center gap-1">
                      <Tag size={12} className="text-violet-600" /> প্রোমো কোড (Admin প্রদত্ত স্টাফ প্রোমো)
                    </label>

                    {(myAssignedPromos.length > 0 || generalActivePromos.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {myAssignedPromos
                          .filter(p => !p.applicable_to || p.applicable_to === 'all' || p.applicable_to === 'medicines')
                          .map(p => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleApplyMedPromo(p.code)}
                              className="px-2 py-1 rounded-lg bg-violet-600 text-white text-[10px] font-mono font-black cursor-pointer hover:bg-violet-700"
                            >
                              🎯 {p.code} (-{p.discount_percent}%)
                            </button>
                          ))}
                        {generalActivePromos
                          .filter(p => !p.applicable_to || p.applicable_to === 'all' || p.applicable_to === 'medicines')
                          .slice(0, 3)
                          .map(p => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleApplyMedPromo(p.code)}
                              className="px-2 py-1 rounded-lg bg-white border border-violet-200 text-violet-800 text-[10px] font-mono font-black cursor-pointer hover:bg-violet-100"
                            >
                              {p.code} (-{p.discount_percent}%)
                            </button>
                          ))}
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="প্রোমো কোড লিখুন..."
                        value={medPromoInput}
                        onChange={e => setMedPromoInput(e.target.value.toUpperCase())}
                        className="flex-1 px-3 py-1.5 bg-white border border-violet-200 rounded-xl text-xs font-mono font-black uppercase outline-none"
                      />
                      {medAppliedCoupon ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMedAppliedCoupon(null);
                            setMedPromoInput('');
                            setMedPromoMsg(null);
                          }}
                          className="px-3 py-1.5 bg-rose-100 text-rose-700 rounded-xl text-xs font-black cursor-pointer"
                        >
                          বাতিল
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApplyMedPromo()}
                          className="px-3 py-1.5 bg-violet-700 hover:bg-violet-800 text-white rounded-xl text-xs font-black cursor-pointer"
                        >
                          প্রয়োগ
                        </button>
                      )}
                    </div>

                    {medPromoMsg && (
                      <p className={`text-[11px] font-bold ${medPromoMsg.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {medPromoMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Payment Method */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-600 flex items-center gap-1">
                      <CreditCard size={11} /> পেমেন্ট মাধ্যম
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMedPaymentType('offline')}
                        className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                          medPaymentType === 'offline'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        💵 ক্যাশ অন ডেলিভারি
                      </button>
                      <button
                        type="button"
                        onClick={() => setMedPaymentType('online')}
                        className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                          medPaymentType === 'online'
                            ? 'bg-pink-600 text-white border-pink-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        📱 bKash / Nagad
                      </button>
                    </div>

                    {medPaymentType === 'online' && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <select
                          value={medPaymentMethod}
                          onChange={e => setMedPaymentMethod(e.target.value as any)}
                          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                        >
                          <option value="bkash">bKash (বিকাশ)</option>
                          <option value="nagad">Nagad (নগদ)</option>
                        </select>
                        <input
                          type="text"
                          placeholder="TrxID দিন *"
                          value={medTrxId}
                          onChange={e => setMedTrxId(e.target.value.toUpperCase())}
                          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {/* Price Summary */}
                  <div className="bg-slate-900 text-white p-4 rounded-2xl space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-300 font-bold">
                      <span>পণ্যের মোট মূল্য:</span>
                      <span>৳{medCartSubtotal}</span>
                    </div>
                    {medDiscountAmount > 0 && (
                      <div className="flex justify-between text-pink-300 font-bold">
                        <span>প্রোমো ছাড় ({medAppliedCoupon?.code}):</span>
                        <span>-৳{medDiscountAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-300 font-bold">
                      <span>ডেলিভারি / ট্রান্সপোর্ট চার্জ:</span>
                      <span>+৳{medDeliveryFee}</span>
                    </div>
                    <div className={`flex justify-between font-bold ${medExpressFee > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                      <span>⏱️ সময় ({medDeliverySpeed === 'express_2h' ? '২ ঘণ্টার মধ্যে' : '১২-২৪ ঘণ্টায়'}):</span>
                      <span>{medExpressFee > 0 ? `+৳${medExpressFee}` : '৳০'}</span>
                    </div>
                    <div className="flex justify-between text-base font-black text-emerald-400 pt-1.5 border-t border-slate-700">
                      <span>সর্বমোট প্রদেয়:</span>
                      <span>৳{medFinalPayable}</span>
                    </div>
                  </div>

                  {medOrderError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl flex items-center gap-2">
                      <AlertCircle size={15} className="shrink-0" />
                      <span>{medOrderError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmittingMedOrder || medCart.length === 0}
                    className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSubmittingMedOrder ? 'কনফার্ম হচ্ছে...' : '✓ চেকআউট ও অর্ডার কনফার্ম করুন'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: LAB TEST ORDER + CHECKOUT + CONFIRM */}
        {activeTab === 'lab_tests' && (
          <div className="space-y-5 animate-in fade-in">
            <div className="bg-gradient-to-r from-indigo-900 via-blue-900 to-slate-900 text-white p-5 sm:p-6 rounded-[28px] shadow-md flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 text-[10px] font-black uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                  <TestTube size={12} /> স্টাফ ল্যাব টেস্ট অর্ডার ও চেকআউট
                </span>
                <h2 className="text-lg sm:text-xl font-black text-white">
                  ল্যাব ও ডায়াগনস্টিক টেস্ট নির্বাচন, প্রোমো প্রয়োগ ও অর্ডার কনফার্মেশন
                </h2>
                <p className="text-xs text-indigo-100/80 font-medium mt-0.5">
                  রোগীর জন্য প্রয়োজনীয় টেস্ট সিলেক্ট করুন, প্রোমো কোড লাগান এবং সরাসরি ল্যাব টেস্ট অর্ডার কনফার্ম করুন।
                </p>
              </div>
              <div className="bg-white/10 border border-white/15 px-4 py-2 rounded-2xl text-xs font-black">
                সিলেক্টেড টেস্ট: {labCart.length} টি (৳{labCartSubtotal})
              </div>
            </div>

            {labOrderSuccess && (() => {
              const staffCtx = {
                staffId: currentProfile.id,
                staffName: currentProfile.full_name,
                staffCode: myStaffCode,
                staffDesignation: currentProfile.designation
              };
              const waMsg = buildOrderWhatsAppMessage(labOrderSuccess, staffCtx, 'patient_receipt');
              const waHref = buildWhatsAppHref(labOrderSuccess.sender_contact, waMsg, false);
              const breakdown = getOrderBreakdown(labOrderSuccess);

              return (
                <div className="bg-emerald-50 border-2 border-emerald-300 p-5 rounded-[28px] shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="text-emerald-600" size={20} />
                      আপনার স্টাফ আইডি ({myStaffCode || currentProfile.id}) দিয়ে ল্যাব টেস্ট অর্ডার কনফার্ম হয়েছে!
                    </h4>
                    <button
                      type="button"
                      onClick={() => setLabOrderSuccess(null)}
                      className="text-xs font-bold text-slate-500 hover:text-slate-700"
                    >
                      ✕ বন্ধ করুন
                    </button>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-emerald-200 text-xs space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2">
                      <span><strong>অর্ডার আইডি:</strong> <span className="font-mono text-indigo-700">{labOrderSuccess.id}</span></span>
                      <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                        ✓ কনফার্ম করেছেন: {currentProfile.full_name} ({myStaffCode || currentProfile.id})
                      </span>
                    </div>
                    <p><strong>রোগী:</strong> {labOrderSuccess.patient_name} ({labOrderSuccess.sender_contact})</p>
                    <p><strong>ডায়াগনস্টিক / ক্লিনিক:</strong> {labOrderSuccess.hospital_name}</p>
                    {Array.isArray(labOrderSuccess.items) && labOrderSuccess.items.length > 0 ? (
                      <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 space-y-1">
                        <p className="text-[11px] font-black text-slate-700">🧪 রোগীর জন্য অর্ডারকৃত টেস্টসমূহ:</p>
                        {labOrderSuccess.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between text-[11px] font-bold text-slate-700">
                            <span>{idx + 1}. {it.name}</span>
                            <span>৳{it.price * (it.quantity || 1)}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p><strong>টেস্টসমূহ:</strong> {labOrderSuccess.item_name}</p>
                    )}
                    <div className="bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 space-y-1 text-[11px] font-bold">
                      <div className="flex justify-between">
                        <span>টেস্ট ফি মোট মূল্য:</span>
                        <span>৳{breakdown.originalAmount}</span>
                      </div>
                      {breakdown.discountAmount > 0 && (
                        <div className="flex justify-between text-pink-700 font-black">
                          <span>🎟️ ডিসকাউন্ট / ছাড় {labOrderSuccess.coupon_code ? `(${labOrderSuccess.coupon_code})` : ''}:</span>
                          <span>-৳{breakdown.discountAmount} ({breakdown.discountPercent}%)</span>
                        </div>
                      )}
                      {labOrderSuccess.report_delivery_fee || labOrderSuccess.sample_collection_fee !== undefined ? (
                        <>
                          <div className="flex justify-between">
                            <span>স্যাম্পল সংগ্রহ চার্জ:</span>
                            <span>+৳{labOrderSuccess.sample_collection_fee ?? 0}</span>
                          </div>
                          {(labOrderSuccess.report_delivery_fee ?? 0) > 0 && (
                            <div className="flex justify-between text-indigo-700">
                              <span>📄 রিপোর্ট ডেলিভারি চার্জ:</span>
                              <span>+৳{labOrderSuccess.report_delivery_fee}</span>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="flex justify-between">
                          <span>স্যাম্পল সংগ্রহ চার্জ:</span>
                          <span>+৳{breakdown.shipping}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm font-black text-emerald-800 pt-1 border-t border-emerald-200">
                        <span>সর্বমোট প্রদেয়:</span>
                        <span>৳{breakdown.finalTotal}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[220px] py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-all"
                      >
                        <MessageCircle size={15} /> রোগীর হোয়াটসঅ্যাপে ({labOrderSuccess.sender_contact}) টেস্ট ও ডিসকাউন্ট পাঠান
                      </a>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(waMsg, `lab_wa_${labOrderSuccess.id}`)}
                        className="py-2.5 px-4 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === `lab_wa_${labOrderSuccess.id}` ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === `lab_wa_${labOrderSuccess.id}` ? 'মেসেজ কপি হয়েছে' : 'মেসেজ কপি করুন'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Lab Tests List */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {['all', 'Pathology', 'X-Ray', 'Ultrasonogram', 'ECG & Echo', 'Other'].map(cat => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setLabCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                          labCategoryFilter === cat
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {cat === 'all' ? 'সকল টেস্ট' : cat}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search size={14} className="absolute left-3.5 top-3 text-slate-400" />
                    <input
                      type="text"
                      placeholder="ল্যাব টেস্টের নাম দিয়ে খুঁজুন (যেমন: CBC, Lipid, X-Ray, USG)..."
                      value={labSearch}
                      onChange={e => setLabSearch(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredLabTests.map(test => {
                    const selected = labCart.some(t => t.id === test.id);
                    const effectivePrice = test.discountPrice || test.price;
                    return (
                      <div
                        key={test.id}
                        onClick={() => toggleLabTestInCart(test)}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                          selected
                            ? 'bg-indigo-50/80 border-indigo-500 ring-2 ring-indigo-200 shadow-xs'
                            : 'bg-white border-slate-200/80 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-black text-xs text-slate-900 leading-snug">{test.name}</h4>
                            {test.category && (
                              <span className="text-[10px] text-slate-500 font-bold">{test.category}</span>
                            )}
                          </div>
                          <span className="text-xs font-mono font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-lg shrink-0">
                            ৳{effectivePrice}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className={`text-[11px] font-black ${selected ? 'text-indigo-700' : 'text-slate-400'}`}>
                            {selected ? '✓ অর্ডারে যুক্ত আছে' : '+ অর্ডারে যোগ করুন'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Lab Test Checkout & Confirm */}
              <div className="lg:col-span-5 bg-white rounded-[28px] border border-slate-200 shadow-sm p-5 space-y-4 lg:sticky lg:top-24">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <TestTube size={17} className="text-indigo-600" />
                    ল্যাব টেস্ট চেকআউট ({labCart.length} টি)
                  </h3>
                  {labCart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLabCart([])}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      সব বাদ দিন
                    </button>
                  )}
                </div>

                {labCart.length === 0 ? (
                  <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-1">
                    <TestTube size={24} className="mx-auto text-slate-300" />
                    <p className="text-xs font-bold text-slate-500">কোনো ল্যাব টেস্ট সিলেক্ট করা হয়নি</p>
                    <p className="text-[10px] text-slate-400">বাম পাশ থেকে টেস্টগুলোতে ক্লিক করে যোগ করুন।</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {labCart.map(t => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-2 p-2.5 bg-indigo-50/50 rounded-xl border border-indigo-100 text-xs"
                      >
                        <span className="font-black text-slate-800 truncate">{t.name}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-black text-indigo-700">৳{t.discountPrice || t.price}</span>
                          <button
                            type="button"
                            onClick={() => toggleLabTestInCart(t)}
                            className="text-rose-500 hover:bg-rose-50 p-1 rounded cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {labSpecimenTubes.length > 0 && (
                  <div className="bg-amber-50/80 border border-amber-200 p-3 rounded-2xl space-y-1.5">
                    <p className="text-[10px] font-black uppercase text-amber-900">
                      🧪 স্যাম্পল টিউব ও কন্টেইনার (প্রতি ধরনে ১টি করে):
                    </p>
                    <div className="space-y-1">
                      {labSpecimenTubes.map(tb => (
                        <div key={tb.id} className="flex items-center justify-between gap-2 text-[11px] font-black text-slate-800">
                          <span>• {tb.name}</span>
                          <span className="font-mono text-amber-900 shrink-0">৳{tb.price}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleConfirmLabOrder} className="space-y-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-600 flex items-center gap-1">
                      <Building2 size={11} /> ডায়াগনস্টিক সেন্টার / ক্লিনিক নির্বাচন
                    </label>
                    <select
                      value={labHospitalName}
                      onChange={e => setLabHospitalName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                    >
                      {hospitals.map(h => (
                        <option key={h.id} value={h.name}>{h.name}</option>
                      ))}
                      <option value="নির্দিষ্ট কোনো হাসপাতাল নেই">যেকোনো অনুমোদিত ডায়াগনস্টিক সেন্টার</option>
                    </select>
                  </div>

                  {myReferredUsers.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-500">
                        আমার রোগী তালিকা থেকে বাছুন (ঐচ্ছিক)
                      </label>
                      <select
                        onChange={e => {
                          const found = myReferredUsers.find(u => u.id === e.target.value);
                          if (found) {
                            setLabPatientName(found.full_name || '');
                            setLabPatientPhone(found.phone || '');
                            const addr = [found.village, found.upazila, found.district].filter(Boolean).join(', ');
                            if (addr) setLabPatientAddress(addr);
                          }
                        }}
                        defaultValue=""
                        className="w-full px-3 py-2 bg-violet-50 border border-violet-200 rounded-xl text-xs font-bold text-violet-900 outline-none"
                      >
                        <option value="">-- রোগী নির্বাচন করুন --</option>
                        {myReferredUsers.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.full_name} ({u.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-600">রোগীর নাম *</label>
                      <input
                        type="text"
                        required
                        placeholder="রোগীর পূর্ণ নাম"
                        value={labPatientName}
                        onChange={e => setLabPatientName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-600">মোবাইল নম্বর *</label>
                      <input
                        type="tel"
                        required
                        maxLength={11}
                        placeholder="017xxxxxxxx"
                        value={labPatientPhone}
                        onChange={e => setLabPatientPhone(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-600">ঠিকানা *</label>
                    <input
                      type="text"
                      required
                      placeholder="গ্রাম/মহল্লা, উপজেলা, জেলা"
                      value={labPatientAddress}
                      onChange={e => setLabPatientAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-600">স্যাম্পল সংগ্রহ মাধ্যম</label>
                      <select
                        value={labCollectionFee}
                        onChange={e => setLabCollectionFee(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                      >
                        <option value={0}>সেন্টারে গিয়ে টেস্ট (৳০)</option>
                        <option value={30}>বাসা থেকে স্যাম্পল সংগ্রহ ২ কিমি (৳৩০)</option>
                        <option value={50}>বাসা থেকে স্যাম্পল সংগ্রহ ৫ কিমি (৳৫০)</option>
                        <option value={80}>বাসা থেকে স্যাম্পল সংগ্রহ ১০ কিমি (৳৮০)</option>
                      </select>
                    </div>

                    <label className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border-2 cursor-pointer transition-all ${
                      labIncludeReportDelivery
                        ? 'bg-indigo-50 border-indigo-600 text-indigo-950'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={labIncludeReportDelivery}
                          onChange={e => setLabIncludeReportDelivery(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                        />
                        <span className="text-[11px] font-black">
                          📄 রিপোর্ট ডেলিভারি (বাসায় পৌঁছে দেওয়া)
                        </span>
                      </div>
                      <span className={`text-[11px] font-black px-2 py-0.5 rounded-lg ${
                        labIncludeReportDelivery ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}>
                        +৳৫০
                      </span>
                    </label>
                  </div>

                  {/* Promo Code Section for Lab Tests */}
                  <div className="bg-violet-50/80 border border-violet-200 p-3 rounded-2xl space-y-2">
                    <label className="text-[10px] font-black uppercase text-violet-900 flex items-center gap-1">
                      <Tag size={12} className="text-violet-600" /> স্টাফ প্রোমো / কুপন কোড
                    </label>

                    {(myAssignedPromos.length > 0 || generalActivePromos.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {myAssignedPromos
                          .filter(p => !p.applicable_to || p.applicable_to === 'all' || p.applicable_to === 'tests')
                          .map(p => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleApplyLabPromo(p.code)}
                              className="px-2 py-1 rounded-lg bg-violet-600 text-white text-[10px] font-mono font-black cursor-pointer hover:bg-violet-700"
                            >
                              🎯 {p.code} (-{p.discount_percent}%)
                            </button>
                          ))}
                        {generalActivePromos
                          .filter(p => !p.applicable_to || p.applicable_to === 'all' || p.applicable_to === 'tests')
                          .slice(0, 3)
                          .map(p => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleApplyLabPromo(p.code)}
                              className="px-2 py-1 rounded-lg bg-white border border-violet-200 text-violet-800 text-[10px] font-mono font-black cursor-pointer hover:bg-violet-100"
                            >
                              {p.code} (-{p.discount_percent}%)
                            </button>
                          ))}
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="প্রোমো কোড লিখুন..."
                        value={labPromoInput}
                        onChange={e => setLabPromoInput(e.target.value.toUpperCase())}
                        className="flex-1 px-3 py-1.5 bg-white border border-violet-200 rounded-xl text-xs font-mono font-black uppercase outline-none"
                      />
                      {labAppliedCoupon ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLabAppliedCoupon(null);
                            setLabPromoInput('');
                            setLabPromoMsg(null);
                          }}
                          className="px-3 py-1.5 bg-rose-100 text-rose-700 rounded-xl text-xs font-black cursor-pointer"
                        >
                          বাতিল
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApplyLabPromo()}
                          className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-black cursor-pointer"
                        >
                          প্রয়োগ
                        </button>
                      )}
                    </div>

                    {labPromoMsg && (
                      <p className={`text-[11px] font-bold ${labPromoMsg.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {labPromoMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Payment Method */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setLabPaymentType('offline')}
                        className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                          labPaymentType === 'offline'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        💵 ক্যাশ (সেন্টারে/হোম)
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabPaymentType('online')}
                        className={`py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                          labPaymentType === 'online'
                            ? 'bg-pink-600 text-white border-pink-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        📱 bKash / Nagad
                      </button>
                    </div>
                    {labPaymentType === 'online' && (
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={labPaymentMethod}
                          onChange={e => setLabPaymentMethod(e.target.value as any)}
                          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                        >
                          <option value="bkash">bKash (বিকাশ)</option>
                          <option value="nagad">Nagad (নগদ)</option>
                        </select>
                        <input
                          type="text"
                          placeholder="TrxID দিন *"
                          value={labTrxId}
                          onChange={e => setLabTrxId(e.target.value.toUpperCase())}
                          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-900 text-white p-4 rounded-2xl space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-300 font-bold">
                      <span>টেস্ট ফি মোট:</span>
                      <span>৳{labTestsBaseSubtotal}</span>
                    </div>
                    {labTubesSubtotal > 0 && (
                      <div className="flex justify-between text-amber-300 font-bold">
                        <span>টিউব ও কন্টেইনার ({labSpecimenTubes.length}টি):</span>
                        <span>+৳{labTubesSubtotal}</span>
                      </div>
                    )}
                    {labDiscountAmount > 0 && (
                      <div className="flex justify-between text-pink-300 font-bold">
                        <span>প্রোমো ছাড় ({labAppliedCoupon?.code}):</span>
                        <span>-৳{labDiscountAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-300 font-bold">
                      <span>স্যাম্পল সংগ্রহ চার্জ:</span>
                      <span>+৳{labCollectionFee}</span>
                    </div>
                    {labReportDeliveryFee > 0 && (
                      <div className="flex justify-between text-sky-300 font-bold">
                        <span>📄 রিপোর্ট ডেলিভারি চার্জ:</span>
                        <span>+৳{labReportDeliveryFee}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-black text-emerald-400 pt-1.5 border-t border-slate-700">
                      <span>সর্বমোট প্রদেয়:</span>
                      <span>৳{labFinalPayable}</span>
                    </div>
                  </div>

                  {labOrderError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl flex items-center gap-2">
                      <AlertCircle size={15} className="shrink-0" />
                      <span>{labOrderError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmittingLabOrder || labCart.length === 0}
                    className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSubmittingLabOrder ? 'কনফার্ম হচ্ছে...' : '✓ ল্যাব টেস্ট অর্ডার কনফার্ম করুন'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: MY ORDERS & ADMIN-ASSIGNED STAFF PROMOS */}
        {activeTab === 'my_orders' && (
          <div className="space-y-6 animate-in fade-in">
            {/* Admin-Assigned Promo Codes Card */}
            <div className="bg-white p-5 sm:p-6 rounded-[28px] border border-violet-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Sparkles className="text-violet-600" size={18} /> আমার জন্য Admin প্রদত্ত প্রোমো কোডসমূহ
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    অ্যাডমিন প্যানেল থেকে আপনার জন্য নির্ধারিত প্রোমো কোডগুলো এখানে পাবেন। ঔষধ ও ল্যাব টেস্ট অর্ডারে এগুলো ব্যবহার করতে পারবেন।
                  </p>
                </div>
              </div>

              {myAssignedPromos.length === 0 ? (
                <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-1">
                  <Tag size={24} className="mx-auto text-slate-300" />
                  <p className="text-xs font-bold text-slate-600">আপনার জন্য এখনো কোনো নির্দিষ্ট স্টাফ প্রোমো কোড বরাদ্দ হয়নি।</p>
                  <p className="text-[11px] text-slate-400">অ্যাডমিন কুপন ম্যানেজার থেকে আপনার জন্য কোড দিলে এখানে স্বয়ংক্রিয়ভাবে দেখাবে।</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {myAssignedPromos.map(promo => (
                    <div
                      key={promo.id}
                      className="p-4 rounded-2xl bg-gradient-to-br from-violet-50 to-indigo-50 border border-violet-200 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-sm text-violet-900 bg-white px-2.5 py-1 rounded-xl border border-violet-200">
                            {promo.code}
                          </span>
                          <span className="text-xs font-black bg-pink-600 text-white px-2.5 py-0.5 rounded-full">
                            {promo.discount_percent}% ছাড়
                          </span>
                        </div>
                        <h4 className="text-xs font-black text-slate-900">{promo.title}</h4>
                        {promo.description && (
                          <p className="text-[11px] text-slate-600 font-medium">{promo.description}</p>
                        )}
                        <p className="text-[10px] font-bold text-indigo-700">
                          প্রযোজ্য: {promo.applicable_to === 'tests' ? 'ল্যাব টেস্ট' : promo.applicable_to === 'medicines' ? 'ঔষধ ও পণ্য' : 'সব অর্ডারে'}
                          {promo.min_order_amount ? ` • ন্যূনতম ৳${promo.min_order_amount}` : ''}
                        </p>
                      </div>

                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(promo.code, `card_promo_${promo.id}`)}
                          className="flex-1 py-1.5 bg-white border border-violet-200 text-violet-800 rounded-xl text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {copiedId === `card_promo_${promo.id}` ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === `card_promo_${promo.id}` ? 'কপি হয়েছে' : 'কোড কপি'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (promo.applicable_to === 'tests') {
                              setLabPromoInput(promo.code);
                              setActiveTab('lab_tests');
                            } else {
                              setMedPromoInput(promo.code);
                              setActiveTab('medicines');
                            }
                          }}
                          className="flex-1 py-1.5 bg-violet-700 text-white rounded-xl text-[11px] font-black cursor-pointer hover:bg-violet-800"
                        >
                          অর্ডারে ব্যবহার →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Staff Order Confirmation Center (Any Order Confirm with Staff ID + WhatsApp to Patient) */}
            <div className="space-y-4">
              <div className="bg-gradient-to-r from-amber-900 via-orange-900 to-slate-900 text-white p-5 sm:p-6 rounded-[28px] shadow-md flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="bg-amber-400/20 text-amber-200 border border-amber-300/30 text-[10px] font-black uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                    <BadgeCheck size={12} /> স্টাফ আইডি: {myStaffCode || currentProfile.id}
                  </span>
                  <h3 className="text-lg sm:text-xl font-black text-white">
                    যেকোনো অর্ডার আপনার স্টাফ আইডি দিয়ে কনফার্ম করুন ও রোগীকে WhatsApp রসিদ পাঠান
                  </h3>
                  <p className="text-xs text-amber-100/80 font-medium mt-0.5">
                    রোগীর জন্য কী কী অর্ডার করা হয়েছে, মূল দাম কত এবং কত টাকা ছাড়/ডিসকাউন্ট দেওয়া হয়েছে — সব বিস্তারিত এক ক্লিকে রোগীর WhatsApp-এ পাঠান।
                  </p>
                </div>
                <div className="flex gap-2 bg-white/10 p-1.5 rounded-2xl border border-white/15">
                  <button
                    type="button"
                    onClick={() => setOrderScope('all')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      orderScope === 'all' ? 'bg-amber-400 text-slate-950 shadow-sm' : 'text-white hover:bg-white/10'
                    }`}
                  >
                    সকল অর্ডার ({allMergedOrders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderScope('mine')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      orderScope === 'mine' ? 'bg-amber-400 text-slate-950 shadow-sm' : 'text-white hover:bg-white/10'
                    }`}
                  >
                    আমার অর্ডার ({myStaffOrders.length})
                  </button>
                </div>
              </div>

              {/* Filter & Search Toolbar */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'all', label: `সব স্ট্যাটাস` },
                      { id: 'pending', label: `⏳ পেন্ডিং (${allMergedOrders.filter(o => !o.status || o.status === 'pending').length})` },
                      { id: 'verified', label: `✅ কনফার্মকৃত` },
                      { id: 'completed', label: `🎉 সম্পন্ন` }
                    ].map(st => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setOrderStatusFilter(st.id as any)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-all ${
                          orderStatusFilter === st.id
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                    {[
                      { id: 'all', label: 'সব ধরন' },
                      { id: 'medicine', label: '💊 ঔষধ ও পণ্য' },
                      { id: 'lab_test', label: '🧪 ল্যাব টেস্ট' }
                    ].map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setOrderHistoryFilter(f.id as any)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                          orderHistoryFilter === f.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <Search size={14} className="absolute left-3.5 top-3 text-slate-400" />
                  <input
                    type="text"
                    placeholder="রোগীর নাম, মোবাইল, অর্ডার আইডি, পণ্য/টেস্ট বা প্রোমো কোড দিয়ে খুঁজুন..."
                    value={orderSearchQuery}
                    onChange={e => setOrderSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-bold outline-none focus:border-amber-500 focus:bg-white"
                  />
                </div>
              </div>

              {orderConfirmFeedback && (
                <div
                  className={`p-4 rounded-2xl border text-xs font-bold flex items-start justify-between gap-3 ${
                    orderConfirmFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {orderConfirmFeedback.type === 'ok' ? (
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span>{orderConfirmFeedback.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOrderConfirmFeedback(null)}
                    className="text-slate-400 hover:text-slate-700 font-black cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {filteredStaffPanelOrders.length === 0 ? (
                <div className="bg-white p-10 rounded-[28px] border border-dashed border-slate-200 text-center space-y-2">
                  <Package size={32} className="mx-auto text-slate-300" />
                  <p className="text-xs font-bold text-slate-500">কোনো অর্ডার পাওয়া যায়নি।</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredStaffPanelOrders.map((order, idx) => {
                    const orderKey = order.id || `ord_${idx}`;
                    const breakdown = getOrderBreakdown(order);
                    const staffCtx = {
                      staffId: order.confirmed_by_staff_id || currentProfile.id,
                      staffName: order.confirmed_by_staff_name || currentProfile.full_name,
                      staffCode: order.confirmed_by_staff_code || myStaffCode,
                      staffDesignation: order.confirmed_by_staff_designation || currentProfile.designation
                    };
                    const waMessage = buildOrderWhatsAppMessage(order, staffCtx, 'patient_receipt');
                    const waHref = buildWhatsAppHref(order.sender_contact, waMessage, false);
                    const isExpanded = expandedWhatsAppPreviewId === orderKey;
                    const isConfirming = confirmingOrderId === order.id;
                    const isConfirmedByAnyStaff = Boolean(order.confirmed_by_staff_id || order.status === 'verified' || order.status === 'completed');

                    return (
                      <div
                        key={orderKey}
                        className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/90 shadow-xs space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          {/* Top Header Row */}
                          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                  {order.order_type === 'lab_test' ? '🧪 ল্যাব টেস্ট' : '💊 ঔষধ / পণ্য'}
                                </span>
                                {order.id && (
                                  <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                                    ID: {order.id.slice(0, 10)}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-sm font-black text-slate-900">
                                রোগী: {order.patient_name || order.sender_name || 'নাম নেই'}
                              </h4>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                <span className="font-mono text-blue-700">📞 {order.sender_contact || 'নম্বর নেই'}</span>
                                {order.hospital_name && (
                                  <span className="text-indigo-700">• 🏥 {order.hospital_name}</span>
                                )}
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <span
                                className={`text-[10px] font-black px-2.5 py-1 rounded-full inline-block ${
                                  order.status === 'completed'
                                    ? 'bg-blue-100 text-blue-800'
                                    : order.status === 'verified'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : order.status === 'cancelled'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {getOrderStatusLabelBn(order.status)}
                              </span>
                              <p className="text-base font-black text-emerald-700 mt-1">
                                ৳{breakdown.finalTotal}
                              </p>
                            </div>
                          </div>

                          {/* Confirmed By Staff Badge */}
                          {(order.confirmed_by_staff_name || order.confirmed_by_staff_code || order.staff_code) && (
                            <div className="bg-indigo-50/80 border border-indigo-200 px-3 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-black text-indigo-900 flex items-center gap-1.5">
                                <BadgeCheck size={14} className="text-indigo-600" />
                                {order.confirmed_by_staff_name
                                  ? `কনফার্মকারী স্টাফ: ${order.confirmed_by_staff_name}`
                                  : `তৈরিকারী স্টাফ: ${order.staff_name || 'Staff'}`}
                              </span>
                              <span className="font-mono font-black text-indigo-700 bg-white px-2 py-0.5 rounded border border-indigo-200">
                                আইডি/কোড: {order.confirmed_by_staff_code || order.staff_code || order.confirmed_by_staff_id}
                              </span>
                            </div>
                          )}

                          {/* Itemized Order Contents */}
                          <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/70 space-y-1.5">
                            <p className="text-[11px] font-black text-slate-700">📦 রোগীর জন্য কী কী অর্ডার করা হয়েছে:</p>
                            {Array.isArray(order.items) && order.items.length > 0 ? (
                              <div className="space-y-1">
                                {order.items.map((item, itemIdx) => (
                                  <div
                                    key={itemIdx}
                                    className="flex justify-between items-center text-xs font-bold text-slate-800 border-b border-slate-200/50 last:border-0 pb-1 last:pb-0"
                                  >
                                    <span>
                                      {itemIdx + 1}. {item.name}{' '}
                                      <span className="text-slate-500">({item.quantity || 1}টি × ৳{item.price})</span>
                                    </span>
                                    <span className="font-black text-slate-900">
                                      ৳{(Number(item.price) || 0) * (Number(item.quantity) || 1)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs font-bold text-slate-800 leading-relaxed">{order.item_name}</p>
                            )}
                          </div>

                          {/* Price & Discount Breakdown */}
                          <div className="bg-emerald-50/60 p-3 rounded-2xl border border-emerald-200/80 space-y-1 text-xs">
                            <div className="flex justify-between font-bold text-slate-700">
                              <span>মোট মূল মূল্য:</span>
                              <span>৳{breakdown.originalAmount}</span>
                            </div>
                            <div className="flex justify-between font-black text-pink-700">
                              <span>
                                🎟️ ডিসকাউন্ট / ছাড় {order.coupon_code ? `(${order.coupon_code})` : ''}:
                              </span>
                              <span>
                                {breakdown.discountAmount > 0
                                  ? `-৳${breakdown.discountAmount} (${breakdown.discountPercent}%)`
                                  : '৳০'}
                              </span>
                            </div>
                            {order.order_type === 'lab_test' && (breakdown.reportDeliveryFee || breakdown.sampleCollectionFee !== undefined) ? (
                              <>
                                <div className="flex justify-between font-bold text-slate-700">
                                  <span>স্যাম্পল কালেকশন চার্জ:</span>
                                  <span>+৳{breakdown.sampleCollectionFee ?? 0}</span>
                                </div>
                                {(breakdown.reportDeliveryFee ?? 0) > 0 && (
                                  <div className="flex justify-between font-black text-indigo-700">
                                    <span>📄 রিপোর্ট ডেলিভারি চার্জ:</span>
                                    <span>+৳{breakdown.reportDeliveryFee}</span>
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className="flex justify-between font-bold text-slate-700">
                                <span>ডেলিভারি / স্যাম্পল চার্জ:</span>
                                <span>+৳{breakdown.shipping}</span>
                              </div>
                            )}
                            {order.delivery_speed_label && (
                              <div className="flex justify-between font-bold text-amber-800">
                                <span>⏱️ ডেলিভারির সময়:</span>
                                <span>{order.delivery_speed_label}</span>
                              </div>
                            )}
                            <div className="flex justify-between text-sm font-black text-emerald-800 pt-1 border-t border-emerald-200">
                              <span>সর্বমোট প্রদেয় বিল:</span>
                              <span>৳{breakdown.finalTotal}</span>
                            </div>
                          </div>

                          <p className="text-[10px] text-slate-500 font-bold">
                            📍 {order.delivery_address || 'ঠিকানা নেই'} • 💳 {order.payment_method}
                            {order.created_at ? ` • 📅 ${new Date(order.created_at).toLocaleString('bn-BD')}` : ''}
                          </p>
                        </div>

                        {/* Staff Discount Adjustment & Confirmation + Patient WhatsApp Actions */}
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          {order.id && order.status !== 'completed' && order.status !== 'cancelled' && (
                            <div className="flex flex-wrap items-center gap-2 bg-amber-50/70 p-2 rounded-xl border border-amber-200/70">
                              <label className="text-[10px] font-black text-amber-900 whitespace-nowrap">
                                ডিসকাউন্ট (৳):
                              </label>
                              <input
                                type="number"
                                min="0"
                                max={breakdown.originalAmount}
                                placeholder={String(breakdown.discountAmount || 0)}
                                value={orderDiscountEdits[order.id] ?? ''}
                                onChange={e =>
                                  setOrderDiscountEdits(prev => ({
                                    ...prev,
                                    [order.id!]: e.target.value
                                  }))
                                }
                                className="w-24 px-2.5 py-1 bg-white border border-amber-300 rounded-lg text-xs font-black outline-none"
                              />
                              <button
                                type="button"
                                disabled={isConfirming}
                                onClick={() => handleConfirmOrderWithStaffId(order, 'verified')}
                                className="flex-1 py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1 transition-all"
                              >
                                <BadgeCheck size={14} />
                                {isConfirming
                                  ? 'কনফার্ম হচ্ছে...'
                                  : isConfirmedByAnyStaff && order.status === 'verified'
                                  ? `✓ স্টাফ আইডি (${myStaffCode}) দিয়ে আপডেট`
                                  : `✓ স্টাফ আইডি (${myStaffCode || currentProfile.id}) দিয়ে কনফার্ম`}
                              </button>
                              {order.status === 'verified' && (
                                <button
                                  type="button"
                                  disabled={isConfirming}
                                  onClick={() => handleConfirmOrderWithStaffId(order, 'completed')}
                                  className="py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-black cursor-pointer disabled:opacity-50"
                                >
                                  🎉 সম্পন্ন
                                </button>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2">
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-w-[180px] py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all"
                            >
                              <MessageCircle size={15} /> রোগীর WhatsApp-এ অর্ডার ও ডিসকাউন্ট পাঠান
                            </a>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(waMessage, `ord_wa_${orderKey}`)}
                              className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer"
                            >
                              {copiedId === `ord_wa_${orderKey}` ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                              {copiedId === `ord_wa_${orderKey}` ? 'কপি হয়েছে' : 'কপি'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedWhatsAppPreviewId(isExpanded ? null : orderKey)
                              }
                              className="py-2 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer"
                              title="হোয়াটসঅ্যাপ মেসেজ প্রিভিউ"
                            >
                              {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />} প্রিভিউ
                            </button>
                          </div>

                          {isExpanded && (
                            <pre className="bg-slate-900 text-emerald-100 p-3 rounded-2xl text-[11px] whitespace-pre-wrap font-sans leading-relaxed border border-slate-700">
                              {waMessage}
                            </pre>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: CREATE USER WITH STAFF CODE */}
        {activeTab === 'create_user' && (
          <div>
            {!permissions.create_user_with_code ? (
              <div className="bg-white p-10 rounded-[32px] border border-slate-200 text-center space-y-3">
                <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl mx-auto flex items-center justify-center">
                  <Lock size={26} />
                </div>
                <h3 className="text-base font-black text-slate-800">🔒 অ্যাক্সেস অনুমোদিত নয়</h3>
                <p className="text-xs text-slate-500 font-bold max-w-md mx-auto">
                  আপনার স্টাফ একাউন্টে "নিজের কোড দিয়ে ইউজার তৈরি" সুবিধাটি এডমিন কর্তৃক সক্রিয় করা হয়নি।
                </p>
              </div>
            ) : (
              <div className="space-y-6 animate-in fade-in">
                <div className="bg-gradient-to-r from-violet-900 to-indigo-900 text-white p-6 rounded-[32px] shadow-lg">
                  <span className="bg-violet-500/30 text-violet-200 border border-violet-400/30 font-black text-[10px] uppercase px-3 py-1 rounded-full flex items-center gap-1.5 w-fit mb-2">
                    <UserPlus size={12} /> স্টাফ রেফারেল অ্যাসিস্ট্যান্ট
                  </span>
                  <h2 className="text-xl font-black text-white">
                    নিজের কোড ({myStaffCode}) দিয়ে নতুন রোগী/ইউজার রেজিস্ট্রেশন
                  </h2>
                  <p className="text-xs text-violet-200 font-medium mt-1">
                    রোগীর নাম ও মোবাইল নম্বর দিয়ে সাবমিট করলেই স্বয়ংক্রিয়ভাবে আপনার স্টাফ কোড যুক্ত হয়ে একাউন্ট তৈরি হয়ে যাবে।
                  </p>
                </div>

                {createdPatientSuccess && (
                  <div className="bg-emerald-50 border-2 border-emerald-300 p-5 rounded-[28px] shadow-md space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                        <Check className="text-emerald-600" size={18} /> রোগী অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!
                      </h4>
                      <button
                        onClick={() => setCreatedPatientSuccess(null)}
                        className="text-xs text-slate-400 hover:text-slate-600 font-bold"
                      >
                        ✕ বন্ধ করুন
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-white p-3.5 rounded-2xl border border-emerald-200 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">রোগীর নাম:</span>
                        <strong className="text-slate-800">{createdPatientSuccess.name}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">লগইন ফোন নম্বর:</span>
                        <strong className="text-indigo-600 font-mono">{createdPatientSuccess.phone}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">পাসওয়ার্ড:</span>
                        <strong className="text-emerald-700 font-mono bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">{createdPatientSuccess.pass}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">রেফারেল কোড:</span>
                        <strong className="text-violet-700 font-mono">{createdPatientSuccess.code}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {patientCreateError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{patientCreateError}</span>
                  </div>
                )}

                <div className="bg-white p-6 md:p-8 rounded-[32px] border border-slate-100 shadow-xs max-w-2xl">
                  <form onSubmit={handleCreatePatient} className="space-y-4">
                    <div className="space-y-1">
                      <label className="text-xs font-black text-slate-700 uppercase">রোগী / গ্রাহকের নাম *</label>
                      <input
                        type="text"
                        required
                        placeholder="যেমন: মোঃ আল-আমিন সরকার"
                        value={newPatientName}
                        onChange={e => setNewPatientName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-violet-500 focus:bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-black text-slate-700 uppercase">মোবাইল নম্বর (লগইন নম্বর) *</label>
                      <input
                        type="tel"
                        required
                        maxLength={11}
                        placeholder="যেমন: 017xxxxxxxx"
                        value={newPatientPhone}
                        onChange={e => setNewPatientPhone(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold font-mono outline-none focus:border-violet-500 focus:bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-slate-700 uppercase">লগইন পাসওয়ার্ড *</label>
                        <button
                          type="button"
                          onClick={generateRandomUserPass}
                          className="text-[10px] text-violet-600 font-bold hover:underline"
                        >
                          র‍্যান্ডম জেনারেট করুন
                        </button>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="ন্যূনতম ৬ ডিজিট"
                        value={newPatientPassword}
                        onChange={e => setNewPatientPassword(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold font-mono outline-none focus:border-violet-500 focus:bg-white"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-black text-slate-700 uppercase">উপজেলা</label>
                        <input
                          type="text"
                          value={newPatientUpazila}
                          onChange={e => setNewPatientUpazila(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-black text-slate-700 uppercase">গ্রাম / ঠিকানা</label>
                        <input
                          type="text"
                          placeholder="যেমন: বামুনিয়া"
                          value={newPatientVillage}
                          onChange={e => setNewPatientVillage(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none"
                        />
                      </div>
                    </div>

                    <div className="bg-violet-50/70 p-3.5 rounded-2xl border border-violet-200 flex items-center justify-between text-xs">
                      <span className="text-violet-900 font-bold">অটোমেটিক যুক্ত হবে আপনার স্টাফ কোড:</span>
                      <span className="font-mono font-black text-sm text-violet-700 bg-white px-2.5 py-0.5 rounded-lg border border-violet-200">
                        {myStaffCode}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingPatient}
                      className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs font-black py-3 rounded-2xl shadow-md transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isCreatingPatient ? 'অ্যাকাউন্ট তৈরি হচ্ছে...' : '✓ নতুন রোগী অ্যাকাউন্ট কনফার্ম করুন'}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: MY REFERRED USERS */}
        {activeTab === 'my_users' && (
          <div>
            {!permissions.view_my_referred_users ? (
              <div className="bg-white p-10 rounded-[32px] border border-slate-200 text-center space-y-3">
                <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl mx-auto flex items-center justify-center">
                  <Lock size={26} />
                </div>
                <h3 className="text-base font-black text-slate-800">🔒 অ্যাক্সেস অনুমোদিত নয়</h3>
                <p className="text-xs text-slate-500 font-bold max-w-md mx-auto">
                  আপনার স্টাফ একাউন্টে "নিজের কোডের ইউজারদের তালিকা দেখা" সুবিধাটি বন্ধ রয়েছে।
                </p>
              </div>
            ) : (
              <div className="space-y-6 animate-in fade-in">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                      <Users className="text-violet-600" size={20} /> আপনার কোডের অধীনস্থ ইউজারদের তালিকা ({myReferredUsers.length} জন)
                    </h3>
                    <p className="text-xs text-slate-400 font-bold">
                      কোড: <span className="font-mono text-violet-700 font-black">{myStaffCode}</span>
                    </p>
                  </div>
                  <div className={`px-3 py-1.5 rounded-xl border text-[10px] font-black flex items-center gap-1.5 ${
                    permissions.view_user_passwords
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}>
                    <Key size={12} />
                    {permissions.view_user_passwords
                      ? '✓ ইউজারদের পাসওয়ার্ড দেখার অনুমতি সক্রিয়'
                      : '🔒 পাসওয়ার্ড দেখার অনুমতি নেই'}
                  </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-2xs">
                  <div className="relative">
                    <Search size={14} className="absolute left-3.5 top-3 text-slate-400" />
                    <input
                      type="text"
                      placeholder="নাম, ফোন নম্বর বা গ্রাম দিয়ে খুঁজুন..."
                      value={userSearchQuery}
                      onChange={e => setUserSearchQuery(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-bold outline-none focus:border-violet-500 focus:bg-white"
                    />
                  </div>
                </div>

                {filteredMyUsers.length === 0 ? (
                  <div className="bg-white p-10 rounded-[28px] border border-dashed border-slate-200 text-center space-y-2">
                    <p className="text-xs text-slate-400 font-bold">
                      আপনার কোড ব্যবহার করে কোনো রোগী বা গ্রাহক এখনো নিবন্ধিত হয়নি।
                    </p>
                  </div>
                ) : (
                  <div className="bg-white rounded-[28px] border border-slate-100 shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase tracking-wider font-black text-slate-500">
                          <tr>
                            <th className="py-3 px-4">রোগী/গ্রাহকের নাম</th>
                            <th className="py-3 px-4">ফোন নম্বর</th>
                            <th className="py-3 px-4">ঠিকানা</th>
                            <th className="py-3 px-4">ইউনিক পাসওয়ার্ড</th>
                            <th className="py-3 px-4">রেজিস্ট্রেশন তারিখ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium">
                          {filteredMyUsers.map(u => (
                            <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="py-3.5 px-4 font-bold text-slate-900">{u.full_name}</td>
                              <td className="py-3.5 px-4 font-mono font-bold text-indigo-600">{u.phone}</td>
                              <td className="py-3.5 px-4 text-slate-500">
                                {[u.village, u.upazila, u.district].filter(Boolean).join(', ') || 'N/A'}
                              </td>
                              <td className="py-3.5 px-4">
                                {permissions.view_user_passwords ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-black text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded">
                                      {u.created_password || (u as any).password || '123456'}
                                    </span>
                                    <button
                                      onClick={() => copyToClipboard(u.created_password || (u as any).password || '123456', `u_pass_${u.id}`)}
                                      className="text-[10px] text-slate-400 hover:text-slate-600 p-1"
                                    >
                                      {copiedId === `u_pass_${u.id}` ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[10px] text-slate-400 font-bold flex items-center gap-1">
                                    <Lock size={10} /> অনুমতি নেই
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-[10px] text-slate-400">
                                {u.created_at ? new Date(u.created_at).toLocaleDateString('bn-BD') : 'পূর্বের রেকর্ড'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB: FIELD SUBSCRIPTION PACKAGE SELLING (৳50/PACKAGE COMMISSION) */}
        {activeTab === 'subscriptions' && (
          <div className="space-y-6 animate-in fade-in">
            <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-violet-900 text-white p-6 rounded-[32px] shadow-lg flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="bg-amber-400 text-slate-950 font-black text-[10px] uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                  <CreditCard size={12} /> ফিল্ড সাবস্ক্রিপশন ও ৳৫০ ফ্ল্যাট কমিশন
                </span>
                <h2 className="text-xl font-black text-white">
                  💳 রোগীর হেলথ কার্ড সাবস্ক্রিপশন প্যাকেজ করান
                </h2>
                <p className="text-xs text-indigo-100 font-medium mt-1">
                  আপনার স্টাফ কোড ({myStaffCode || 'N/A'}) দিয়ে প্রতিটি অনুমোদিত সাবস্ক্রিপশন প্যাকেজ থেকে আপনি সরাসরি <strong className="text-amber-300">৳৫০ টাকা</strong> কমিশন পাবেন!
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="bg-white/10 border border-white/15 px-4 py-2 rounded-2xl text-center">
                  <p className="text-[10px] text-indigo-200 font-bold">মোট প্যাকেজ</p>
                  <p className="text-lg font-black text-white">{mySubscriptions.length} টি</p>
                </div>
                <div className="bg-emerald-500/20 border border-emerald-400/40 px-4 py-2 rounded-2xl text-center">
                  <p className="text-[10px] text-emerald-200 font-bold">প্যাকেজ কমিশন</p>
                  <p className="text-lg font-black text-amber-300">৳{commissionStats.earnedFromSubs}</p>
                </div>
              </div>
            </div>

            {subSuccess && (
              <div className="bg-emerald-50 border-2 border-emerald-300 p-5 rounded-[28px] space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="text-emerald-600" size={18} /> সাবস্ক্রিপশন আবেদন সফলভাবে জমা হয়েছে!
                  </h4>
                  <button onClick={() => setSubSuccess(null)} className="text-xs font-bold text-slate-400 hover:text-slate-600">
                    ✕
                  </button>
                </div>
                <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <p><strong>কার্ড নং:</strong> <span className="font-mono font-black text-blue-700">{subSuccess.card_number}</span></p>
                  <p><strong>গ্রাহক:</strong> {subSuccess.user_name} ({subSuccess.user_phone})</p>
                  <p><strong>প্ল্যান:</strong> {subSuccess.plan_name} ({subSuccess.duration_years} বছর)</p>
                  <p><strong>আপনার কমিশন:</strong> <span className="text-emerald-700 font-black">৳৫০ (অ্যাডমিন অনুমোদনে ওয়ালেটে যোগ হবে)</span></p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Subscription Application Form */}
              <div className="lg:col-span-6 bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm space-y-4">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <PlusCircle className="text-blue-600" size={18} /> নতুন সাবস্ক্রিপশন প্যাকেজ ফর্ম
                </h3>

                {subError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-xl flex items-center gap-2">
                    <AlertCircle size={15} /> {subError}
                  </div>
                )}

                <form onSubmit={handleSubmitFieldSubscription} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-500 uppercase">১. প্যাকেজ নির্বাচন করুন</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SUBSCRIPTION_PLANS.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSubPlanType(p.id)}
                          className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                            subPlanType === p.id
                              ? 'border-blue-600 bg-blue-50 text-blue-950'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          <p className="text-xs font-black leading-snug">{p.title}</p>
                          <p className="text-[10px] font-bold text-blue-600 mt-1">{p.badge}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-500 uppercase">২. মেয়াদ</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(SUBSCRIPTION_PLANS.find(p => p.id === subPlanType) || SUBSCRIPTION_PLANS[0]).pricing.map(pr => (
                        <button
                          key={pr.durationYears}
                          type="button"
                          onClick={() => setSubDuration(pr.durationYears as 3 | 5)}
                          className={`p-2.5 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                            subDuration === pr.durationYears
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-black'
                              : 'border-slate-200 bg-slate-50 text-slate-600 font-bold'
                          }`}
                        >
                          <div className="text-xs font-black">{pr.durationYears} বছর মেয়াদ</div>
                          <div className="text-sm font-extrabold text-emerald-600">৳{pr.price}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-black text-slate-600 block mb-1">গ্রাহকের নাম *</label>
                      <input
                        type="text"
                        required
                        placeholder="পূর্ণ নাম লিখুন"
                        value={subCustName}
                        onChange={e => setSubCustName(e.target.value)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-600 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-slate-600 block mb-1">মোবাইল নম্বর *</label>
                      <input
                        type="tel"
                        required
                        maxLength={11}
                        placeholder="017xxxxxxxx"
                        value={subCustPhone}
                        onChange={e => setSubCustPhone(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono outline-none focus:border-blue-600 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-black text-slate-600 block mb-1">জেলা</label>
                      <input
                        type="text"
                        value={subCustDistrict}
                        onChange={e => setSubCustDistrict(e.target.value)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-600 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-slate-600 block mb-1">ঠিকানা / গ্রাম</label>
                      <input
                        type="text"
                        placeholder="গ্রাম / পাড়া / উপজেলা"
                        value={subCustAddress}
                        onChange={e => setSubCustAddress(e.target.value)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-600 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 space-y-2.5">
                    <p className="text-[11px] font-black text-amber-900">
                      পেমেন্ট নম্বর: বিকাশ/রকেট (01518395772) | নগদ (01846800973)
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(['bkash', 'nagad', 'rocket'] as const).map(m => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSubPayMethod(m)}
                          className={`py-2 rounded-xl border text-xs font-black cursor-pointer ${
                            subPayMethod === m ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {m === 'bkash' ? '🌸 বিকাশ' : m === 'nagad' ? '🍊 নগদ' : '🚀 রকেট'}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="tel"
                        required
                        maxLength={11}
                        placeholder="প্রেরক নম্বর *"
                        value={subSenderPhone}
                        onChange={e => setSubSenderPhone(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold font-mono outline-none"
                      />
                      <input
                        type="text"
                        required
                        placeholder="পেমেন্ট TrxID *"
                        value={subTrxId}
                        onChange={e => setSubTrxId(e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-black font-mono uppercase outline-none"
                      />
                    </div>
                  </div>

                  <div className="bg-violet-50 border border-violet-200 p-3 rounded-xl flex items-center justify-between text-xs">
                    <span className="font-bold text-violet-900">আপনার স্টাফ আইডি ও কমিশন:</span>
                    <span className="font-black text-emerald-700 font-mono">{myStaffCode || 'STAFF'} (+৳৫০)</span>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingSub}
                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-xs py-3.5 rounded-2xl shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmittingSub ? 'সাবমিট হচ্ছে...' : '✓ সাবস্ক্রিপশন প্যাকেজ সাবমিট করুন (+৳৫০ কমিশন)'}
                  </button>
                </form>
              </div>

              {/* Staff Subscriptions List */}
              <div className="lg:col-span-6 bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900">
                    📋 আমার রেফারকৃত সাবস্ক্রিপশন ({mySubscriptions.length} টি)
                  </h3>
                  <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                    প্রতিটি অনুমোদিত প্যাকেজ = +৳৫০
                  </span>
                </div>

                {mySubscriptions.length === 0 ? (
                  <div className="py-14 text-center text-xs text-slate-400 font-bold border border-dashed border-slate-200 rounded-2xl">
                    আপনার কোড দিয়ে এখনো কোনো সাবস্ক্রিপশন প্যাকেজ করা হয়নি।
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1 no-scrollbar">
                    {mySubscriptions.map(sub => {
                      const isApp = sub.status === 'approved';
                      const isRej = sub.status === 'rejected';
                      return (
                        <div
                          key={sub.id}
                          className={`p-4 rounded-2xl border space-y-2 ${
                            isApp
                              ? 'bg-emerald-50/40 border-emerald-200'
                              : isRej
                              ? 'bg-rose-50/40 border-rose-200'
                              : 'bg-amber-50/40 border-amber-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-black bg-slate-900 text-white px-2.5 py-0.5 rounded-lg">
                              {sub.card_number}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                                isApp
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : isRej
                                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                                  : 'bg-amber-100 text-amber-800 border-amber-300'
                              }`}
                            >
                              {isApp
                                ? '✓ অনুমোদিত • +৳৫০ ওয়ালেটে যুক্ত'
                                : isRej
                                ? '✕ বাতিল'
                                : '⏳ অ্যাডমিন অনুমোদন পেন্ডিং (+৳৫০)'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <div>
                              <p className="font-black text-slate-900">{sub.user_name}</p>
                              <p className="text-[11px] text-slate-500 font-mono">{sub.user_phone}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-black text-blue-700">{sub.plan_name}</p>
                              <p className="text-[11px] text-slate-500">
                                {sub.duration_years} বছর • ফি: ৳{sub.fee} • {new Date(sub.created_at).toLocaleDateString('bn-BD')}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: DAILY LEDGER (ডেইলি হিসাব), COMMISSION GUIDE & BKASH/NAGAD WALLET WITHDRAWAL */}
        {activeTab === 'daily_wallet' && (
          <div className="space-y-6 animate-in fade-in">
            {/* Hero Wallet Overview */}
            <div className="bg-gradient-to-br from-slate-900 via-emerald-950 to-teal-900 text-white p-6 sm:p-7 rounded-[32px] shadow-xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="bg-emerald-400/20 text-emerald-200 border border-emerald-400/30 font-black text-[10px] uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                    <Wallet size={12} /> ফিল্ড কর্মী কমিশন ওয়ালেট ও ডেইলি হিসাব
                  </span>
                  <h2 className="text-2xl font-black text-white">
                    💰 আপনার কমিশন ওয়ালেট: <span className="text-amber-300">৳{liveWalletBalance} টাকা</span>
                  </h2>
                  <p className="text-xs text-emerald-100/80 font-medium mt-1">
                    সাবস্ক্রিপশন (৳৫০/টি) + সকল প্রডাক্ট, টেস্ট ও সার্ভিস (৫%) — যেকোনো সময় বিকাশ বা নগদে টাকা তুলুন!
                  </p>
                </div>
                <div className="bg-white/10 border border-white/15 px-4 py-2.5 rounded-2xl text-xs space-y-0.5">
                  <p className="text-emerald-200 font-bold">স্টাফ প্রোফাইল আইডি / কোড:</p>
                  <p className="font-mono font-black text-base text-white">{myStaffCode || currentProfile.id}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                  <p className="text-[10px] text-emerald-200 font-bold uppercase">উত্তোলনযোগ্য ব্যালেন্স</p>
                  <p className="text-xl font-black text-amber-300 mt-0.5">৳{liveWalletBalance}</p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                  <p className="text-[10px] text-emerald-200 font-bold uppercase">মোট অর্জিত কমিশন</p>
                  <p className="text-xl font-black text-white mt-0.5">৳{commissionStats.totalEarned}</p>
                  <p className="text-[10px] text-emerald-200/80">
                    প্যাকেজ: ৳{commissionStats.earnedFromSubs} | অর্ডার: ৳{commissionStats.earnedFromOrders}
                  </p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                  <p className="text-[10px] text-amber-200 font-bold uppercase">পেন্ডিং কমিশন</p>
                  <p className="text-xl font-black text-amber-200 mt-0.5">৳{commissionStats.totalPending}</p>
                  <p className="text-[10px] text-amber-100/70">ভেরিফিকেশনের পর ওয়ালেটে যুক্ত হবে</p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10">
                  <p className="text-[10px] text-cyan-200 font-bold uppercase">মোট উইথড্র (বিকাশ/নগদ)</p>
                  <p className="text-xl font-black text-cyan-200 mt-0.5">৳{commissionStats.withdrawnPaid}</p>
                  {commissionStats.withdrawnPending > 0 && (
                    <p className="text-[10px] text-amber-300">অপেক্ষমান: ৳{commissionStats.withdrawnPending}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Withdraw Form + Commission Workflow Explanation */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Anytime bKash / Nagad Withdraw Form */}
              <div className="lg:col-span-5 bg-white p-6 rounded-[32px] border-2 border-emerald-200 shadow-sm space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <ArrowUpRight className="text-emerald-600" size={18} /> বিকাশ / নগদে কমিশন উইথড্র করুন
                  </h3>
                  <p className="text-[11px] text-slate-500 font-bold mt-0.5">
                    সর্বনিম্ন ৳{STAFF_MIN_WITHDRAWAL_BDT} হলেই দিন-রাত যেকোনো সময় আপনার পার্সোনাল নম্বরে টাকা তুলতে পারবেন।
                  </p>
                </div>

                {wdFeedback && (
                  <div
                    className={`p-3.5 rounded-2xl text-xs font-bold border flex items-start gap-2 ${
                      wdFeedback.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {wdFeedback.type === 'ok' ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : <AlertCircle size={16} className="shrink-0 mt-0.5" />}
                    <span>{wdFeedback.text}</span>
                  </div>
                )}

                <form onSubmit={handleStaffWithdrawSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-600 uppercase">পেমেন্ট মেথড নির্বাচন করুন</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setWdMethod('bkash')}
                        className={`py-3 rounded-2xl border-2 text-xs font-black transition-all cursor-pointer ${
                          wdMethod === 'bkash'
                            ? 'bg-pink-600 text-white border-pink-600 shadow-sm'
                            : 'bg-pink-50/40 text-pink-700 border-pink-200'
                        }`}
                      >
                        🌸 বিকাশ (bKash)
                      </button>
                      <button
                        type="button"
                        onClick={() => setWdMethod('nagad')}
                        className={`py-3 rounded-2xl border-2 text-xs font-black transition-all cursor-pointer ${
                          wdMethod === 'nagad'
                            ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                            : 'bg-orange-50/40 text-orange-700 border-orange-200'
                        }`}
                      >
                        🍊 নগদ (Nagad)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-black text-slate-600 uppercase block mb-1">
                      আপনার {wdMethod === 'bkash' ? 'বিকাশ' : 'নগদ'} পার্সোনাল নম্বর *
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={11}
                      placeholder="017xxxxxxxx"
                      value={wdAccount}
                      onChange={e => setWdAccount(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-black outline-none focus:border-emerald-600 focus:bg-white"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-black text-slate-600 uppercase">টাকার পরিমাণ (৳) *</label>
                      <span className="text-[10px] font-bold text-emerald-700">বর্তমান ব্যালেন্স: ৳{liveWalletBalance}</span>
                    </div>
                    <input
                      type="number"
                      required
                      min={STAFF_MIN_WITHDRAWAL_BDT}
                      max={Math.max(STAFF_MIN_WITHDRAWAL_BDT, liveWalletBalance)}
                      placeholder={`সর্বনিম্ন ${STAFF_MIN_WITHDRAWAL_BDT} টাকা`}
                      value={wdAmount}
                      onChange={e => setWdAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black outline-none focus:border-emerald-600 focus:bg-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[50, 100, 200, 500].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          disabled={liveWalletBalance < preset}
                          onClick={() => setWdAmount(String(preset))}
                          className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          ৳{preset}
                        </button>
                      ))}
                      {liveWalletBalance >= STAFF_MIN_WITHDRAWAL_BDT && (
                        <button
                          type="button"
                          onClick={() => setWdAmount(String(liveWalletBalance))}
                          className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 cursor-pointer"
                        >
                          সম্পূর্ণ (৳{liveWalletBalance})
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingWd || liveWalletBalance < STAFF_MIN_WITHDRAWAL_BDT}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs py-3.5 rounded-2xl shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmittingWd
                      ? 'উইথড্র রিকোয়েস্ট পাঠানো হচ্ছে...'
                      : `✓ ${wdMethod === 'bkash' ? 'বিকাশে' : 'নগদে'} টাকা উইথড্র কনফার্ম করুন`}
                  </button>
                </form>
              </div>

              {/* How Commission Works Step-by-Step Guide */}
              <div className="lg:col-span-7 bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Info className="text-indigo-600" size={18} /> কিভাবে কমিশন আপনার ওয়ালেটে যুক্ত হবে ও টাকা তুলবেন?
                  </h3>
                  <p className="text-[11px] text-slate-500 font-bold mt-0.5">
                    সম্পূর্ণ স্বয়ংক্রিয় ও স্বচ্ছ কমিশন হিসাব পদ্ধতি:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-1.5">
                    <span className="inline-block text-[10px] font-black bg-blue-600 text-white px-2.5 py-0.5 rounded-full">
                      ধাপ ১ • সাবস্ক্রিপশন (৳৫০ ফিক্সড)
                    </span>
                    <p className="font-black text-slate-900">প্রতিটি হেলথ কার্ডে ৳৫০ টাকা</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                      ফিল্ড থেকে আপনার স্টাফ কোড (<strong>{myStaffCode || 'ID'}</strong>) দিয়ে কোনো গ্রাহক ৩ বা ৫ বছরের সাবস্ক্রিপশন প্যাকেজ নিলে অ্যাডমিন অনুমোদনের সাথে সাথেই <strong>৳৫০ টাকা</strong> আপনার ওয়ালেটে যুক্ত হবে।
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                    <span className="inline-block text-[10px] font-black bg-indigo-600 text-white px-2.5 py-0.5 rounded-full">
                      ধাপ ২ • পণ্য ও টেস্ট (৫% কমিশন)
                    </span>
                    <p className="font-black text-slate-900">সকল প্রডাক্ট, টেস্ট ও সার্ভিসে ৫%</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                      আপনার আইডি বা রেফারেল কোড দিয়ে যেকোনো ঔষধ, মেডিকেল এক্সেসরিজ, ল্যাব টেস্ট বা হোম সার্ভিস অর্ডার ভেরিফাই/কনফার্ম হওয়ার সাথে সাথেই অর্ডার মূল্যের <strong>৫% টাকা</strong> ওয়ালেটে যুক্ত হবে।
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-violet-50/70 border border-violet-200 space-y-1.5">
                    <span className="inline-block text-[10px] font-black bg-violet-600 text-white px-2.5 py-0.5 rounded-full">
                      ধাপ ৩ • ডেইলি কাজের হিসাব
                    </span>
                    <p className="font-black text-slate-900">প্রতিদিনের হিসাব আলাদাভাবে সেভ থাকে</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                      কতজন রোগী রেফার করলেন, কতজন টেস্ট করাল, কতজন নতুন রেজিস্ট্রেশন করল ও কতগুলো প্যাকেজ হলো — সবকিছুর <strong>ডেইলি হিসাব</strong> নিচে তারিখ অনুযায়ী জমা থাকবে।
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                    <span className="inline-block text-[10px] font-black bg-emerald-600 text-white px-2.5 py-0.5 rounded-full">
                      ধাপ ৪ • যেকোনো সময় উইথড্র
                    </span>
                    <p className="font-black text-slate-900">বিকাশ ও নগদ নম্বরে উত্তোলন</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                      ওয়ালেটে কমপক্ষে <strong>৳{STAFF_MIN_WITHDRAWAL_BDT} টাকা</strong> জমলেই পাশের ফর্মে আপনার বিকাশ বা নগদ নম্বর দিয়ে যেকোনো সময় উইথড্র রিকোয়েস্ট পাঠাতে পারবেন।
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* TODAY'S SUMMARY + DATE-WISE DAILY ACTIVITY LEDGER (ডেইলি হিসাব) */}
            <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <TrendingUp className="text-teal-600" size={20} /> আমার ফিল্ড কাজের ডেইলি হিসাব (তারিখ অনুযায়ী)
                  </h3>
                  <p className="text-xs text-slate-500 font-bold mt-0.5">
                    আজ ({formatBnDateHeader(todayKey)}): রেজিস্ট্রেশন {todayLedgerRow.registrationsCount} জন • রোগী রেফার {todayLedgerRow.appointmentsCount} জন • টেস্ট {todayLedgerRow.labTestsCount} টি • সাবস্ক্রিপশন {todayLedgerRow.subscriptionsCount} টি • পণ্য/সার্ভিস {todayLedgerRow.productsCount} টি
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDailyDateFilter(todayKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      dailyDateFilter === todayKey
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    আজকের হিসাব
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyDateFilter('')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      dailyDateFilter === ''
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    সকল দিন
                  </button>
                  <input
                    type="date"
                    value={dailyDateFilter}
                    onChange={e => setDailyDateFilter(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-100">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase tracking-wider font-black text-slate-500">
                    <tr>
                      <th className="py-3 px-4">তারিখ</th>
                      <th className="py-3 px-3 text-center">নতুন রেজিস্ট্রেশন</th>
                      <th className="py-3 px-3 text-center">রোগী রেফার/সিরিয়াল</th>
                      <th className="py-3 px-3 text-center">ল্যাব টেস্ট (৫%)</th>
                      <th className="py-3 px-3 text-center">সাবস্ক্রিপশন (৳৫০×)</th>
                      <th className="py-3 px-3 text-center">পণ্য ও সার্ভিস (৫%)</th>
                      <th className="py-3 px-4 text-right">ঐ দিনের মোট কমিশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-bold">
                    {filteredDailyLedgerRows.map(row => {
                      const isToday = row.dateKey === todayKey;
                      return (
                        <tr key={row.dateKey} className={isToday ? 'bg-emerald-50/40' : 'hover:bg-slate-50/60'}>
                          <td className="py-3.5 px-4 text-slate-900 whitespace-nowrap">
                            <span className="font-mono text-[11px] font-black">{row.dateKey}</span>
                            {isToday && (
                              <span className="ml-2 text-[9px] bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                                আজ
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center text-blue-700">{row.registrationsCount} জন</td>
                          <td className="py-3.5 px-3 text-center text-teal-700">{row.appointmentsCount} জন</td>
                          <td className="py-3.5 px-3 text-center text-indigo-700">
                            {row.labTestsCount} টি{' '}
                            {row.labTestsCommission > 0 && (
                              <span className="text-[10px] text-emerald-700 font-mono">(+৳{row.labTestsCommission})</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center text-amber-700">
                            {row.subscriptionsCount} টি{' '}
                            {row.subscriptionsCommission > 0 && (
                              <span className="text-[10px] text-emerald-700 font-mono">(+৳{row.subscriptionsCommission})</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center text-sky-700">
                            {row.productsCount} টি{' '}
                            {row.productsCommission > 0 && (
                              <span className="text-[10px] text-emerald-700 font-mono">(+৳{row.productsCommission})</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-black text-emerald-700 font-mono">
                            +৳{row.totalCommission}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Staff Withdrawal History */}
            <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm space-y-4">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Clock className="text-pink-600" size={18} /> আমার বিকাশ / নগদ উইথড্র হিস্ট্রি ({myWithdrawals.length} টি)
              </h3>
              {myWithdrawals.length === 0 ? (
                <p className="text-xs text-slate-400 font-bold text-center py-8 border border-dashed border-slate-200 rounded-2xl">
                  এখনো কোনো উইথড্র রিকোয়েস্ট পাঠানো হয়নি।
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myWithdrawals.map(wd => (
                    <div
                      key={wd.id}
                      className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase ${
                            wd.method === 'bkash' ? 'bg-pink-100 text-pink-700' : 'bg-orange-100 text-orange-700'
                          }`}
                        >
                          {wd.method === 'bkash' ? '🌸 bKash' : '🍊 Nagad'}
                        </span>
                        <div>
                          <p className="font-mono font-black text-slate-900">{wd.account_number}</p>
                          <p className="text-[10px] text-slate-400 font-bold">
                            {wd.created_at ? new Date(wd.created_at).toLocaleString('bn-BD') : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-black text-emerald-700">৳{wd.amount}</span>
                        <span
                          className={`text-[10px] font-black px-2.5 py-1 rounded-full ${
                            wd.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-700'
                              : wd.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {wd.status === 'completed'
                            ? '✓ পেমেন্ট সম্পন্ন'
                            : wd.status === 'rejected'
                            ? '✕ বাতিল (রিফান্ড)'
                            : '⏳ অপেক্ষমান'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: FREE DOCTOR CONSULTATION */}
        {activeTab === 'free_doctor' && canFreeDoctor && (
          <div className="space-y-6 animate-in fade-in">
            <div className="bg-gradient-to-r from-amber-500 to-orange-600 text-white p-6 rounded-[32px] shadow-lg">
              <span className="bg-white/20 text-white font-black text-[10px] uppercase px-3 py-1 rounded-full flex items-center gap-1.5 w-fit mb-2">
                <Gift size={12} /> ফ্রি চিকিৎসা সহায়তা
              </span>
              <h2 className="text-xl font-black text-white">🎁 ফ্রি ডাক্তার কনসালটেশন সার্ভিস</h2>
              <p className="text-xs text-amber-100 font-medium mt-1">
                রোগীদের জন্য ফ্রি ডাক্তার টোকেন ও কনসালটেশন সহায়তা সরাসরি এখান থেকেই পরিচালনা করুন।
              </p>
            </div>
            <FreeDoctorClaimSection profile={currentProfile} isAdmin={false} />
          </div>
        )}

        {/* TAB 8: BLOOD DONORS DIRECTORY */}
        {activeTab === 'blood_donors' && canBloodDonors && (
          <div className="space-y-5 animate-in fade-in">
            <div className="bg-gradient-to-r from-rose-700 via-red-700 to-rose-800 text-white p-6 rounded-[32px] shadow-lg">
              <span className="bg-white/20 text-white font-black text-[10px] uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                <Droplet size={12} /> রক্তদাতা ডিরেক্টরি ও জরুরি ব্লাড সাপোর্ট
              </span>
              <h2 className="text-xl font-black text-white">🩸 রক্তদাতা খুঁজুন ও ডোনার নিবন্ধন করুন</h2>
              <p className="text-xs text-rose-100 font-medium mt-1">
                জরুরি রোগীর জন্য গ্রুপ অনুযায়ী রক্তদাতা খুঁজুন এবং ফিল্ড থেকে নতুন রক্তদাতা যোগ করুন।
              </p>
            </div>
            <BloodDonationSection profile={currentProfile} isAdmin={false} />
          </div>
        )}

        {/* TAB 9: AMBULANCE & EMERGENCY SOS */}
        {activeTab === 'emergency' && canEmergency && (
          <div className="space-y-5 animate-in fade-in">
            <div className="bg-gradient-to-r from-red-800 via-rose-800 to-slate-900 text-white p-6 rounded-[32px] shadow-lg">
              <span className="bg-white/20 text-white font-black text-[10px] uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                <Ambulance size={12} /> জরুরি অ্যাম্বুলেন্স ও অক্সিজেন সহায়তা
              </span>
              <h2 className="text-xl font-black text-white">🚑 জরুরি অ্যাম্বুলেন্স ভাড়া হিসাব ও বুকিং</h2>
              <p className="text-xs text-rose-100 font-medium mt-1">
                ফিল্ড পর্যায়ের সংকটাপন্ন রোগীদের জন্য দূরত্ব অনুযায়ী অ্যাম্বুলেন্স ভাড়া নির্ধারণ ও জরুরি সহায়তা দিন।
              </p>
            </div>
            <AmbulanceCalculator hotline="01352669100" />
          </div>
        )}

        {/* TAB 10: CHARITY / DONATIONS & MATERNITY FUND */}
        {activeTab === 'donations' && canDonations && (
          <div className="space-y-5 animate-in fade-in">
            <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white p-6 rounded-[32px] shadow-lg">
              <span className="bg-white/20 text-white font-black text-[10px] uppercase px-3 py-1 rounded-full inline-flex items-center gap-1.5 mb-2">
                <HeartHandshake size={12} /> মানবসেবা, যাকাত ও সিজার অনুদান ফান্ড
              </span>
              <h2 className="text-xl font-black text-white">🤲 মানবসেবা ফান্ড ও দুস্থ রোগী সহায়তা</h2>
              <p className="text-xs text-emerald-100 font-medium mt-1">
                অসচ্ছল গর্ভবতী মা ও দুস্থ রোগীদের অনুদান আবেদন ও মানবসেবা কার্যক্রমে সহায়তা করুন।
              </p>
            </div>
            <DonationPortalSection profile={currentProfile} isAdmin={false} />
          </div>
        )}
      </main>
    </div>
  );
};
