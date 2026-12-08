
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth as getTempAuth, signOut as signTempOut } from 'firebase/auth';
import { UserRole, Doctor, Clinic, Medicine, Order, Profile, Prescription, LabTest, Quiz, QuizSubmission, Withdrawal, PharmacyStore, Subscription } from './types';
import { DOCTORS, CLINICS, MEDICINES, EMERGENCY_SERVICES, DISTRICTS, LAB_TESTS, SPECIALTIES } from './constants';
import { slugify, toVirtualEmail, normalizePhoneNumber, normalizeDigits, getLoginCandidateEmails } from './utils';
import { ALL_DISTRICTS_DATA } from './src/data/addressData';
import { gemini } from './services/geminiService';
import { auth, db, storage, ensureFirebaseAuthSession, runWithServiceOperatorFirestore } from './services/firebase';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut,
  updateProfile,
  updatePassword,
  signInWithPopup,
  signInAnonymously,
  GoogleAuthProvider
} from 'firebase/auth';
import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy,
  serverTimestamp,
  writeBatch,
  increment
} from 'firebase/firestore';
import { Routes, Route, Link, useParams, useNavigate, useLocation } from 'react-router-dom';
import SEO from './SEO';
import { DoctorProfilePage, ClinicLandingPage, SpecialistLandingPage, DistrictLandingPage } from './LandingPages';
import { BookingModal } from './src/components/BookingModal';
import { SecurityGuard, sanitizeInput } from './src/components/SecurityGuard';
import { AdminLabBillBuilder } from './src/components/AdminLabBillBuilder';
import { AuthModal } from './src/components/AuthModal';
import { BuyMedicineSection } from './src/components/BuyMedicineSection';
import { ServiceWhatsAppOrderModal, ServiceType } from './src/components/ServiceWhatsAppOrderModal';
import { MedicalRecordsSection } from './src/components/MedicalRecordsSection';
import { AdminDataModal } from './src/components/AdminDataModal';
import { DoctorPhotoModal, compressDoctorImage, dataURLToBlob } from './src/components/DoctorPhotoModal';
import { LevelUpRewardSection } from './src/components/LevelUpRewardSection';
import { AmbulanceCalculator } from './src/components/AmbulanceCalculator';
const doctorSponsorBanner = '/src/assets/images/doctor_sponsor_banner_1785435948836.jpg';
import { HomeNursingCare } from './src/components/HomeNursingCare';
import { OxygenSupportCard } from './src/components/OxygenSupportCard';
import { FreeDoctorClaimSection } from './src/components/FreeDoctorClaimSection';
import { MaternityDonationSection } from './src/components/MaternityDonationSection';
import { DonationPortalSection } from './src/components/DonationPortalSection';
import { SubscriptionSection } from './src/components/SubscriptionSection';
import { DoctorPortal } from './src/components/DoctorPortal';
import { SponsorBannerSlider } from './src/components/SponsorBannerSlider';
import { LiveDoctorModal } from './src/components/LiveDoctorModal';
import { WebsiteSearchChatbotModal } from './src/components/WebsiteSearchChatbotModal';
import { GovtHealthPortal } from './src/components/GovtHealthPortal';
import { BloodDonationSection } from './src/components/BloodDonationSection';
import { CouponManager } from './src/components/CouponManager';
import { fetchCoupons, validateCoupon } from './src/services/couponService';
import { Coupon } from './types';
import { AdminEmployeeManager } from './src/components/AdminEmployeeManager';
import { EmployeePortal } from './src/components/EmployeePortal';
import { AdminBackupExportSection } from './src/components/AdminBackupExportSection';
import { buildOrderWhatsAppMessage, buildWhatsAppHref, getOrderBreakdown } from './src/utils/orderWhatsApp';
import { buildLabOrderItemsWithTubes, calculateRequiredLabTubes } from './src/utils/labSpecimenTubes';
import { creditOrderCommissionToStaff, reverseOrderCommissionForStaff, resolveEmployeeProfile, STAFF_ORDER_COMMISSION_PERCENT } from './src/services/staffCommissionService';
import { Share2, Bot, Video, Microscope, Ambulance, Star, ShieldCheck, Zap, MessageSquare, ArrowRight, X, Download, Smartphone, Stethoscope, Percent, MapPin, Calendar, Clock, Phone, BadgeCheck, Search, ChevronRight, FileText, Youtube, User, HelpCircle, Wallet, LogOut, Gift, Building, HeartHandshake, Baby, Heart, CreditCard, Plus, CheckCircle2, AlertCircle, RefreshCw, Tag, Camera, Database, Copy, Check, Pill, Package, Edit3 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const WHATSAPP_NUMBER = '8801352669100';

// --- UI Components ---

const Card: React.FC<{ children: React.ReactNode, className?: string, onClick?: () => void }> = ({ children, className = "", onClick }) => (
  <div onClick={onClick} className={`bg-white rounded-[24px] border border-slate-100 shadow-sm p-4 transition-all active:scale-[0.98] ${className}`}>
    {children}
  </div>
);

const Badge: React.FC<{ status: string }> = ({ status }) => {
  const colors: Record<string, string> = {
    pending: "bg-amber-100 text-amber-600",
    active: "bg-emerald-100 text-emerald-600",
    verified: "bg-blue-100 text-blue-600",
    processing: "bg-indigo-100 text-indigo-600",
    completed: "bg-emerald-100 text-emerald-600",
    cancelled: "bg-rose-100 text-rose-600",
    suspended: "bg-red-100 text-red-600"
  };
  return (
    <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-lg ${colors[status] || colors.pending}`}>
      {status}
    </span>
  );
};

export const downloadDoctorsCSV = (doctorsList: Doctor[], clinicsList: Clinic[] = []) => {
  if (!doctorsList || doctorsList.length === 0) {
    alert("ডাউনলোড করার মতো কোনো ডাক্তারের তথ্য পাওয়া যায়নি।");
    return;
  }

  const headers = [
    "ID (আইডি)",
    "Doctor Name (ডাক্তারের নাম)",
    "Degree (ডিগ্রী)",
    "Specialty (স্পেশালিটি)",
    "Districts (অঞ্চল/জেলা)",
    "Clinics & Hospitals (চেম্বার/হাসপাতাল)",
    "Schedule (সময়সূচী)",
    "Consultation Fee (ফি - ৳)",
    "Rating (রেটিং)",
    "Video Consultant (ভিডিও পরামর্শ)",
    "Available Today (আজ আছেন)"
  ];

  const csvRows = doctorsList.map(d => {
    const clinicNames = (d.clinics || []).map(cid => {
      const found = clinicsList.find(c => c.id === cid);
      return found ? `${found.name} (${found.address || ''})` : cid;
    }).join(' | ');

    const districtsStr = Array.isArray(d.districts) ? d.districts.join(', ') : (d.districts || '');

    return [
      `"${(d.id || '').replace(/"/g, '""')}"`,
      `"${(d.name || '').replace(/"/g, '""')}"`,
      `"${(d.degree || '').replace(/"/g, '""')}"`,
      `"${(d.specialty || '').replace(/"/g, '""')}"`,
      `"${districtsStr.replace(/"/g, '""')}"`,
      `"${clinicNames.replace(/"/g, '""')}"`,
      `"${(d.schedule || '').replace(/"/g, '""')}"`,
      `"${d.consultationFee || 0}"`,
      `"${d.rating || 5.0}"`,
      `"${d.isVideoConsultant ? 'Yes' : 'No'}"`,
      `"${d.availableToday ? 'Yes' : 'No'}"`
    ];
  });

  const csvContent = "\uFEFF" + [headers.join(','), ...csvRows.map(row => row.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", `doctors_list_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const Button: React.FC<{ 
  children: React.ReactNode, 
  onClick?: () => void, 
  variant?: 'primary' | 'secondary' | 'danger' | 'success', 
  className?: string,
  disabled?: boolean,
  loading?: boolean,
  type?: "button" | "submit"
}> = ({ children, onClick, variant = 'primary', className = "", disabled = false, loading = false, type = "button" }) => {
  const styles = {
    primary: "bg-blue-600 text-white shadow-blue-100 shadow-lg",
    secondary: "bg-slate-100 text-slate-600",
    danger: "bg-red-500 text-white shadow-red-100 shadow-lg",
    success: "bg-green-600 text-white shadow-green-100 shadow-lg"
  };
  return (
    <button 
      type={type}
      onClick={disabled ? undefined : onClick}
      disabled={disabled || loading}
      className={`px-6 py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2 ${styles[variant]} ${className}`}
    >
      {loading ? (
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
      ) : children}
    </button>
  );
};

// --- Offline Banner ---
const OfflineBanner: React.FC = () => {
  return (
    <motion.div 
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      className="bg-rose-600 text-white text-center py-2 relative z-[60]"
    >
      <p className="text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2">
        <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
        আপনি বর্তমানে অফলাইনে আছেন। কিছু সার্ভিস সীমিত হতে পারে।
      </p>
    </motion.div>
  );
};

// --- Update Notification for PWA ---
const UpdatePrompt: React.FC = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const handleUpdate = () => setShow(true);
    window.addEventListener('swUpdateAvailable', handleUpdate);
    return () => window.removeEventListener('swUpdateAvailable', handleUpdate);
  }, []);

  if (!show) return null;

  return (
    <motion.div 
      initial={{ y: 100, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="fixed bottom-24 left-6 right-6 z-[400] bg-slate-900 text-white p-5 rounded-[32px] shadow-2xl flex items-center justify-between gap-4 border border-white/10"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-blue-600 rounded-2xl flex items-center justify-center animate-pulse">
          <Zap size={20} fill="white" />
        </div>
        <div>
          <h4 className="text-[11px] font-black uppercase tracking-widest">নতুন আপডেট উপলব্ধ!</h4>
          <p className="text-[9px] text-slate-400 font-medium">সেরা পারফরম্যান্সের জন্য অ্যাপটি রিফ্রেশ করুন।</p>
        </div>
      </div>
      <button 
        onClick={() => window.location.reload()}
        className="bg-white text-slate-900 px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all shadow-lg"
      >
        রিফ্রেশ করুন
      </button>
    </motion.div>
  );
};

// --- Reusable Quiz Card Item ---
interface QuizCardItemProps {
  quiz: Quiz;
  submission?: QuizSubmission;
  userPhone?: string;
  onSubmitQuiz: (quizId: string, uploadDate: string, answer: string, userPhone: string, prizeAmount: number) => Promise<void>;
}

const QuizCardItem: React.FC<QuizCardItemProps> = ({ quiz, submission, userPhone = '', onSubmitQuiz }) => {
  const [ans, setAns] = useState('');
  const [upDate, setUpDate] = useState('');
  const [phone, setPhone] = useState(userPhone);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (userPhone && !phone) {
      setPhone(userPhone);
    }
  }, [userPhone]);

  return (
    <div className="p-5 bg-slate-50 border border-slate-100 rounded-2xl space-y-4 text-left">
      <div className="flex justify-between items-start gap-3">
        <div className="text-left">
          <span className="bg-purple-100 text-purple-700 text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider mb-2 inline-block">
            ৳{quiz.prize_amount} টাকা পুরস্কার
          </span>
          <h4 className="text-xs font-black text-slate-800 leading-snug">{quiz.question}</h4>
          <p className="text-[10px] text-slate-400 font-semibold mt-1">ভিডিও টাইটেল: <span className="text-slate-600 font-bold">{quiz.video_title}</span></p>
          {quiz.answer_hint && (
            <div className="bg-purple-50 p-2.5 rounded-xl border border-purple-100/80 text-[11px] font-bold text-purple-900 mt-2 text-left">
              <span className="text-purple-700 font-extrabold mr-1">💡 সমাধান / উত্তর:</span>
              <span>{quiz.answer_hint}</span>
            </div>
          )}
        </div>
      </div>

      {submission ? (
        <div className="bg-white p-3.5 rounded-xl border border-slate-100 text-xs space-y-2 text-left shadow-sm">
          <p className="text-[10px] font-bold text-slate-400 uppercase">আপনার সাবমিটকৃত উত্তর</p>
          <div className="flex justify-between items-center">
            <span className="font-extrabold text-slate-700">উত্তর: <span className="text-blue-600">{submission.answer}</span></span>
            <span className={`text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase ${
              submission.status === 'correct' ? 'bg-emerald-100 text-emerald-700' :
              submission.status === 'incorrect' ? 'bg-rose-100 text-rose-700' :
              'bg-amber-100 text-amber-700 animate-pulse'
            }`}>
              {submission.status === 'correct' ? 'সঠিক (পেইড)' :
               submission.status === 'incorrect' ? 'ভুল উত্তর' : 'যাচাই করা হচ্ছে'}
            </span>
          </div>
          <p className="text-[10px] text-slate-500 font-bold">প্রদত্ত ফোন: <span className="text-purple-700 font-black">{submission.user_phone || userPhone || 'N/A'}</span></p>
          {submission.status === 'correct' && (
            <p className="text-[10px] text-emerald-600 font-black">✓ অভিনন্দন! ৳{quiz.prize_amount} টাকা আপনার একাউন্টে যোগ হয়েছে।</p>
          )}
        </div>
      ) : (
        <form 
          onSubmit={async (e) => {
            e.preventDefault();
            if (!isSubscribed) {
              alert("⚠️ ১ম শর্ত পূরণ হয়নি: কুইজে অংশ নিতে বা উত্তর সাবমিট করতে আমাদের ইউটিউব চ্যানেলটি সাবস্ক্রাইব করুন এবং বক্সে টিক চিহ্ন দিন!");
              return;
            }
            if (!phone || phone.trim().length < 11) {
              alert("⚠️ ২য় শর্ত পূরণ হয়নি: ক্যাশ পুরস্কার গ্রহণের জন্য সঠিক ১১ ডিজিটের বিকাশ/নগদ মোবাইল নম্বর দিন!");
              return;
            }
            if (!upDate) {
              alert("ভিডিও আপলোড ডেট সিলেক্ট করুন!");
              return;
            }
            if (!ans.trim()) {
              alert("আপনার উত্তরটি লিখুন!");
              return;
            }

            setLoading(true);
            try {
              await onSubmitQuiz(quiz.id, upDate, ans.trim(), phone.trim(), quiz.prize_amount || 50);
              setAns('');
              setUpDate('');
            } catch (err) {
              console.error(err);
            } finally {
              setLoading(false);
            }
          }}
          className="space-y-4"
        >
          {/* Mandatory Prerequisites Box */}
          <div className="bg-purple-50/80 p-3.5 rounded-2xl border border-purple-200/80 space-y-3">
            <div className="flex items-center gap-1.5">
              <span className="bg-purple-600 text-white text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                ★ অংশ নেওয়ার ২টি শর্ত (Mandatory Rules)
              </span>
            </div>

            {/* Rule 1: YouTube Subscription */}
            <div className="space-y-2 bg-white p-3 rounded-xl border border-purple-100">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-slate-800">
                  ১. ইউটিউব চ্যানেল সাবস্ক্রাইব শর্ত *
                </span>
                {isSubscribed ? (
                  <span className="text-emerald-600 font-extrabold text-[9px] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    ✓ সাবস্ক্রাইবড
                  </span>
                ) : (
                  <span className="text-rose-600 font-bold text-[9px] bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                    সাবস্ক্রাইব করা আবশ্যক
                  </span>
                )}
              </div>

              <a
                href="https://youtube.com/@nilphamaridoctor?si=KD9GJSvBute_y2Su"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full bg-red-600 hover:bg-red-700 text-white text-xs font-black py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <span>📺</span>
                <span>আমাদের ইউটিউব চ্যানেল খুলুন ও সাবস্ক্রাইব করুন</span>
              </a>

              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isSubscribed}
                  onChange={(e) => setIsSubscribed(e.target.checked)}
                  className="w-4 h-4 accent-purple-600 rounded cursor-pointer"
                />
                <span className="text-[11px] font-bold text-slate-800">
                  আমি ইউটিউব চ্যানেলটি সাবস্ক্রাইব করেছি
                </span>
              </label>
            </div>

            {/* Rule 2: Phone Number Input */}
            <div className="space-y-1 bg-white p-3 rounded-xl border border-purple-100 text-left">
              <label className="text-[10px] font-black text-slate-800 block">
                ২. পুরস্কার পাওয়ার বিকাশ/নগদ মোবাইল নম্বর *
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="যেমন: 01700000000"
                className="w-full bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs font-bold outline-none focus:border-purple-600 focus:bg-white text-slate-800"
              />
              <p className="text-[9px] text-slate-400 font-semibold mt-0.5">
                কুইজ বিজয়ী হলে এই নম্বরে পুরস্কারের ক্যাশ টাকা পাঠানো হবে।
              </p>
            </div>
          </div>

          <div className="space-y-1 text-left">
            <label className="text-[9px] font-black uppercase text-slate-400">৩. ভিডিও আপলোড ডেট (YouTube Upload Date) *</label>
            <input 
              type="date" 
              value={upDate}
              onChange={(e) => setUpDate(e.target.value)}
              className="w-full bg-white p-3 rounded-xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
            />
          </div>

          <div className="space-y-1 text-left">
            <label className="text-[9px] font-black uppercase text-slate-400">৪. আপনার উত্তরটি লিখুন *</label>
            <input 
              type="text" 
              placeholder="সঠিক উত্তরটি এখানে লিখুন..."
              value={ans}
              onChange={(e) => setAns(e.target.value)}
              className="w-full bg-white p-3 rounded-xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !isSubscribed || !phone || phone.trim().length < 11}
            className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all text-center cursor-pointer shadow-md"
          >
            {loading ? 'জমা দেওয়া হচ্ছে...' : '✓ ২ টি শর্ত সাপেক্ষে উত্তর জমা দিন'}
          </button>
        </form>
      )}
    </div>
  );
};

// --- Floating Download Prompt for Web Version ---
const DownloadFAB: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);

  useEffect(() => {
    // Check if user has already interacted with the prompt
    const promptSeen = localStorage.getItem('jb_healthcare_apk_prompt_seen');
    if (promptSeen) return;

    // Show tooltip after 3 seconds of page load for the first time
    const timer = setTimeout(() => {
      setShowTooltip(true);
      // Persist seen state so it doesn't auto-prompt again even if they don't click anything
      localStorage.setItem('jb_healthcare_apk_prompt_seen', 'true');
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  const handleDismiss = () => {
    setIsOpen(false);
    setShowTooltip(false);
    // Persist seen state so it doesn't auto-prompt again
    localStorage.setItem('jb_healthcare_apk_prompt_seen', 'true');
  };

  const handleDownload = () => {
    setIsOpen(false);
    setShowTooltip(false);
    localStorage.setItem('jb_healthcare_apk_prompt_seen', 'true');
  };

  return (
    <div className="fixed bottom-24 right-6 z-[300]">
      <AnimatePresence>
        {(isOpen || showTooltip) && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.9, x: 20 }}
            animate={{ opacity: 1, y: 0, scale: 1, x: 0 }}
            exit={{ opacity: 0, y: 20, scale: 0.9, x: 20 }}
            className="absolute bottom-20 right-0 w-72 bg-white rounded-[32px] shadow-2xl border border-slate-100 p-6 mb-2"
          >
            <div className="flex justify-between items-start mb-4">
              <div className="bg-blue-50 p-3 rounded-2xl">
                <Smartphone className="text-blue-600" size={24} />
              </div>
              <button 
                onClick={handleDismiss}
                className="p-1 hover:bg-slate-50 rounded-full text-slate-400"
              >
                <X size={18} />
              </button>
            </div>
            
            <h3 className="text-sm font-black text-slate-800 leading-tight mb-2 uppercase tracking-tight">
              Nilpha অ্যাপ
            </h3>
            
            <p className="text-[10px] text-slate-500 font-medium leading-relaxed mb-5">
              সব ফিচারের সেরা অভিজ্ঞতার জন্য আমাদের অফিসিয়াল অ্যাপটি আপনার ফোনে ইনস্টল করুন। 
            </p>
            
            <div className="space-y-3">
              <a 
                href="/downloads/nilpha.apk" 
                download="nilpha.apk"
                onClick={handleDownload}
                className="w-full bg-blue-600 text-white py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-3 shadow-lg shadow-blue-500/20 active:scale-95 transition-all"
              >
                <Download size={16} /> সরাসরি APK ডাউনলোড করুন
              </a>
              <p className="text-[8px] text-center text-rose-500 font-bold leading-tight">
                *মোবাইলে ডাউনলোড না হলে নতুন ট্যাবে (Open in New Tab) ওপেন করুন।
              </p>
              <div className="flex items-center justify-center gap-2 text-[8px] font-black text-slate-400 uppercase tracking-widest pt-1 border-t border-slate-50">
                <ShieldCheck size={10} /> Secure • Android Version v2.0
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        onClick={() => { setIsOpen(!isOpen); setShowTooltip(false); }}
        className="w-16 h-16 bg-gradient-to-br from-blue-500 to-blue-700 text-white rounded-full flex items-center justify-center shadow-2xl shadow-blue-500/40 relative active:scale-90 transition-all border-4 border-white"
      >
        <Smartphone size={28} />
        <motion.div
          animate={{ scale: [1, 1.3, 1], opacity: [0.3, 1, 0.3] }}
          transition={{ repeat: Infinity, duration: 2.5 }}
          className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full border-2 border-white flex items-center justify-center shadow-lg"
        >
          <span className="w-2 h-2 bg-white rounded-full shadow-inner" />
        </motion.div>
      </motion.button>
    </div>
  );
};

// --- Patient Detail View Subcomponent ---
const PatientDetailView: React.FC<{
  profiles: Profile[];
  selectedPatientId: string | null;
  appointments: any[];
  onUpdateAppointmentStatus?: (appId: string, status: 'pending' | 'visited' | 'absent') => Promise<void>;
  onUpdatePatientPassword?: (patientId: string, newPassword: string) => Promise<void>;
}> = ({ profiles, selectedPatientId, appointments, onUpdateAppointmentStatus, onUpdatePatientPassword }) => {
  const [copiedPass, setCopiedPass] = useState(false);
  const [isChangingPass, setIsChangingPass] = useState(false);
  const [newPassInput, setNewPassInput] = useState('');
  const [isUpdatingPass, setIsUpdatingPass] = useState(false);

  const pat = profiles.find(p => p.id === selectedPatientId);
  if (!pat) {
    return (
      <div className="py-24 text-center text-slate-400 space-y-3">
        <div className="inline-flex items-center justify-center w-12 h-12 bg-slate-50 rounded-2xl text-slate-300">
          <User size={24} />
        </div>
        <p className="text-xs font-black uppercase tracking-wider">কোনো রোগীকে নির্বাচন করা হয়নি</p>
        <p className="text-[10px] max-w-xs mx-auto">বামপাশের তালিকা থেকে যেকোনো রোগীর উপর ক্লিক করে তার সম্পূর্ণ প্রোফাইল তথ্য, পাসওয়ার্ড এবং পূর্বের ডক্টর অ্যাপয়েন্টমেন্টের ইতিহাস দেখুন।</p>
      </div>
    );
  }

  const currentPass = pat.created_password || pat.password || '123456';
  const patApps = appointments.filter(a => a.patient_id === pat.id || a.patient_phone === pat.phone);
  const recommender = pat.referred_by_code 
    ? profiles.find(p => p.role === UserRole.RURAL_DOCTOR && p.referral_code?.trim().toUpperCase() === pat.referred_by_code?.trim().toUpperCase())
    : null;

  const handleCopy = () => {
    navigator.clipboard.writeText(currentPass);
    setCopiedPass(true);
    setTimeout(() => setCopiedPass(false), 2000);
  };

  const handleSavePassword = async () => {
    if (!newPassInput.trim()) {
      alert('পাসওয়ার্ড লিখুন!');
      return;
    }
    if (newPassInput.trim().length < 4) {
      alert('পাসওয়ার্ড অন্তত ৪ অক্ষরের হতে হবে!');
      return;
    }
    setIsUpdatingPass(true);
    try {
      if (onUpdatePatientPassword) {
        await onUpdatePatientPassword(pat.id, newPassInput.trim());
      }
      setIsChangingPass(false);
      setNewPassInput('');
    } catch (e: any) {
      alert('পাসওয়ার্ড আপডেটে ত্রুটি: ' + (e?.message || e));
    } finally {
      setIsUpdatingPass(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Patient profile details card */}
      <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-6 rounded-[28px] relative overflow-hidden shadow-lg text-left">
        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl -mr-10 -mt-10" />
        
        <div className="relative z-10 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[8px] font-black bg-indigo-500 text-indigo-100 px-2 py-0.5 rounded-full uppercase tracking-wider">Patient ID Profile</span>
              <h3 className="font-extrabold text-base mt-1.5">{pat.full_name}</h3>
            </div>
            <span className="text-[9px] font-black bg-emerald-500 text-white px-2.5 py-0.5 rounded-full uppercase tracking-wider">Active</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10 text-xs text-left">
            <div className="space-y-0.5">
              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">মোবাইল নম্বর (ইউজারনেম)</p>
              <p className="font-mono font-bold text-slate-100">{pat.phone || 'N/A'}</p>
            </div>
            <div className="space-y-1 text-left">
              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">লগইন পাসওয়ার্ড (PIN)</p>
              
              {!isChangingPass ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-slate-100 bg-white/10 px-2 py-1 rounded text-xs border border-white/10">
                    {currentPass}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="text-[9px] font-bold bg-white/20 hover:bg-white/30 text-white px-2 py-1 rounded-md transition-all cursor-pointer"
                    title="পাসওয়ার্ড কপি করুন"
                  >
                    {copiedPass ? '✓ কপি হয়েছে' : '📋 কপি'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPassInput(currentPass);
                      setIsChangingPass(true);
                    }}
                    className="text-[9px] font-bold bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 rounded-md transition-all cursor-pointer"
                    title="পাসওয়ার্ড পরিবর্তন করুন"
                  >
                    ✏️ পরিবর্তন
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newPassInput}
                      onChange={(e) => setNewPassInput(e.target.value)}
                      placeholder="নতুন পাসওয়ার্ড দিন..."
                      className="bg-white/10 border border-white/20 text-white font-mono text-xs px-2.5 py-1 rounded-lg outline-none focus:ring-1 focus:ring-blue-400 w-36"
                    />
                    <button
                      type="button"
                      disabled={isUpdatingPass}
                      onClick={handleSavePassword}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] font-black px-2.5 py-1.5 rounded-lg transition-all cursor-pointer"
                    >
                      {isUpdatingPass ? '...' : 'সংরক্ষণ'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsChangingPass(false)}
                      className="bg-white/10 hover:bg-white/20 text-white text-[9px] px-2 py-1.5 rounded-lg transition-all cursor-pointer"
                    >
                      বাতিল
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewPassInput('123456')}
                    className="text-[8px] text-indigo-300 underline hover:text-indigo-200"
                  >
                    ডিফল্ট "123456" সেট করুন
                  </button>
                </div>
              )}
            </div>
          </div>

          {pat.referred_by_code && (
            <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-left">
              <div>
                <p className="text-[9px] font-black text-indigo-300 uppercase tracking-widest">নিবন্ধিত হয়েছেন যার মাধ্যমে (Rural Doctor)</p>
                <p className="font-extrabold text-indigo-100 mt-0.5">
                  👨‍⚕️ {recommender ? recommender.full_name : 'অজানা পল্লী চিকিৎসক'}
                </p>
              </div>
              <span className="bg-indigo-600 text-white font-mono text-[9px] font-black px-2.5 py-1 rounded-xl">
                Code: {pat.referred_by_code}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Patient Appointments History */}
      <div className="space-y-3 text-left">
        <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
          📅 অ্যাপয়েন্টমেন্টের ইতিহাস ({patApps.length})
        </h4>
        {patApps.length === 0 ? (
          <p className="text-xs text-slate-400 font-bold bg-slate-50 p-4 rounded-2xl border border-slate-100 text-center">
            কোনো অ্যাপয়েন্টমেন্টের ইতিহাস পাওয়া যায়নি।
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[350px] overflow-y-auto pr-1">
            {patApps.map((app: any) => (
              <div key={app.id} className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-2 text-left">
                <div className="flex justify-between items-start">
                  <div>
                    <h5 className="text-xs font-black text-slate-800">{app.doctor_name || 'ডাক্তার অ্যাপয়েন্টমেন্ট'}</h5>
                    <p className="text-[10px] text-slate-500 font-bold">📅 তারিখ: {app.date || app.appointment_date || 'N/A'}</p>
                  </div>
                  <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider border ${
                    app.status === 'visited' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                    app.status === 'absent' ? 'bg-rose-100 text-rose-800 border-rose-200' :
                    'bg-amber-100 text-amber-800 border-amber-200'
                  }`}>
                    {app.status === 'visited' ? '✓ দেখিয়েছেন' : app.status === 'absent' ? '✕ আসেননি' : '⏳ পেন্ডিং'}
                  </span>
                </div>

                <div className="flex gap-2 pt-1 border-t border-slate-200/60">
                  <button
                    type="button"
                    onClick={() => onUpdateAppointmentStatus?.(app.id, 'visited')}
                    className={`flex-1 py-1.5 px-2 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all ${
                      app.status === 'visited'
                        ? 'bg-emerald-600 text-white font-extrabold'
                        : 'bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700'
                    }`}
                  >
                    ✓ দেখিয়েছেন
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateAppointmentStatus?.(app.id, 'absent')}
                    className={`flex-1 py-1.5 px-2 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all ${
                      app.status === 'absent'
                        ? 'bg-rose-600 text-white font-extrabold'
                        : 'bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700'
                    }`}
                  >
                    ✕ আসেননি
                  </button>
                  {app.status !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => onUpdateAppointmentStatus?.(app.id, 'pending')}
                      className="px-2.5 py-1.5 rounded-xl text-[9px] font-black bg-slate-100 hover:bg-slate-200 text-slate-500 transition-all"
                      title="রিসেট"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// --- Admin Dashboard Component ---
const AdminDashboard: React.FC<{ 
  profile: Profile, 
  onLogout: () => void, 
  ticker: string, 
  setTicker: (val: string) => void, 
  onUpdateTicker: () => void,
  doctors: Doctor[],
  hospitals: Clinic[],
  labTests: LabTest[],
  orders: Order[],
  profiles: Profile[],
  appointments: any[],
  onAdd: (type: 'doctor' | 'hospital' | 'lab_test') => void,
  onEdit: (type: 'doctor' | 'hospital' | 'lab_test', item: any) => void,
  onDelete: (type: 'doctor' | 'hospital' | 'lab_test', id: string) => void,
  onRefreshAdminData?: () => Promise<void>,
  onUpdateAppointmentStatus?: (appId: string, status: 'pending' | 'visited' | 'absent') => Promise<void>,
  onUpdateOrderStatus?: (orderId: string, status: 'pending' | 'verified' | 'completed' | 'cancelled') => Promise<void>,
  quizzes?: any[],
  submissions?: any[],
  withdrawals?: any[],
  subscriptions?: Subscription[],
  onAddQuiz?: (videoTitle: string, uploadDate: string, question: string, prizeAmount: number, answerHint?: string) => Promise<void>,
  onUpdateSubmissionStatus?: (submissionId: string, status: 'correct' | 'incorrect', userId: string, prizeAmount: number) => Promise<void>,
  onUpdateWithdrawalStatus?: (withdrawalId: string, status: 'completed' | 'rejected', userId: string, amount: number) => Promise<void>,
  isLabTestsServiceEnabled?: boolean,
  onToggleGlobalLabTestsService?: (enabled: boolean) => Promise<void>,
  onToggleTestActive?: (test: LabTest) => Promise<void>,
  onToggleAllTests?: (active: boolean) => Promise<void>,
  onCouponsUpdated?: () => void,
  onChangeDoctorPhoto?: (doctor: Doctor) => void,
  onViewWebsite?: () => void,
}> = ({ profile, onLogout, ticker, setTicker, onUpdateTicker, doctors, hospitals, labTests, orders, profiles, appointments, onAdd, onEdit, onDelete, onRefreshAdminData, onUpdateAppointmentStatus, onUpdateOrderStatus, quizzes = [], submissions = [], withdrawals = [], subscriptions = [], onAddQuiz, onUpdateSubmissionStatus, onUpdateWithdrawalStatus, isLabTestsServiceEnabled = true, onToggleGlobalLabTestsService, onToggleTestActive, onToggleAllTests, onCouponsUpdated, onChangeDoctorPhoto, onViewWebsite }) => {
  const [activeSubTab, setActiveSubTab] = useState<'today_apps' | 'overview' | 'doctors' | 'orders' | 'hospitals' | 'labtests' | 'coupons' | 'billing' | 'referrals' | 'patients' | 'quizzes' | 'withdrawals' | 'free_doctors' | 'maternity_donation' | 'subscriptions' | 'doctor_portal' | 'employees' | 'backup'>('today_apps');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  // Search & Filter states for Admin Lab Tests
  const [adminTestSearch, setAdminTestSearch] = useState('');
  const [adminTestStatusFilter, setAdminTestStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // States for Today's Doctor Appointments List
  const [todayAppsFilter, setTodayAppsFilter] = useState<'today' | 'all'>('today');
  const [todayAppsStatus, setTodayAppsStatus] = useState<'all' | 'pending' | 'visited' | 'absent'>('all');
  const [todayAppsSearch, setTodayAppsSearch] = useState('');

  // Search states for Rural Doctors and Patients
  const [rdSearchQuery, setRdSearchQuery] = useState('');
  const [patientSearchQuery, setPatientSearchQuery] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);

  // Search & Filter state for Admin Doctor Specialists List
  const [adminDoctorSearch, setAdminDoctorSearch] = useState('');
  const [adminDoctorSpecialtyFilter, setAdminDoctorSpecialtyFilter] = useState('all');

  useEffect(() => {
    if (onRefreshAdminData) {
      onRefreshAdminData();
    }
  }, [onRefreshAdminData]);

  const filteredAdminDoctors = useMemo(() => {
    return doctors.filter(d => {
      // Specialty Filter
      if (adminDoctorSpecialtyFilter !== 'all') {
        const docSpec = (d.specialty || '').toLowerCase();
        const filterSpec = adminDoctorSpecialtyFilter.toLowerCase();
        if (filterSpec === 'dentistry') {
          const isDentistry = docSpec.includes('dent') || docSpec.includes('দন্ত') || docSpec.includes('ডেন্টাল') || (d.degree || '').toLowerCase().includes('বি.ডি.এস') || (d.degree || '').toLowerCase().includes('দন্ত');
          if (!isDentistry) return false;
        } else if (!docSpec.includes(filterSpec)) {
          return false;
        }
      }

      // Search Query
      if (adminDoctorSearch.trim()) {
        const q = adminDoctorSearch.trim().toLowerCase();
        const nameMatch = (d.name || '').toLowerCase().includes(q);
        const degreeMatch = (d.degree || '').toLowerCase().includes(q);
        const specialtyMatch = (d.specialty || '').toLowerCase().includes(q);
        const scheduleMatch = (d.schedule || '').toLowerCase().includes(q);
        const districtMatch = (d.districts || []).some(dist => dist.toLowerCase().includes(q));
        const clinicMatch = (d.clinics || []).some(cid => {
          const h = hospitals.find(hp => hp.id === cid);
          return h && (h.name.toLowerCase().includes(q) || h.address.toLowerCase().includes(q));
        });
        return nameMatch || degreeMatch || specialtyMatch || scheduleMatch || districtMatch || clinicMatch;
      }

      return true;
    });
  }, [doctors, hospitals, adminDoctorSearch, adminDoctorSpecialtyFilter]);

  // Helper date for today's appointment comparison
  const todayISO = useMemo(() => new Date().toISOString().split('T')[0], []);

  const isTodayApp = useCallback((app: any) => {
    if (app.date) {
      if (app.date === todayISO) return true;
      if (typeof app.date === 'string' && app.date.includes(todayISO)) return true;
    }
    if (app.created_at) {
      let d: Date | null = null;
      if (typeof app.created_at === 'string') d = new Date(app.created_at);
      else if (app.created_at?.seconds) d = new Date(app.created_at.seconds * 1000);
      if (d && !isNaN(d.getTime())) {
        if (d.toISOString().split('T')[0] === todayISO) return true;
      }
    }
    return false;
  }, [todayISO]);

  const todayAppointmentsList = useMemo(() => {
    return appointments.filter(isTodayApp);
  }, [appointments, isTodayApp]);

  const displayedTodayApps = useMemo(() => {
    let list = todayAppsFilter === 'today' ? todayAppointmentsList : appointments;

    if (todayAppsStatus !== 'all') {
      if (todayAppsStatus === 'pending') {
        list = list.filter(a => a.status === 'pending' || !a.status);
      } else {
        list = list.filter(a => a.status === todayAppsStatus);
      }
    }

    if (todayAppsSearch.trim()) {
      const q = todayAppsSearch.trim().toLowerCase();
      list = list.filter(a =>
        (a.patient_name || '').toLowerCase().includes(q) ||
        (a.patient_phone || '').toLowerCase().includes(q) ||
        (a.doctor_name || '').toLowerCase().includes(q) ||
        (a.doctor_specialty || '').toLowerCase().includes(q) ||
        (a.referred_by_code || '').toLowerCase().includes(q) ||
        (a.problems || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [appointments, todayAppointmentsList, todayAppsFilter, todayAppsStatus, todayAppsSearch]);

  // States for Admin's Rural Doctor Registration Engine
  const [rdName, setRdName] = useState('');
  const [rdPhone, setRdPhone] = useState('');
  const [rdPass, setRdPass] = useState('123456');
  const [rdCode, setRdCode] = useState('');
  const [isCreatingRD, setIsCreatingRD] = useState(false);
  const [createdRDSuccess, setCreatedRDSuccess] = useState<{ name: string, phone: string, pass: string, code: string } | null>(null);
  const [rdError, setRdError] = useState<string | null>(null);

  // Admin Quiz Form states
  const [newQuizVideoTitle, setNewQuizVideoTitle] = useState('');
  const [newQuizUploadDate, setNewQuizUploadDate] = useState('');
  const [newQuizQuestion, setNewQuizQuestion] = useState('');
  const [newQuizAnswerHint, setNewQuizAnswerHint] = useState('');
  const [newQuizPrizeAmount, setNewQuizPrizeAmount] = useState('50');
  const [quizSubTab, setQuizSubTab] = useState<'manage' | 'participants'>('manage');
  const [selectedQuizDate, setSelectedQuizDate] = useState<string>(new Date().toISOString().split('T')[0]);

  const filteredRDs = useMemo(() => {
    const rds = profiles.filter(p => p.role === UserRole.RURAL_DOCTOR);
    if (!rdSearchQuery.trim()) return rds;
    const query = rdSearchQuery.toLowerCase().trim();
    return rds.filter(r => 
      (r.full_name || '').toLowerCase().includes(query) || 
      (r.referral_code || '').toLowerCase().includes(query) ||
      (r.phone || '').includes(query)
    );
  }, [profiles, rdSearchQuery]);

  const filteredPatients = useMemo(() => {
    const pts = profiles.filter(p => p.role === UserRole.PATIENT || !p.role || (p.role !== UserRole.ADMIN && p.role !== UserRole.DOCTOR && p.role !== UserRole.RURAL_DOCTOR));
    if (!patientSearchQuery.trim()) return pts;
    const query = patientSearchQuery.toLowerCase().trim();
    return pts.filter(p => 
      (p.full_name || '').toLowerCase().includes(query) || 
      (p.phone || '').includes(query) ||
      (p.referred_by_code || '').toLowerCase().includes(query)
    );
  }, [profiles, patientSearchQuery]);

  const lastRDCode = useMemo(() => {
    const rds = profiles.filter(p => p.role === UserRole.RURAL_DOCTOR);
    let maxNum = 500;
    rds.forEach(r => {
      if (r.referral_code && r.referral_code.toUpperCase().startsWith('RD')) {
        const num = parseInt(r.referral_code.toUpperCase().replace('RD', ''), 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    });
    return `RD${maxNum + 1}`;
  }, [profiles]);

  const adminFilteredLabTests = useMemo(() => {
    return labTests.filter(t => {
      const q = adminTestSearch.toLowerCase().trim();
      const matchesSearch = !q ||
        t.name.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        (t.hospital_name || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q);
      const isItemActive = t.isActive !== false;
      const matchesStatus = adminTestStatusFilter === 'all'
        ? true
        : adminTestStatusFilter === 'active'
          ? isItemActive
          : !isItemActive;
      return matchesSearch && matchesStatus;
    });
  }, [labTests, adminTestSearch, adminTestStatusFilter]);

  useEffect(() => {
    if (!rdCode || rdCode.startsWith('RD')) {
      setRdCode(lastRDCode);
    }
  }, [lastRDCode]);

  const [isFixingPasswords, setIsFixingPasswords] = useState(false);

  const handleUpdatePatientPassword = async (patientId: string, newPass: string) => {
    try {
      await updateDoc(doc(db, 'profiles', patientId), {
        created_password: newPass
      });
      alert(`পাসওয়ার্ড সফলভাবে আপডেট করা হয়েছে! নতুন পাসওয়ার্ড: ${newPass}`);
      if (onRefreshAdminData) {
        await onRefreshAdminData();
      }
    } catch (err: any) {
      console.error("Error updating patient password:", err);
      alert('পাসওয়ার্ড আপডেট করতে সমস্যা হয়েছে: ' + (err.message || 'Error'));
    }
  };

  const handleFixAllPasswords = async () => {
    const missingProfiles = profiles.filter(p => (p.role === UserRole.PATIENT || !p.role || (p.role !== UserRole.ADMIN && p.role !== UserRole.DOCTOR && p.role !== UserRole.RURAL_DOCTOR)) && !p.created_password && !(p as any).password);
    if (missingProfiles.length === 0) {
      alert('সকল রোগীর প্রোফাইলে ইতিমধ্যে পাসওয়ার্ড সেট করা রয়েছে!');
      return;
    }
    if (!window.confirm(`মোট ${missingProfiles.length} জন রোগীর প্রোফাইলে কোনো পাসওয়ার্ড সেট করা নেই। আপনি কি এদের পাসওয়ার্ড হিসেবে ডিফল্ট "123456" সেট করতে চান?`)) {
      return;
    }
    setIsFixingPasswords(true);
    let updatedCount = 0;
    try {
      for (const p of missingProfiles) {
        try {
          await updateDoc(doc(db, 'profiles', p.id), {
            created_password: '123456'
          });
          updatedCount++;
        } catch (e) {
          console.warn("Failed to update profile", p.id, e);
        }
      }
      alert(`মোট ${updatedCount} জন রোগীর প্রোফাইলে সফলভাবে "123456" পাসওয়ার্ড সেট করা হয়েছে!`);
      if (onRefreshAdminData) {
        await onRefreshAdminData();
      }
    } catch (err: any) {
      alert('সমস্যা হয়েছে: ' + (err.message || 'Error'));
    } finally {
      setIsFixingPasswords(false);
    }
  };

  const handleCreateRuralDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setRdError(null);
    setCreatedRDSuccess(null);

    const name = rdName.trim();
    const phone = rdPhone.trim();
    const pass = rdPass.trim();
    const code = rdCode.trim().toUpperCase();

    if (!name || !phone || !pass || !code) {
      setRdError('সবগুলো তথ্য বিবরণী সঠিকভাবে পূরণ করুন।');
      return;
    }

    // Validate that rural doctor name is in English only (letters, spaces, dots, dashes, parentheses)
    const isEnglish = /^[A-Za-z0-9\s.,()'-]+$/.test(name);
    if (!isEnglish) {
      setRdError('পল্লী চিকিৎসকের নাম অবশ্যই ইংরেজিতে (English) হতে হবে। বাংলায় বা অন্য কোনো অক্ষরে নাম গ্রহণযোগ্য নয়।');
      return;
    }

    if (phone.length !== 11 || !phone.startsWith('01')) {
      setRdError('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017xxxxxxxx)।');
      return;
    }

    if (pass.length < 6) {
      setRdError('লগইন পাসওয়ার্ড ন্যূনতম ৬ ডিজিটের হতে হবে।');
      return;
    }

    const codeExists = profiles.some(p => p.referral_code?.toUpperCase() === code);
    if (codeExists) {
      setRdError(`এই কোডটি (${code}) ইতিমধ্যে অন্য চিকিৎসকের জন্য ব্যবহৃত হচ্ছে। আলাদা কোড ব্যবহার করুন।`);
      return;
    }

    setIsCreatingRD(true);
    let tempAppRef: any = null;

    try {
      const appOptions = auth.app.options;
      const tempAppName = `TempRDApp-${Date.now()}`;
      tempAppRef = initializeApp(appOptions, tempAppName);
      const tempAuth = getTempAuth(tempAppRef);

      const normalizedEmail = `${phone}@nilpha.com`;
      let userId = '';

      try {
        const credential = await createUserWithEmailAndPassword(tempAuth, normalizedEmail, pass);
        userId = credential.user.uid;
      } catch (authErr: any) {
        console.warn("TempAuth createUser error, fallback to custom ID:", authErr?.message || authErr);
        userId = 'rd_' + phone.replace(/[^0-9]/g, '') + '_' + Date.now();
      }

      const newRCProfile: Profile = {
        id: userId,
        full_name: name,
        phone: phone,
        role: UserRole.RURAL_DOCTOR,
        status: 'active',
        referral_code: code,
        created_password: pass
      };

      await setDoc(doc(db, 'profiles', userId), newRCProfile);

      await signTempOut(tempAuth);

      setCreatedRDSuccess({
        name,
        phone,
        pass,
        code
      });

      setRdName('');
      setRdPhone('');
      setRdPass('123456');
      setRdCode('');

      if (onRefreshAdminData) {
        await onRefreshAdminData();
      }
    } catch (err: any) {
      console.error("Create RD error:", err);
      setRdError(err.message || 'অ্যাকাউন্ট তৈরি করার সময় একটি সমস্যা হয়েছে।');
    } finally {
      if (tempAppRef) {
        try {
          await deleteApp(tempAppRef);
        } catch (delErr) {
          console.error("Temp App delete fail:", delErr);
        }
      }
      setIsCreatingRD(false);
    }
  };

  // States for Admin's Specialist Doctor Account Creation Engine
  const [docName, setDocName] = useState('');
  const [docPhone, setDocPhone] = useState('');
  const [docPass, setDocPass] = useState('123456');
  const [docBmdc, setDocBmdc] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('মেডিসিন বিশেষজ্ঞ (Medicine)');
  const [docDegree, setDocDegree] = useState('MBBS, BCS (Health), FCPS');
  const [docChamber, setDocChamber] = useState('নীলফামারী আধুনিক ডিজিটাল হেলথ সেন্টার');
  const [docFee, setDocFee] = useState('500');
  const [docIsVideo, setDocIsVideo] = useState(true);
  const [isCreatingDoc, setIsCreatingDoc] = useState(false);
  const [createdDocSuccess, setCreatedDocSuccess] = useState<{ name: string, phone: string, pass: string, bmdc: string, specialty: string } | null>(null);
  const [docCreateError, setDocCreateError] = useState<string | null>(null);
  const [selectedDoctorForPortalPreview, setSelectedDoctorForPortalPreview] = useState<Profile | null>(null);
  const [docPortalPreviewOpen, setDocPortalPreviewOpen] = useState(false);
  const [doctorAccountSearch, setDoctorAccountSearch] = useState('');

  const doctorProfiles = useMemo(() => {
    return profiles.filter(p => p.role === UserRole.DOCTOR);
  }, [profiles]);

  const filteredDoctorProfiles = useMemo(() => {
    if (!doctorAccountSearch.trim()) return doctorProfiles;
    const q = doctorAccountSearch.toLowerCase().trim();
    return doctorProfiles.filter(p => 
      (p.full_name || '').toLowerCase().includes(q) ||
      (p.phone || '').includes(q)
    );
  }, [doctorProfiles, doctorAccountSearch]);

  const handleCreateDoctorAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocCreateError(null);
    setCreatedDocSuccess(null);

    const name = docName.trim();
    const phone = docPhone.trim();
    const pass = docPass.trim();
    const bmdc = docBmdc.trim();
    const specialty = docSpecialty.trim();
    const degree = docDegree.trim();
    const chamber = docChamber.trim();
    const fee = parseInt(docFee, 10) || 500;

    if (!name || !phone || !pass) {
      setDocCreateError('ডাক্তারের নাম, মোবাইল নম্বর এবং পাসওয়ার্ড পূরণ করুন।');
      return;
    }

    if (phone.length !== 11 || !phone.startsWith('01')) {
      setDocCreateError('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017xxxxxxxx)।');
      return;
    }

    if (pass.length < 6) {
      setDocCreateError('লগইন পাসওয়ার্ড ন্যূনতম ৬ অক্ষরের হতে হবে।');
      return;
    }

    setIsCreatingDoc(true);
    let tempAppRef: any = null;

    try {
      const appOptions = auth.app.options;
      const tempAppName = `TempDocApp-${Date.now()}`;
      tempAppRef = initializeApp(appOptions, tempAppName);
      const tempAuth = getTempAuth(tempAppRef);

      const normalizedEmail = `${phone}@nilpha.com`;
      let userId: string | null = null;

      // Check existing profile in local state
      const existingProfile = profiles.find(p => p.phone === phone);
      if (existingProfile) {
        userId = existingProfile.id;
      }

      try {
        const credential = await createUserWithEmailAndPassword(tempAuth, normalizedEmail, pass);
        userId = credential.user.uid;
      } catch (authErr: any) {
        if (authErr.code === 'auth/email-already-in-use') {
          // Account already exists in Firebase Auth, attempt sign in to update credentials & role
          try {
            const loginCred = await signInWithEmailAndPassword(tempAuth, normalizedEmail, pass);
            userId = loginCred.user.uid;
          } catch (signInErr: any) {
            // If sign in with new pass failed, try with old created_password if available or default
            if (existingProfile?.created_password) {
              try {
                const retryCred = await signInWithEmailAndPassword(tempAuth, normalizedEmail, existingProfile.created_password);
                userId = retryCred.user.uid;
                if (retryCred.user && pass) {
                  await updatePassword(retryCred.user, pass);
                }
              } catch (retryErr) {
                console.warn("Could not sign into existing auth user with old password:", retryErr);
              }
            }
          }
        } else {
          console.warn("TempAuth error, continuing with profile update:", authErr?.message || authErr);
          if (!userId) {
            userId = 'pat_' + phone.replace(/[^0-9]/g, '') + '_' + Date.now();
          }
        }
      }

      // If userId is still not determined, query Firestore profiles collection
      if (!userId) {
        try {
          const qSnap = await getDocs(query(collection(db, 'profiles'), where('phone', '==', phone)));
          if (!qSnap.empty) {
            userId = qSnap.docs[0].id;
          }
        } catch (queryErr) {
          console.warn("Error querying profiles for phone:", queryErr);
        }
      }

      // Fallback ID if still not found
      if (!userId) {
        userId = `doc-user-${phone}`;
      }

      const newDocProfile: Partial<Profile> = {
        id: userId,
        full_name: name,
        phone: phone,
        role: UserRole.DOCTOR,
        status: 'active',
        created_password: pass,
        district: 'নীলফামারী'
      };

      await setDoc(doc(db, 'profiles', userId), newDocProfile, { merge: true });

      // Also add/update doctor in public doctors list
      const docSlug = name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
      const existingDocRecord = doctors.find(d => d.phone === phone || d.user_id === userId);
      const doctorDocId = existingDocRecord ? existingDocRecord.id : `doc-${userId.substring(0, 8)}`;

      const newDocRecord: any = {
        id: doctorDocId,
        name,
        slug: docSlug || `doc-${Date.now()}`,
        degree: degree || 'MBBS, FCPS',
        specialty: specialty || 'মেডিসিন',
        districts: ['নীলফামারী', 'রংপুর'],
        clinics: existingDocRecord?.clinics || [],
        schedule: existingDocRecord?.schedule || 'প্রতিদিন সকাল ১০টা - রাত ৮টা (অনলাইন কনসালটেশন)',
        availableToday: true,
        rating: existingDocRecord?.rating || 5,
        image: existingDocRecord?.image || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=400&auto=format&fit=crop&q=80',
        isVideoConsultant: docIsVideo,
        consultationFee: fee,
        phone: phone,
        bmdcReg: bmdc || 'A-10824',
        chamber: chamber || 'নীলফামারী ডিজিটাল হেলথ সেন্টার',
        created_password: pass,
        user_id: userId
      };

      await setDoc(doc(db, 'doctors', doctorDocId), newDocRecord, { merge: true });

      await signTempOut(tempAuth);

      setCreatedDocSuccess({
        name,
        phone,
        pass,
        bmdc: bmdc || 'A-10824',
        specialty
      });

      setDocName('');
      setDocPhone('');
      setDocPass('123456');
      setDocBmdc('');

      if (onRefreshAdminData) {
        await onRefreshAdminData();
      }
    } catch (err: any) {
      console.error("Create Doctor error:", err);
      setDocCreateError(err.message || 'ডাক্তার অ্যাকাউন্ট তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      if (tempAppRef) {
        try {
          await deleteApp(tempAppRef);
        } catch (delErr) {
          console.error("Temp App delete fail:", delErr);
        }
      }
      setIsCreatingDoc(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-slate-900 text-white p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/20 rounded-full blur-3xl -mr-10 -mt-10" />
        <div className="flex justify-between items-center relative z-10">
          <div>
            <h1 className="text-xl font-black uppercase tracking-tighter">Admin Panel</h1>
            <p className="text-[10px] text-blue-400 font-bold uppercase tracking-widest">{profile.full_name}</p>
          </div>
          <div className="flex items-center gap-2">
            {onViewWebsite && (
              <button 
                type="button"
                onClick={onViewWebsite}
                className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer"
                title="মূল ওয়েবসাইটের হোম পেজে যান"
              >
                🌐 মূল ওয়েবসাইট দেখুন
              </button>
            )}
            <button onClick={onLogout} className="bg-white/10 p-3 rounded-2xl hover:bg-white/20 transition-all active:scale-90" title="লগআউট">
               <X size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Admin Navigation */}
      <div className="bg-white border-b px-6 flex gap-6 overflow-x-auto no-scrollbar">
        {[
          { id: 'today_apps', label: '📅 টুডে অ্যাপয়েন্টমেন্ট', icon: <Calendar size={14} className="text-amber-500" /> },
          { id: 'overview', label: 'Overview', icon: <Zap size={14} /> },
          { id: 'billing', label: 'Billing Builder', icon: <Percent size={14} /> },
          { id: 'doctors', label: 'Specialists', icon: <Stethoscope size={14} /> },
          { id: 'orders', label: 'Booking Orders', icon: <MessageSquare size={14} /> },
          { id: 'hospitals', label: 'Clinics', icon: <Microscope size={14} /> },
          { id: 'labtests', label: 'Manage Lab Tests', icon: <FileText size={14} /> },
          { id: 'coupons', label: '🎟️ কুপন কোড (Coupons)', icon: <Tag size={14} className="text-pink-500" /> },
          { id: 'referrals', label: 'Rural Doctors', icon: <BadgeCheck size={14} className="text-emerald-500" /> },
          { id: 'patients', label: 'Patient Search & Serials', icon: <User size={14} className="text-blue-500" /> },
          { id: 'quizzes', label: 'Quiz Admin', icon: <HelpCircle size={14} className="text-purple-500" /> },
          { id: 'withdrawals', label: 'Withdrawal Req', icon: <Wallet size={14} className="text-pink-500" /> },
          { id: 'free_doctors', label: '🎁 Free Tokens & Sponsor', icon: <Gift size={14} className="text-amber-500 animate-bounce" /> },
          { id: 'maternity_donation', label: '🤰 Maternity Donation (৳2000)', icon: <Baby size={14} className="text-rose-500 animate-pulse" /> },
          { id: 'subscriptions', label: '💳 Subscriptions (20% Discount)', icon: <CreditCard size={14} className="text-indigo-500" /> },
          { id: 'doctor_portal', label: '👨‍⚕️ ডক্টর পোর্টাল ও একাউন্ট', icon: <Stethoscope size={14} className="text-teal-500" /> },
          { id: 'employees', label: '👥 কর্মচারী ও পারমিশন (Staff & Access)', icon: <ShieldCheck size={14} className="text-violet-600 animate-pulse" /> },
          { id: 'backup', label: '💾 ডাটা ব্যাকআপ ও এক্সপোর্ট (Vault)', icon: <Database size={14} className="text-emerald-500 animate-pulse" /> }
        ].map(tab => (
          <button 
            key={tab.id}
            onClick={() => setActiveSubTab(tab.id as any)}
            className={`py-4 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all border-b-4 ${activeSubTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-400'}`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 p-6 space-y-8">
        {/* Today's Doctor Appointments Subtab */}
        {activeSubTab === 'today_apps' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-left-4 text-left">
            {/* Banner Header */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 p-6 rounded-[32px] text-white shadow-xl flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="bg-amber-400 text-slate-950 font-black text-[10px] uppercase px-3 py-1 rounded-full flex items-center gap-1.5 w-fit mb-2 shadow-sm">
                  <Calendar size={12} /> দৈনিক অনলাইন সিরিয়াল ট্র্যাকার
                </span>
                <h2 className="text-2xl font-black text-white tracking-tight">
                  📅 টুডে ডাক্তার অ্যাপয়েন্টমেন্ট লিস্ট
                </h2>
                <p className="text-xs text-indigo-200 font-bold mt-1">
                  আজকের দিনে যেসকল রোগী অনলাইনের মাধ্যমে ডক্টর সিরিয়াল দিয়েছে তাদের দেখানোর নিশ্চিতকরণ প্যানেল।
                </p>
              </div>
              
              {/* Date Badge */}
              <div className="bg-white/10 backdrop-blur-md px-5 py-3 rounded-2xl border border-white/15 text-right shrink-0">
                <p className="text-[10px] font-black uppercase text-indigo-300">আজকের তারিখ</p>
                <p className="text-sm font-black text-white">{new Date().toLocaleDateString('bn-BD', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
              </div>
            </div>

            {/* Top Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">আজকের মোট সিরিয়াল</p>
                <p className="text-2xl font-black text-slate-900">{todayAppointmentsList.length} জন</p>
              </div>
              <div className="bg-amber-50/70 p-5 rounded-[28px] border border-amber-200/80 shadow-sm">
                <p className="text-[10px] font-black text-amber-700 uppercase tracking-widest mb-1">⏳ পেন্ডিং (অপেক্ষমান)</p>
                <p className="text-2xl font-black text-amber-800">{todayAppointmentsList.filter(a => a.status === 'pending' || !a.status).length} জন</p>
              </div>
              <div className="bg-emerald-50/70 p-5 rounded-[28px] border border-emerald-200/80 shadow-sm">
                <p className="text-[10px] font-black text-emerald-700 uppercase tracking-widest mb-1">✅ সফল দেখিয়েছেন (ইয়েস)</p>
                <p className="text-2xl font-black text-emerald-800">{todayAppointmentsList.filter(a => a.status === 'visited').length} জন</p>
              </div>
              <div className="bg-rose-50/70 p-5 rounded-[28px] border border-rose-200/80 shadow-sm">
                <p className="text-[10px] font-black text-rose-700 uppercase tracking-widest mb-1">❌ বাতিল / আসেননি (নো)</p>
                <p className="text-2xl font-black text-rose-800">{todayAppointmentsList.filter(a => a.status === 'absent').length} জন</p>
              </div>
            </div>

            {/* Filter Controls & Search */}
            <div className="bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Scope filter */}
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setTodayAppsFilter('today')}
                    className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${todayAppsFilter === 'today' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    📅 আজকের সিরিয়াল ({todayAppointmentsList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTodayAppsFilter('all')}
                    className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${todayAppsFilter === 'all' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    📋 সকল সিরিয়াল ({appointments.length})
                  </button>
                </div>

                {/* Status filter */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase text-slate-400 mr-1">স্ট্যাটাস:</span>
                  {[
                    { key: 'all', label: 'সব' },
                    { key: 'pending', label: '⏳ পেন্ডিং' },
                    { key: 'visited', label: '✅ দেখিয়েছেন' },
                    { key: 'absent', label: '❌ আসেননি/বাতিল' }
                  ].map(st => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setTodayAppsStatus(st.key as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${todayAppsStatus === st.key ? 'bg-slate-900 text-white font-black' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search input */}
              <div className="relative">
                <Search className="absolute left-4 top-3.5 text-slate-400" size={16} />
                <input
                  type="text"
                  value={todayAppsSearch}
                  onChange={e => setTodayAppsSearch(e.target.value)}
                  placeholder="রোগীর নাম, ফোন নম্বর, ডাক্তারের নাম, রেফারেল কোড অথবা সমস্যা দিয়ে খুঁজুন..."
                  className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 outline-none focus:border-blue-600 focus:bg-white transition-all"
                />
              </div>
            </div>

            {/* List of Appointments */}
            {displayedTodayApps.length === 0 ? (
              <div className="bg-white p-12 rounded-[32px] border border-slate-100 text-center space-y-2">
                <p className="text-3xl">🩺</p>
                <p className="text-sm font-black text-slate-700">কোনো অ্যাপয়েন্টমেন্ট পাওয়া যায়নি।</p>
                <p className="text-xs text-slate-400 font-bold">সার্চ বক্স অথবা ফিল্টার পরিবর্তন করে দেখুন।</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {displayedTodayApps.map((app, idx) => (
                  <div
                    key={app.id || idx}
                    className="bg-white p-5 rounded-[28px] border border-slate-200/80 shadow-sm space-y-4 hover:shadow-md transition-all text-left"
                  >
                    {/* Header */}
                    <div className="flex justify-between items-start gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <span className="text-[9px] font-black bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-md uppercase tracking-wider">
                          ডাক্তার তথ্য
                        </span>
                        <h4 className="font-black text-sm text-slate-900 mt-1 flex items-center gap-1.5">
                          👨‍⚕️ {app.doctor_name}
                        </h4>
                        <p className="text-xs font-extrabold text-blue-600">
                          {app.doctor_specialty}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-black px-3 py-1 rounded-xl uppercase tracking-wider ${
                          app.status === 'visited'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : app.status === 'absent'
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                        }`}>
                          {app.status === 'visited' ? '✅ দেখিয়েছেন' : app.status === 'absent' ? '❌ আসেননি/বাতিল' : '⏳ পেন্ডিং'}
                        </span>
                      </div>
                    </div>

                    {/* Body */}
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-1.5 text-xs font-bold text-slate-700">
                      <div className="grid grid-cols-2 gap-2">
                        <p><span className="text-slate-400 font-normal">রোগীর নাম:</span> <strong className="text-slate-900">{app.patient_name}</strong></p>
                        <p><span className="text-slate-400 font-normal">মোবাইল:</span> <strong className="font-mono text-slate-900">{app.patient_phone}</strong></p>
                        <p><span className="text-slate-400 font-normal">বয়স/ঠিকানা:</span> {app.patient_age ? `${app.patient_age} বছর` : ''} {app.patient_address ? `(${app.patient_address})` : ''}</p>
                        <p><span className="text-slate-400 font-normal">তারিখ:</span> <strong className="text-slate-900">{app.date}</strong></p>
                      </div>
                      {app.problems && (
                        <p className="pt-1 border-t border-slate-200/60 text-[11px]">
                          <span className="text-slate-400 font-normal">সমস্যা:</span> <span className="italic text-slate-800">{app.problems}</span>
                        </p>
                      )}
                      {app.referred_by_code && (
                        <p className="pt-1 border-t border-slate-200/60 text-[11px] text-purple-700 font-extrabold flex items-center justify-between">
                          <span>🏷️ রেফারার কোড: <strong className="bg-purple-100 px-2 py-0.5 rounded-md text-purple-900">{app.referred_by_code}</strong></span>
                          {app.referred_by_name && <span>({app.referred_by_name})</span>}
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="space-y-2 pt-1">
                      <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                        রোগী ডাক্তার দেখিয়েছেন কিনা আপডেট দিন:
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onUpdateAppointmentStatus?.(app.id, 'visited')}
                          className={`py-3 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 ${
                            app.status === 'visited'
                              ? 'bg-emerald-600 text-white ring-2 ring-emerald-600/30 font-black'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          ✓ ইয়েস (দেখিয়েছেন)
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateAppointmentStatus?.(app.id, 'absent')}
                          className={`py-3 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 ${
                            app.status === 'absent'
                              ? 'bg-rose-600 text-white ring-2 ring-rose-600/30 font-black'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                          }`}
                        >
                          ✕ নো (আসেননি/ক্যান্সেল)
                        </button>
                      </div>
                      {app.status !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => onUpdateAppointmentStatus?.(app.id, 'pending')}
                          className="w-full py-1.5 text-[10px] font-bold text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all"
                        >
                          ↺ পেন্ডিং এ রাখুন (Reset Status)
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeSubTab === 'overview' && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            {/* Quick Stats */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
                 <p className="text-[10px] font-black text-slate-400 uppercase mb-2">Total Specialists</p>
                 <p className="text-3xl font-black text-slate-800">{doctors.length}</p>
              </div>
              <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
                 <p className="text-[10px] font-black text-slate-400 uppercase mb-2">Hospitals</p>
                 <p className="text-3xl font-black text-slate-800">{hospitals.length}</p>
              </div>
            </div>

            {/* Ticker Management */}
            <div className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-xl space-y-6">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-red-100 rounded-2xl text-red-600"><Zap size={20} fill="currentColor" /></div>
                <h3 className="font-black text-slate-800 uppercase tracking-tight">Ticker Message Control</h3>
              </div>
              <textarea 
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                className="w-full bg-slate-50 p-6 rounded-[32px] border-2 border-slate-100 focus:border-blue-500 outline-none text-sm font-medium leading-relaxed"
                rows={3}
                placeholder="ম্যাসেজটি এখানে লিখুন..."
              />
              <Button onClick={onUpdateTicker} className="w-full py-5 rounded-[28px] shadow-lg shadow-blue-500/20">
                Update Ticker Message
              </Button>
            </div>

            {/* Website Export Info */}
            <div className="bg-blue-600 p-8 rounded-[40px] text-white space-y-4">
               <h3 className="font-black uppercase tracking-tight flex items-center gap-2"><Smartphone size={20} /> Website Export Info</h3>
               <p className="text-[11px] font-medium leading-relaxed opacity-80">আপনি Hostinger-এ মেজবানি করার জন্য আপনার কোডটি 'Build' করে সেখানে আপলোড করতে পারেন। এতে আপনার কোনো খরচ হবে না।</p>
            </div>

            {/* Database Reset Section */}
            <div className="bg-rose-50 border-2 border-rose-100 p-8 rounded-[40px] space-y-4">
              <h3 className="font-black text-rose-600 uppercase tracking-tight flex items-center gap-2 underline decoration-rose-200">System Maintenance</h3>
              <p className="text-[11px] font-bold text-rose-900/60 leading-relaxed uppercase">সম্পূর্ণ ডাটাবেস রিসেট করে ডিফল্ট ডক্টর এবং হসপিটাল লিস্ট লোড করতে নিচের বাটনটি ব্যবহার করুন। এটি বর্তমানে থাকা সকল ম্যানুয়াল ডাটা মুছে ফেলবে।</p>
              <Button onClick={() => (window as any).seedDatabase()} variant="destructive" className="w-full py-5 rounded-[28px] shadow-lg shadow-rose-500/20">
                Clear & Reset Database (Default Seed)
              </Button>
            </div>
          </div>
        )}

        {activeSubTab === 'doctors' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            {/* Header & Main Actions */}
            <div className="flex flex-wrap justify-between items-center gap-3 bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm">
               <div>
                 <h2 className="text-lg font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                   🩺 Specialists & Doctor List ({doctors.length} জন)
                 </h2>
                 <p className="text-xs font-bold text-slate-500 mt-0.5">
                   ডাটাবেজে নিবন্ধিত সকল ডাক্তারের বিস্তারিত প্রোফাইল, সার্চ এবং এডিট কন্ট্রোল প্যানেল
                 </p>
               </div>
               <div className="flex items-center gap-2">
                 <button
                   type="button"
                   onClick={() => downloadDoctorsCSV(doctors, hospitals)}
                   className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all active:scale-95"
                 >
                   <Download size={14} /> ডাউনলোড CSV
                 </button>
                 <Button onClick={() => onAdd('doctor')} variant="success" className="px-5 py-2.5 rounded-2xl text-xs font-black flex items-center gap-1.5">
                   + নতুন ডক্টর যুক্ত করুন
                 </Button>
               </div>
            </div>

            {/* Doctor Search & Specialty Filter Controls */}
            <div className="bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                {/* Search Bar Input */}
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-3.5 text-slate-400" size={16} />
                  <input
                    type="text"
                    value={adminDoctorSearch}
                    onChange={e => setAdminDoctorSearch(e.target.value)}
                    placeholder="ডাক্তারের নাম, পদবী, ডিপার্টমেন্ট (যেমন: Medicine, Dentistry), চেম্বার বা এলাকা লিখে খুঁজুন..."
                    className="w-full pl-11 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 outline-none focus:border-blue-600 focus:bg-white transition-all"
                  />
                  {adminDoctorSearch && (
                    <button
                      type="button"
                      onClick={() => setAdminDoctorSearch('')}
                      className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 p-1 rounded-full"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Specialty Dropdown Filter */}
                <div className="shrink-0 flex items-center gap-2">
                  <span className="text-xs font-black text-slate-500 whitespace-nowrap">ফিল্টার:</span>
                  <select
                    value={adminDoctorSpecialtyFilter}
                    onChange={e => setAdminDoctorSpecialtyFilter(e.target.value)}
                    className="px-3.5 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 outline-none focus:border-blue-600"
                  >
                    <option value="all">সকল ডিপার্টমেন্ট (All)</option>
                    <option value="Medicine">মেডিসিন (Medicine)</option>
                    <option value="dentistry">ডেন্টাল / দন্তরোগ (Dentistry)</option>
                    <option value="Gynecology">গাইনী ও স্ত্রীরোগ (Gynecology)</option>
                    <option value="Pediatrics">শিশু রোগ (Pediatrics)</option>
                    <option value="Orthopedics">অর্থোপেডিক্স (Orthopedics)</option>
                    <option value="Cardiology">হৃদরোগ (Cardiology)</option>
                    <option value="Dermatology">চর্ম ও যৌন (Dermatology)</option>
                    <option value="ENT">ই.এন.টি / নাক-কান-গলা (ENT)</option>
                    <option value="Eye">চক্ষু বিশেষজ্ঞ (Eye)</option>
                    <option value="Neurology">নিউরো মেডিসিন (Neurology)</option>
                    <option value="Sonologist">সোনোলজিস্ট (Sonologist)</option>
                  </select>
                </div>
              </div>

              {/* Quick Preset Filter Badges */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {[
                  { id: 'all', label: 'সব' },
                  { id: 'Medicine', label: '🩺 মেডিসিন' },
                  { id: 'Sonologist', label: '📡 সোনোলজিস্ট' },
                  { id: 'dentistry', label: '🦷 ডেন্টাল' },
                  { id: 'Gynecology', label: '🤰 গাইনী' },
                  { id: 'Pediatrics', label: '👶 শিশু রোগ' },
                  { id: 'Orthopedics', label: '🦴 অর্থোপেডিক্স' },
                  { id: 'Cardiology', label: '❤️ কার্ডিওলজি' },
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAdminDoctorSpecialtyFilter(item.id)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-black tracking-tight whitespace-nowrap transition-all border ${
                      adminDoctorSpecialtyFilter === item.id
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Filter Counter Status */}
              <div className="flex justify-between items-center text-[11px] font-black text-slate-500 pt-1 border-t border-slate-100">
                <span>
                  ফলাফল: <span className="text-blue-600">{filteredAdminDoctors.length} জন</span> ডক্টর পাওয়া গেছে {doctors.length !== filteredAdminDoctors.length && `(মোট ${doctors.length} জন এর মধ্যে)`}
                </span>
                {(adminDoctorSearch || adminDoctorSpecialtyFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdminDoctorSearch('');
                      setAdminDoctorSpecialtyFilter('all');
                    }}
                    className="text-rose-600 hover:underline font-bold"
                  >
                    ফিল্টার রিসেট করুন
                  </button>
                )}
              </div>
            </div>

            {/* Doctor Items Grid / List */}
            {filteredAdminDoctors.length === 0 ? (
              <div className="bg-white p-12 rounded-[32px] border border-slate-100 text-center space-y-3">
                <span className="text-4xl">🔍</span>
                <h3 className="font-black text-slate-800 text-base">কোনো ডক্টর পাওয়া যায়নি!</h3>
                <p className="text-xs text-slate-500 font-bold max-w-sm mx-auto">
                  সার্চ কীওয়ার্ড বা ডিপার্টমেন্ট ফিল্টার পরিবর্তন করে চেষ্টা করুন।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAdminDoctorSearch('');
                    setAdminDoctorSpecialtyFilter('all');
                  }}
                  className="px-4 py-2 bg-blue-600 text-white font-black text-xs rounded-xl shadow-md"
                >
                  সকল ডক্টর দেখুন
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredAdminDoctors.map(d => {
                  const chambers = d.clinics.map(cid => hospitals.find(h => h.id === cid)).filter(Boolean);
                  return (
                    <div 
                      key={d.id} 
                      className="bg-white p-5 rounded-[28px] border border-slate-200/80 shadow-sm flex flex-col justify-between space-y-4 hover:shadow-md transition-all text-left relative"
                    >
                      <div className="flex items-start gap-4">
                        <div className="relative group shrink-0">
                          <img 
                            src={d.image || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=400&auto=format&fit=crop&q=80'} 
                            className="w-16 h-20 rounded-2xl object-cover bg-slate-100 border border-slate-200 shadow-xs" 
                            alt={d.name} 
                            referrerPolicy="no-referrer" 
                          />
                          <button
                            type="button"
                            onClick={() => onChangeDoctorPhoto?.(d)}
                            className="absolute inset-0 bg-slate-900/65 opacity-0 group-hover:opacity-100 rounded-2xl flex flex-col items-center justify-center text-white transition-all text-[9px] font-black gap-0.5 cursor-pointer shadow-sm"
                            title="ছবি পরিবর্তন বা আপলোড করুন"
                          >
                            <Camera size={16} />
                            <span>ছবি বদলান</span>
                          </button>
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="bg-blue-50 text-blue-700 font-black text-[9px] px-2 py-0.5 rounded-md uppercase tracking-wider border border-blue-200/50">
                              {d.specialty}
                            </span>
                            {d.availableToday && (
                              <span className="bg-emerald-50 text-emerald-700 font-black text-[9px] px-2 py-0.5 rounded-md uppercase tracking-wider flex items-center gap-1 border border-emerald-200/50">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                আজ চেম্বার খোলা
                              </span>
                            )}
                            {d.isVideoConsultant && (
                              <span className="bg-purple-50 text-purple-700 font-black text-[9px] px-2 py-0.5 rounded-md uppercase tracking-wider border border-purple-200/50">
                                📹 ভিডিও কল
                              </span>
                            )}
                          </div>

                          <h3 className="font-black text-base text-slate-900 leading-snug truncate">
                            {d.name}
                          </h3>
                          <p className="text-[10px] font-bold text-slate-600 leading-relaxed bg-slate-50 p-2 rounded-xl border border-slate-100 line-clamp-2">
                            {d.degree || 'কোনো পদবী উল্লেখ নেই'}
                          </p>

                          {chambers.length > 0 && (
                            <div className="pt-2 space-y-1">
                              {chambers.map(c => (
                                <div key={c?.id} className="flex items-center gap-1 text-[10px] font-bold text-slate-700">
                                  <Building size={12} className="text-blue-600 shrink-0" />
                                  <span className="truncate">{c?.name} - <span className="text-slate-400">{c?.address}</span></span>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[10px] font-bold text-slate-500">
                            {d.schedule && (
                              <span className="flex items-center gap-1 text-slate-700">
                                <Clock size={11} className="text-amber-600 shrink-0" /> {d.schedule}
                              </span>
                            )}
                            {d.consultationFee !== undefined && (
                              <span className="flex items-center gap-1 font-black text-emerald-700">
                                💳 ফি: ৳{d.consultationFee}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons for Edit & Delete */}
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[9px] font-mono text-slate-400">ID: {d.id}</span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button 
                            type="button"
                            onClick={() => onChangeDoctorPhoto?.(d)} 
                            className="px-3 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-xs active:scale-95 cursor-pointer"
                            title="ছবি পরিবর্তন বা আপলোড করুন"
                          >
                            <Camera size={13} /> ছবি আপলোড
                          </button>
                          <button 
                            onClick={() => onEdit('doctor', d)} 
                            className="px-3.5 py-2 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
                          >
                            <span>✏️</span> এডিট তথ্য
                          </button>
                          <button 
                            onClick={() => onDelete('doctor', d.id)} 
                            className="px-3 py-2 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
                          >
                            <X size={13} /> মুছুন
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeSubTab === 'hospitals' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
            <div className="flex justify-between items-center">
               <h2 className="text-lg font-black text-slate-800 uppercase tracking-tight">Clinics List</h2>
               <Button onClick={() => onAdd('hospital')} variant="success" className="px-6 py-2 rounded-xl text-[10px]">Add New</Button>
            </div>
            <div className="space-y-4">
              {hospitals.map(h => (
                <div key={h.id} className="bg-white p-4 rounded-[32px] border border-slate-100 flex justify-between items-center shadow-sm">
                  <div className="flex items-center gap-4">
                    <img 
                      src={h.image || 'https://images.unsplash.com/photo-1587351021759-3e566b6af7cc?w=400&auto=format&fit=crop&q=80'} 
                      className="w-12 h-12 rounded-2xl object-cover" 
                      referrerPolicy="no-referrer" 
                      alt={h.name}
                    />
                    <div>
                      <p className="text-sm font-black text-slate-800 leading-tight">{h.name}</p>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">{h.address}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => onEdit('hospital', h)} className="p-2 bg-slate-100 rounded-xl text-slate-600 hover:bg-blue-100 hover:text-blue-600 transition-all"><Zap size={14} /></button>
                    <button onClick={() => onDelete('hospital', h.id)} className="p-2 bg-slate-100 rounded-xl text-slate-600 hover:bg-red-100 hover:text-red-600 transition-all"><X size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeSubTab === 'billing' && (
          <div className="animate-in fade-in slide-in-from-right-4">
            <AdminLabBillBuilder hospitals={hospitals} />
          </div>
        )}

        {activeSubTab === 'labtests' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            {/* Master Control: Only ONE single button for ON and OFF all tests */}
            <div className={`p-6 sm:p-7 rounded-[32px] border-2 shadow-lg transition-all flex flex-col md:flex-row justify-between items-start md:items-center gap-5 ${
              isLabTestsServiceEnabled 
                ? 'bg-gradient-to-br from-emerald-900 via-teal-950 to-slate-900 text-white border-emerald-500/50 shadow-emerald-950/30' 
                : 'bg-gradient-to-br from-rose-950 via-red-950 to-slate-950 text-white border-rose-500/50 shadow-rose-950/30'
            }`}>
              <div className="space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-2 bg-white/10 px-3.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider backdrop-blur-md">
                  <span className={`w-2.5 h-2.5 rounded-full ${isLabTestsServiceEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
                  মাস্টার কন্ট্রোল সুইচ (একক বাটন)
                </div>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
                  {isLabTestsServiceEnabled 
                    ? '🟢 সকল টেস্ট পাবলিক ও চালু রয়েছে (ALL TESTS ON)' 
                    : '🔴 সকল টেস্ট সম্পূর্ণ বন্ধ রয়েছে (ALL TESTS OFF)'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-200 font-medium leading-relaxed">
                  {isLabTestsServiceEnabled 
                    ? 'অ্যাপের সাধারণ ভিজিটররা বর্তমানে সকল প্রকার ল্যাব টেস্ট দেখতে পাচ্ছেন ও অর্ডার করতে পারছেন। সব টেস্ট একসাথে বন্ধ করতে পাশের বাটনে ক্লিক করুন।' 
                    : 'বর্তমানে সাধারণ ব্যবহারকারীদের জন্য সব ধরনের টেস্ট বন্ধ রাখা হয়েছে। এক ক্লিকে পুনরায় সকল টেস্ট পাবলিক করতে পাশের বাটনে চাপুন।'}
                </p>
              </div>

              {/* শুধুমাত্র একটি বাটন অন এবং অফ করার জন্য */}
              <button
                type="button"
                onClick={() => onToggleGlobalLabTestsService && onToggleGlobalLabTestsService(!isLabTestsServiceEnabled)}
                className={`px-7 py-3.5 rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider flex items-center gap-2.5 shadow-xl active:scale-95 transition-all shrink-0 select-none ${
                  isLabTestsServiceEnabled
                    ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-900/50 hover:shadow-rose-800'
                    : 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-900/50 hover:shadow-emerald-800 animate-pulse'
                }`}
              >
                {isLabTestsServiceEnabled ? (
                  <>
                    <span className="text-base">🔴</span>
                    <span>সকল টেস্ট অফ করুন (Turn OFF)</span>
                  </>
                ) : (
                  <>
                    <span className="text-base">🟢</span>
                    <span>সকল টেস্ট অন করুন (Turn ON)</span>
                  </>
                )}
              </button>
            </div>

            {/* Quick Coupon Management Banner */}
            <div className="bg-gradient-to-r from-pink-50 via-purple-50 to-blue-50 p-5 rounded-[28px] border border-pink-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-pink-100 text-pink-600 flex items-center justify-center font-black shrink-0">
                  <Tag size={24} />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900">
                    🎟️ টেস্ট অর্ডারের জন্য শতকরা ডিসকাউন্ট কুপন কোড
                  </h4>
                  <p className="text-xs text-slate-600 font-medium">
                    এডমিন প্যানেল থেকে কুপন কোড (যেমন: TEST20, NILPHA15) তৈরি ও শতকরা (%) ছাড় নিয়ন্ত্রণ করুন।
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubTab('coupons')}
                className="px-5 py-2.5 bg-pink-600 hover:bg-pink-700 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-sm transition-all shrink-0"
              >
                কুপন পরিচালনা করুন →
              </button>
            </div>

            {/* Header, Stats & Bulk Action Controls */}
            <div className="bg-white p-5 sm:p-6 rounded-[28px] border border-slate-100 shadow-sm space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-4">
                <div>
                  <h2 className="text-lg font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                    🧪 ল্যাব টেস্ট তালিকা ও স্ট্যাটাস নিয়ন্ত্রণ ({labTests.length} টি)
                  </h2>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    <span className="text-xs font-bold text-slate-500">মোট: {labTests.length} টি</span>
                    <span className="text-slate-300">•</span>
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      🟢 চালু / পাবলিক: {labTests.filter(t => t.isActive !== false).length} টি
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                      🔴 বন্ধ (OFF): {labTests.filter(t => t.isActive === false).length} টি
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {onToggleAllTests && (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleAllTests(true)}
                        className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded-2xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
                        title="এক ক্লিকে সকল টেস্ট চালু ও পাবলিক করুন"
                      >
                        <span>🟢 সব টেস্ট ON করুন</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleAllTests(false)}
                        className="px-3.5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-2xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
                        title="এক ক্লিকে সকল টেস্ট সাময়িক বন্ধ (OFF) করুন"
                      >
                        <span>🔴 সব টেস্ট OFF করুন</span>
                      </button>
                    </>
                  )}
                  <Button onClick={() => onAdd('lab_test')} variant="success" className="px-5 py-2.5 rounded-2xl text-xs font-black shadow-md">
                    + Add New Test
                  </Button>
                </div>
              </div>

              {/* Search & Filter Bar */}
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <input
                    type="text"
                    value={adminTestSearch}
                    onChange={(e) => setAdminTestSearch(e.target.value)}
                    placeholder="🔍 টেস্টের নাম, ক্যাটাগরি বা হাসপাতাল দিয়ে খুঁজুন..."
                    className="w-full pl-3.5 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition-all"
                  />
                  {adminTestSearch && (
                    <button
                      type="button"
                      onClick={() => setAdminTestSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'all', label: `সকল (${labTests.length})` },
                    { id: 'active', label: `🟢 চালু (${labTests.filter(t => t.isActive !== false).length})` },
                    { id: 'inactive', label: `🔴 বন্ধ (${labTests.filter(t => t.isActive === false).length})` },
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAdminTestStatusFilter(f.id as any)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black shrink-0 transition-all ${
                        adminTestStatusFilter === f.id
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tests List with Individual ON/OFF Controls */}
            <div className="space-y-3">
              {adminFilteredLabTests.length === 0 ? (
                <div className="p-12 text-center bg-white rounded-[28px] border border-slate-100 shadow-sm space-y-2">
                  <div className="text-3xl">🧪</div>
                  <p className="text-sm font-black text-slate-500">কোনো ল্যাব টেস্ট খুঁজে পাওয়া যায়নি</p>
                  <p className="text-xs text-slate-400">অনুসন্ধান ফিল্টার পরিবর্তন করুন অথবা নতুন টেস্ট যুক্ত করুন।</p>
                </div>
              ) : (
                adminFilteredLabTests.map(t => {
                  const finalPrice = t.discountPrice || t.price;
                  const isItemActive = t.isActive !== false;
                  return (
                    <div
                      key={t.id}
                      className={`p-4 rounded-[28px] border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 shadow-sm transition-all ${
                        isItemActive
                          ? 'bg-white border-slate-100 hover:border-slate-200'
                          : 'bg-rose-50/30 border-rose-200/70'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center text-lg shrink-0 ${
                            isItemActive ? 'bg-blue-50 text-blue-600' : 'bg-rose-100 text-rose-500'
                          }`}
                        >
                          <Microscope size={20} />
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className={`text-sm font-black leading-tight ${isItemActive ? 'text-slate-800' : 'text-slate-600 line-through decoration-rose-300'}`}>
                              {t.name}
                            </p>
                            <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${
                              isItemActive 
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200' 
                                : 'bg-rose-100 text-rose-800 border-rose-200'
                            }`}>
                              {isItemActive ? '🟢 পাবলিক (ON)' : '🔴 বন্ধ (OFF)'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[10px] flex-wrap">
                            <span className="text-blue-600 font-bold uppercase tracking-wider">
                              ৳{finalPrice} {t.discountPrice && <span className="line-through text-slate-400 font-normal">৳{t.price}</span>} ({t.category || 'Pathology'})
                            </span>
                            {t.hospital_name && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-slate-500 font-bold">🏥 {t.hospital_name}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        {/* Individual ON / OFF Button */}
                        <button
                          type="button"
                          onClick={() => onToggleTestActive && onToggleTestActive(t)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-sm active:scale-95 border ${
                            isItemActive
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300'
                          }`}
                          title={isItemActive ? "ক্লিক করে এই টেস্টটি বন্ধ (OFF) করুন" : "ক্লিক করে এই টেস্টটি পাবলিক (ON) করুন"}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${isItemActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                          <span>{isItemActive ? 'চালু (ON)' : 'বন্ধ (OFF)'}</span>
                        </button>

                        <button
                          onClick={() => onEdit('lab_test', t)}
                          className="p-2.5 bg-slate-100 rounded-xl text-slate-600 hover:bg-blue-100 hover:text-blue-600 transition-all"
                          title="Edit Test"
                        >
                          <Zap size={14} />
                        </button>
                        <button
                          onClick={() => onDelete('lab_test', t.id)}
                          className="p-2.5 bg-slate-100 rounded-xl text-slate-600 hover:bg-red-100 hover:text-red-600 transition-all"
                          title="Delete Test"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Coupons Management Subtab */}
        {activeSubTab === 'coupons' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            <CouponManager profiles={profiles} onCouponsUpdated={onCouponsUpdated} />
          </div>
        )}

        {activeSubTab === 'orders' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white p-5 rounded-3xl border border-slate-100 shadow-sm">
              <div>
                <h2 className="text-lg font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                  📦 অর্ডার ও পেমেন্ট রিকোয়েস্ট তালিকা ({orders.length})
                </h2>
                <p className="text-[11px] text-slate-500 font-bold mt-0.5">
                  সকল অনলাইন/ক্যাশ অর্ডার রিভিউ করুন এবং একসেপ্ট (Accept) বা ডিনাই (Deny) করুন।
                </p>
              </div>
              <button
                onClick={() => onRefreshAdminData && onRefreshAdminData()}
                className="px-3.5 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-2xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0"
              >
                🔄 রিফ্রেশ তালিকা
              </button>
            </div>

            {orders.length === 0 ? (
              <div className="text-center py-20 space-y-4 bg-white rounded-3xl border border-slate-100 shadow-sm">
                <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-300">
                  <MessageSquare size={32} />
                </div>
                <p className="text-sm font-black text-slate-400 uppercase tracking-widest">কোনো অর্ডার পাওয়া যায়নি</p>
                <p className="text-[10px] text-slate-400 font-medium max-w-xs mx-auto">ব্যবহারকারীরা হোম সার্ভিস বা টেস্ট অর্ডার করলে এখানে সরাসরি জমা হবে।</p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map(order => {
                  const statusBadgeColor = 
                    order.status === 'verified' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                    order.status === 'completed' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                    order.status === 'cancelled' ? 'bg-rose-100 text-rose-800 border-rose-200' :
                    'bg-amber-100 text-amber-800 border-amber-200';

                  const statusLabel = 
                    order.status === 'verified' ? '✅ একসেপ্টেড (Verified)' :
                    order.status === 'completed' ? '🎉 সম্পন্ন (Completed)' :
                    order.status === 'cancelled' ? '❌ ডিনাই / বাতিল (Cancelled)' :
                    '⏳ পেন্ডিং রিভিউ';

                  const totalPay = (order.amount || 0) + (order.shipping || 0);

                  return (
                    <div key={order.id} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-md space-y-4 text-left">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-100 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider border ${statusBadgeColor}`}>
                              {statusLabel}
                            </span>
                            {order.staff_name && (
                              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200">
                                💼 স্টাফ: {order.staff_name} {order.staff_code ? `(${order.staff_code})` : ''}
                              </span>
                            )}
                            {order.confirmed_by_staff_name && (
                              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                                ✓ কনফার্মকারী স্টাফ: {order.confirmed_by_staff_name} ({order.confirmed_by_staff_code || order.confirmed_by_staff_id})
                              </span>
                            )}
                            <span className="text-[10px] font-mono text-slate-400">ID: {order.id?.substring(0, 8)}</span>
                          </div>
                          <h3 className="text-base font-black text-slate-800 mt-1">
                            👤 সেবা গ্রহীতা: {order.patient_name || order.sender_name}
                          </h3>
                        </div>

                        <div className="text-right">
                          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">সর্বমোট মূল্য:</p>
                          <p className="text-lg font-black text-emerald-600">৳{totalPay} BDT</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-bold text-slate-700 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                        <div className="space-y-1">
                          <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">পণ্যের বিবরণ / সার্ভিস</p>
                          <p className="font-extrabold text-slate-900">📝 {order.item_name}</p>
                          {Array.isArray(order.items) && order.items.length > 0 && (
                            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 space-y-1 mt-1">
                              {order.items.map((it, idx) => (
                                <div key={idx} className="flex justify-between gap-2 text-[10px] font-bold text-slate-700">
                                  <span className={it.category === 'specimen_tube' ? 'text-indigo-700 font-black' : ''}>
                                    {it.category === 'specimen_tube' ? '🧪 ' : `${idx + 1}. `}{it.name} × {it.quantity || 1}
                                  </span>
                                  <span className="font-mono shrink-0">৳{(Number(it.price) || 0) * (Number(it.quantity) || 1)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {order.hospital_name && (
                            <p className="text-[11px] text-blue-600 font-bold">🏥 {order.hospital_name}</p>
                          )}
                          <p className="text-[11px] text-slate-600 pt-1">
                            💰 সার্ভিস ফি: ৳{order.amount} | 🚗 {order.order_type === 'lab_test' && (order.report_delivery_fee || order.sample_collection_fee !== undefined) ? `স্যাম্পল: ৳${order.sample_collection_fee ?? 0} + রিপোর্ট ডেলিভারি: ৳${order.report_delivery_fee ?? 0}` : `ডেলিভারি/ট্রান্সপোর্ট চার্জ: ৳${order.shipping || 0}`}
                          </p>
                          {order.delivery_speed_label && (
                            <p className="text-[10px] text-amber-700 font-black bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 inline-block">
                              ⏱️ ডেলিভারির সময়: {order.delivery_speed_label}
                            </p>
                          )}
                          {order.coupon_code && (
                            <p className="text-[10px] text-pink-600 font-extrabold flex items-center gap-1 bg-pink-50 p-1.5 rounded-lg border border-pink-100">
                              🎟️ কুপন: <span className="font-mono font-black">{order.coupon_code}</span> ({order.coupon_discount_percent}% ছাড় - ৳{order.coupon_discount_amount || 0})
                            </p>
                          )}
                          {(order.commission_shop_name || order.pharmacy_store_name) && (
                            <p className="text-[10px] text-emerald-700 font-extrabold flex items-center gap-1 bg-emerald-50 p-1.5 rounded-lg border border-emerald-200">
                              🏪 ফার্মেসি: {order.commission_shop_name || order.pharmacy_store_name}
                              {typeof order.commission_amount === 'number' && order.commission_amount > 0 && (
                                <span className="ml-1 font-black">(৫% কমিশন: ৳{order.commission_amount})</span>
                              )}
                            </p>
                          )}
                          {order.delivery_distance_label && (
                            <p className="text-[10px] text-indigo-600 font-black">
                              📍 দূরত্ব কাভারেজ: {order.delivery_distance_label}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">গ্রাহকের ঠিকানা ও পেমেন্ট</p>
                          <p className="flex items-center gap-1.5 text-slate-800">
                            📱 মোবাইল: <a href={`tel:${order.sender_contact}`} className="text-blue-600 font-mono underline font-extrabold">{order.sender_contact}</a>
                          </p>
                          <p className="text-slate-800 flex items-start gap-1">
                            <span>📍 ঠিকানা:</span>
                            <span className="font-extrabold text-slate-900">{order.delivery_address || 'ঠিকানা দেওয়া হয়নি'}</span>
                          </p>
                          <p className="text-slate-600 pt-1">
                            💳 পেমেন্ট টাইপ: <span className="font-black uppercase text-indigo-700">{order.payment_type === 'offline' ? '💵 ক্যাশ অন সার্ভিস' : `📱 ${order.payment_method}`}</span>
                          </p>
                          {order.payment_type !== 'offline' && (
                            <p className="text-[11px] font-mono font-black text-rose-600">
                              🔑 TrxID: {order.trx_id}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* 20% Test Discount Subscriber Info & Hospital Notification Banner */}
                      <div className="bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200 p-3.5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                          <span className="bg-indigo-600 text-white text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full flex items-center gap-1 w-fit mb-1 shadow-sm">
                            <CreditCard size={11} /> ২০% টেস্ট ডিসকাউন্ট সাবস্ক্রাইবার যাচাই
                          </span>
                          <p className="text-xs font-black text-indigo-950">
                            {order.subscription_plan_name ? `প্যাকেজ: ${order.subscription_plan_name}` : 'অনলাইন সাবস্ক্রাইবার বা প্যাকেজ গ্রহণকারী'}
                          </p>
                          <p className="text-[10px] text-indigo-700 font-bold mt-0.5">
                            ⚠️ অ্যাডমিন করণীয়: এই টেস্ট অর্ডারের ক্ষেত্রে সংশ্লিষ্ট হাসপাতাল/ল্যাব কর্তৃপক্ষকে ২০% ডিসকাউন্ট প্রযোজ্য রাখার জন্য অবগত করুন।
                          </p>
                        </div>
                        <a
                          href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`[হাসপাতাল নোটিশ] রোগী: ${order.patient_name || order.sender_name}, ফোন: ${order.sender_contact} আমাদের ২০% ডিসকাউন্ট সাবস্ক্রিপশনধারী গ্রাহক। টেস্ট: ${order.item_name} (হাসপাতাল: ${order.hospital_name || 'ল্যাব'}) এর জন্য ২০% ডিসকাউন্ট প্রযোজ্য করতে অনুরোধ করা হচ্ছে।`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black px-3 py-2 rounded-xl flex items-center gap-1.5 shadow-sm shrink-0 active:scale-95 transition-all"
                        >
                          <span>💬 হাসপাতালকে WhatsApp এ জানান</span>
                        </a>
                      </div>

                      {/* Admin Decision Action Buttons */}
                      <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                        <p className="text-[10px] font-bold text-slate-400">
                          যাচাই করে একসেপ্ট করুন বা ডিনাই করুন:
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus && order.id && onUpdateOrderStatus(order.id, 'verified')}
                            disabled={order.status === 'verified'}
                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-1.5 ${
                              order.status === 'verified'
                                ? 'bg-emerald-100 text-emerald-800 cursor-not-allowed opacity-80'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-md shadow-emerald-600/20 active:scale-95'
                            }`}
                          >
                            ✓ একসেপ্ট (Accept)
                          </button>

                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus && order.id && onUpdateOrderStatus(order.id, 'completed')}
                            disabled={order.status === 'completed'}
                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-1.5 ${
                              order.status === 'completed'
                                ? 'bg-blue-100 text-blue-800 cursor-not-allowed opacity-80'
                                : 'bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-600/20 active:scale-95'
                            }`}
                          >
                            🎉 সম্পন্ন (Complete)
                          </button>

                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus && order.id && onUpdateOrderStatus(order.id, 'cancelled')}
                            disabled={order.status === 'cancelled'}
                            className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-1.5 ${
                              order.status === 'cancelled'
                                ? 'bg-rose-100 text-rose-800 cursor-not-allowed opacity-80'
                                : 'bg-rose-600 text-white hover:bg-rose-700 shadow-md shadow-rose-600/20 active:scale-95'
                            }`}
                          >
                            ✕ ডিনাই / বাতিল (Deny)
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeSubTab === 'referrals' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight">Rural Doctors & Referrals ({profiles.filter(p => p.role === UserRole.RURAL_DOCTOR).length})</h2>
            
            {/* Top Stat Cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-slate-900 text-white p-5 rounded-[28px] border border-slate-800 shadow-md">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">মোট পল্লী চিকিৎসক</p>
                <p className="text-2xl font-black text-indigo-400">{profiles.filter(p => p.role === UserRole.RURAL_DOCTOR).length} জন</p>
              </div>
              <div className="bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">মোট নিবন্ধিত রোগী</p>
                <p className="text-2xl font-black text-slate-800">{profiles.filter(p => p.role === UserRole.PATIENT || !p.role || (p.role !== UserRole.ADMIN && p.role !== UserRole.DOCTOR && p.role !== UserRole.RURAL_DOCTOR)).length} জন</p>
              </div>
              <div className="bg-white p-5 rounded-[28px] border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">রেফার করা সিরিয়াল</p>
                <p className="text-2xl font-black text-teal-600">{appointments.filter(a => a.referred_by_code).length} বার</p>
              </div>
              <div className="bg-white p-5 rounded-[28px] border-2 border-emerald-100 bg-emerald-50/20 shadow-sm">
                <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-1">ডাক্তার দেখিয়েছেন (সফল)</p>
                <p className="text-2xl font-black text-emerald-700">{appointments.filter(a => a.referred_by_code && a.status === 'visited').length} জন</p>
              </div>
              <div className="bg-white p-5 rounded-[28px] border-2 border-rose-100 bg-rose-50/20 shadow-sm">
                <p className="text-[10px] font-black text-rose-600 uppercase tracking-widest mb-1">আসেননি বা রিজেক্ট (ব্যর্থ)</p>
                <p className="text-2xl font-black text-rose-700">{appointments.filter(a => a.referred_by_code && a.status === 'absent').length} জন</p>
              </div>
            </div>

            {/* Main Content Grid: 2 Columns */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              
              {/* Left Column: Premium Rural Doctor Registration Form (Specialized Profile Registry) */}
              <div className="lg:col-span-5 bg-gradient-to-br from-indigo-50/50 to-blue-50/30 p-6 rounded-[32px] border-2 border-indigo-100/80 shadow-md space-y-6">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[9px] font-black bg-indigo-600 text-white px-2 py-0.5 rounded-md uppercase tracking-wider">Onboarding System</span>
                    <span className="text-[9px] font-black bg-emerald-500 text-white px-2 py-0.5 rounded-md uppercase tracking-wider">Secure PIN</span>
                  </div>
                  <h3 className="text-base font-black text-slate-800 uppercase tracking-tight mt-2 font-black leading-tight">পল্লী চিকিৎসক অ্যাকাউন্ট ক্রিয়েটর</h3>
                  <p className="text-[11px] text-slate-500 font-bold mt-1">রেফারেল-কোড ব্যবহারকারী চিকিৎসকদের বিশেষ ও পৃথক প্রোফাইল তৈরি করার সিকিউর প্যানেল।</p>
                </div>

                {rdError && (
                  <div className="bg-rose-50 text-rose-600 p-4 rounded-2xl border border-rose-100 text-xs font-bold leading-relaxed">
                    ⚠️ {rdError}
                  </div>
                )}

                {createdRDSuccess ? (
                  <div className="bg-emerald-50 text-emerald-800 p-6 rounded-3xl border border-emerald-100 space-y-4 animate-in zoom-in-95">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black bg-emerald-600 text-white p-1 rounded-full">✓</span>
                      <h4 className="font-extrabold text-sm uppercase tracking-tight">সফলভাবে তৈরি হয়েছে!</h4>
                    </div>
                    <p className="text-[11px] font-bold text-emerald-700">পল্লী চিকিৎসকের লগইন এবং রেফারেল বিবরণী নিচে দেওয়া হলো। এটি কপি করে ওনার সাথে শেয়ার করুন:</p>
                    
                    <div className="bg-white/80 p-4 rounded-2xl border border-emerald-100 text-xs font-bold space-y-2 font-mono text-slate-700">
                      <p>👤 নাম: {createdRDSuccess.name}</p>
                      <p>📱 মোবাইল: {createdRDSuccess.phone}</p>
                      <p>🔑 পাসওয়ার্ড: {createdRDSuccess.pass}</p>
                      <p>🎟️ কোড: {createdRDSuccess.code}</p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <button 
                        onClick={() => {
                          const text = `নিলফা (Nilpha) ডিজিটাল মেডিকেল প্ল্যাটফর্মে আপনার "পল্লী চিকিৎসক" অ্যাকাউন্ট তৈরি করা হয়েছে!\n\nনাম: ${createdRDSuccess.name}\nমোবাইল: ${createdRDSuccess.phone}\nপাসওয়ার্ড: ${createdRDSuccess.pass}\nরেফারেল কোড: ${createdRDSuccess.code}\n\nঅ্যাপ লিঙ্ক: https://nilpha.com`;
                          navigator.clipboard.writeText(text);
                          alert('কপি করা হয়েছে!');
                        }}
                        className="flex-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 py-3 rounded-2xl text-[10px] uppercase font-black tracking-wider transition-all"
                      >
                        📋 বিবরণী কপি করুন
                      </button>
                      <a 
                        href={`https://wa.me/?text=${encodeURIComponent(`নিলফা (Nilpha) ডিজিটাল মেডিকেল প্ল্যাটফর্মে আপনার "পল্লী চিকিৎসক" অ্যাকাউন্ট তৈরি করা হয়েছে!\n\nনাম: ${createdRDSuccess.name}\nমোবাইল: ${createdRDSuccess.phone}\nপাসওয়ার্ড: ${createdRDSuccess.pass}\nরেফারেল কোড: ${createdRDSuccess.code}\n\nঅ্যাপ লিঙ্ক: https://nilpha.com`)}`}
                        target="_blank"
                        referrerPolicy="no-referrer"
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-center py-3 rounded-2xl text-[10px] uppercase font-black tracking-wider transition-all flex items-center justify-center gap-1"
                      >
                        💬 হোয়াটসঅ্যাপ করুন
                      </a>
                    </div>

                    <button 
                      onClick={() => setCreatedRDSuccess(null)}
                      className="w-full text-center text-[10px] font-black uppercase text-indigo-600 hover:underline pt-2 block"
                    >
                      আরেকটি অ্যাকাউন্ট তৈরি করুন
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleCreateRuralDoctor} className="space-y-4">
                    <Input 
                      label="চিকিৎসকের পূর্ণ নাম (Full Name)" 
                      placeholder="যেমন: ডাঃ আব্দুর রহমান" 
                      value={rdName}
                      onChange={setRdName}
                      required
                    />

                    <Input 
                      label="১১ ডিজিটের মোবাইল নম্বর" 
                      placeholder="যেমন: 017xxxxxxxx" 
                      value={rdPhone}
                      onChange={setRdPhone}
                      required
                    />

                    <div className="grid grid-cols-2 gap-4">
                      <Input 
                        label="লগইন পাসওয়ার্ড (PIN)" 
                        placeholder="ন্যূনতম ৬ ডিজিট" 
                        value={rdPass}
                        onChange={setRdPass}
                        required
                      />
                      <Input 
                        label="রেফারেল কোড (Unique RD Code)" 
                        placeholder="যেমন: RD501" 
                        value={rdCode}
                        onChange={setRdCode}
                        required
                      />
                    </div>

                    <div className="bg-slate-100 p-3 rounded-2xl text-[10px] text-slate-500 font-bold leading-relaxed border border-slate-200">
                      💡 **কোড ব্যবহারের নিয়ম**: এই কোডটি ব্যবহার করে রোগীরা স্বয়ংক্রিয়ভাবে অ্যাকাউন্ট খুলতে পারবেন। তাছাড়া পল্লী চিকিৎসক বা এই কোড ব্যবহারকারী রেজিষ্ট্রেশন করলে ওনার প্রোফাইল ও তালিকা আলাদাভাবে ট্র্যাকিং করা যাবে।
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingRD}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white p-4 rounded-2xl font-black text-xs uppercase tracking-wider shadow-md transition-all active:scale-95 disabled:opacity-50"
                    >
                      {isCreatingRD ? 'অ্যাকাউন্ট তৈরি হচ্ছে...' : '➕ চিকিৎসকের বিশেষ অ্যাকাউন্ট তৈরি করুন'}
                    </button>
                  </form>
                )}
              </div>

              {/* Right Column: Leaderboard & Stats */}
              <div className="lg:col-span-7 bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-4">
                <div className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">পল্লী চিকিৎসক লিডারবোর্ড ও ট্র্যাকিং</h3>
                  <span className="text-[10px] font-black text-slate-400 uppercase">Realtime Sync</span>
                </div>

                {/* Rural Doctor Search Bar */}
                <div className="relative">
                  <input
                    type="text"
                    placeholder="🔍 পল্লী চিকিৎসকের নাম, কোড বা মোবাইল নম্বর দিয়ে খুঁজুন..."
                    value={rdSearchQuery}
                    onChange={(e) => setRdSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-4 py-3 pl-10 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-800"
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                    🔍
                  </span>
                  {rdSearchQuery && (
                    <button 
                      type="button"
                      onClick={() => setRdSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-black bg-slate-200 hover:bg-slate-300 text-slate-600 px-2 py-1 rounded-md uppercase transition-all"
                    >
                      CLEAR
                    </button>
                  )}
                </div>

                {filteredRDs.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 space-y-2">
                    <p className="text-xs font-black uppercase tracking-wider">কোনো পল্লী চিকিৎসক পাওয়া যায়নি</p>
                    <p className="text-[10px]">আপনার খোঁজা নাম বা কোডের সাথে মিলছে এমন কোনো পল্লী চিকিৎসক নেই।</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto pr-2 no-scrollbar">
                    {filteredRDs.map((docInfo, idx) => {
                      const referredPList = profiles.filter(p => 
                        (p.referred_by_code || '').trim().toUpperCase() === (docInfo.referral_code || '').trim().toUpperCase()
                      );
                      const referredAppList = appointments.filter(a => 
                        (a.referred_by_code || '').trim().toUpperCase() === (docInfo.referral_code || '').trim().toUpperCase()
                      );
                      const isExpanded = expandedDocId === docInfo.id;
                      
                      return (
                        <div key={docInfo.id || idx} className="py-4 border-b border-slate-50 last:border-none">
                          <div 
                            onClick={() => setExpandedDocId(isExpanded ? null : docInfo.id)}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/50 p-2 rounded-2xl transition-all"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black text-slate-400">#{idx + 1}</span>
                                <h4 className="font-extrabold text-sm text-slate-800">{docInfo.full_name}</h4>
                                <span className="text-[9px] font-black bg-indigo-50 text-indigo-600 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                  Code: {docInfo.referral_code}
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-500 font-bold mt-1">📱 ইউজারনেম: <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">{docInfo.phone || 'N/A'}</span></p>
                              <p className="text-[10px] text-indigo-600 font-bold mt-1">🔑 পাসওয়ার্ড: <span className="font-mono bg-indigo-50 px-1.5 py-0.5 rounded text-indigo-700">{docInfo.created_password || 'N/A'}</span></p>
                              <p className="text-[9px] text-blue-600 font-black mt-2 uppercase tracking-wider">
                                {isExpanded ? '▲ তালিকা বন্ধ করুন' : '▼ নিবন্ধিত রোগী দেখতে ক্লিক করুন'}
                              </p>
                            </div>
                            
                            {/* Stat chips */}
                            <div className="flex gap-2 flex-wrap sm:flex-nowrap">
                              <div className="bg-slate-50/85 px-3 py-2 rounded-2xl border border-slate-100 min-w-[85px] text-center">
                                <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">নিবন্ধিত রোগী</p>
                                <p className="text-xs font-extrabold text-slate-800 mt-1">{referredPList.length} জন</p>
                              </div>
                              <div className="bg-emerald-50/30 px-3 py-2 rounded-2xl border border-emerald-100 min-w-[85px] text-center">
                                <p className="text-[8px] font-black text-emerald-600 uppercase tracking-widest leading-none">কোড বুকিং</p>
                                <p className="text-xs font-extrabold text-emerald-700 mt-1">{referredAppList.length} বার</p>
                              </div>
                              <div className="bg-teal-50/50 px-3 py-2 rounded-2xl border border-teal-100 min-w-[95px] text-center">
                                <p className="text-[8px] font-black text-teal-600 uppercase tracking-widest leading-none">ডাক্তার দেখিয়েছেন</p>
                                <p className="text-xs font-extrabold text-teal-700 mt-1">
                                  {referredAppList.filter(a => a.status === 'visited').length} জন
                                </p>
                              </div>
                              <div className="bg-rose-50/50 px-3 py-2 rounded-2xl border border-rose-100 min-w-[95px] text-center">
                                <p className="text-[8px] font-black text-rose-600 uppercase tracking-widest leading-none">আসেননি/ক্যান্সেল</p>
                                <p className="text-xs font-extrabold text-rose-700 mt-1">
                                  {referredAppList.filter(a => a.status === 'absent').length} জন
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Expanded Patient Referral List & Booking Serials */}
                          {isExpanded && (
                            <div className="mt-3 ml-6 p-5 bg-slate-50/80 rounded-[24px] border border-slate-100/80 space-y-5">
                              {/* Registered Patients Sub-section */}
                              <div className="space-y-3">
                                <h5 className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-left flex items-center justify-between">
                                  <span>📋 {docInfo.full_name}-এর নিবন্ধিত রোগী তালিকা ({referredPList.length} জন)</span>
                                  <span className="bg-indigo-50 text-indigo-600 text-[8px] font-black px-2 py-0.5 rounded-full uppercase">Patients</span>
                                </h5>
                                {referredPList.length === 0 ? (
                                  <p className="text-[10px] text-slate-400 italic font-semibold text-left">কোনো নিবন্ধিত রোগী নেই</p>
                                ) : (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {referredPList.map((pat, pidx) => (
                                      <div key={pat.id || pidx} className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm flex justify-between items-center text-left animate-in fade-in zoom-in-95 duration-200">
                                        <div>
                                          <p className="font-extrabold text-xs text-slate-800">{pat.full_name}</p>
                                          <p className="text-[9px] text-slate-500 font-semibold mt-0.5">📱 {pat.phone || 'N/A'}</p>
                                        </div>
                                        <div className="text-right">
                                          <p className="text-[9px] font-bold text-indigo-600">
                                            🔑 পাসওয়ার্ড: <span className="font-mono bg-indigo-50 px-1.5 py-0.5 rounded text-indigo-700">{pat.created_password || pat.password || '123456'}</span>
                                          </p>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Booked Serials Sub-section */}
                              <div className="space-y-3 pt-3 border-t border-slate-100">
                                <h5 className="text-[10px] font-black text-emerald-600 uppercase tracking-widest text-left flex items-center justify-between">
                                  <span>🩺 রোগীদের বুক করা সিরিয়ালসমূহ ({referredAppList.length} বার)</span>
                                  <span className="bg-emerald-50 text-emerald-600 text-[8px] font-black px-2 py-0.5 rounded-full uppercase">Serials</span>
                                </h5>
                                {referredAppList.length === 0 ? (
                                  <p className="text-[10px] text-slate-400 italic font-semibold text-left">কোনো রোগী এখনো সিরিয়াল বুক করেনি</p>
                                ) : (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {referredAppList.map((app, appidx) => (
                                      <div key={app.id || appidx} className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm space-y-2 text-left animate-in fade-in zoom-in-95 duration-200">
                                        <div className="flex justify-between items-start">
                                          <div>
                                            <p className="font-extrabold text-xs text-slate-800">👨‍⚕️ {app.doctor_name}</p>
                                            <p className="text-[9px] text-blue-600 font-bold uppercase">{app.doctor_specialty}</p>
                                          </div>
                                          <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider ${
                                            app.status === 'visited' 
                                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' 
                                              : app.status === 'absent'
                                                ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                                : 'bg-amber-50 text-amber-700 border border-amber-100'
                                          }`}>
                                            {app.status === 'visited' ? 'ডাক্তার দেখিয়েছেন' : app.status === 'absent' ? 'আসেননি/ক্যান্সেল' : 'পেন্ডিং'}
                                          </span>
                                        </div>
                                        <div className="text-[9px] text-slate-500 font-bold space-y-0.5 bg-slate-50 p-2 rounded-lg">
                                          <p>👤 রোগী: <span className="text-slate-800 font-extrabold">{app.patient_name}</span></p>
                                          <p>📱 ফোন: {app.patient_phone}</p>
                                          <p>📅 তারিখ: {app.date}</p>
                                          {app.problems && <p className="italic text-slate-400">🩺 সমস্যা: "{app.problems}"</p>}
                                        </div>
                                        
                                        {/* Status Update Actions */}
                                        <div className="flex gap-1 pt-1.5 border-t border-slate-100">
                                          <button
                                            type="button"
                                            onClick={() => onUpdateAppointmentStatus?.(app.id, 'visited')}
                                            className={`flex-1 py-1 rounded text-[8px] font-black uppercase tracking-wider transition-all ${
                                              app.status === 'visited'
                                                ? 'bg-emerald-600 text-white font-extrabold'
                                                : 'bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700'
                                            }`}
                                          >
                                            ✓ দেখিয়েছেন
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => onUpdateAppointmentStatus?.(app.id, 'absent')}
                                            className={`flex-1 py-1 rounded text-[8px] font-black uppercase tracking-wider transition-all ${
                                              app.status === 'absent'
                                                ? 'bg-rose-600 text-white font-extrabold'
                                                : 'bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700'
                                            }`}
                                          >
                                            ✕ আসেননি
                                          </button>
                                          {app.status !== 'pending' && (
                                            <button
                                              type="button"
                                              onClick={() => onUpdateAppointmentStatus?.(app.id, 'pending')}
                                              className="px-1.5 py-1 rounded text-[8px] font-black bg-slate-100 hover:bg-slate-200 text-slate-500 transition-all"
                                              title="রিসেট"
                                            >
                                              Reset
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          </div>
        )}

        {activeSubTab === 'patients' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight">রোগী অনুসন্ধান ও সিরিয়াল হিস্ট্রি</h2>
                <p className="text-xs text-slate-500 font-bold mt-1">প্ল্যাটফর্মের সকল রোগীর প্রোফাইল, সংরক্ষিত পাসওয়ার্ড ও সিরিয়াল ট্র্যাকিং করুন।</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="bg-blue-50 text-blue-700 px-3.5 py-2 rounded-2xl border border-blue-100 text-xs font-black">
                  মোট নিবন্ধিত রোগী: {profiles.filter(p => p.role === UserRole.PATIENT || !p.role || (p.role !== UserRole.ADMIN && p.role !== UserRole.DOCTOR && p.role !== UserRole.RURAL_DOCTOR)).length} জন
                </div>
                <button
                  type="button"
                  disabled={isFixingPasswords}
                  onClick={handleFixAllPasswords}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                  title="যেসকল একাউন্টে পাসওয়ার্ড নেই সেগুলোতে ডিফল্ট ১২৩৪৫৬ সেট করুন"
                >
                  {isFixingPasswords ? '⏳ প্রসেসিং...' : '🛡️ খালি পাসওয়ার্ড "123456" ফিক্স করুন'}
                </button>
              </div>
            </div>

            {/* Patient Panel Grid Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              
              {/* Left Column: Search & Results List */}
              <div className="lg:col-span-5 bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-extrabold">রোগী খুঁজুন</h3>
                  
                  {/* Search input */}
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="🔍 রোগীর নাম, ফোন নম্বর বা রেফারেল কোড দিন..."
                      value={patientSearchQuery}
                      onChange={(e) => setPatientSearchQuery(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-4 py-3.5 pl-10 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-slate-800"
                    />
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                      🔍
                    </span>
                    {patientSearchQuery && (
                      <button 
                        type="button"
                        onClick={() => setPatientSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-black bg-slate-200 hover:bg-slate-300 text-slate-600 px-2 py-1 rounded-md uppercase transition-all"
                      >
                        CLEAR
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto pr-2 no-scrollbar space-y-2">
                  {filteredPatients.length === 0 ? (
                    <div className="py-12 text-center text-slate-400">
                      <p className="text-xs font-black uppercase tracking-wider">কোনো রোগী পাওয়া যায়নি</p>
                      <p className="text-[10px]">সঠিক নাম, ১১ ডিজিটের মোবাইল নম্বর বা রেফারেল কোড দিন।</p>
                    </div>
                  ) : (
                    filteredPatients.map((pat, idx) => {
                      const isSelected = selectedPatientId === pat.id;
                      const patAppsCount = appointments.filter(a => a.patient_id === pat.id || a.patient_phone === pat.phone).length;
                      const patPass = pat.created_password || pat.password || '123456';
                      
                      return (
                        <div 
                          key={pat.id || idx}
                          onClick={() => setSelectedPatientId(pat.id)}
                          className={`p-4 rounded-2xl border transition-all cursor-pointer text-left flex justify-between items-center ${
                            isSelected 
                              ? 'bg-blue-500 border-blue-500 text-white shadow-md shadow-blue-500/10' 
                              : 'bg-slate-50 hover:bg-slate-100/70 border-slate-100 text-slate-800'
                          }`}
                        >
                          <div className="space-y-1">
                            <h4 className="font-extrabold text-xs">{pat.full_name}</h4>
                            <p className={`text-[10px] font-bold ${isSelected ? 'text-blue-100' : 'text-slate-500'}`}>
                              📱 {pat.phone || 'N/A'}
                            </p>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <span className={`text-[9px] font-mono font-black px-2 py-0.5 rounded ${
                                isSelected ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                              }`}>
                                🔑 PIN: {patPass}
                              </span>
                            </div>
                            {pat.referred_by_code && (
                              <span className={`inline-block text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                isSelected ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-600'
                              }`}>
                                Ref: {pat.referred_by_code}
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className={`text-[10px] font-black px-2.5 py-1 rounded-xl uppercase tracking-wider ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/60 text-slate-600 font-bold'
                            }`}>
                              {patAppsCount} সিরিয়াল
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Profile details and appointment history */}
              <div className="lg:col-span-7 bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-6">
                <PatientDetailView 
                  profiles={profiles} 
                  selectedPatientId={selectedPatientId} 
                  appointments={appointments} 
                  onUpdateAppointmentStatus={onUpdateAppointmentStatus} 
                  onUpdatePatientPassword={handleUpdatePatientPassword}
                />
              </div>

            </div>
          </div>
        )}

        {activeSubTab === 'quizzes' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4 text-left">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight">ইউটিউব কুইজ প্রতিযোগিতা নিয়ন্ত্রণ প্যানেল</h2>
                <p className="text-xs text-slate-500 font-bold mt-1">নতুন কুইজ তৈরি করুন, সমাধান লিখুন এবং তারিখভিত্তিক কমেন্ট ও অংশগ্রহণকারী লিস্ট দেখুন।</p>
              </div>

              {/* Quiz Panel Mode Switcher */}
              <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200/60 shrink-0">
                <button
                  type="button"
                  onClick={() => setQuizSubTab('manage')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                    quizSubTab === 'manage'
                      ? 'bg-purple-600 text-white shadow-md'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  📝 কুইজ তৈরি ও প্রশ্নাবলি ({quizzes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQuizSubTab('participants')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                    quizSubTab === 'participants'
                      ? 'bg-purple-600 text-white shadow-md'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  📊 তারিখ অনুযায়ী অংশগ্রহণকারী ({submissions.length})
                </button>
              </div>
            </div>

            {quizSubTab === 'manage' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left Column: Create Quiz Form */}
                <div className="lg:col-span-5 bg-white rounded-[32px] p-8 border border-slate-100 shadow-sm space-y-6">
                  <div className="flex items-center gap-2 text-purple-600 font-black text-sm uppercase tracking-wider">
                    <HelpCircle size={18} /> নতুন কুইজ যুক্ত করুন
                  </div>

                  <form 
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newQuizVideoTitle || !newQuizUploadDate || !newQuizQuestion || !newQuizPrizeAmount) {
                        alert("সব আবশ্যক তথ্য সঠিকভাবে পূরণ করুন!");
                        return;
                      }
                      if (onAddQuiz) {
                        await onAddQuiz(newQuizVideoTitle, newQuizUploadDate, newQuizQuestion, Number(newQuizPrizeAmount), newQuizAnswerHint);
                        setNewQuizVideoTitle('');
                        setNewQuizUploadDate('');
                        setNewQuizQuestion('');
                        setNewQuizAnswerHint('');
                        setNewQuizPrizeAmount('50');
                      }
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">ইউটিউব ভিডিও টাইটেল</label>
                      <input 
                        type="text" 
                        placeholder="যেমন: জ্বর ও সর্দি প্রতিকার..."
                        value={newQuizVideoTitle}
                        onChange={(e) => setNewQuizVideoTitle(e.target.value)}
                        className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">ভিডিও আপলোড ডেট (YouTube Upload Date)</label>
                      <input 
                        type="date" 
                        value={newQuizUploadDate}
                        onChange={(e) => setNewQuizUploadDate(e.target.value)}
                        className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">কুইজের প্রশ্ন</label>
                      <textarea 
                        placeholder="ভিডিওর উপর ভিত্তি করে একটি ছোট প্রশ্ন লিখুন..."
                        value={newQuizQuestion}
                        onChange={(e) => setNewQuizQuestion(e.target.value)}
                        rows={3}
                        className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">প্রশ্নের সমাধান / সঠিক উত্তর (ইউজাররা দেখতে পাবে)</label>
                      <input 
                        type="text" 
                        placeholder="যেমন: সঠিক উত্তর খ বা ছোট ব্যাখ্যা..."
                        value={newQuizAnswerHint}
                        onChange={(e) => setNewQuizAnswerHint(e.target.value)}
                        className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
                      />
                      <p className="text-[9px] text-purple-600 font-bold mt-0.5">💡 এই সমাধানটি সকল ইউজার কুইজ কার্ডে দেখতে পারবে।</p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">পুরস্কারের পরিমাণ (টাকা / BDT)</label>
                      <input 
                        type="number" 
                        placeholder="যেমন: ৫০ বা ১০০"
                        value={newQuizPrizeAmount}
                        onChange={(e) => setNewQuizPrizeAmount(e.target.value)}
                        className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs font-bold outline-none focus:border-purple-500 text-slate-800"
                      />
                    </div>

                    <Button type="submit" variant="primary" className="w-full py-4 rounded-[20px] bg-purple-600 hover:bg-purple-700 text-white shadow-lg shadow-purple-500/10 font-black">
                      নতুন কুইজ প্রকাশ করুন
                    </Button>
                  </form>
                </div>

                {/* Right Column: List of Quizzes */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-4">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-extrabold flex items-center gap-2">
                      <HelpCircle size={16} className="text-purple-500" /> প্রকাশিত কুইজ সমূহের তালিকা ({quizzes.length})
                    </h3>

                    {quizzes.length === 0 ? (
                      <p className="text-xs text-slate-400 font-bold text-center py-6">কোনো কুইজ এখনো তৈরি করা হয়নি।</p>
                    ) : (
                      <div className="space-y-3 max-h-[480px] overflow-y-auto no-scrollbar">
                        {quizzes.map((q) => (
                          <div key={q.id} className="p-4 bg-slate-50 border border-slate-100 rounded-2xl space-y-2 text-left">
                            <div className="flex justify-between items-start gap-3">
                              <div>
                                <p className="text-xs font-black text-slate-800">{q.question}</p>
                                <p className="text-[10px] text-slate-400 font-bold mt-1">ভিডিও: <span className="text-slate-600">{q.video_title}</span> • আপলোড ডেট: <span className="text-purple-600 font-extrabold">{q.upload_date}</span></p>
                              </div>
                              <span className="bg-purple-100 text-purple-700 text-[9px] font-black px-2.5 py-1 rounded-full uppercase shrink-0">৳{q.prize_amount} প্রাইজ</span>
                            </div>
                            {q.answer_hint && (
                              <div className="bg-purple-50/70 p-2 rounded-xl text-[10px] font-bold text-purple-900 border border-purple-100">
                                <span className="font-extrabold">💡 সমাধান:</span> {q.answer_hint}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Date-wise Quiz Participants & Comments Tracker View */
              <div className="space-y-6">
                {/* Date Selection Header & Overview */}
                <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white rounded-[32px] p-6 sm:p-8 space-y-6 shadow-xl">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/10 pb-4">
                    <div>
                      <span className="bg-purple-500/30 text-purple-200 text-[9px] font-black px-3 py-1 rounded-full uppercase tracking-wider mb-2 inline-block">
                        ★ তারিখভিত্তিক ট্র্যাকিং
                      </span>
                      <h3 className="text-lg font-black tracking-tight flex items-center gap-2">
                        📅 কুইজ অংশগ্রহণকারী ও কমেন্ট তালিকা
                      </h3>
                      <p className="text-xs text-purple-200 font-bold mt-0.5">
                        নির্দিষ্ট তারিখে কতজন কুইজে কমেন্ট বা উত্তর সাবমিট করেছেন তা সিলেক্ট করে দেখুন।
                      </p>
                    </div>

                    <div className="flex items-center gap-2 bg-white/10 p-2 rounded-2xl border border-white/20">
                      <span className="text-[10px] font-black uppercase text-purple-200 pl-1">তারিখ:</span>
                      <input 
                        type="date"
                        value={selectedQuizDate}
                        onChange={(e) => setSelectedQuizDate(e.target.value)}
                        className="bg-white text-slate-900 text-xs font-black px-3 py-2 rounded-xl outline-none"
                      />
                      <button
                        onClick={() => setSelectedQuizDate(todayISO)}
                        className="bg-purple-500 hover:bg-purple-400 text-white text-[10px] font-black px-3 py-2 rounded-xl transition-all"
                      >
                        আজকে (Today)
                      </button>
                    </div>
                  </div>

                  {/* Date Breakdown Quick Badges */}
                  <div className="space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                      সাম্প্রতিক তারিখসমূহ ও কমেন্ট সংখ্যা (Date-wise counts):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {Array.from(new Set(submissions.map(s => (s.created_at ? s.created_at.slice(0, 10) : s.upload_date_selected)))).map(d => {
                        const countForDate = submissions.filter(s => (s.created_at ? s.created_at.slice(0, 10) : s.upload_date_selected) === d).length;
                        const isSelected = selectedQuizDate === d;
                        return (
                          <button
                            key={d}
                            onClick={() => setSelectedQuizDate(d)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-amber-400 text-slate-900 shadow-lg scale-105'
                                : 'bg-white/10 text-purple-100 hover:bg-white/20'
                            }`}
                          >
                            <span>📅 {d}</span>
                            <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${isSelected ? 'bg-slate-900 text-white' : 'bg-purple-800 text-purple-200'}`}>
                              {countForDate} জন
                            </span>
                          </button>
                        );
                      })}
                      {submissions.length === 0 && (
                        <span className="text-xs text-purple-300 italic font-bold">এখনো কেউ কুইজে সাবমিট বা কমেন্ট করেনি।</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Filtered Participants List for Selected Date */}
                {(() => {
                  const filteredByDate = submissions.filter(sub => {
                    const subDate = sub.created_at ? sub.created_at.slice(0, 10) : sub.upload_date_selected;
                    return subDate === selectedQuizDate;
                  });

                  return (
                    <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-4">
                      <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                        <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-purple-600"></span>
                          তারিখ: <span className="text-purple-600 font-extrabold">{selectedQuizDate}</span> — মোট কমেন্ট / অংশগ্রহণকারী ({filteredByDate.length} জন)
                        </h4>
                        <span className="text-[10px] text-slate-400 font-bold">
                          {filteredByDate.length > 0 ? `${filteredByDate.length} জন ডাটা পাওয়া গেছে` : 'কেউ অংশগ্রহণ করেনি'}
                        </span>
                      </div>

                      {filteredByDate.length === 0 ? (
                        <div className="py-12 text-center bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                          <p className="text-3xl">📭</p>
                          <p className="text-xs font-black text-slate-500 uppercase tracking-wider">
                            এই নির্বাচিত তারিখে ({selectedQuizDate}) কেউ কুইজে কমেন্ট বা অংশগ্রহণ করেনি।
                          </p>
                          <p className="text-[10px] text-slate-400 font-bold">
                            অন্য কোনো তারিখ সিলেক্ট করুন অথবা ইউজারদের উত্তর দেওয়া পর্যন্ত অপেক্ষা করুন।
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {filteredByDate.map((sub, idx) => {
                            const targetQuiz = quizzes.find(q => q.id === sub.quiz_id);
                            return (
                              <div key={sub.id || idx} className="p-4 rounded-2xl border border-slate-100 bg-slate-50/80 hover:bg-slate-50 transition-all text-left space-y-3">
                                <div className="flex justify-between items-start gap-2">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 bg-purple-100 text-purple-700 font-black text-xs rounded-xl flex items-center justify-center shrink-0">
                                      #{idx + 1}
                                    </div>
                                    <div>
                                      <p className="text-xs font-black text-slate-800">{sub.user_full_name || 'ইউজার'}</p>
                                      <p className="text-[10px] text-slate-500 font-bold">📱 {sub.user_phone || 'N/A'}</p>
                                    </div>
                                  </div>

                                  <div className="text-right">
                                    <span className={`text-[9px] font-black px-2.5 py-1 rounded-full uppercase inline-block ${
                                      sub.status === 'correct' ? 'bg-emerald-100 text-emerald-700' :
                                      sub.status === 'incorrect' ? 'bg-rose-100 text-rose-700' :
                                      'bg-amber-100 text-amber-700'
                                    }`}>
                                      {sub.status === 'correct' ? 'সঠিক (পেইড)' :
                                       sub.status === 'incorrect' ? 'ভুল উত্তর' : 'অপেক্ষমান'}
                                    </span>
                                    <p className="text-[9px] text-slate-400 font-bold mt-1">
                                      সময়: {sub.created_at ? new Date(sub.created_at).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }) : 'N/A'}
                                    </p>
                                  </div>
                                </div>

                                <div className="bg-white p-3 rounded-xl border border-slate-100 text-xs space-y-1">
                                  <p className="text-[10px] text-slate-400 font-bold">প্রশ্ন: <span className="text-slate-700">{targetQuiz?.question || 'N/A'}</span></p>
                                  <p className="text-[10px] text-slate-400 font-bold">নির্বাচন করা ভিডিও আপলোড ডেট: <span className="text-purple-600 font-black">{sub.upload_date_selected}</span></p>
                                  <p className="text-xs font-black text-slate-800">উত্তর / কমেন্ট: <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">{sub.answer}</span></p>
                                </div>

                                {sub.status === 'pending' && (
                                  <div className="flex gap-2 justify-end pt-1">
                                    <button
                                      onClick={() => onUpdateSubmissionStatus?.(sub.id, 'incorrect', sub.user_id, sub.prize_amount || 50)}
                                      className="bg-rose-100 text-rose-700 hover:bg-rose-200 text-[10px] font-black px-4 py-1.5 rounded-xl transition-all"
                                    >
                                      ✕ ভুল উত্তর
                                    </button>
                                    <button
                                      onClick={() => onUpdateSubmissionStatus?.(sub.id, 'correct', sub.user_id, sub.prize_amount || 50)}
                                      className="bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black px-4 py-1.5 rounded-xl transition-all shadow-md"
                                    >
                                      ✓ সঠিক ও ৳{sub.prize_amount || 50} প্রাইজ প্রদান
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {activeSubTab === 'withdrawals' && (
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 text-left">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight">উইথড্রয়াল রিকোয়েস্ট ম্যানেজমেন্ট</h2>
                <p className="text-xs text-slate-500 font-bold mt-1">ব্যবহারকারীদের জমাকৃত রিওয়ার্ড ব্যালেন্স উত্তোলন (উইথড্র) রিকোয়েস্টসমূহ রিভিউ করুন।</p>
              </div>
              <div className="bg-pink-50 text-pink-700 px-4 py-2 rounded-2xl border border-pink-100 text-xs font-black">
                অপেক্ষমান উইথড্র: {withdrawals.filter(w => w.status === 'pending').length} টি
              </div>
            </div>

            {/* Withdrawals Overview Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase mb-2">Pending Requests</p>
                <p className="text-2xl font-black text-amber-500">
                  ৳{withdrawals.filter(w => w.status === 'pending').reduce((acc, curr) => acc + (curr.amount || 0), 0)}
                </p>
              </div>
              <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase mb-2">Completed Payouts</p>
                <p className="text-2xl font-black text-emerald-600">
                  ৳{withdrawals.filter(w => w.status === 'completed').reduce((acc, curr) => acc + (curr.amount || 0), 0)}
                </p>
              </div>
              <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase mb-2">Total Request Volume</p>
                <p className="text-2xl font-black text-slate-800">
                  ৳{withdrawals.reduce((acc, curr) => acc + (curr.amount || 0), 0)}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm text-left">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-extrabold mb-4">
                উত্তোলনের আবেদনসমূহের তালিকা
              </h3>

              {withdrawals.length === 0 ? (
                <p className="text-xs text-slate-400 font-bold text-center py-10">কোনো উইথড্রয়াল আবেদন পাওয়া যায়নি।</p>
              ) : (
                <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2 no-scrollbar">
                  {withdrawals.map((wd) => (
                    <div key={wd.id} className="p-4 rounded-2xl border border-slate-100 bg-slate-50 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-left">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-black text-slate-800">{wd.user_full_name || 'ইউজার'}</p>
                            {wd.is_staff_withdrawal && (
                              <span className="text-[9px] font-black bg-violet-100 text-violet-800 border border-violet-200 px-2 py-0.5 rounded-full">
                                💼 স্টাফ কমিশন উইথড্র {wd.staff_code ? `(${wd.staff_code})` : ''} {wd.designation ? `• ${wd.designation}` : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-[9px] text-slate-400 font-bold">ফোন নম্বর: {wd.user_phone || 'N/A'}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`text-[10px] font-black px-3 py-1 rounded-xl uppercase ${
                            wd.method === 'bkash' ? 'bg-pink-100 text-pink-700' : 'bg-orange-100 text-orange-700'
                          }`}>
                            {wd.method === 'bkash' ? 'bKash' : 'Nagad'}
                          </span>
                          <span className={`text-[9px] font-black px-2.5 py-1 rounded-full uppercase ${
                            wd.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                            wd.status === 'rejected' ? 'bg-rose-100 text-rose-700' :
                            'bg-amber-100 text-amber-700 animate-pulse'
                          }`}>
                            {wd.status === 'completed' ? 'সফল (Paid)' :
                             wd.status === 'rejected' ? 'বাতিল' : 'অপেক্ষমান'}
                          </span>
                        </div>
                      </div>

                      <div className="bg-white p-3 rounded-xl border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left">
                        <div className="text-xs font-black text-slate-700">
                          হিসাব নম্বর: <span className="font-mono text-blue-600 bg-slate-100 px-2 py-1 rounded-md">{wd.account_number}</span>
                        </div>
                        <div className="text-xs font-black text-slate-800">
                          উত্তোলন পরিমাণ: <span className="text-emerald-600 text-sm font-extrabold">৳{wd.amount} টাকা</span>
                        </div>
                        <div className="text-[9px] text-slate-400 font-bold">
                          তারিখ: {wd.created_at ? new Date(wd.created_at).toLocaleString('bn-BD') : 'N/A'}
                        </div>
                      </div>

                      {wd.status === 'pending' && (
                        <div className="flex gap-2 justify-end pt-2">
                          <button
                            onClick={() => onUpdateWithdrawalStatus?.(wd.id, 'rejected', wd.user_id, wd.amount)}
                            className="bg-rose-100 text-rose-700 hover:bg-rose-200 text-[10px] font-black px-4 py-2.5 rounded-xl transition-all"
                          >
                            ✕ রিকোয়েস্ট বাতিল করুন (রিফান্ড)
                          </button>
                          <button
                            onClick={() => onUpdateWithdrawalStatus?.(wd.id, 'completed', wd.user_id, wd.amount)}
                            className="bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black px-4 py-2.5 rounded-xl shadow-md shadow-emerald-500/10 transition-all"
                          >
                            ✓ টাকা পাঠানো হয়েছে (সম্পূর্ণ করুন)
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeSubTab === 'free_doctors' && (
          <FreeDoctorClaimSection profile={profile} isAdmin={true} whatsappNumber={WHATSAPP_NUMBER} />
        )}

        {activeSubTab === 'maternity_donation' && (
          <MaternityDonationSection profile={profile} isAdmin={true} whatsappNumber={WHATSAPP_NUMBER} />
        )}

        {activeSubTab === 'subscriptions' && (
          <SubscriptionSection profile={profile} isAdmin={true} whatsappNumber={WHATSAPP_NUMBER} profiles={profiles} onRefreshData={onRefreshAdminData} />
        )}

        {activeSubTab === 'doctor_portal' && (
          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 text-left">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-teal-900 via-slate-900 to-indigo-950 p-6 sm:p-8 rounded-[32px] text-white shadow-xl flex flex-col md:flex-row justify-between md:items-center gap-6">
              <div>
                <span className="bg-teal-400 text-slate-950 font-black text-[10px] uppercase px-3 py-1 rounded-full flex items-center gap-1.5 w-fit mb-2 shadow-sm">
                  <Stethoscope size={12} /> ডক্টর একাউন্ট ও ডিজিটাল প্রেসক্রিপশন পোর্টাল
                </span>
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  👨‍⚕️ ডক্টর একাউন্টস ও লাইভ কনসালটেশন পোর্টাল
                </h2>
                <p className="text-xs text-teal-200 font-bold mt-1 max-w-xl">
                  বিশেষজ্ঞ চিকিৎসকদের আলাদা লগইন অ্যাকাউন্ট তৈরি করুন, তাদের BMDC নম্বর ও স্পেশালিটি সেট করুন এবং ডিজিটাল প্রেসক্রিপশন পোর্টাল পরিচালনা করুন।
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDoctorForPortalPreview(profile);
                    setDocPortalPreviewOpen(!docPortalPreviewOpen);
                  }}
                  className={`px-5 py-3.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 shadow-lg active:scale-95 ${
                    docPortalPreviewOpen
                      ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                      : 'bg-teal-500 text-white hover:bg-teal-400 shadow-teal-500/20'
                  }`}
                >
                  <Stethoscope size={16} />
                  {docPortalPreviewOpen ? '✕ প্রিভিউ বন্ধ করুন' : '🩺 লাইভ ডক্টর পোর্টাল প্রিভিউ দেখুন'}
                </button>
              </div>
            </div>

            {/* Live Doctor Portal Embedded View if toggled */}
            {docPortalPreviewOpen && (
              <div className="border-4 border-teal-500 rounded-[36px] overflow-hidden shadow-2xl bg-slate-900 p-2 sm:p-4">
                <div className="bg-teal-800/60 p-4 rounded-2xl text-white flex justify-between items-center mb-4">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 bg-emerald-400 rounded-full animate-ping" />
                    <span className="text-xs font-black uppercase tracking-wider">
                      লাইভ ডক্টর পোর্টাল মোড: {selectedDoctorForPortalPreview?.full_name || profile.full_name}
                    </span>
                  </div>
                  <button
                    onClick={() => setDocPortalPreviewOpen(false)}
                    className="bg-white/20 hover:bg-white/30 text-white text-xs font-black px-3 py-1.5 rounded-xl transition-all"
                  >
                    ✕ বন্ধ করুন
                  </button>
                </div>
                <DoctorPortal
                  currentProfile={selectedDoctorForPortalPreview || profile}
                  doctorsList={doctors}
                  labTestsList={labTests}
                  onLogout={() => setDocPortalPreviewOpen(false)}
                />
              </div>
            )}

            {/* Grid for Create Doctor Account + List of Doctor Accounts */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Create Doctor Account Form */}
              <div className="lg:col-span-5 bg-white rounded-[32px] p-6 sm:p-8 border border-slate-100 shadow-sm space-y-6">
                <div className="flex items-center gap-2.5 text-teal-700 font-black text-sm uppercase tracking-wider border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-xl bg-teal-100 flex items-center justify-center text-teal-700">
                    <Plus size={18} />
                  </div>
                  <span>নতুন ডক্টর অ্যাকাউন্ট তৈরি করুন</span>
                </div>

                {createdDocSuccess && (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2 text-xs">
                    <p className="font-black text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 size={16} className="text-emerald-600" /> ডক্টর অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!
                    </p>
                    <div className="bg-white p-3 rounded-xl border border-emerald-200 font-mono text-[11px] space-y-1">
                      <p>👤 <strong>নাম:</strong> {createdDocSuccess.name}</p>
                      <p>📱 <strong>লগইন নম্বর/আইডি:</strong> {createdDocSuccess.phone}</p>
                      <p>🔑 <strong>পাসওয়ার্ড:</strong> {createdDocSuccess.pass}</p>
                      <p>🩺 <strong>BMDC রেজি নং:</strong> {createdDocSuccess.bmdc}</p>
                      <p>🏷️ <strong>স্পেশালিটি:</strong> {createdDocSuccess.specialty}</p>
                    </div>
                    <p className="text-[10px] text-emerald-700 font-bold">
                      💡 চিকিৎসক তার মোবাইল নম্বর ও এই পাসওয়ার্ড ব্যবহার করে সরাসরি অ্যাপে লগইন করতে পারবেন।
                    </p>
                  </div>
                )}

                {docCreateError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{docCreateError}</span>
                  </div>
                )}

                <form onSubmit={handleCreateDoctorAccount} className="space-y-4 text-xs font-bold text-slate-700">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      ডাক্তারের পুরো নাম (Title সহ) *
                    </label>
                    <input
                      type="text"
                      value={docName}
                      onChange={e => setDocName(e.target.value)}
                      placeholder="যেমন: ডা. মোঃ রফিকুল ইসলাম (Dr. Md Rafiqul Islam)"
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        মোবাইল নম্বর (লগইন আইডি) *
                      </label>
                      <input
                        type="tel"
                        value={docPhone}
                        onChange={e => setDocPhone(e.target.value)}
                        placeholder="017xxxxxxxx"
                        maxLength={11}
                        className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        লগইন পাসওয়ার্ড *
                      </label>
                      <input
                        type="text"
                        value={docPass}
                        onChange={e => setDocPass(e.target.value)}
                        placeholder="123456"
                        className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        BMDC রেজিস্ট্রেশন নম্বর
                      </label>
                      <input
                        type="text"
                        value={docBmdc}
                        onChange={e => setDocBmdc(e.target.value)}
                        placeholder="যেমন: A-10824"
                        className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        কনসালটেশন ফি (টাকা)
                      </label>
                      <input
                        type="number"
                        value={docFee}
                        onChange={e => setDocFee(e.target.value)}
                        placeholder="500"
                        className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      বিশেষজ্ঞ বিষয় / বিভাগ (Specialty)
                    </label>
                    <select
                      value={docSpecialty}
                      onChange={e => setDocSpecialty(e.target.value)}
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                    >
                      <option value="মেডিসিন বিশেষজ্ঞ (Medicine)">মেডিসিন বিশেষজ্ঞ (Medicine)</option>
                      <option value="হৃদরোগ ও কার্ডিওলজি (Cardiology)">হৃদরোগ ও কার্ডিওলজি (Cardiology)</option>
                      <option value="গাইনী ও প্রসূতিরোগ (Gynecology & Obstetrics)">গাইনী ও প্রসূতিরোগ (Gynecology & Obstetrics)</option>
                      <option value="শিশু ও কিশোর রোগ বিশেষজ্ঞ (Pediatrics)">শিশু ও কিশোর রোগ বিশেষজ্ঞ (Pediatrics)</option>
                      <option value="অর্থোপেডিক ও হাড়-জোড়া (Orthopedics)">অর্থোপেডিক ও হাড়-জোড়া (Orthopedics)</option>
                      <option value="দন্তরোগ ও ডেন্টাল সার্জন (Dentistry)">দন্তরোগ ও ডেন্টাল সার্জন (Dentistry)</option>
                      <option value="চর্ম, এলার্জি ও যৌনরোগ (Dermatology & Venereology)">চর্ম, এলার্জি ও যৌনরোগ (Dermatology & Venereology)</option>
                      <option value="নাক, কান ও গলা বিশেষজ্ঞ (ENT)">নাক, কান ও গলা বিশেষজ্ঞ (ENT)</option>
                      <option value="চক্ষুরোগ বিশেষজ্ঞ (Ophthalmology)">চক্ষুরোগ বিশেষজ্ঞ (Ophthalmology)</option>
                      <option value="কিডনি ও মূত্ররোগ (Nephrology / Urology)">কিডনি ও মূত্ররোগ (Nephrology / Urology)</option>
                      <option value="জেনারেল ও ল্যাপারোস্কোপিক সার্জারি (Surgery)">জেনারেল ও ল্যাপারোস্কোপিক সার্জারি (Surgery)</option>
                      <option value="পুষ্টি ও ডায়াবেটিস (Nutrition / Diabetology)">পুষ্টি ও ডায়াবেটিস (Nutrition / Diabetology)</option>
                      <option value="সোনোলজিস্ট ও আল্ট্রাসনোগ্রাফি (Sonologist)">সোনোলজিস্ট ও আল্ট্রাসনোগ্রাফি (Sonologist)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      ডিগ্রি ও শিক্ষাগত যোগ্যতা
                    </label>
                    <input
                      type="text"
                      value={docDegree}
                      onChange={e => setDocDegree(e.target.value)}
                      placeholder="যেমন: MBBS, BCS (Health), FCPS / MD"
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      হাসপাতাল / চেম্বারের ঠিকানা
                    </label>
                    <input
                      type="text"
                      value={docChamber}
                      onChange={e => setDocChamber(e.target.value)}
                      placeholder="যেমন: নীলফামারী আধুনিক ডিজিটাল হেলথ সেন্টার"
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-teal-600 focus:bg-white transition-all"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="videoConsultantToggle"
                      checked={docIsVideo}
                      onChange={e => setDocIsVideo(e.target.checked)}
                      className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500 border-slate-300"
                    />
                    <label htmlFor="videoConsultantToggle" className="text-xs font-bold text-slate-700 cursor-pointer">
                      📹 অনলাইন ভিডিও ও ডিজিটাল কনসালট্যান্ট হিসেবে নিযুক্ত করুন
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingDoc}
                    className="w-full py-4 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-teal-600/20 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isCreatingDoc ? (
                      <>
                        <RefreshCw size={16} className="animate-spin" /> অ্যাকাউন্ট তৈরি হচ্ছে...
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={16} /> ডাক্তার অ্যাকাউন্ট তৈরি করুন
                      </>
                    )}
                  </button>
                </form>
              </div>

              {/* Right Column: List of Doctor Accounts */}
              <div className="lg:col-span-7 bg-white rounded-[32px] p-6 sm:p-8 border border-slate-100 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                      <Stethoscope size={18} className="text-teal-600" />
                      নিবন্ধিত ডাক্তার অ্যাকাউন্ট তালিকা ({doctorProfiles.length} জন)
                    </h3>
                    <p className="text-xs text-slate-500 font-bold mt-0.5">
                      সকল বিশেষজ্ঞ চিকিৎসকের লগইন তথ্য এবং ডিজিটাল পোর্টাল অ্যাক্সেস
                    </p>
                  </div>

                  {/* Search box */}
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 text-slate-400" size={14} />
                    <input
                      type="text"
                      value={doctorAccountSearch}
                      onChange={e => setDoctorAccountSearch(e.target.value)}
                      placeholder="নাম বা মোবাইল নম্বর দিয়ে খুঁজুন..."
                      className="pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-teal-600 focus:bg-white w-full sm:w-56 transition-all"
                    />
                  </div>
                </div>

                {filteredDoctorProfiles.length === 0 ? (
                  <div className="text-center py-16 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                    <p className="text-3xl">👨‍⚕️</p>
                    <p className="text-xs font-black text-slate-600">কোনো ডক্টর অ্যাকাউন্ট পাওয়া যায়নি।</p>
                    <p className="text-[10px] text-slate-400 font-bold">
                      বাম পাশের ফর্ম ব্যবহার করে প্রথম ডক্টর অ্যাকাউন্ট তৈরি করুন।
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 max-h-[700px] overflow-y-auto pr-1 no-scrollbar">
                    {filteredDoctorProfiles.map((docP, idx) => {
                      const matchedDoctorDoc = doctors.find(d => d.phone === docP.phone || d.name === docP.full_name);

                      return (
                        <div
                          key={docP.id || idx}
                          className="bg-slate-50/80 hover:bg-slate-50 p-5 rounded-2xl border border-slate-200/80 transition-all space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-slate-200/60 pb-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 font-black text-sm flex items-center justify-center shrink-0 shadow-sm">
                                👨‍⚕️
                              </div>
                              <div>
                                <h4 className="font-black text-sm text-slate-900 flex items-center gap-1.5">
                                  {docP.full_name}
                                </h4>
                                <p className="text-xs font-extrabold text-teal-700">
                                  {matchedDoctorDoc?.specialty || 'মেডিসিন ও স্বাস্থ্য বিশেষজ্ঞ'}
                                </p>
                              </div>
                            </div>

                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2.5 py-1 rounded-full uppercase border border-emerald-200">
                              অ্যাক্টিভ ডক্টর
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold text-slate-700 bg-white p-3 rounded-xl border border-slate-100">
                            <div>
                              <p className="text-[10px] text-slate-400 font-black uppercase">লগইন ফোন নম্বর:</p>
                              <p className="font-mono text-blue-600 font-black">{docP.phone}</p>
                            </div>
                            <div>
                              <p className="text-[10px] text-slate-400 font-black uppercase">লগইন পাসওয়ার্ড:</p>
                              <p className="font-mono text-emerald-700 font-black">{docP.created_password || '123456'}</p>
                            </div>
                            {matchedDoctorDoc?.bmdcReg && (
                              <div>
                                <p className="text-[10px] text-slate-400 font-black uppercase">BMDC রেজি নং:</p>
                                <p className="font-mono text-slate-800 font-black">{matchedDoctorDoc.bmdcReg}</p>
                              </div>
                            )}
                            {matchedDoctorDoc?.degree && (
                              <div>
                                <p className="text-[10px] text-slate-400 font-black uppercase">যোগ্যতা/ডিগ্রি:</p>
                                <p className="text-slate-800">{matchedDoctorDoc.degree}</p>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <p className="text-[10px] text-slate-400 font-bold">
                              চেম্বার: {matchedDoctorDoc?.chamber || 'নীলফামারী ডিজিটাল হেলথ সেন্টার'}
                            </p>
                            
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDoctorForPortalPreview(docP);
                                  setDocPortalPreviewOpen(true);
                                }}
                                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
                              >
                                <Stethoscope size={13} />
                                এই পোর্টালে ঢুকুন
                              </button>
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

        {activeSubTab === 'employees' && (
          <AdminEmployeeManager
            profiles={profiles}
            currentAdminProfile={profile}
            orders={orders}
            appointments={appointments}
            subscriptions={subscriptions}
            withdrawals={withdrawals}
            onRefreshData={onRefreshAdminData}
          />
        )}

        {activeSubTab === 'backup' && (
          <AdminBackupExportSection currentProfile={profile} />
        )}
      </div>
    </div>
  );
};

const Input: React.FC<{
  label: string,
  type?: string,
  placeholder?: string,
  value?: string,
  defaultValue?: string,
  onChange?: (val: string) => void,
  required?: boolean,
  className?: string,
  name?: string
}> = ({ label, type = "text", placeholder, value, defaultValue, onChange, required = false, className = "", name }) => (
  <div className={`space-y-1.5 w-full ${className}`}>
    <label className="text-[10px] font-black text-slate-400 uppercase ml-2 tracking-widest">{label}</label>
    <input 
      name={name}
      type={type}
      placeholder={placeholder}
      value={value}
      defaultValue={defaultValue}
      onChange={(e) => onChange ? onChange(e.target.value) : null}
      required={required}
      className="w-full bg-slate-50 border-2 border-transparent focus:border-blue-500 rounded-2xl px-5 py-3 text-sm font-bold text-slate-700 outline-none transition-all placeholder:text-slate-300"
    />
  </div>
);

// --- Todays Doctors Banner Component ---

const TodaysDoctorsBanner: React.FC<{ doctors: Doctor[] }> = ({ doctors }) => {
  const todaysDocs = useMemo(() => doctors.filter(d => d.availableToday), [doctors]);
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (todaysDocs.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % todaysDocs.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [todaysDocs.length]);

  if (todaysDocs.length === 0) return null;

  const currentDoc = todaysDocs[currentIndex];
  const clinic = CLINICS.find(c => c.id === currentDoc.clinics[0]);

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-slate-900 rounded-[32px] p-6 text-white relative overflow-hidden h-44 flex items-center shadow-2xl border border-white/5"
    >
      <div className="absolute top-0 right-0 w-48 h-48 bg-blue-600/30 rounded-full blur-[80px] -mr-10 -mt-10" />
      <div className="absolute bottom-0 left-0 w-32 h-32 bg-emerald-600/20 rounded-full blur-[60px] -ml-5 -mb-5" />
      
      <AnimatePresence mode="wait">
        <motion.div
          key={currentDoc.id}
          initial={{ opacity: 0, x: 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -40 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className="relative z-10 flex items-center justify-between w-full"
        >
          <div className="space-y-2 flex-1 pr-4">
            <div className="flex items-center gap-2">
              <div className="bg-emerald-600 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5 shadow-lg shadow-emerald-900/40">
                <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" /> আজকের ডাক্তার
              </div>
              <div className="bg-white/10 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest backdrop-blur-sm border border-white/10">
                Live Now
              </div>
            </div>
            
            <h3 className="text-xl font-black tracking-tight leading-tight">{currentDoc.name}</h3>
            
            <div className="space-y-1">
              <p className="text-[11px] text-blue-400 font-black uppercase tracking-widest">{currentDoc.specialty}</p>
              <div className="flex flex-col gap-0.5">
                <p className="text-[10px] text-slate-300 font-bold flex items-center gap-1.5 grayscale opacity-90">
                  📍 {clinic?.name || 'চেম্বার'}
                </p>
                <p className="text-[10px] text-slate-300 font-bold flex items-center gap-1.5 grayscale opacity-90">
                ⏰ {currentDoc.schedule}
                </p>
              </div>
            </div>
          </div>
          
          <div className="relative group">
            <div className="absolute inset-0 bg-blue-600/30 blur-xl rounded-full scale-90 group-hover:scale-110 transition-transform" />
            <div className="relative w-28 h-28 p-1.5 bg-white/10 rounded-[40px] backdrop-blur-xl border border-white/20 shadow-2xl overflow-hidden">
              <img 
                src={currentDoc.image || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=400&auto=format&fit=crop&q=80'} 
                alt={currentDoc.name} 
                className="w-full h-full object-cover rounded-[32px]" 
                referrerPolicy="no-referrer" 
              />
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
};

// --- AI Doctor Component ---

// --- Landing Page Component ---

const LandingPage: React.FC<{ onStart: () => void }> = ({ onStart }) => {
  return (
    <div className="fixed inset-0 z-[200] bg-white overflow-y-auto no-scrollbar">
      {/* Hero Section */}
      <section className="relative h-[80vh] flex flex-col items-center justify-center px-8 text-center bg-gradient-to-b from-blue-50 to-white overflow-hidden">
        <motion.div 
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="absolute top-20 w-64 h-64 bg-blue-600/10 rounded-full blur-3xl"
        />
        
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="z-10 space-y-6"
        >
          <div className="inline-flex items-center gap-2 bg-blue-600/10 text-blue-600 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest">
            <Zap size={14} fill="currentColor" /> Digital Healthcare Solution
          </div>
          
          <h1 className="text-5xl font-black text-slate-900 leading-[1.1] tracking-tighter">
            আপনার হাতের মুঠোয় <br />
            <span className="text-blue-600">Nilpha ডাক্তার</span>
          </h1>
          
          <p className="text-slate-500 text-[11px] font-medium leading-relaxed max-w-xs mx-auto">
            Nilpha-তে আপনি পাচ্ছেন এআই ডাক্তার পরামর্শ, ভিডিও কনসাল্টেশন এবং জরুরি স্বাস্থ্যসেবা।
          </p>
          
          <div className="pt-8">
            <button 
              onClick={onStart}
              className="bg-blue-600 text-white px-10 py-5 rounded-[32px] font-black text-sm uppercase tracking-widest shadow-2xl shadow-blue-500/40 active:scale-95 transition-all flex items-center gap-3 mx-auto"
            >
              শুরু করুন <ArrowRight size={20} />
            </button>
            <p className="text-blue-600 text-lg font-black mt-8 text-center px-4 leading-snug">
              নীলফামারী জেলার সকল হাসপাতাল বা ক্লিনিক রোগীদের তথ্য প্রদানকারী পোর্টাল।
            </p>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="absolute bottom-0 w-full px-6"
        >
          <div className="bg-white rounded-t-[40px] shadow-2xl border-x border-t border-slate-100 p-8 flex justify-around items-center">
            <div className="text-center">
              <p className="text-2xl font-black text-slate-800">৫০০০+</p>
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">পরামর্শ</p>
            </div>
            <div className="w-px h-8 bg-slate-100" />
            <div className="text-center">
              <p className="text-2xl font-black text-slate-800">৫০+</p>
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">বিশেষজ্ঞ</p>
            </div>
            <div className="w-px h-8 bg-slate-100" />
            <div className="text-center">
              <p className="text-2xl font-black text-slate-800">৪.৯/৫</p>
              <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">রেটিং</p>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Features Section */}
      <section className="px-8 py-20 space-y-12 bg-white">

        <div className="text-center space-y-2">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">আমাদের সেবাসমূহ</h2>
          <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest">কেন আমাদের বেছে নেবেন?</p>
        </div>

        <div className="grid grid-cols-1 gap-6">
          {[
            { icon: <ShieldCheck className="text-blue-600" />, title: "দক্ষ বিশেষজ্ঞ ডক্টর", desc: "নীলফামারীর সেরা বিশেষজ্ঞ ডক্টরদের সিরিয়াল নিন সহজেই।" },
            { icon: <Video className="text-emerald-600" />, title: "ভিডিও কনসাল্টেশন", desc: "দেশের সেরা বিশেষজ্ঞ ডাক্তারদের সাথে সরাসরি কথা বলুন।" },
            { icon: <Ambulance className="text-red-600" />, title: "জরুরি SOS সেবা", desc: "২৪/৭ জরুরি অ্যাম্বুলেন্স এবং অক্সিজেন সাপোর্ট।" }
          ].map((f, i) => (
            <motion.div 
              key={i}
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="flex gap-6 items-center p-6 bg-slate-50 rounded-[32px] border border-slate-100"
            >
              <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                {f.icon}
              </div>
              <div>
                <h4 className="font-black text-sm text-slate-800 uppercase tracking-tight">{f.title}</h4>
                <p className="text-[10px] text-slate-500 font-medium mt-1 leading-relaxed">{f.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Social Proof */}
      <section className="px-8 py-20 bg-slate-900 text-white rounded-t-[56px]">
        <div className="text-center space-y-8">
          <div className="inline-flex items-center gap-2 bg-white/10 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest">
            <Star size={14} fill="currentColor" className="text-yellow-400" /> Trusted by Thousands
          </div>
          
          <h2 className="text-3xl font-black leading-tight tracking-tighter">
            মানুষ কেন আমাদের <br /> পছন্দ করে?
          </h2>

          <div className="space-y-6 text-left">
            {[
              { name: "রাহাত হোসেন", text: "ডাক্তারদের সিরিয়াল নেওয়ার জন্য এই অ্যাপটি অনেক কাজের। খুব সহজে অ্যাপয়েন্টমেন্ট পেয়েছি।" },
              { name: "সুমাইয়া আক্তার", text: "ভিডিও কনসাল্টেশন করে অনেক উপকৃত হয়েছি। ডাক্তার খুব ভালো ছিলেন।" }
            ].map((r, i) => (
              <div key={i} className="bg-white/5 p-6 rounded-[32px] border border-white/10">
                <p className="text-xs font-medium italic opacity-80 leading-relaxed">"{r.text}"</p>
                <div className="mt-4 flex items-center gap-3">
                  <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-[10px] font-black">{r.name[0]}</div>
                  <p className="text-[10px] font-black uppercase tracking-widest">{r.name}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-10">
            <button 
              onClick={onStart}
              className="w-full bg-white text-blue-600 py-5 rounded-[32px] font-black text-sm uppercase tracking-widest shadow-xl active:scale-95 transition-all"
            >
              এখনই শুরু করুন
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

// --- Main App ---

const generateReferralCode = (fullName: string, uid: string) => {
  const cleanName = fullName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'REF';
  const suffix = uid.slice(-4).toUpperCase();
  return `${cleanName}${suffix}`;
};

const HOME_SERVICES_CATEGORIES: Array<{
  id: 'doctors' | 'live_doctor' | 'blood_donation' | 'govt_health' | 'subscriptions' | 'free_doctors' | 'maternity_donation' | 'donation' | 'hospitals' | 'dental' | 'labtests' | 'emergency' | 'buy_medicine' | 'pharmacy_shops' | 'medical_accessories' | 'medical_records';
  icon: string;
  label: string;
  highlight?: boolean;
  badge?: string;
}> = [
  { id: 'doctors', icon: '👨‍⚕️', label: 'ডক্টর' },
  { id: 'live_doctor', icon: '🔴', label: 'লাইভ ডক্টর' },
  { id: 'blood_donation', icon: '🩸', label: 'ব্লাড ডোনেট' },
  { id: 'govt_health', icon: '🏛️', label: 'সরকারি স্বাস্থ্য ও টিকিট' },
  { id: 'subscriptions', icon: '💳', label: 'সাবস্ক্রিপশন' },
  { id: 'free_doctors', icon: '🎁', label: 'ফ্রি ডাক্তার' },
  { id: 'maternity_donation', icon: '🤰', label: 'সিজার অনুদান' },
  { id: 'donation', icon: '🤲', label: 'ডোনেট করুন' },
  { id: 'hospitals', icon: '🏥', label: 'হাসপাতাল' },
  { id: 'dental', icon: '🦷', label: 'ডেন্টাল সেবা' },
  { id: 'labtests', icon: '🧪', label: 'ল্যাব ও টেস্ট' },
  { id: 'emergency', icon: '🆘', label: 'SOS সেবা' },
  { id: 'buy_medicine', icon: '💊', label: 'ঔষধ পণ্য' },
  { id: 'pharmacy_shops', icon: '🏪', label: 'ঔষধের দোকান', highlight: true, badge: 'নিকটস্থ' },
  { id: 'medical_accessories', icon: '🩺', label: 'মেডিকেল এক্সেসরিজ' },
  { id: 'medical_records', icon: '📁', label: 'চিকিৎসা পত্র জমা করুন' }
];

export default function App() {
  const [showLanding, setShowLanding] = useState(false);
  const [activeTab, setActiveTab] = useState('home');
  const [adminViewMode, setAdminViewMode] = useState<'admin' | 'website'>(() => {
    const saved = localStorage.getItem('jb_admin_view_mode');
    return saved === 'admin' ? 'admin' : 'website';
  });

  const handleSwitchAdminViewMode = (mode: 'admin' | 'website') => {
    if (mode === 'admin' && (!isAdmin || profile?.role === UserRole.EMPLOYEE)) {
      setAdminViewMode('website');
      localStorage.removeItem('jb_admin_view_mode');
      return;
    }
    setAdminViewMode(mode);
    localStorage.setItem('jb_admin_view_mode', mode);
    if (mode === 'website') {
      setActiveTab('home');
      setHomeSubCategory('doctors');
    }
  };

  const [homeSubCategory, setHomeSubCategory] = useState<'doctors' | 'live_doctor' | 'govt_health' | 'blood_donation' | 'hospitals' | 'dental' | 'labtests' | 'emergency' | 'buy_medicine' | 'pharmacy_shops' | 'medical_accessories' | 'medical_records' | 'free_doctors' | 'maternity_donation' | 'donation' | 'subscriptions'>('doctors');
  const [showLiveDoctorModal, setShowLiveDoctorModal] = useState(false);
  const [liveDoctorSelectedDoc, setLiveDoctorSelectedDoc] = useState<Doctor | null>(null);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const isAdmin = useMemo(() => {
    if (!user) return false;
    const email = (user.email || '').toLowerCase().trim();
    if (
      email === 'service_sync_operator@nilpha.com' ||
      user.uid === 'rt63aB6TmyQcH8Lo62CEeQcyHyH3'
    ) {
      return false;
    }
    if (profile) {
      if (
        profile.id === 'rt63aB6TmyQcH8Lo62CEeQcyHyH3' ||
        profile.full_name === 'System Sync Operator'
      ) {
        return false;
      }
      return profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR;
    }
    return email === 'doctorapp0p@gmail.com' || email === 'jagadbandhutum@gmail.com' || email === 'jagadbandhu';
  }, [profile, user]);

  const lastEmployeeAutoRoutedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (profile?.role === UserRole.EMPLOYEE) {
      if (adminViewMode !== 'website') {
        setAdminViewMode('website');
      }
      localStorage.removeItem('jb_admin_view_mode');
      if (lastEmployeeAutoRoutedIdRef.current !== profile.id) {
        lastEmployeeAutoRoutedIdRef.current = profile.id;
        setActiveTab('staff_portal');
      }
    } else {
      lastEmployeeAutoRoutedIdRef.current = null;
    }
  }, [profile?.id, profile?.role, adminViewMode]);
  const [isLoading, setIsLoading] = useState(true);
  const [contactPhone, setContactPhone] = useState('');
  const [patientName, setPatientName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryDistance, setDeliveryDistance] = useState<'within_2km' | 'around_5km' | 'around_10km' | 'none'>('within_2km');
  const [includeReportDelivery, setIncludeReportDelivery] = useState(true);
  const [tickerMessage, setTickerMessage] = useState('Nilpha-তে আপনাকে স্বাগত! ডাক্তার চেম্বারে বসার সময় এবং ডাক্তার ফি চূড়ান্ত জানার জন্য আমাদের হট লাইন নাম্বারে যোগাযোগ করুন। যেকোনো প্রয়োজনে কল করুন: ০১৩৫২৬৬৯১০০');

  // Specialty Scroll Ref
  const specialtyScrollRef = useRef<HTMLDivElement>(null);

  // Specialist & Location Filtering
  const [selectedSpecialty, setSelectedSpecialty] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);

  // Multi-Order Cart State
  const [cart, setCart] = useState<{id: string, name: string, price: number, type: 'test' | 'emergency', category?: string}[]>([]);

  // Search States
  const [searchTerm, setSearchTerm] = useState('');
  const [doctorSearchTerm, setDoctorSearchTerm] = useState('');
  const [adminSearchTerm, setAdminSearchTerm] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

  // Modals & Auth
  const [serviceWhatsAppModalOpen, setServiceWhatsAppModalOpen] = useState(false);
  const [selectedServiceWhatsAppType, setSelectedServiceWhatsAppType] = useState<ServiceType>('medicine');
  const [selectedServiceWhatsAppItemName, setSelectedServiceWhatsAppItemName] = useState('');

  const handleOpenServiceWhatsAppOrder = (type: ServiceType = 'medicine', itemName: string = '') => {
    setSelectedServiceWhatsAppType(type);
    setSelectedServiceWhatsAppItemName(itemName);
    setServiceWhatsAppModalOpen(true);
  };

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showChatbotModal, setShowChatbotModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'moderator'>('login');
  const [authErrorMessage, setAuthErrorMessage] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPayment, setShowPayment] = useState<{show: boolean, amount: number, item: string, shipping: number, isVideo?: boolean, isClinic?: boolean, isTest?: boolean, hospitalName?: string, items?: Array<{ id: string; name: string; price: number; quantity: number; category?: string }>}>({show: false, amount: 0, item: '', shipping: 0});
  const [lastSubmittedOrder, setLastSubmittedOrder] = useState<Order | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [expandedPatientOrderPreviewId, setExpandedPatientOrderPreviewId] = useState<string | null>(null);
  const [profileHistoryTab, setProfileHistoryTab] = useState<'overview' | 'appointments' | 'orders' | 'prescriptions'>('overview');
  const [profileAppFilter, setProfileAppFilter] = useState<'all' | 'upcoming' | 'visited'>('all');
  const [profileOrderFilter, setProfileOrderFilter] = useState<'all' | 'medicine_product' | 'test_service'>('all');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfileEdit, setIsSavingProfileEdit] = useState(false);
  const [editProfileData, setEditProfileData] = useState({
    full_name: '',
    phone: '',
    district: '',
    upazila: '',
    union: '',
    village: ''
  });
  const [userSubscriptionsList, setUserSubscriptionsList] = useState<Subscription[]>([]);
  const [selectedTestHospital, setSelectedTestHospital] = useState<string>('none');
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'nagad' | null>(null);
  const [paymentType, setPaymentType] = useState<'online' | 'offline'>('online');
  const [trxId, setTrxId] = useState('');
  
  // Coupon & Pharmacy 5% Commission States for Checkout
  const [couponsList, setCouponsList] = useState<Coupon[]>([]);
  const [allPharmacyStores, setAllPharmacyStores] = useState<PharmacyStore[]>([]);
  const [appliedShopCommission, setAppliedShopCommission] = useState<PharmacyStore | null>(null);
  const [selectedOrderPharmacyId, setSelectedOrderPharmacyId] = useState<string>('');
  const [orderStaffRefCode, setOrderStaffRefCode] = useState<string>(() => (localStorage.getItem('prefilled_referral_code') || '').trim().toUpperCase());
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  useEffect(() => {
    if (profile?.referred_by_code && !orderStaffRefCode) {
      setOrderStaffRefCode(profile.referred_by_code.trim().toUpperCase());
    }
  }, [profile?.referred_by_code]);

  const handleApplyCoupon = (overrideCode?: string) => {
    setCouponError('');
    setCouponSuccess('');
    const code = (overrideCode || couponCodeInput).trim().toUpperCase();
    if (!code) {
      setCouponError('অনুগ্রহ করে কুপন কোড লিখুন।');
      return;
    }

    // Check registered Pharmacy Store coupon codes first (gives 5% shop commission on every product)
    const matchedShop = allPharmacyStores.find(
      (s) => s.coupon_code && s.coupon_code.trim().toUpperCase() === code
    );
    if (matchedShop) {
      const shopDiscountPct = Math.min(20, Math.max(0, Number(matchedShop.coupon_discount_percent ?? 5)));
      const virtualCoupon: Coupon = {
        id: `shop_coupon_${matchedShop.id}`,
        code,
        discount_percent: shopDiscountPct,
        title: `${matchedShop.shop_name} অনুমোদিত স্টোর কুপন`,
        applicable_to: 'all',
        is_active: true
      };
      setAppliedCoupon(virtualCoupon);
      setAppliedShopCommission(matchedShop);
      setSelectedOrderPharmacyId(matchedShop.id);
      setCouponSuccess(
        shopDiscountPct > 0
          ? `🏪 "${matchedShop.shop_name}" কুপন (${code}) যুক্ত হয়েছে! আপনি ${shopDiscountPct}% ছাড় পেয়েছেন।`
          : `🏪 "${matchedShop.shop_name}" কোড (${code}) সফলভাবে যুক্ত হয়েছে!`
      );
      return;
    }

    const result = validateCoupon(
      code,
      showPayment.amount,
      showPayment.isTest ? 'tests' : 'services',
      couponsList,
      profile
    );
    if (result.valid && result.coupon) {
      setAppliedCoupon(result.coupon);
      setAppliedShopCommission(null);
      setCouponSuccess(result.message);
    } else {
      setCouponError(result.message);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setAppliedShopCommission(null);
    setSelectedOrderPharmacyId('');
    setCouponCodeInput('');
    setCouponError('');
    setCouponSuccess('');
  };

  const fetchCouponsList = useCallback(async () => {
    try {
      const [list, storesSnap] = await Promise.all([
        fetchCoupons(),
        getDocs(collection(db, 'pharmacy_stores'))
      ]);
      setCouponsList(list);
      const storesList = storesSnap.docs.map(d => ({ id: d.id, ...d.data() } as PharmacyStore));
      setAllPharmacyStores(storesList);
    } catch (err) {
      console.warn("Notice: coupons/stores fetch error:", err);
    }
  }, []);
  
  // Serial Form State
  const [showSerialModal, setShowSerialModal] = useState(false);
  const [serialStep, setSerialStep] = useState(0);
  const [bookingDoctor, setBookingDoctor] = useState<Doctor | null>(null);
  const [serialData, setSerialData] = useState({
    patientInfo: '',
    date: '',
    problems: '',
    previousDoctor: ''
  });
  
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Synchronize activeTab with URL if necessary
    if (location.pathname === '/') {
       // Default behavior
    }
  }, [location]);

  // Firestore Error Handling Helper
  enum OperationType {
    CREATE = 'create',
    UPDATE = 'update',
    DELETE = 'delete',
    LIST = 'list',
    GET = 'get',
    WRITE = 'write',
  }

  interface FirestoreErrorInfo {
    error: string;
    operationType: OperationType;
    path: string | null;
    authInfo: {
      userId?: string | null;
      email?: string | null;
      emailVerified?: boolean | null;
    }
  }

  const handleFirestoreError = (error: unknown, operationType: OperationType, path: string | null) => {
    const errInfo: FirestoreErrorInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
      },
      operationType,
      path
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  };

  // Moderator/Admin Control States
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [allPrescriptions, setAllPrescriptions] = useState<Prescription[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allAppointments, setAllAppointments] = useState<any[]>([]);
  const [userAppointments, setUserAppointments] = useState<any[]>([]);
  const [referredPatients, setReferredPatients] = useState<any[]>([]);
  const [referredAppointments, setReferredAppointments] = useState<any[]>([]);
  const appointmentsByProblem = useMemo(() => {
    const groups: { [problem: string]: any[] } = {};
    referredAppointments.forEach(app => {
      const prob = (app.problems || 'উল্লিখিত নেই').trim();
      if (!groups[prob]) {
        groups[prob] = [];
      }
      groups[prob].push(app);
    });
    return Object.entries(groups).map(([problem, apps]) => ({
      problem,
      apps,
    })).sort((a, b) => b.apps.length - a.apps.length);
  }, [referredAppointments]);
  const [isRegisteringPatientByDoc, setIsRegisteringPatientByDoc] = useState(false);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [hospitals, setHospitals] = useState<Clinic[]>([]);
  const [labTests, setLabTests] = useState<LabTest[]>([]);
  const [isLabTestsServiceEnabled, setIsLabTestsServiceEnabled] = useState<boolean>(true);
  const labTestsReopenedInMemoryRef = useRef<boolean>(false);
  const [selectedTestCategory, setSelectedTestCategory] = useState<string>('all');
  const [historyTab, setHistoryTab] = useState<'info' | 'history' | 'admin'>('info');
  const [adminSubTab, setAdminSubTab] = useState<'log' | 'users' | 'orders' | 'settings' | 'data'>('log');
  const [adminDataTab, setAdminDataTab] = useState<'doctors' | 'hospitals' | 'tests'>('doctors');
  const [selectedUserRecords, setSelectedUserRecords] = useState<{p: Profile, recs: Prescription[], ords: Order[]} | null>(null);
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [tempImage, setTempImage] = useState<string | null>(null);
  const [photoModalDoctor, setPhotoModalDoctor] = useState<Doctor | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  // Quiz & Reward System States
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [userSubmissions, setUserSubmissions] = useState<any[]>([]);
  const [userWithdrawals, setUserWithdrawals] = useState<any[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<any[]>([]);
  const [allSubmissions, setAllSubmissions] = useState<any[]>([]);
  const [allWithdrawals, setAllWithdrawals] = useState<any[]>([]);
  const [allSubscriptions, setAllSubscriptions] = useState<Subscription[]>([]);

  // Local UI states for Reward & Quiz inputs
  const [withdrawMethod, setWithdrawMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [withdrawAccount, setWithdrawAccount] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [showWithdrawForm, setShowWithdrawForm] = useState(false);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<{[quizId: string]: string}>({});
  const [quizDates, setQuizDates] = useState<{[quizId: string]: string}>({});

  // Capture URL referral parameter
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get('ref') || params.get('referredByCode');
    if (refCode) {
      localStorage.setItem('prefilled_referral_code', refCode.trim().toUpperCase());
    }
  }, []);

  useEffect(() => {
    const handleInitialPath = () => {
      const path = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      if (path === '/admin' || path === '/wp-admin') {
        setAuthMode('moderator');
        setShowAuthModal(true);
        window.history.replaceState({}, '', '/');
      } else if (path === '/register' || path === '/signup' || params.get('auth') === 'register' || params.get('register') !== null) {
        setAuthMode('register');
        setShowAuthModal(true);
        if (path === '/register' || path === '/signup') {
          window.history.replaceState({}, '', '/');
        }
      } else if (path === '/login' || path === '/signin' || params.get('auth') === 'login' || params.get('login') !== null) {
        setAuthMode('login');
        setShowAuthModal(true);
        if (path === '/login' || path === '/signin') {
          window.history.replaceState({}, '', '/');
        }
      }
    };
    handleInitialPath();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const WHATSAPP_NUMBER = '8801352669100';

  const handleWhatsAppConsult = (doctor: Doctor) => {
    setBookingDoctor(doctor);
    setSerialStep(0);
    setSerialData({
      patientInfo: '',
      date: '',
      problems: '',
      previousDoctor: ''
    });
    setShowSerialModal(true);
  };

  const finalizeSerialBooking = () => {
    if (!bookingDoctor) return;
    const userRefCode = profile?.referred_by_code || profile?.referral_code || localStorage.getItem('prefilled_referral_code') || '';
    
    let message = `হ্যালো জেবি হেলথকেয়ার, আমি ডাক্তার ${bookingDoctor.name}-এর সিরিয়াল বুকিং করতে চাই।\n\n`;
    message += `👤 রোগীর তথ্য (নাম, বয়স, ঠিকানা): ${serialData.patientInfo}\n`;
    message += `📅 পরামর্শের তারিখ: ${serialData.date}\n`;
    message += `🩺 সমস্যা: ${serialData.problems}\n`;
    message += `👨‍⚕️ আগের ডক্টর: ${serialData.previousDoctor}`;
    if (userRefCode) {
      message += `\n🔑 রেফার কোড: ${userRefCode}`;
    }

    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`, '_blank');
    setShowSerialModal(false);
    setBookingDoctor(null);
  };

  const handleWhatsAppBooking = () => {
    if (!patientName || !contactPhone) {
      alert('রোগীর নাম এবং ফোন নম্বর দিন।');
      return;
    }
    const sampleCollectionFee = 
      deliveryDistance === 'within_2km' ? 30 :
      deliveryDistance === 'around_5km' ? 50 :
      deliveryDistance === 'around_10km' ? 80 : 0;
    const reportDeliveryFee = showPayment.isTest && includeReportDelivery ? 50 : 0;
    const transportFee = sampleCollectionFee + reportDeliveryFee;

    const baseDistanceLabel = 
      deliveryDistance === 'within_2km' ? 'নীলফামারী শহর (২ কিমি)' :
      deliveryDistance === 'around_5km' ? 'নীলফামারী শহর (৫ কিমি)' :
      deliveryDistance === 'around_10km' ? 'নীলফামারী শহর (১০ কিমি)' :
      'সরাসরি চেম্বার/সেন্টার';
    const distanceLabel =
      showPayment.isTest && reportDeliveryFee > 0
        ? `${baseDistanceLabel} + রিপোর্ট ডেলিভারি (৳৫০)`
        : baseDistanceLabel;

    const couponDiscPct = appliedCoupon ? appliedCoupon.discount_percent : 0;
    const couponDiscAmt = appliedCoupon ? Math.round((showPayment.amount * couponDiscPct) / 100) : 0;
    const discServiceAmount = Math.max(0, showPayment.amount - couponDiscAmt);
    const userRefCode = (profile?.referred_by_code || profile?.referral_code || localStorage.getItem('prefilled_referral_code') || '').trim().toUpperCase();
    const selectedShopObj = allPharmacyStores.find(s => s.id === selectedOrderPharmacyId) || null;
    const refMatchedShop = userRefCode
      ? allPharmacyStores.find(s => s.coupon_code && s.coupon_code.trim().toUpperCase() === userRefCode)
      : null;
    const commissionShop = appliedShopCommission || selectedShopObj || refMatchedShop || null;
    const commissionAmount = commissionShop ? Math.round(discServiceAmount * 0.05) : 0;

    const hospitalLabel = showPayment.isTest
      ? (selectedTestHospital === 'none' ? 'নির্দিষ্ট কোনো হাসপাতাল নেই (অন্য যেকোনো স্থান/বিশ্বস্ত ল্যাব)' : selectedTestHospital)
      : (showPayment.hospitalName || '');

    const previewOrder: Order = {
      id: 'NEW-WHATSAPP-BOOKING',
      user_id: user?.uid || user?.id || 'guest',
      user_email: user?.email || 'guest@nilpha.com',
      item_name: showPayment.item || 'সাধারণ হেলথ সেবা',
      order_type: showPayment.isTest ? 'lab_test' : 'service',
      amount: discServiceAmount,
      original_amount: showPayment.amount,
      shipping: transportFee,
      sample_collection_fee: showPayment.isTest ? sampleCollectionFee : undefined,
      report_delivery_fee: showPayment.isTest ? reportDeliveryFee : undefined,
      include_report_delivery: showPayment.isTest ? includeReportDelivery : undefined,
      delivery_distance_label: distanceLabel,
      payment_method: paymentType === 'offline' ? 'ক্যাশ অন সার্ভিস' : (paymentMethod || 'bkash'),
      payment_type: paymentType,
      sender_name: patientName,
      sender_contact: contactPhone,
      patient_name: patientName,
      delivery_address: deliveryAddress || 'উল্লেখিত নেই',
      trx_id: trxId || 'N/A',
      hospital_name: hospitalLabel,
      referred_by_code: userRefCode || undefined,
      items: showPayment.items,
      coupon_code: appliedCoupon ? appliedCoupon.code : undefined,
      coupon_discount_percent: appliedCoupon ? couponDiscPct : undefined,
      coupon_discount_amount: couponDiscAmt > 0 ? couponDiscAmt : undefined,
      pharmacy_store_id: commissionShop?.id,
      pharmacy_store_name: commissionShop?.shop_name,
      pharmacy_store_phone: commissionShop?.phone,
      commission_shop_id: commissionShop?.id,
      commission_shop_name: commissionShop?.shop_name,
      commission_shop_owner_id: commissionShop?.owner_id,
      commission_shop_code: commissionShop?.coupon_code,
      commission_rate: commissionShop ? 5 : undefined,
      commission_amount: commissionShop ? commissionAmount : undefined,
      status: 'pending',
      created_at: new Date().toISOString()
    };

    const message = buildOrderWhatsAppMessage(previewOrder, undefined, 'clinic_confirmation');
    window.open(buildWhatsAppHref(WHATSAPP_NUMBER, message, true), '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    });
  }, []);

  const handleInstallApp = async () => {
    if (!deferredPrompt) {
      alert('আপনার ব্রাউজার মেনু থেকে "Install App" বা "Add to Home Screen" এ ক্লিক করুন। আইফোনের ক্ষেত্রে শেয়ার বাটন থেকে "Add to Home Screen" করুন।');
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const handleShare = async () => {
    const shareUrl = 'https://www.nilpha.com/';
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'JB Healthcare',
          text: 'জেবি হেলথকেয়ার - আপনার ডিজিটাল ডাক্তার। স্বাস্থ্যসেবা এখন আপনার হাতের মুঠোয়।',
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        alert('অ্যাপ লিঙ্ক কপি করা হয়েছে!');
      }
    } catch (err: any) {
      // Don't log canceled or abort errors as they are not "bugs"
      if (err.name === 'AbortError') {
        console.log('Share was canceled by user');
        return;
      }
      
      console.warn('Sharing failed, attempting clipboard fallback', err.message);
      
      // Fallback to clipboard if share fails or is cancelled
      try {
        await navigator.clipboard.writeText(shareUrl);
        alert('অ্যাপ লিঙ্ক কপি করা হয়েছে!');
      } catch (clipboardErr: any) {
        // If document isn't focused, we can't do much, just log it silenty for devs
        if (clipboardErr.name === 'NotAllowedError' || clipboardErr.message.includes('focused')) {
          console.warn('Clipboard failed due to focus loss, link was not copied.');
        } else {
          console.error('Final clipboard fallback failed', clipboardErr);
        }
      }
    }
  };

  const PAYMENT_NUMBERS = { bkash: '01518395772', nagad: '01846800973' };

  useEffect(() => {
    const init = async () => {
      // 1. Check for saved custom session in localStorage first
      const savedSessionRaw = localStorage.getItem('jb_custom_session');
      if (savedSessionRaw) {
        try {
          const savedSession = JSON.parse(savedSessionRaw);
          const savedEmailLower = (savedSession?.email || '').toLowerCase().trim();
          const isStaleSyncSession =
            savedSession?.uid === 'rt63aB6TmyQcH8Lo62CEeQcyHyH3' ||
            savedEmailLower === 'service_sync_operator@nilpha.com';

          if (isStaleSyncSession) {
            localStorage.removeItem('jb_custom_session');
            localStorage.removeItem('jb_admin_view_mode');
            setAdminViewMode('website');
          } else if (savedSession && savedSession.uid) {
            const profileRef = doc(db, 'profiles', savedSession.uid);
            const profileSnap = await getDoc(profileRef);
            if (profileSnap.exists()) {
              const prof = profileSnap.data() as Profile;
              if (
                prof.id === 'rt63aB6TmyQcH8Lo62CEeQcyHyH3' ||
                prof.full_name === 'System Sync Operator' ||
                (prof.virtual_email || '').toLowerCase().trim() === 'service_sync_operator@nilpha.com'
              ) {
                localStorage.removeItem('jb_custom_session');
                localStorage.removeItem('jb_admin_view_mode');
                setAdminViewMode('website');
              } else {
                setUser({
                  uid: savedSession.uid,
                  email: savedSession.email || prof.virtual_email || '',
                  displayName: prof.full_name || 'User'
                } as any);
                setProfile(prof);
                if (prof.role !== UserRole.ADMIN && prof.role !== UserRole.MODERATOR) {
                  setAdminViewMode('website');
                  localStorage.removeItem('jb_admin_view_mode');
                }
                if (prof.role === UserRole.EMPLOYEE) {
                  setActiveTab('staff_portal');
                }
              }
            }
          }
        } catch (e) {
          console.warn("Could not restore saved session:", e);
        }
      }

      onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
          const fbEmail = (firebaseUser.email || '').toLowerCase().trim();
          // Background service operator auth is strictly for Firestore rules when custom sessions lack native Auth;
          // NEVER override active UI user/profile with service_sync_operator.
          if (
            fbEmail === 'service_sync_operator@nilpha.com' ||
            firebaseUser.uid === 'rt63aB6TmyQcH8Lo62CEeQcyHyH3'
          ) {
            return;
          }

          // If an EMPLOYEE custom session (e.g. emp_... ID) is active, prevent a lingering Firebase Auth session from hijacking it
          const activeSavedRaw = localStorage.getItem('jb_custom_session');
          if (activeSavedRaw) {
            try {
              const activeSaved = JSON.parse(activeSavedRaw);
              if (activeSaved?.uid && activeSaved.uid !== firebaseUser.uid && activeSaved.role === UserRole.EMPLOYEE) {
                return;
              }
            } catch {
              // Ignore parse error
            }
          }

          setUser(firebaseUser);
            try {
              const profileRef = doc(db, 'profiles', firebaseUser.uid);
              const profileSnap = await getDoc(profileRef);
              
              if (!profileSnap.exists()) {
                // Create profile if missing
                const refCode = generateReferralCode(firebaseUser.displayName || 'User', firebaseUser.uid);
                const newProf: Profile = {
                  id: firebaseUser.uid,
                  full_name: firebaseUser.displayName || 'User',
                  phone: '',
                  role: (fbEmail === 'jagadbandhutum@gmail.com' || fbEmail === 'doctorapp0p@gmail.com') ? UserRole.ADMIN : UserRole.PATIENT,
                  status: 'active',
                  referral_code: refCode,
                  reward_points: 0,
                  taka_balance: 0,
                  created_at: new Date().toISOString()
                };
                
                // Check if there was a referredByCode prefilled in localStorage
                const prefilledRef = localStorage.getItem('prefilled_referral_code');
                if (prefilledRef) {
                  const refCodeUpper = prefilledRef.trim().toUpperCase();
                  newProf.referred_by_code = refCodeUpper;
                  
                  try {
                    const referrersQuery = query(collection(db, 'profiles'), where('referral_code', '==', refCodeUpper));
                    const referrersSnap = await getDocs(referrersQuery);
                    if (!referrersSnap.empty) {
                      const referrerDoc = referrersSnap.docs[0];
                      const referrerRef = doc(db, 'profiles', referrerDoc.id);
                      await updateDoc(referrerRef, {
                        reward_points: increment(20)
                      });
                    }
                  } catch (refErr) {
                    console.error("Error rewarding referrer on Google Sign-in:", refErr);
                  }
                  localStorage.removeItem('prefilled_referral_code');
                }

                await setDoc(profileRef, newProf);
                setProfile(newProf);
                if (newProf.role !== UserRole.ADMIN && newProf.role !== UserRole.MODERATOR) {
                  setAdminViewMode('website');
                  localStorage.removeItem('jb_admin_view_mode');
                }
                localStorage.setItem('jb_custom_session', JSON.stringify({
                  uid: newProf.id,
                  email: firebaseUser.email || '',
                  role: newProf.role
                }));
              } else {
                let prof = profileSnap.data() as Profile;
                // Force update role only if it's an owner email (never overwrite EMPLOYEE)
                if ((fbEmail === 'jagadbandhutum@gmail.com' || fbEmail === 'doctorapp0p@gmail.com') && prof.role !== UserRole.ADMIN) {
                  prof.role = UserRole.ADMIN;
                  await updateDoc(profileRef, { role: UserRole.ADMIN });
                }
                
                let updated = false;
                if (!prof.referral_code) {
                  prof.referral_code = generateReferralCode(prof.full_name || 'User', firebaseUser.uid);
                  updated = true;
                }
                if (prof.reward_points === undefined) {
                  prof.reward_points = 0;
                  updated = true;
                }
                if (prof.taka_balance === undefined) {
                  prof.taka_balance = 0;
                  updated = true;
                }
                
                if (updated) {
                  await updateDoc(profileRef, {
                    referral_code: prof.referral_code,
                    reward_points: prof.reward_points,
                    taka_balance: prof.taka_balance
                  });
                }
                setProfile(prof);
                if (prof.role !== UserRole.ADMIN && prof.role !== UserRole.MODERATOR) {
                  setAdminViewMode('website');
                  localStorage.removeItem('jb_admin_view_mode');
                }
                if (prof.role === UserRole.EMPLOYEE) {
                  setActiveTab('staff_portal');
                }
                localStorage.setItem('jb_custom_session', JSON.stringify({
                  uid: prof.id,
                  email: firebaseUser.email || prof.virtual_email || '',
                  role: prof.role
                }));
              }
            } catch (error: any) {
              const isPermissionError =
                error?.code === 'permission-denied' ||
                (error instanceof Error && error.message.toLowerCase().includes('missing or insufficient permissions'));
              if (isPermissionError) {
                handleFirestoreError(error, OperationType.GET, `profiles/${firebaseUser.uid}`);
              } else {
                console.warn('Notice: Could not reach Firestore for profile sync (using local state if available):', error?.message || error);
              }
            }
          } else {
            const hasCustomSession = localStorage.getItem('jb_custom_session');
            if (!hasCustomSession) {
              setUser(null);
              setProfile(null);
            }
          }
        });

      try {
        const settingsRef = doc(db, 'settings', 'ticker_message');
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
          let val = settingsSnap.data().value || '';
          const originalVal = val;
          // Remove 20% discount text if present
          if (
            val.includes('২০ পার্সেন্ট') || 
            val.includes('২০%') || 
            val.includes('20%') || 
            val.includes('20 percent') ||
            val.includes('সিরিয়াল দিলে ২০')
          ) {
            val = val
              .replace(/অ্যাপস বা ওয়েবসাইটের মাধ্যমে\s*সিরিয়াল দিলে\s*(২০|20)\s*(পার্সেন্ট|%)\s*ডিসকাউন্ট[।.]?/gi, '')
              .replace(/সিরিয়াল দিলে\s*(২০|20)\s*(পার্সেন্ট|%)\s*ডিসকাউন্ট[।.]?/gi, '')
              .replace(/(২০|20)\s*(পার্সেন্ট|%)\s*ডিসকাউন্ট[।.]?/gi, '')
              .replace(/20%\s*discount[.]?/gi, '')
              .replace(/\s{2,}/g, ' ')
              .trim();
          }
          if (val.includes('01846800973') || val.includes('০১৮৪৬৮০০৯৭৩')) {
            val = val.replace(/01846800973/g, '01352669100').replace(/০১৮৪৬৮০০৯৭৩/g, '০১৩৫২৬৬৯১০০');
          }
          if (val !== originalVal && val.length > 0) {
            setDoc(settingsRef, { key: 'ticker_message', value: val }).catch(e => console.warn("Auto updating ticker DB skipped: ", e?.message || e));
          }
          setTickerMessage(val || 'Nilpha-তে আপনাকে স্বাগত! ডাক্তার চেম্বারে বসার সময় এবং ডাক্তার ফি চূড়ান্ত জানার জন্য আমাদের হট লাইন নাম্বারে যোগাযোগ করুন। যেকোনো প্রয়োজনে কল করুন: ০১৩৫২৬৬৯১০০');
        }

        const labStatusRef = doc(db, 'settings', 'lab_tests_status');
        const labStatusSnap = await getDoc(labStatusRef);
        const alreadyReopenedV2 = labStatusSnap.exists() && labStatusSnap.data()?.reopened_2026_12_02 === true;
        if (!alreadyReopenedV2) {
          labTestsReopenedInMemoryRef.current = true;
          setIsLabTestsServiceEnabled(true);
          runWithServiceOperatorFirestore(async (serviceDb) => {
            await setDoc(doc(serviceDb, 'settings', 'lab_tests_status'), {
              enabled: true,
              key: 'lab_tests_status',
              reopened_2026_12_02: true
            }, { merge: true });
            const testSnap = await getDocs(collection(serviceDb, 'lab_tests'));
            const batch = writeBatch(serviceDb);
            let hasUpdates = false;
            testSnap.docs.forEach(d => {
              if (d.data()?.isActive === false) {
                batch.set(doc(serviceDb, 'lab_tests', d.id), { isActive: true }, { merge: true });
                hasUpdates = true;
              }
            });
            if (hasUpdates) {
              await batch.commit();
            }
          }).catch((err) => console.warn("Background lab tests enable sync skipped:", err));
        } else {
          setIsLabTestsServiceEnabled(labStatusSnap.data()?.enabled ?? true);
        }
      } catch (error: any) {
        console.warn("Notice: Initializing with local settings (Firestore notice):", error?.message || error);
      }
      
      // Fetch initial data
      await fetchData();
      
      // Fetch initial coupons
      await fetchCouponsList();
      
      setIsLoading(false);
    };
    init();
    
    // Check if landing has been seen
    const hasSeenLanding = sessionStorage.getItem('jb_landing_seen');
    if (hasSeenLanding) setShowLanding(false);
  }, []);

  const fetchData = async () => {
    try {
      const docRes = await getDocs(collection(db, 'doctors'));
      const hospRes = await getDocs(collection(db, 'hospitals'));
      const testRes = await getDocs(collection(db, 'lab_tests'));
      
      const dbDoctors = docRes.docs.map(d => {
        const data = d.data() as Doctor;
        if (d.id === 'ek-med1') {
          // If we are logged in as admin/moderator and the DB version has outdated schedule, update it in Firestore
          const needsUpdate = data.schedule !== 'প্রতি শুক্রবার: দুপুর ২:০০ - ৫:০০';
          if (needsUpdate && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
            import('firebase/firestore').then(({ doc, updateDoc }) => {
              updateDoc(doc(db, 'doctors', 'ek-med1'), {
                schedule: 'প্রতি শুক্রবার: দুপুর ২:০০ - ৫:০০'
              }).catch(e => console.error("Auto-correcting Dr. Dip Jyoti's schedule failed: ", e));
            });
          }
          return {
            ...data,
            id: d.id,
            schedule: 'প্রতি শুক্রবার: দুপুর ২:০০ - ৫:০০'
          };
        }
        if (d.id === 'j-sakil' || d.id === 'j-shakil') {
          // Auto-correct Dr. Sahariar Ahmed Shakil's details and schedule in Firestore
          const correctSchedule = 'প্রতি শুক্রবার বিকাল ৩:০০ টা থেকে রাত ৯:০০ টা পর্যন্ত';
          const needsUpdate = data.schedule !== correctSchedule || data.specialty !== 'Medicine';
          if (needsUpdate && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
            import('firebase/firestore').then(({ doc, updateDoc }) => {
              updateDoc(doc(db, 'doctors', d.id), {
                name: 'Dr. Sahariar Ahmed Shakil',
                degree: 'MBBS, BCS (স্বাস্থ্য) | সাধারণ ও মেডিসিন বিশেষজ্ঞ',
                specialty: 'Medicine',
                schedule: correctSchedule,
                clinics: ['c-janata'],
                districts: ['Nilphamari']
              }).catch(e => console.error("Auto-correcting Dr. Shakil's details failed: ", e));
            });
          }
          return {
            ...data,
            id: d.id,
            name: 'Dr. Sahariar Ahmed Shakil',
            degree: 'MBBS, BCS (স্বাস্থ্য) | সাধারণ ও মেডিসিন বিশেষজ্ঞ',
            specialty: 'Medicine',
            schedule: correctSchedule,
            clinics: data.clinics?.length ? Array.from(new Set([...data.clinics, 'c-janata'])) : ['c-janata'],
            districts: data.districts?.length ? Array.from(new Set([...data.districts, 'Nilphamari'])) : ['Nilphamari']
          };
        }
        if (d.id === 'dr-habibur-rahman-dental') {
          return {
            ...data,
            id: d.id,
            name: 'Dr. Md. Habibur Rahman (Dentist) - ডা. মো. হাবিবুর রহমান (হাবীব)',
            degree: 'বি.ডি.এস. (রাজশাহী মেডিকেল কলেজ) | মুখ ও দন্তরোগ বিশেষজ্ঞ ও সার্জন (Dentist & Dental Surgeon) | বি.এম.ডি.সি. রেজি. নং– ৮৫৭৭ | ওরাল সার্জারি, ডেন্টাল ফিলিং ও রুট ক্যানেল চিকিৎসায় অ্যাডভান্সড ট্রেনিং প্রাপ্ত',
            specialty: 'Dentistry',
            schedule: 'সকাল: ১০:০০টা - দুপুর ১:০০টা, বিকাল: ৪:০০টা - রাত ৯:০০টা',
            clinics: data.clinics?.length ? Array.from(new Set([...data.clinics, 'c-doctors-dental'])) : ['c-doctors-dental'],
            districts: data.districts?.length ? Array.from(new Set([...data.districts, 'Nilphamari'])) : ['Nilphamari']
          };
        }
        if (d.id === 'dr-ar-rezaul-alam') {
          const correctSchedule = 'প্রতি সোমবার বিকাল ৫টা থেকে রাত ৯টা পর্যন্ত।';
          const needsUpdate = data.schedule !== correctSchedule;
          if (needsUpdate && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
            import('firebase/firestore').then(({ doc, updateDoc }) => {
              updateDoc(doc(db, 'doctors', d.id), {
                schedule: correctSchedule
              }).catch(e => console.error("Auto-correcting Dr. Rezaul Alam's schedule failed: ", e));
            });
          }
          return {
            ...data,
            id: d.id,
            name: 'অধ্যাপক ডা. মো. রেজাউল আলম',
            degree: 'এমবিবিএস, ডিডি (থাইল্যান্ড), এমপিএইচ (ঢাকা), সিসিএল (ইন্ডিয়া), সিসিডি (বারডেম) | অধ্যাপক ও বিভাগীয় প্রধান, চর্ম ও যৌন রোগ বিভাগ, রংপুর কমিউনিটি মেডিকেল কলেজ ও হাসপাতাল, রংপুর | চর্ম-যৌন, এলার্জি ও কুষ্ট রোগ বিশেষজ্ঞ',
            specialty: 'Dermatology',
            schedule: correctSchedule,
            clinics: ['c-ar'],
            districts: ['Nilphamari']
          };
        }
        if (d.id === 'dr-ar-hasina-banu') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. মোছা. হাসিনা বানু',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমসিপিএস (গাইনী এন্ড অবস্), এফসিপিএস (গাইনী এন্ড অবস্) | সহকারী অধ্যাপক (গাইনী এন্ড অবস্), ২৫০ শয্যা জেনারেল হাসপাতাল, নীলফামারী | স্ত্রীরোগ ও প্রসূতি বিদ্যা বিশেষজ্ঞ',
            specialty: 'Gynecology',
            schedule: 'শনি থেকে বৃহস্পতিবার বিকাল ৪টা থেকে রাত ১০টা পর্যন্ত। শুক্রবার সকাল ১০ টা থেকে রাত ১০ টা পর্যন্ত।',
            clinics: ['c-ar'],
            districts: ['Nilphamari']
          };
        }
        if (d.id === 'dr-ar-shamsur') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. মো. শামসুর রহমান',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমডি (ফিজিক্যাল মেডিসিন এন্ড রিহ্যাবিলিটেশন) | কনসালটেন্ট, ২৫০ শয্যা জেনারেল হাসপাতাল, নীলফামারী | বাত-ব্যথা, প্যারালাইসিস, স্পোর্টস, মেডিসিন এন্ড রিহ্যাবিলিটেশন বিশেষজ্ঞ',
            specialty: 'Physical Medicine',
            schedule: 'প্রতি রবিবার বিকাল ৪ টা থেকে রাত ৯টা পর্যন্ত।',
            clinics: ['c-ar'],
            districts: ['Nilphamari']
          };
        }
        if (d.id === 'dr-ar-mahbubul') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. মো. মাহবুবুল আলম চৌধুরী',
            degree: 'এমবিবিএস, এমসিপিএস, ডিএলও (ই.এন.টি) | সহযোগী অধ্যাপক (ই.এন.টি), নীলফামারী মেডিকেল কলেজ ও হাসপাতাল, নীলফামারী | নাক, কান, গলা রোগ বিশেষজ্ঞ ও হেড-নেক সার্জন',
            specialty: 'ENT',
            schedule: 'প্রতি শুক্রবার ও মঙ্গলবার বিকাল ৩টা থেকে রাত ৯টা পর্যন্ত।',
            clinics: ['c-ar'],
            districts: ['Nilphamari']
          };
        }
        if (d.id === 'dr-ar-towhid-hasan') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. এস.এম. তৌহিদ হাসান',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), ডিইএম (এন্ডোক্রাইনোলজী এন্ড মেটাবলিজম) বিএমইউ, এফসিপিএস (এন্ডোক্রাইনোলজী এন্ড মেটাবলিজম-০৬), এডভান্সড কোর্স ইন এন্ডোক্রাইনোলজী (মায়ো ক্লিনিক-আমেরিকা) | ডায়াবেটিস, থাইরয়েড, হরমোন ও মেডিসিন রোগ বিশেষজ্ঞ',
            specialty: 'Endocrinology',
            schedule: 'প্রতি শুক্রবার সকাল ৯টা থেকে দুপুর ২টা পর্যন্ত',
            clinics: ['c-ar'],
            districts: ['Nilphamari', 'নীলফামারী']
          };
        }
        if (d.id === 'dr-sohanur-rahman-sohag') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. মোঃ সোহানুর রহমান সোহাগ',
            degree: 'MBBS (রাজশাহী মেডিকেল কলেজ), MD (বক্ষব্যাধি), MCPS (America) | সহকারী অধ্যাপক, মেডিসিন বিভাগ, রংপুর কমিউনিটি মেডিকেল কলেজ ও হাসপাতাল | মেডিসিন, বক্ষব্যাধি, অ্যাজমা, স্লিপ মেডিসিন বিশেষজ্ঞ ও ইন্টারভেনশনাল পালমোনোলজিস্ট',
            specialty: 'Pulmonology',
            schedule: 'প্রতি বৃহস্পতিবার দুপুর ২টা থেকে রাত ১০টা পর্যন্ত।',
            clinics: ['c-newlife'],
            districts: ['Nilphamari', 'নীলফামারী', 'Rangpur']
          };
        }
        if (d.id === 'dr-md-abu-sayeed-gastro') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. মোঃ আবু সাঈদ',
            degree: 'এমবিবিএস (রাজশাহী মেডিকেল কলেজ), পিজিটি (মেডিসিন), সিএমইউ (আল্ট্রা), এফসিপিএস মেডিসিন (গ্যাস্ট্রোএন্টারোলজি) – ফাইনাল পার্ট, এম এইচ এম ও (মেডিসিন বিভাগ, ঢাকা মেডিকেল কলেজ হাসপাতাল) | মেডিসিন ও গ্যাস্ট্রোএন্টেরোলজি রোগ বিশেষজ্ঞ',
            specialty: 'Gastroenterology',
            schedule: 'প্রতিদিন সকাল ১০:০০ টা থেকে রাত ১০:০০ টা পর্যন্ত।',
            clinics: ['c-newlife'],
            districts: ['Nilphamari', 'নীলফামারী', 'Dhaka']
          };
        }
        if (d.id === 'dr-md-najmus-sakib-bari') {
          return {
            ...data,
            id: d.id,
            name: 'ডা. মোঃ নাজমুস সাকিব (বাপ্পি)',
            degree: 'এমবিবিএস (এমএসএমসি), বিসিএস (স্বাস্থ্য), এফসিপিএস (এফ.পি) অর্থোপেডিক সার্জারি, পিজিটি (জেনারেল সার্জারি) | ইমারজেন্সি মেডিকেল অফিসার, ২৫০ শয্যা বিশিষ্ট জেনারেল হাসপাতাল, নীলফামারী। | হাড়-জোড়া, বাত-ব্যথা, মেরুদণ্ড, অর্থোপেডিক ও জেনারেল সার্জারির বিশেষজ্ঞ',
            specialty: 'Orthopedics',
            schedule: 'প্রতিদিন দুপুর ২টা থেকে রাত ১০টা পর্যন্ত | শুক্রবার সকাল ১০টা থেকে রাত ১০টা পর্যন্ত',
            clinics: ['c-newlife'],
            districts: ['Nilphamari', 'নীলফামারী']
          };
        }
        if (d.id === 'dr-km-sakir-ahmed') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ কে.এম. সাকির আহমেদ',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমএসিপি (আমেরিকা), এমডি (হেপাটোলজি) (পিজি হাসপাতাল, ঢাকা) | রেজিষ্ট্রার, মেডিসিন বিভাগ, রংপুর মেডিকেল কলেজ হাসপাতাল | গ্যাস্ট্রো-লিভার ও মেডিসিন বিশেষজ্ঞ',
            specialty: 'Gastroenterology',
            schedule: 'প্রতিদিন চেম্বার (যোগাযোগ সাপেক্ষে)',
            clinics: ['c-people-care-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-hazrat-ali-ortho') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ হযরত আলী',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস, এমএস (অর্থোপেডিক সার্জারী), এ ও স্পাইন (সুইজারল্যান্ড), এ ও স্পাইন প্রিন্সিপল্স কোর্স-ইন্ডিয়া, ফেলোশীপঃ আর্থ্রোস্কোপি ও আর্থ্রোপ্লাস্টি (কলকাতা-ভারত) | সহকারী অধ্যাপক (আর্থ্রোস্কোপি ও স্পোর্টস ইনজুরি), রেজিষ্ট্রার, অর্থোপেডিক্স সার্জন, অর্থোপেডিক্স ও ট্রমাটোলজি বিভাগ রংপুর মেডিকেল কলেজ ও হাসপাতাল | এক্স-ঢাকা মেডিকেল কলেজ ও হাসপাতাল',
            specialty: 'Orthopedics',
            schedule: 'প্রতিদিন চেম্বার (যোগাযোগ সাপেক্ষে)',
            clinics: ['c-people-care-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-abdul-kadir-goni') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ মোঃ আব্দুল কাদির গনি',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস (মেডিসিন) | সহকারী অধ্যাপক (মেডিসিন বিভাগ), রংপুর মেডিকেল কলেজ হাসপাতাল, রংপুর | মেডিসিন বিশেষজ্ঞ',
            specialty: 'Medicine',
            schedule: 'প্রতিদিন চেম্বার (যোগাযোগ সাপেক্ষে)',
            clinics: ['c-people-care-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-billal-hossain-ped') {
          return {
            ...data,
            id: d.id,
            name: 'মেজর (ডাঃ) মোঃ বিল্লাল হোসেন (অব.)',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমডি (শিশুরোগ) | কনসালটেন্ট (শিশু), নগর মাতৃসদন, রংপুর | নবজাতক, শিশু ও কিশোর রোগ বিশেষজ্ঞ',
            specialty: 'Pediatrics',
            schedule: 'প্রতিদিন চেম্বার (যোগাযোগ সাপেক্ষে)',
            clinics: ['c-people-care-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-mezbah-ahmed-ent') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ মেজবাহ আহমেদ',
            degree: 'এমবিবিএস, ডিএলও (ডিইউ) | কনসালটেন্ট ইএনটি, নাক, কান, গলা বিশেষজ্ঞ ও হেড-নেক সার্জন | এক্স-আরএস, রংপুর মেডিকেল কলেজ ও হাসপাতাল',
            specialty: 'ENT',
            schedule: 'প্রতিদিন চেম্বার (যোগাযোগ সাপেক্ষে)',
            clinics: ['c-people-care-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-mostafizur-rahman-mithu') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ মোস্তাফিজুর রহমান (মিঠু)',
            degree: 'এমবিবিএস, এমএস (ইউরোলজি) | কিডনী, মূত্রনালী, মূত্রথলী, প্রোষ্টেট, পুরুষ বন্ধ্যাত্ব, যৌনতন্ত্র রোগ বিশেষজ্ঞ ও এন্ড্রোল্যাপারোস্কপিক সার্জন | সহযোগী অধ্যাপক ও বিভাগীয় প্রধান, ইউরোলজি বিভাগ, প্রাইম মেডিকেল কলেজ ও হাসপাতাল, রংপুর | বিএমডিসি রেজি: নং: ৪৫৮৩০',
            specialty: 'Urology',
            schedule: 'শনিবার থেকে বৃহস্পতিবার: বিকাল ৪টা - রাত ৮টা পর্যন্ত',
            clinics: ['c-update-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-md-nurul-hasan-babu') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ মোঃ নুরুল হাসান (বাবু)',
            degree: 'এমবিবিএস, এমপিএইচ, এমবিএ, ডিপ্লোমা ইন মেডিকেল আল্ট্রাসাউন্ড (বিটিইবি), বিসিএস (স্বাস্থ্য), সিএমইউ | সার্টিফাইড ইন ফিটাল এ্যানোমালি স্ক্যান (লন্ডন স্কুল অব আল্ট্রাসাউন্ড) | ট্রেইন্ড ইন এন্ডোসনোগ্রাফী ডপলার এন্ড ইলাসট্রোগ্রাফী | ক্লিনিক্যাল আল্ট্রাসাউন্ড কনসালটেন্ট | বিএমডিসি রেজি: নং: ৩০৯২১',
            specialty: 'Sonologist',
            schedule: 'শনিবার থেকে বৃহস্পতিবার: বিকাল ৫টা হতে ৯টা পর্যন্ত',
            clinics: ['c-update-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-alfe-sani-moudud-ahmed') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ মোঃ আলফে সানি মৌদুদ আহমেদ',
            degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমডি (ক্রিটিক্যাল কেয়ার মেডিসিন) (বিএমইউ) | ক্রিটিক্যাল কেয়ার মেডিসিন স্পেশালিষ্ট | সহকারী অধ্যাপক, রংপুর মেডিকেল কলেজ হাসপাতাল, রংপুর।',
            specialty: 'Medicine',
            schedule: 'প্রতিদিন: বিকাল ৫টা - রাত ৯টা পর্যন্ত (শুক্রবার বন্ধ)',
            clinics: ['c-update-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        if (d.id === 'dr-md-ruhul-amin-sarker') {
          return {
            ...data,
            id: d.id,
            name: 'ডাঃ মোঃ রুহুল আমিন সরকার',
            degree: 'এমবিবিএস (ঢাকা), বিসিএস (স্বাস্থ্য), এফসিপিএস (মেডিসিন) | মেডিসিন, ডায়াবেটিস ও বাত-ব্যথা বিশেষজ্ঞ | সহযোগী অধ্যাপক (মেডিসিন বিভাগ), রংপুর মেডিকেল কলেজ ও হাসপাতাল, রংপুর।',
            specialty: 'Medicine',
            schedule: 'শনিবার থেকে বৃহস্পতিবার: বিকাল ৪টা - রাত ৮টা পর্যন্ত',
            clinics: ['c-update-rangpur'],
            districts: ['Rangpur', 'রংপুর']
          };
        }
        return { id: d.id, ...data } as Doctor;
      }).filter(d => d.id !== 'moun-biplab' && d.id !== 'nl-uro1' && d.id !== 'nl-med1' && d.id !== 'nl-card1' && d.id !== 'nl-skin1' && d.id !== 'nl-atiar' && d.id !== 'eb-shakera-gyn');

      // Check if moun-biplab exists in Firestore and clean it up if user is admin/moderator
      const hasBiplabInDb = docRes.docs.some(d => d.id === 'moun-biplab');
      if (hasBiplabInDb && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
        import('firebase/firestore').then(({ doc, deleteDoc }) => {
          deleteDoc(doc(db, 'doctors', 'moun-biplab')).catch(e => console.error("Auto-deleting Dr. Biplab failed: ", e));
        });
      }

      // Check if nl-uro1 (Dr. Mohammad Mobarak Hossain) or eb-rasedul-ent exists in Firestore and clean it up if user is admin/moderator
      const hasUro1InDb = docRes.docs.some(d => d.id === 'nl-uro1');
      if (hasUro1InDb && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
        import('firebase/firestore').then(({ doc, deleteDoc }) => {
          deleteDoc(doc(db, 'doctors', 'nl-uro1')).catch(e => console.error("Auto-deleting nl-uro1 failed: ", e));
        });
      }
      const hasEbRasedulInDb = docRes.docs.some(d => d.id === 'eb-rasedul-ent');
      if (hasEbRasedulInDb && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
        import('firebase/firestore').then(({ doc, deleteDoc }) => {
          deleteDoc(doc(db, 'doctors', 'eb-rasedul-ent')).catch(e => console.error("Auto-deleting eb-rasedul-ent failed: ", e));
        });
      }
      const hasMadSkin1InDb = docRes.docs.some(d => d.id === 'mad-skin1');
      if (hasMadSkin1InDb && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
        import('firebase/firestore').then(({ doc, deleteDoc }) => {
          deleteDoc(doc(db, 'doctors', 'mad-skin1')).catch(e => console.error("Auto-deleting mad-skin1 failed: ", e));
        });
      }

      // Auto-sync missing target doctors in DB only if they DO NOT exist yet in DB and user is admin/moderator
      if (profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
        ensureFirebaseAuthSession().then(() => {
          const targetDoctorSyncIds = [
            'dr-ar-abdul-matin', 'dr-ar-moinul', 'dr-ar-samiur', 'dr-ar-deb-dulal-ray',
            'dr-ar-minhaj', 'dr-ar-rezaul-alam', 'dr-ar-monir', 'dr-ar-shamsur',
            'dr-ar-ashequr', 'dr-ar-mahbubul', 'dr-ar-rupayan-das', 'dr-ar-raisul-alam',
            'dr-ar-nihar-ray', 'dr-ar-rezaul-karim', 'dr-ar-ruhul-amin', 'dr-ar-hasina-banu',
            'dr-ar-abdul-awal', 'dr-ar-towhid-hasan', 'dr-ar-debabrata-haldar',
            'dr-pradip-kumar-roy', 'dr-allama-iqbal-uro', 'mad-sakib',
            'eb-roni-ortho', 'eb-murad-med', 'eb-mostafa-med', 'eb-saiful-card', 'eb-sabur-nephro',
            'eb-firoz-ent', 'eb-nasera-gyn', 'eb-munira', 'eb-narayan-neuro',
            'eb-resaul-med', 'eb-mahabub-med', 'eb-kaushik-ped', 'eb-sohel-ortho', 'eb-saiful-ent',
            'eb-mezbah-uro', 'eb-tanvir-psych', 'eb-sohrab-surg', 'eb-pavel-surg',
            'pacific-ali', 'pacific-altaf', 'pacific-hafiz', 'pacific-sabuj', 'pacific-shahjada', 'pacific-alamin', 'pacific-robiul', 'pacific-sarwar', 'pacific-kayes',
            'j-rikkon', 'j-shaheen-gyn', 'j-al-amin',
            'gs-obayda', 'gs-fahim', 'gs-nuruzzaman', 'gs-asad-card',
            'ev-asad', 'ev-nripen', 'ek-gyn1',
            'dr-shariful-islam-ratan', 'dr-soheli-binte-mostafa', 'dr-gopal-chandra-roy',
            'dr-rashed-menon-ent', 'dr-mithun-chandra-bhowmik',
            'dr-tahsin-md-jabir', 'dr-partha-pratim-pramanik', 'dr-sharmin-sultana-sathi',
            'dr-drishti-saha', 'dr-rashedul-islam-ent', 'dr-ma-sujon', 'dr-sumon-hoque',
            'dr-mominur-rahman-sonet', 'dr-abdul-awal-pediatrics', 'dr-nahid-sultana-laboni',
            'dr-mahmudul-hasan-domar', 'dr-nihar-ranjan-saha', 'dr-gaosul-alam-mostakin',
            'dr-kallol-kumar-kundu', 'dr-paramita-roy', 'dr-md-abu-taher-gyn', 'dr-aleya-khatun-gyn',
            'dr-anwarur-rahman-anon', 'dr-tapan-kumar-roy-med', 'dr-ashim-roy-chowdhury-ortho', 'dr-tahmina-sultana-toma-gyn', 'dr-fahim-kiswal-skin',
            'dr-aratul-akter-biva',
            'dr-sarwar-alam-pulse',
            'dr-asduzzaman-shah-ortho',
            'dr-akm-faizullah-bipu',
            'dr-farhanul-hasan-sifat',
            'dr-hemanta-kumar-roy-ortho',
            'dr-mehedi-hasan-rubel',
            'dr-sudhangshu-ranjan-biswas',
            'dr-md-abdur-rahim-ortho',
            'dr-nazmul-sakib-care',
            'dr-dokhina-mohan-roy',
            'dr-rayhan-bari',
            'dr-minhajul-korim-tushar',
            'dr-mr-sharmin-gyn',
            'dr-din-mohammad-dimla',
            'dr-hirok-kumar-roy',
            'dr-niranjan-kumar-roy',
            'dr-mimosa-ferdousi',
            'dr-abdur-rahim-riyad-dimla',
            'dr-sabrina-alam-mukta',
            'dr-md-sakib-ohab-ortho',
            'dr-ma-hai-dimla',
            'dr-ahm-rezaul-korib-sojib',
            'dr-md-moniruzzaman-moni',
            'dr-md-sultan-mahbub',
            'dr-mohammad-kamruzzaman-ped',
            'dr-md-asaduzzaman-asad-dimla',
            'dr-md-mazharul-islam',
            'dr-iqbal-ahmed-dimla',
            'dr-rebeka-sultana-khushi',
            'dr-md-jahangir-alam-dimla',
            'dr-saiful-islam-dental-dimla',
            'dr-md-atikul-islam-dimla',
            'dr-sanjida-rahman-dental',
            'dr-md-moniruzzaman-sonarbangla',
            'dr-md-shafiqul-islam-surg',
            'dr-md-moniruzzaman-uhc-dimla',
            'dr-mahjabin-liza',
            'dr-sanjib-kumar-singh',
            'dr-mushtary-akhtar-brishti',
            'dr-pradip-kumar-roy',
            'dr-khandakar-shafiqur-rahman',
            'dr-abu-hena-mostafa-kamal',
            'dr-ar-towhid-hasan',
            'dr-hanan-ashavee-sonologist',
            'dr-sohanur-rahman-sohag',
            'dr-md-abu-sayeed-gastro',
            'dr-md-najmus-sakib-bari',
            'dr-km-sakir-ahmed',
            'dr-hazrat-ali-ortho',
            'dr-abdul-kadir-goni',
            'dr-billal-hossain-ped',
            'dr-mezbah-ahmed-ent',
            'dr-mostafizur-rahman-mithu',
            'dr-md-nurul-hasan-babu',
            'dr-alfe-sani-moudud-ahmed',
            'dr-md-ruhul-amin-sarker',
            'dr-mosammat-shamim-ara-begum',
            'dr-bipul-kumar-saha',
            'dr-md-mamunur-rashid-ortho',
            'dr-k-m-mohidul-islam',
            'dr-u-k-m-najmun-ara',
            'dr-md-asaduzzaman-neuromedicine',
            'dr-mahmuda-yasmin-shompa',
            'dr-prof-shakil-gafur',
            'dr-hasanul-islam-cardio',
            'dr-tapash-bose-chest',
            'dr-prof-ranjit-basak-ped',
            'dr-syeda-shahnaz-nasrullah',
            'dr-bablu-kumar-saha-pedsurg',
            'dr-hasina-ferdousy-gyn',
            'dr-nilufar-akter-nila',
            'dr-yeasmin-dil-jannat-munni',
            'dr-abdul-hye-rubel-physmed',
            'dr-md-nurul-islam-khan-hep',
            'dr-abeda-akter-ped',
            'dr-md-rashedul-islam-ranju-uro',
            'dr-md-abdullahel-mafi-surgery',
            'dr-shamoli-akter-surg',
            'dr-maruf-hasan-med',
            'dr-mushfiqur-rahman-surg',
            'dr-mosammat-mukta-akter-gyn',
            'mad-kamrul',
            'eb-saiful-ent',
            'mad-jilani-hem',
            'dr-mamun-miya-surg',
            'dr-toufiq-hasan-jishan',
            'dr-nasir-ahmed-ortho',
            'dr-lutful-kabir-med',
            'dr-papri-saha-gyn',
            'dr-allama-iqbal-uro',
            'dr-abdullah-al-mamun-hematology',
            'dr-irfan-rashid-med',
            'dr-sojib-hossain-med',
            'dr-iffat-aziz-sumi',
            'dr-mh-rahman-ent',
            'nl-med2',
            'j-atiur'
          ];
          // CRITICAL: Only sync if doctor is completely missing from Firestore! Never overwrite existing doctor!
          const missingDocs = DOCTORS.filter(d => targetDoctorSyncIds.includes(d.id) && !docRes.docs.some(docD => docD.id === d.id));
          missingDocs.forEach(tDoc => {
            setDoc(doc(db, 'doctors', tDoc.id), tDoc, { merge: true }).catch(e => console.warn(`Auto-syncing missing ${tDoc.id} in DB:`, e));
          });

          // Sync dr-lutful-kabir-med name, degree, schedule and clinics in DB
          const lutfulDoc = docRes.docs.find(docD => docD.id === 'dr-lutful-kabir-med');
          const freshLutful = DOCTORS.find(d => d.id === 'dr-lutful-kabir-med');
          if (lutfulDoc && freshLutful && (lutfulDoc.data()?.name !== freshLutful.name || lutfulDoc.data()?.schedule !== freshLutful.schedule || lutfulDoc.data()?.degree !== freshLutful.degree || !lutfulDoc.data()?.clinics?.includes('c-basunia-nilphamari'))) {
            setDoc(doc(db, 'doctors', 'dr-lutful-kabir-med'), { 
              name: freshLutful.name,
              degree: freshLutful.degree,
              specialty: freshLutful.specialty,
              schedule: freshLutful.schedule,
              clinics: freshLutful.clinics,
              districts: freshLutful.districts,
              availableToday: freshLutful.availableToday,
              rating: freshLutful.rating,
              consultationFee: freshLutful.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating dr-lutful-kabir-med in DB:`, e));
          }

          // Sync dr-papri-saha-gyn name, degree, schedule and clinics in DB
          const papriDoc = docRes.docs.find(docD => docD.id === 'dr-papri-saha-gyn');
          const freshPapri = DOCTORS.find(d => d.id === 'dr-papri-saha-gyn');
          if (papriDoc && freshPapri && (papriDoc.data()?.name !== freshPapri.name || papriDoc.data()?.schedule !== freshPapri.schedule || papriDoc.data()?.degree !== freshPapri.degree || !papriDoc.data()?.clinics?.includes('c-basunia-nilphamari'))) {
            setDoc(doc(db, 'doctors', 'dr-papri-saha-gyn'), { 
              name: freshPapri.name,
              degree: freshPapri.degree,
              specialty: freshPapri.specialty,
              schedule: freshPapri.schedule,
              clinics: freshPapri.clinics,
              districts: freshPapri.districts,
              availableToday: freshPapri.availableToday,
              rating: freshPapri.rating,
              consultationFee: freshPapri.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating dr-papri-saha-gyn in DB:`, e));
          }

          // Sync dr-allama-iqbal-uro name, degree, schedule and clinics in DB
          const allamaDoc = docRes.docs.find(docD => docD.id === 'dr-allama-iqbal-uro');
          const freshAllama = DOCTORS.find(d => d.id === 'dr-allama-iqbal-uro');
          if (allamaDoc && freshAllama && (allamaDoc.data()?.name !== freshAllama.name || allamaDoc.data()?.schedule !== freshAllama.schedule || allamaDoc.data()?.degree !== freshAllama.degree || !allamaDoc.data()?.clinics?.includes('c-ar'))) {
            setDoc(doc(db, 'doctors', 'dr-allama-iqbal-uro'), { 
              name: freshAllama.name,
              degree: freshAllama.degree,
              specialty: freshAllama.specialty,
              schedule: freshAllama.schedule,
              clinics: freshAllama.clinics,
              districts: freshAllama.districts,
              availableToday: freshAllama.availableToday,
              rating: freshAllama.rating,
              consultationFee: freshAllama.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating dr-allama-iqbal-uro in DB:`, e));
          }

          // Sync mad-jilani-hem name, degree, and schedule in DB
          const jilaniDoc = docRes.docs.find(docD => docD.id === 'mad-jilani-hem');
          const freshJilani = DOCTORS.find(d => d.id === 'mad-jilani-hem');
          if (jilaniDoc && freshJilani && (jilaniDoc.data()?.name !== freshJilani.name || jilaniDoc.data()?.schedule !== freshJilani.schedule || jilaniDoc.data()?.degree !== freshJilani.degree)) {
            setDoc(doc(db, 'doctors', 'mad-jilani-hem'), { 
              name: freshJilani.name,
              degree: freshJilani.degree,
              specialty: freshJilani.specialty,
              schedule: freshJilani.schedule,
              clinics: freshJilani.clinics,
              districts: freshJilani.districts,
              availableToday: freshJilani.availableToday,
              rating: freshJilani.rating,
              consultationFee: freshJilani.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating mad-jilani-hem in DB:`, e));
          }

          // Sync mad-kamrul name, degree, and schedule in DB
          const kamrulDoc = docRes.docs.find(docD => docD.id === 'mad-kamrul');
          const freshKamrul = DOCTORS.find(d => d.id === 'mad-kamrul');
          if (kamrulDoc && freshKamrul && (kamrulDoc.data()?.name !== freshKamrul.name || kamrulDoc.data()?.schedule !== freshKamrul.schedule || kamrulDoc.data()?.degree !== freshKamrul.degree)) {
            setDoc(doc(db, 'doctors', 'mad-kamrul'), { 
              name: freshKamrul.name,
              degree: freshKamrul.degree,
              specialty: freshKamrul.specialty,
              schedule: freshKamrul.schedule,
              clinics: freshKamrul.clinics,
              districts: freshKamrul.districts,
              availableToday: freshKamrul.availableToday,
              rating: freshKamrul.rating,
              consultationFee: freshKamrul.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating mad-kamrul in DB:`, e));
          }

          // Sync all 22 A.R. Health City (c-ar) doctors in DB
          const arDoctorIds = [
            'dr-ar-abdul-matin', 'dr-ar-moinul', 'dr-ar-samiur', 'dr-ar-deb-dulal-ray',
            'dr-ar-minhaj', 'dr-ar-rezaul-alam', 'dr-ar-monir', 'dr-ar-shamsur',
            'dr-ar-ashequr', 'dr-ar-mahbubul', 'dr-ar-rupayan-das', 'dr-ar-raisul-alam',
            'dr-ar-nihar-ray', 'dr-ar-rezaul-karim', 'dr-ar-ruhul-amin', 'dr-ar-hasina-banu',
            'dr-ar-abdul-awal', 'dr-ar-towhid-hasan', 'dr-ar-debabrata-haldar',
            'dr-pradip-kumar-roy', 'dr-allama-iqbal-uro', 'mad-sakib'
          ];
          arDoctorIds.forEach(arDocId => {
            const dbDoc = docRes.docs.find(docD => docD.id === arDocId);
            const freshDoc = DOCTORS.find(d => d.id === arDocId);
            if (dbDoc && freshDoc) {
              const dbData = dbDoc.data();
              const needsSync =
                dbData?.name !== freshDoc.name ||
                dbData?.degree !== freshDoc.degree ||
                dbData?.specialty !== freshDoc.specialty ||
                dbData?.schedule !== freshDoc.schedule ||
                !dbData?.clinics?.includes('c-ar');
              if (needsSync) {
                setDoc(doc(db, 'doctors', arDocId), {
                  name: freshDoc.name,
                  degree: freshDoc.degree,
                  specialty: freshDoc.specialty,
                  schedule: freshDoc.schedule,
                  clinics: Array.from(new Set([...(freshDoc.clinics || []), ...(dbData?.clinics || []).filter((c: string) => c !== 'c-madina' || arDocId === 'dr-ar-monir')])),
                  districts: freshDoc.districts,
                  availableToday: freshDoc.availableToday,
                  rating: freshDoc.rating,
                  consultationFee: freshDoc.consultationFee
                }, { merge: true }).catch(e => console.warn(`Updating ${arDocId} in DB:`, e));
              }
            }
          });

          // Sync eb-saiful-ent name, degree, and schedule in DB
          const saifulDoc = docRes.docs.find(docD => docD.id === 'eb-saiful-ent');
          const freshSaiful = DOCTORS.find(d => d.id === 'eb-saiful-ent');
          if (saifulDoc && freshSaiful && (saifulDoc.data()?.name !== freshSaiful.name || saifulDoc.data()?.schedule !== freshSaiful.schedule || saifulDoc.data()?.degree !== freshSaiful.degree)) {
            setDoc(doc(db, 'doctors', 'eb-saiful-ent'), { 
              name: freshSaiful.name,
              degree: freshSaiful.degree,
              specialty: freshSaiful.specialty,
              schedule: freshSaiful.schedule,
              clinics: freshSaiful.clinics,
              districts: freshSaiful.districts,
              availableToday: freshSaiful.availableToday,
              rating: freshSaiful.rating,
              consultationFee: freshSaiful.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating eb-saiful-ent in DB:`, e));
          }

          // Sync eb-asmaul-islam in DB
          const asmaulDoc = docRes.docs.find(docD => docD.id === 'eb-asmaul-islam');
          const freshAsmaul = DOCTORS.find(d => d.id === 'eb-asmaul-islam');
          if (freshAsmaul && (!asmaulDoc || asmaulDoc.data()?.name !== freshAsmaul.name || asmaulDoc.data()?.schedule !== freshAsmaul.schedule || asmaulDoc.data()?.degree !== freshAsmaul.degree || asmaulDoc.data()?.specialty !== freshAsmaul.specialty)) {
            setDoc(doc(db, 'doctors', 'eb-asmaul-islam'), freshAsmaul, { merge: true }).catch(e => console.warn(`Syncing eb-asmaul-islam in DB:`, e));
          }

          // Sync New Life Care (c-newlife) updated doctors in DB
          const newlifeDoctorIds = [
            'dr-iffat-aziz-sumi',
            'dr-abdullah-al-mamun-hematology',
            'dr-md-abu-sayeed-gastro',
            'dr-sohanur-rahman-sohag',
            'dr-mh-rahman-ent',
            'nl-med2',
            'dr-md-najmus-sakib-bari',
            'j-atiur'
          ];
          newlifeDoctorIds.forEach(nlDocId => {
            const dbDoc = docRes.docs.find(docD => docD.id === nlDocId);
            const freshDoc = DOCTORS.find(d => d.id === nlDocId);
            if (dbDoc && freshDoc) {
              const dbData = dbDoc.data();
              const clinicsChanged = JSON.stringify(dbData?.clinics || []) !== JSON.stringify(freshDoc.clinics);
              const needsSync =
                dbData?.name !== freshDoc.name ||
                dbData?.degree !== freshDoc.degree ||
                dbData?.specialty !== freshDoc.specialty ||
                dbData?.schedule !== freshDoc.schedule ||
                clinicsChanged;
              if (needsSync) {
                setDoc(doc(db, 'doctors', nlDocId), {
                  name: freshDoc.name,
                  degree: freshDoc.degree,
                  specialty: freshDoc.specialty,
                  schedule: freshDoc.schedule,
                  clinics: freshDoc.clinics,
                  districts: freshDoc.districts,
                  availableToday: freshDoc.availableToday,
                  rating: freshDoc.rating,
                  consultationFee: freshDoc.consultationFee
                }, { merge: true }).catch(e => console.warn(`Updating ${nlDocId} in DB:`, e));
              }
            }
          });

          // Clean up doctors no longer practicing at clinics from Firestore
          ['pacific-ayesha', 'pacific-selim', 'eb-rasedul-ent', 'eb-shakera-gyn', 'mad-skin1', 'dr-ar-muhid', 'nl-med1', 'nl-card1', 'nl-skin1', 'nl-atiar'].forEach(oldId => {
            if (docRes.docs.some(docD => docD.id === oldId)) {
              import('firebase/firestore').then(({ doc, deleteDoc }) => {
                deleteDoc(doc(db, 'doctors', oldId)).catch(e => console.warn(`Auto-deleting ${oldId} from DB: `, e));
              });
            }
          });

          // Sync dr-drishti-saha new clinic in DB if missing
          const drishtiDoc = docRes.docs.find(docD => docD.id === 'dr-drishti-saha');
          if (drishtiDoc && (!drishtiDoc.data()?.clinics?.includes('c-padma-domar') || !drishtiDoc.data()?.clinics?.includes('c-care-hospital-domar'))) {
            const updatedClinics = Array.from(new Set([...(drishtiDoc.data()?.clinics || []), 'c-padma-domar', 'c-care-hospital-domar']));
            setDoc(doc(db, 'doctors', 'dr-drishti-saha'), { 
              clinics: updatedClinics, 
              schedule: "কেয়ার হাসপাতাল: প্রতিদিন বিকাল ৩টা - রাত ১০টা | সেভেন স্টার: দুপুর ৩টা - রাত ৯টা | পদ্মা ক্লিনিক: দুপুর ২:৩০টা - রাত ৮টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-drishti-saha clinics in DB:`, e));
          }

          // Sync dr-akm-faizullah-bipu new clinic in DB if missing
          const faizullahDoc = docRes.docs.find(docD => docD.id === 'dr-akm-faizullah-bipu');
          if (faizullahDoc && !faizullahDoc.data()?.clinics?.includes('c-care-hospital-domar')) {
            const updatedClinics = Array.from(new Set([...(faizullahDoc.data()?.clinics || []), 'c-care-hospital-domar']));
            setDoc(doc(db, 'doctors', 'dr-akm-faizullah-bipu'), { 
              clinics: updatedClinics, 
              schedule: "কেয়ার হাসপাতাল: প্রতিদিন বিকাল ৩টা - রাত ৮টা | আপডেট হসপিটাল: শনি, সোম ও বুধ বিকাল ৩টা - রাত ১০টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-akm-faizullah-bipu clinics in DB:`, e));
          }

          // Sync dr-md-abu-taher-gyn new clinic in DB if missing
          const abuTaherDoc = docRes.docs.find(docD => docD.id === 'dr-md-abu-taher-gyn');
          if (abuTaherDoc && !abuTaherDoc.data()?.clinics?.includes('c-dimla-update-clinic')) {
            const updatedClinics = Array.from(new Set([...(abuTaherDoc.data()?.clinics || []), 'c-dimla-update-clinic']));
            setDoc(doc(db, 'doctors', 'dr-md-abu-taher-gyn'), { 
              clinics: updatedClinics, 
              districts: Array.from(new Set([...(abuTaherDoc.data()?.districts || []), 'Dimla', 'ডিমলা'])),
              schedule: "ডোমার পদ্মা ক্লিনিক: দুপুর ২:৩০টা - রাত ১০টা | ডিমলা আপডেট ক্লিনিক: নির্ধারিত সময়ে (যোগাযোগ সাপেক্ষে)" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-md-abu-taher-gyn clinics in DB:`, e));
          }

          // Sync dr-paramita-roy new clinic in DB if missing
          const paramitaDoc = docRes.docs.find(docD => docD.id === 'dr-paramita-roy');
          if (paramitaDoc && !paramitaDoc.data()?.clinics?.includes('c-doctors-dimla')) {
            const updatedClinics = Array.from(new Set([...(paramitaDoc.data()?.clinics || []), 'c-doctors-dimla']));
            setDoc(doc(db, 'doctors', 'dr-paramita-roy'), { 
              clinics: updatedClinics, 
              districts: Array.from(new Set([...(paramitaDoc.data()?.districts || []), 'Dimla', 'ডিমলা'])),
              schedule: "পদ্মা ক্লিনিক ডোমার: প্রতিদিন দুপুর ২:৩০টা - রাত ৯টা | ডক্টরস ডায়াগনস্টিক ডিমলা: প্রতি সোমবার দুপুর ২:৩০টা - বিকাল ৫টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-paramita-roy clinics in DB:`, e));
          }

          // Sync dr-partha-pratim-pramanik new clinic in DB if missing
          const parthaDoc = docRes.docs.find(docD => docD.id === 'dr-partha-pratim-pramanik');
          if (parthaDoc && !parthaDoc.data()?.clinics?.includes('c-sohel-dimla')) {
            const updatedClinics = Array.from(new Set([...(parthaDoc.data()?.clinics || []), 'c-sohel-dimla']));
            setDoc(doc(db, 'doctors', 'dr-partha-pratim-pramanik'), { 
              clinics: updatedClinics, 
              districts: Array.from(new Set([...(parthaDoc.data()?.districts || []), 'Dimla', 'ডিমলা'])),
              schedule: "সেভেন স্টার ডোমার: মঙ্গলবার দুপুর ২টা - সন্ধ্যা ৬টা | সোহেল ডিজিটাল ডিমলা: শুক্রবার দুপুর ১টা - বিকাল ৫টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-partha-pratim-pramanik clinics in DB:`, e));
          }

          // Sync dr-md-mazharul-islam new clinic in DB if missing
          const mazharulDoc = docRes.docs.find(docD => docD.id === 'dr-md-mazharul-islam');
          if (mazharulDoc && !mazharulDoc.data()?.clinics?.includes('c-sonar-bangla-dimla')) {
            const updatedClinics = Array.from(new Set([...(mazharulDoc.data()?.clinics || []), 'c-sonar-bangla-dimla']));
            setDoc(doc(db, 'doctors', 'dr-md-mazharul-islam'), { 
              clinics: updatedClinics, 
              schedule: "লাইফ ডায়াগনস্টিক: প্রতিদিন বিকাল ৪টা - রাত ১০টা | সোনার বাংলা: দুপুর ২:৩০টা - বিকাল ৫টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-md-mazharul-islam clinics in DB:`, e));
          }

          // Sync dr-iqbal-ahmed-dimla new clinic in DB if missing
          const iqbalDoc = docRes.docs.find(docD => docD.id === 'dr-iqbal-ahmed-dimla');
          if (iqbalDoc && !iqbalDoc.data()?.clinics?.includes('c-sohel-dimla')) {
            const updatedClinics = Array.from(new Set([...(iqbalDoc.data()?.clinics || []), 'c-sohel-dimla']));
            setDoc(doc(db, 'doctors', 'dr-iqbal-ahmed-dimla'), { 
              clinics: updatedClinics, 
              schedule: "লাইফ ডায়াগনস্টিক: শুক্রবার সকাল ১০টা - রাত ৮টা | সোহেল ডিজিটাল: মঙ্গলবার সকাল ১১টা - বিকাল ৫টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-iqbal-ahmed-dimla clinics in DB:`, e));
          }

          // Sync dr-sharmin-sultana-sathi new clinic in DB if missing
          const sharminDoc = docRes.docs.find(docD => docD.id === 'dr-sharmin-sultana-sathi');
          if (sharminDoc && !sharminDoc.data()?.clinics?.includes('c-golden-domar')) {
            const updatedClinics = Array.from(new Set([...(sharminDoc.data()?.clinics || []), 'c-golden-domar']));
            setDoc(doc(db, 'doctors', 'dr-sharmin-sultana-sathi'), { 
              clinics: updatedClinics, 
              schedule: "সেভেন স্টার: প্রতিদিন সন্ধ্যা ৬টা - রাত ৯টা | গোল্ডেন ডায়াগনস্টিক: প্রতিদিন বিকাল ৪টা - রাত ১০টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-sharmin-sultana-sathi clinics in DB:`, e));
          }

          // Sync dr-mominur-rahman-sonet new clinic in DB if missing
          const sonetDoc = docRes.docs.find(docD => docD.id === 'dr-mominur-rahman-sonet');
          if (sonetDoc && !sonetDoc.data()?.clinics?.includes('c-al-madina-domar')) {
            const updatedClinics = Array.from(new Set([...(sonetDoc.data()?.clinics || []), 'c-al-madina-domar']));
            setDoc(doc(db, 'doctors', 'dr-mominur-rahman-sonet'), { 
              clinics: updatedClinics, 
              schedule: "সেভেন স্টার ও আল-মদিনা: প্রতিদিন বিকাল ৩টা থেকে রাত ৮টা" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-mominur-rahman-sonet clinics in DB:`, e));
          }

          // Sync dr-gaosul-alam-mostakin new clinic in DB if missing
          const mostakinDoc = docRes.docs.find(docD => docD.id === 'dr-gaosul-alam-mostakin');
          if (mostakinDoc && !mostakinDoc.data()?.clinics?.includes('c-al-madina-domar')) {
            const updatedClinics = Array.from(new Set([...(mostakinDoc.data()?.clinics || []), 'c-al-madina-domar']));
            setDoc(doc(db, 'doctors', 'dr-gaosul-alam-mostakin'), { 
              clinics: updatedClinics, 
              name: "ডাঃ মোঃ গাওসুল আলম মোস্তাকিন (ইয়েন)",
              schedule: "প্রতিদিন সকাল ১০টা থেকে বিকাল ৫টা পর্যন্ত" 
            }, { merge: true }).catch(e => console.warn(`Updating dr-gaosul-alam-mostakin clinics in DB:`, e));
          }

          // Sync eb-mezbah-uro name and schedule in DB
          const mezbahDoc = docRes.docs.find(docD => docD.id === 'eb-mezbah-uro');
          if (mezbahDoc && (mezbahDoc.data()?.schedule !== "প্রতি মঙ্গলবার বিকাল ৩টা থেকে রাত ৯টা পর্যন্ত" || mezbahDoc.data()?.name !== "ডাঃ মেজবাউল মোকাররম বিন মেজবা")) {
            setDoc(doc(db, 'doctors', 'eb-mezbah-uro'), { 
              name: "ডাঃ মেজবাউল মোকাররম বিন মেজবা",
              schedule: "প্রতি মঙ্গলবার বিকাল ৩টা থেকে রাত ৯টা পর্যন্ত" 
            }, { merge: true }).catch(e => console.warn(`Updating eb-mezbah-uro schedule in DB:`, e));
          }

          // Sync eb-mostafa-med schedule in DB
          const mostafaDoc = docRes.docs.find(docD => docD.id === 'eb-mostafa-med');
          if (mostafaDoc && mostafaDoc.data()?.schedule !== "প্রতি মঙ্গলবার, দুপুর ২টা হতে রাত ৮টা") {
            setDoc(doc(db, 'doctors', 'eb-mostafa-med'), { 
              schedule: "প্রতি মঙ্গলবার, দুপুর ২টা হতে রাত ৮টা" 
            }, { merge: true }).catch(e => console.warn(`Updating eb-mostafa-med schedule in DB:`, e));
          }

          // Sync j-al-amin schedule and details in DB
          const alAminDoc = docRes.docs.find(docD => docD.id === 'j-al-amin');
          if (alAminDoc && (alAminDoc.data()?.schedule !== "প্রতি রবিবার দুপুর ২টা থেকে রাত ৮ টা পর্যন্ত" || !alAminDoc.data()?.clinics?.includes('c-janata'))) {
            const updatedClinics = Array.from(new Set([...(alAminDoc.data()?.clinics || []), 'c-janata']));
            setDoc(doc(db, 'doctors', 'j-al-amin'), { 
              name: "ডাঃ মোঃ আল-আমিন",
              degree: "এমবিবিএস, বিসিএস (স্বাস্থ্য), ডিইউএম/ডিইএম (বাংলাদেশ মেডিক্যাল বিশ্ববিদ্যালয়, ঢাকা), এফসিপিএস, এফপি (এন্ডোক্রাইনোলজি ও মেটাবলিজম) | রংপুর মেডিকেল কলেজ ও হাসপাতাল, রংপুর | হরমোন, ডায়াবেটিস ও মেটাবলিজম বিশেষজ্ঞ",
              specialty: "Endocrinology",
              clinics: updatedClinics,
              districts: Array.from(new Set([...(alAminDoc.data()?.districts || []), 'Nilphamari', 'নীলফামারী', 'Rangpur'])),
              schedule: "প্রতি রবিবার দুপুর ২টা থেকে রাত ৮ টা পর্যন্ত" 
            }, { merge: true }).catch(e => console.warn(`Updating j-al-amin schedule in DB:`, e));
          }

          // Sync dr-hanan-ashavee-sonologist clinics in DB
          const hananDoc = docRes.docs.find(docD => docD.id === 'dr-hanan-ashavee-sonologist');
          if (hananDoc && (!hananDoc.data()?.clinics?.includes('c-pacific') || !hananDoc.data()?.clinics?.includes('c-janata'))) {
            const updatedClinics = Array.from(new Set([...(hananDoc.data()?.clinics || []), 'c-pacific', 'c-janata']));
            setDoc(doc(db, 'doctors', 'dr-hanan-ashavee-sonologist'), { 
              clinics: updatedClinics,
              specialty: "Sonologist"
            }, { merge: true }).catch(e => console.warn(`Updating dr-hanan-ashavee-sonologist clinics in DB:`, e));
          }
          // Sync dr-maruf-hasan-med schedule and details in DB
          const marufDoc = docRes.docs.find(docD => docD.id === 'dr-maruf-hasan-med');
          const localMaruf = DOCTORS.find(d => d.id === 'dr-maruf-hasan-med');
          if (localMaruf && marufDoc && (marufDoc.data()?.schedule !== localMaruf.schedule || marufDoc.data()?.degree !== localMaruf.degree || !marufDoc.data()?.clinics?.includes('c-new-holy-care'))) {
            setDoc(doc(db, 'doctors', 'dr-maruf-hasan-med'), {
              name: localMaruf.name,
              degree: localMaruf.degree,
              specialty: localMaruf.specialty,
              clinics: Array.from(new Set([...(marufDoc.data()?.clinics || []), 'c-new-holy-care'])),
              districts: Array.from(new Set([...(marufDoc.data()?.districts || []), 'Nilphamari', 'নীলফামারী', 'Rangpur'])),
              schedule: localMaruf.schedule,
              consultationFee: localMaruf.consultationFee
            }, { merge: true }).catch(e => console.warn(`Updating dr-maruf-hasan-med in DB:`, e));
          }

          // Also auto-sync or update hospital in DB
          const siddhikaDoc = hospRes.docs.find(docH => docH.id === 'c-siddhika-domar');
          const siddhikaHosp = CLINICS.find(c => c.id === 'c-siddhika-domar');
          if (siddhikaHosp) {
            if (!siddhikaDoc) {
              setDoc(doc(db, 'hospitals', siddhikaHosp.id), siddhikaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-siddhika-domar in DB:`, e));
            } else if (siddhikaDoc.data()?.name !== siddhikaHosp.name) {
              setDoc(doc(db, 'hospitals', siddhikaHosp.id), { name: siddhikaHosp.name }, { merge: true }).catch(e => console.warn(`Updating c-siddhika-domar name:`, e));
            }
          }

          const sevenStarDoc = hospRes.docs.find(docH => docH.id === 'c-seven-star-domar');
          const sevenStarHosp = CLINICS.find(c => c.id === 'c-seven-star-domar');
          if (sevenStarHosp) {
            if (!sevenStarDoc) {
              setDoc(doc(db, 'hospitals', sevenStarHosp.id), sevenStarHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-seven-star-domar in DB:`, e));
            } else if (sevenStarDoc.data()?.name !== sevenStarHosp.name) {
              setDoc(doc(db, 'hospitals', sevenStarHosp.id), { name: sevenStarHosp.name }, { merge: true }).catch(e => console.warn(`Updating c-seven-star-domar name:`, e));
            }
          }

          const padmaDoc = hospRes.docs.find(docH => docH.id === 'c-padma-domar');
          const padmaHosp = CLINICS.find(c => c.id === 'c-padma-domar');
          if (padmaHosp) {
            if (!padmaDoc) {
              setDoc(doc(db, 'hospitals', padmaHosp.id), padmaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-padma-domar in DB:`, e));
            } else if (padmaDoc.data()?.name !== padmaHosp.name) {
              setDoc(doc(db, 'hospitals', padmaHosp.id), { name: padmaHosp.name }, { merge: true }).catch(e => console.warn(`Updating c-padma-domar name:`, e));
            }
          }

          const alMadinaDoc = hospRes.docs.find(docH => docH.id === 'c-al-madina-domar');
          const alMadinaHosp = CLINICS.find(c => c.id === 'c-al-madina-domar');
          if (alMadinaHosp) {
            if (!alMadinaDoc) {
              setDoc(doc(db, 'hospitals', alMadinaHosp.id), alMadinaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-al-madina-domar in DB:`, e));
            } else if (alMadinaDoc.data()?.name !== alMadinaHosp.name) {
              setDoc(doc(db, 'hospitals', alMadinaHosp.id), { name: alMadinaHosp.name, address: alMadinaHosp.address, doctors: alMadinaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-al-madina-domar name:`, e));
            }
          }

          const domarGeneralDoc = hospRes.docs.find(docH => docH.id === 'c-domar-general');
          const domarGeneralHosp = CLINICS.find(c => c.id === 'c-domar-general');
          if (domarGeneralHosp) {
            if (!domarGeneralDoc) {
              setDoc(doc(db, 'hospitals', domarGeneralHosp.id), domarGeneralHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-domar-general in DB:`, e));
            } else if (domarGeneralDoc.data()?.name !== domarGeneralHosp.name || domarGeneralDoc.data()?.address !== domarGeneralHosp.address) {
              setDoc(doc(db, 'hospitals', domarGeneralHosp.id), { name: domarGeneralHosp.name, address: domarGeneralHosp.address, doctors: domarGeneralHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-domar-general in DB:`, e));
            }
          }

          const pulseDoc = hospRes.docs.find(docH => docH.id === 'c-pulse-domar');
          const pulseHosp = CLINICS.find(c => c.id === 'c-pulse-domar');
          if (pulseHosp) {
            if (!pulseDoc) {
              setDoc(doc(db, 'hospitals', pulseHosp.id), pulseHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-pulse-domar in DB:`, e));
            } else if (pulseDoc.data()?.name !== pulseHosp.name || pulseDoc.data()?.address !== pulseHosp.address) {
              setDoc(doc(db, 'hospitals', pulseHosp.id), { name: pulseHosp.name, address: pulseHosp.address, doctors: pulseHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-pulse-domar in DB:`, e));
            }
          }

          const updateHospDoc = hospRes.docs.find(docH => docH.id === 'c-domar-update-hospital');
          const updateHosp = CLINICS.find(c => c.id === 'c-domar-update-hospital');
          if (updateHosp) {
            if (!updateHospDoc) {
              setDoc(doc(db, 'hospitals', updateHosp.id), updateHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-domar-update-hospital in DB:`, e));
            } else if (updateHospDoc.data()?.name !== updateHosp.name || updateHospDoc.data()?.address !== updateHosp.address) {
              setDoc(doc(db, 'hospitals', updateHosp.id), { name: updateHosp.name, address: updateHosp.address, doctors: updateHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-domar-update-hospital in DB:`, e));
            }
          }

          const goldenDoc = hospRes.docs.find(docH => docH.id === 'c-golden-domar');
          const goldenHosp = CLINICS.find(c => c.id === 'c-golden-domar');
          if (goldenHosp) {
            if (!goldenDoc) {
              setDoc(doc(db, 'hospitals', goldenHosp.id), goldenHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-golden-domar in DB:`, e));
            } else if (goldenDoc.data()?.name !== goldenHosp.name || goldenDoc.data()?.address !== goldenHosp.address) {
              setDoc(doc(db, 'hospitals', goldenHosp.id), { name: goldenHosp.name, address: goldenHosp.address, doctors: goldenHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-golden-domar in DB:`, e));
            }
          }

          const careDoc = hospRes.docs.find(docH => docH.id === 'c-care-hospital-domar');
          const careHosp = CLINICS.find(c => c.id === 'c-care-hospital-domar');
          if (careHosp) {
            if (!careDoc) {
              setDoc(doc(db, 'hospitals', careHosp.id), careHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-care-hospital-domar in DB:`, e));
            } else if (careDoc.data()?.name !== careHosp.name || careDoc.data()?.address !== careHosp.address) {
              setDoc(doc(db, 'hospitals', careHosp.id), { name: careHosp.name, address: careHosp.address, doctors: careHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-care-hospital-domar in DB:`, e));
            }
          }

          const newJanataDoc = hospRes.docs.find(docH => docH.id === 'c-new-janata-dimla');
          const newJanataHosp = CLINICS.find(c => c.id === 'c-new-janata-dimla');
          if (newJanataHosp) {
            if (!newJanataDoc) {
              setDoc(doc(db, 'hospitals', newJanataHosp.id), newJanataHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-new-janata-dimla in DB:`, e));
            } else if (newJanataDoc.data()?.name !== newJanataHosp.name || newJanataDoc.data()?.address !== newJanataHosp.address) {
              setDoc(doc(db, 'hospitals', newJanataHosp.id), { name: newJanataHosp.name, address: newJanataHosp.address, doctors: newJanataHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-new-janata-dimla in DB:`, e));
            }
          }

          const dimlaUpdateDoc = hospRes.docs.find(docH => docH.id === 'c-dimla-update-clinic');
          const dimlaUpdateHosp = CLINICS.find(c => c.id === 'c-dimla-update-clinic');
          if (dimlaUpdateHosp) {
            if (!dimlaUpdateDoc) {
              setDoc(doc(db, 'hospitals', dimlaUpdateHosp.id), dimlaUpdateHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-dimla-update-clinic in DB:`, e));
            } else if (dimlaUpdateDoc.data()?.name !== dimlaUpdateHosp.name || dimlaUpdateDoc.data()?.address !== dimlaUpdateHosp.address) {
              setDoc(doc(db, 'hospitals', dimlaUpdateHosp.id), { name: dimlaUpdateHosp.name, address: dimlaUpdateHosp.address, doctors: dimlaUpdateHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-dimla-update-clinic in DB:`, e));
            }
          }

          const shurokkhaDoc = hospRes.docs.find(docH => docH.id === 'c-shurokkha-dimla');
          const shurokkhaHosp = CLINICS.find(c => c.id === 'c-shurokkha-dimla');
          if (shurokkhaHosp) {
            if (!shurokkhaDoc) {
              setDoc(doc(db, 'hospitals', shurokkhaHosp.id), shurokkhaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-shurokkha-dimla in DB:`, e));
            } else if (shurokkhaDoc.data()?.name !== shurokkhaHosp.name || shurokkhaDoc.data()?.address !== shurokkhaHosp.address) {
              setDoc(doc(db, 'hospitals', shurokkhaHosp.id), { name: shurokkhaHosp.name, address: shurokkhaHosp.address, doctors: shurokkhaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-shurokkha-dimla in DB:`, e));
            }
          }

          const doctorsDimlaDoc = hospRes.docs.find(docH => docH.id === 'c-doctors-dimla');
          const doctorsDimlaHosp = CLINICS.find(c => c.id === 'c-doctors-dimla');
          if (doctorsDimlaHosp) {
            if (!doctorsDimlaDoc) {
              setDoc(doc(db, 'hospitals', doctorsDimlaHosp.id), doctorsDimlaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-doctors-dimla in DB:`, e));
            } else if (doctorsDimlaDoc.data()?.name !== doctorsDimlaHosp.name || doctorsDimlaDoc.data()?.address !== doctorsDimlaHosp.address) {
              setDoc(doc(db, 'hospitals', doctorsDimlaHosp.id), { name: doctorsDimlaHosp.name, address: doctorsDimlaHosp.address, doctors: doctorsDimlaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-doctors-dimla in DB:`, e));
            }
          }

          const lifeDimlaDoc = hospRes.docs.find(docH => docH.id === 'c-life-dimla');
          const lifeDimlaHosp = CLINICS.find(c => c.id === 'c-life-dimla');
          if (lifeDimlaHosp) {
            if (!lifeDimlaDoc) {
              setDoc(doc(db, 'hospitals', lifeDimlaHosp.id), lifeDimlaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-life-dimla in DB:`, e));
            } else if (lifeDimlaDoc.data()?.name !== lifeDimlaHosp.name || lifeDimlaDoc.data()?.address !== lifeDimlaHosp.address) {
              setDoc(doc(db, 'hospitals', lifeDimlaHosp.id), { name: lifeDimlaHosp.name, address: lifeDimlaHosp.address, doctors: lifeDimlaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-life-dimla in DB:`, e));
            }
          }

          const sonarBanglaDoc = hospRes.docs.find(docH => docH.id === 'c-sonar-bangla-dimla');
          const sonarBanglaHosp = CLINICS.find(c => c.id === 'c-sonar-bangla-dimla');
          if (sonarBanglaHosp) {
            if (!sonarBanglaDoc) {
              setDoc(doc(db, 'hospitals', sonarBanglaHosp.id), sonarBanglaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-sonar-bangla-dimla in DB:`, e));
            } else if (sonarBanglaDoc.data()?.name !== sonarBanglaHosp.name || sonarBanglaDoc.data()?.address !== sonarBanglaHosp.address) {
              setDoc(doc(db, 'hospitals', sonarBanglaHosp.id), { name: sonarBanglaHosp.name, address: sonarBanglaHosp.address, doctors: sonarBanglaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-sonar-bangla-dimla in DB:`, e));
            }
          }

          const sohelDoc = hospRes.docs.find(docH => docH.id === 'c-sohel-dimla');
          const sohelHosp = CLINICS.find(c => c.id === 'c-sohel-dimla');
          if (sohelHosp) {
            if (!sohelDoc) {
              setDoc(doc(db, 'hospitals', sohelHosp.id), sohelHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-sohel-dimla in DB:`, e));
            } else if (sohelDoc.data()?.name !== sohelHosp.name || sohelDoc.data()?.address !== sohelHosp.address) {
              setDoc(doc(db, 'hospitals', sohelHosp.id), { name: sohelHosp.name, address: sohelHosp.address, doctors: sohelHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-sohel-dimla in DB:`, e));
            }
          }

          const janataDoc = hospRes.docs.find(docH => docH.id === 'c-janata');
          const janataHosp = CLINICS.find(c => c.id === 'c-janata');
          if (janataHosp) {
            const currentDocList = janataDoc?.data()?.doctors || [];
            const hasMissingTarget = janataHosp.doctors.some(id => !currentDocList.includes(id));
            if (!janataDoc) {
              setDoc(doc(db, 'hospitals', janataHosp.id), janataHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-janata in DB:`, e));
            } else if (janataDoc.data()?.name !== janataHosp.name || janataDoc.data()?.address !== janataHosp.address || hasMissingTarget) {
              setDoc(doc(db, 'hospitals', janataHosp.id), { name: janataHosp.name, address: janataHosp.address, doctors: janataHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-janata in DB:`, e));
            }
          }

          const holyCareDoc = hospRes.docs.find(docH => docH.id === 'c-new-holy-care');
          const holyCareHosp = CLINICS.find(c => c.id === 'c-new-holy-care');
          if (holyCareHosp) {
            const currentDocList = holyCareDoc?.data()?.doctors || [];
            const hasMissingTarget = holyCareHosp.doctors.some(id => !currentDocList.includes(id));
            if (!holyCareDoc) {
              setDoc(doc(db, 'hospitals', holyCareHosp.id), holyCareHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-new-holy-care in DB:`, e));
            } else if (holyCareDoc.data()?.name !== holyCareHosp.name || holyCareDoc.data()?.address !== holyCareHosp.address || hasMissingTarget) {
              setDoc(doc(db, 'hospitals', holyCareHosp.id), { name: holyCareHosp.name, address: holyCareHosp.address, doctors: holyCareHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-new-holy-care in DB:`, e));
            }
          }

          const madinaDoc = hospRes.docs.find(docH => docH.id === 'c-madina');
          const madinaHosp = CLINICS.find(c => c.id === 'c-madina');
          if (madinaHosp) {
            const currentDocList = madinaDoc?.data()?.doctors || [];
            const hasMissingTarget = madinaHosp.doctors.some(id => !currentDocList.includes(id));
            const hasSakibInMadina = currentDocList.includes('mad-sakib');
            const hasSkin1InMadina = currentDocList.includes('mad-skin1');
            if (!madinaDoc) {
              setDoc(doc(db, 'hospitals', madinaHosp.id), madinaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-madina in DB:`, e));
            } else if (madinaDoc.data()?.name !== madinaHosp.name || madinaDoc.data()?.address !== madinaHosp.address || hasMissingTarget || hasSakibInMadina || hasSkin1InMadina) {
              setDoc(doc(db, 'hospitals', madinaHosp.id), { name: madinaHosp.name, address: madinaHosp.address, doctors: madinaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-madina in DB:`, e));
            }
          }

          const nationalDoc = hospRes.docs.find(docH => docH.id === 'c-national-jaldhaka');
          const nationalHosp = CLINICS.find(c => c.id === 'c-national-jaldhaka');
          if (nationalHosp) {
            const currentDocList = nationalDoc?.data()?.doctors || [];
            const hasMissingTarget = nationalHosp.doctors.some(id => !currentDocList.includes(id));
            if (!nationalDoc) {
              setDoc(doc(db, 'hospitals', nationalHosp.id), nationalHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-national-jaldhaka in DB:`, e));
            } else if (nationalDoc.data()?.name !== nationalHosp.name || nationalDoc.data()?.address !== nationalHosp.address || hasMissingTarget) {
              setDoc(doc(db, 'hospitals', nationalHosp.id), { name: nationalHosp.name, address: nationalHosp.address, doctors: nationalHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-national-jaldhaka in DB:`, e));
            }
          }

          const basuniaDoc = hospRes.docs.find(docH => docH.id === 'c-basunia-nilphamari');
          const basuniaHosp = CLINICS.find(c => c.id === 'c-basunia-nilphamari');
          if (basuniaHosp) {
            const currentDocList = basuniaDoc?.data()?.doctors || [];
            const hasMissingTarget = basuniaHosp.doctors.some(id => !currentDocList.includes(id));
            if (!basuniaDoc) {
              setDoc(doc(db, 'hospitals', basuniaHosp.id), basuniaHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-basunia-nilphamari in DB:`, e));
            } else if (basuniaDoc.data()?.name !== basuniaHosp.name || basuniaDoc.data()?.address !== basuniaHosp.address || hasMissingTarget) {
              setDoc(doc(db, 'hospitals', basuniaHosp.id), { name: basuniaHosp.name, address: basuniaHosp.address, doctors: basuniaHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-basunia-nilphamari in DB:`, e));
            }
          }

          const arDoc = hospRes.docs.find(docH => docH.id === 'c-ar');
          const arHosp = CLINICS.find(c => c.id === 'c-ar');
          if (arHosp) {
            const currentDocList = arDoc?.data()?.doctors || [];
            const listChanged = JSON.stringify(currentDocList) !== JSON.stringify(arHosp.doctors);
            if (!arDoc) {
              setDoc(doc(db, 'hospitals', arHosp.id), arHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-ar in DB:`, e));
            } else if (arDoc.data()?.name !== arHosp.name || arDoc.data()?.address !== arHosp.address || listChanged) {
              setDoc(doc(db, 'hospitals', arHosp.id), { name: arHosp.name, address: arHosp.address, doctors: arHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-ar in DB:`, e));
            }
          }

          const newlifeDoc = hospRes.docs.find(docH => docH.id === 'c-newlife');
          const newlifeHosp = CLINICS.find(c => c.id === 'c-newlife');
          if (newlifeHosp) {
            const currentDocList = newlifeDoc?.data()?.doctors || [];
            const listChanged = JSON.stringify(currentDocList) !== JSON.stringify(newlifeHosp.doctors);
            if (!newlifeDoc) {
              setDoc(doc(db, 'hospitals', newlifeHosp.id), newlifeHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-newlife in DB:`, e));
            } else if (newlifeDoc.data()?.name !== newlifeHosp.name || newlifeDoc.data()?.address !== newlifeHosp.address || listChanged) {
              setDoc(doc(db, 'hospitals', newlifeHosp.id), { 
                name: newlifeHosp.name, 
                address: newlifeHosp.address, 
                doctors: newlifeHosp.doctors
              }, { merge: true }).catch(e => console.warn(`Updating c-newlife in DB:`, e));
            }
          }

          const peopleCareDoc = hospRes.docs.find(docH => docH.id === 'c-people-care-rangpur');
          const peopleCareHosp = CLINICS.find(c => c.id === 'c-people-care-rangpur');
          if (peopleCareHosp) {
            if (!peopleCareDoc) {
              setDoc(doc(db, 'hospitals', peopleCareHosp.id), peopleCareHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-people-care-rangpur in DB:`, e));
            } else if (peopleCareDoc.data()?.name !== peopleCareHosp.name || peopleCareDoc.data()?.address !== peopleCareHosp.address) {
              setDoc(doc(db, 'hospitals', peopleCareHosp.id), { name: peopleCareHosp.name, address: peopleCareHosp.address, doctors: peopleCareHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-people-care-rangpur in DB:`, e));
            }
          }

          const updateRangpurDoc = hospRes.docs.find(docH => docH.id === 'c-update-rangpur');
          const updateRangpurHosp = CLINICS.find(c => c.id === 'c-update-rangpur');
          if (updateRangpurHosp) {
            if (!updateRangpurDoc) {
              setDoc(doc(db, 'hospitals', updateRangpurHosp.id), updateRangpurHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-update-rangpur in DB:`, e));
            } else if (updateRangpurDoc.data()?.name !== updateRangpurHosp.name || updateRangpurDoc.data()?.address !== updateRangpurHosp.address) {
              setDoc(doc(db, 'hospitals', updateRangpurHosp.id), { name: updateRangpurHosp.name, address: updateRangpurHosp.address, doctors: updateRangpurHosp.doctors }, { merge: true }).catch(e => console.warn(`Updating c-update-rangpur in DB:`, e));
            }
          }

          const ebadotDoc = hospRes.docs.find(docH => docH.id === 'c-ebadot');
          const ebadotHosp = CLINICS.find(c => c.id === 'c-ebadot');
          if (ebadotHosp) {
            const currentDocList = (ebadotDoc?.data()?.doctors || []);
            const hasRemovedDocInList = currentDocList.includes('eb-rasedul-ent') || currentDocList.includes('eb-shakera-gyn');
            const hasMissingTarget = ebadotHosp.doctors.some(id => !currentDocList.includes(id));
            if (!ebadotDoc) {
              setDoc(doc(db, 'hospitals', ebadotHosp.id), ebadotHosp, { merge: true }).catch(e => console.warn(`Auto-syncing c-ebadot in DB:`, e));
            } else if (hasRemovedDocInList || hasMissingTarget || ebadotDoc.data()?.name !== ebadotHosp.name || ebadotDoc.data()?.address !== ebadotHosp.address) {
              setDoc(doc(db, 'hospitals', ebadotHosp.id), { 
                name: ebadotHosp.name, 
                address: ebadotHosp.address, 
                doctors: ebadotHosp.doctors 
              }, { merge: true }).catch(e => console.warn(`Updating c-ebadot in DB:`, e));
            }
          }
        }).catch(() => {});
      }

      const dbHospitals = hospRes.docs.map(h => ({ id: h.id, ...h.data() } as Clinic));
      const dbTests = testRes.docs.map(t => ({ id: t.id, ...t.data() } as LabTest));

      // Merge DB data with local constants: DB version has precedence, but newly updated verified doctor records and local entries not in DB take precedence
      const updatedDoctorTargetIds = [
        'eb-roni-ortho', 'eb-murad-med', 'eb-mostafa-med', 'eb-saiful-card', 'eb-sabur-nephro',
        'eb-firoz-ent', 'eb-nasera-gyn', 'eb-munira', 'eb-narayan-neuro',
        'eb-resaul-med', 'eb-mahabub-med', 'eb-kaushik-ped', 'eb-sohel-ortho', 'eb-saiful-ent',
        'eb-mezbah-uro', 'eb-tanvir-psych', 'eb-sohrab-surg', 'eb-pavel-surg', 'eb-asmaul-islam',
        'pacific-ali', 'pacific-altaf', 'pacific-hafiz', 'pacific-sabuj', 'pacific-shahjada', 'pacific-alamin', 'pacific-robiul', 'pacific-sarwar', 'pacific-kayes',
        'j-rikkon', 'j-shaheen-gyn', 'j-al-amin',
        'gs-obayda', 'gs-fahim', 'gs-nuruzzaman', 'gs-asad-card',
        'dr-ar-abdul-matin', 'dr-ar-moinul', 'dr-ar-samiur', 'dr-ar-deb-dulal-ray',
        'dr-ar-minhaj', 'dr-ar-rezaul-alam', 'dr-ar-monir', 'dr-ar-shamsur',
        'dr-ar-ashequr', 'dr-ar-mahbubul', 'dr-ar-rupayan-das', 'dr-ar-raisul-alam',
        'dr-ar-nihar-ray', 'dr-ar-rezaul-karim', 'dr-ar-ruhul-amin', 'dr-ar-hasina-banu',
        'dr-ar-abdul-awal', 'dr-ar-towhid-hasan', 'dr-ar-debabrata-haldar',
        'dr-pradip-kumar-roy', 'dr-allama-iqbal-uro', 'mad-sakib',
        'ev-asad', 'ev-nripen', 'ek-gyn1',
        'dr-aratul-akter-biva',
        'dr-sarwar-alam-pulse',
        'dr-asduzzaman-shah-ortho',
        'dr-akm-faizullah-bipu',
        'dr-farhanul-hasan-sifat',
        'dr-hemanta-kumar-roy-ortho',
        'dr-mehedi-hasan-rubel',
        'dr-sudhangshu-ranjan-biswas',
        'dr-sharmin-sultana-sathi',
        'dr-md-abdur-rahim-ortho',
        'dr-nazmul-sakib-care',
        'dr-dokhina-mohan-roy',
        'dr-rayhan-bari',
        'dr-minhajul-korim-tushar',
        'dr-mr-sharmin-gyn',
        'dr-drishti-saha',
        'dr-din-mohammad-dimla',
        'dr-hirok-kumar-roy',
        'dr-niranjan-kumar-roy',
        'dr-mimosa-ferdousi',
        'dr-abdur-rahim-riyad-dimla',
        'dr-md-abu-taher-gyn',
        'dr-sabrina-alam-mukta',
        'dr-md-sakib-ohab-ortho',
        'dr-ma-hai-dimla',
        'dr-ahm-rezaul-korib-sojib',
        'dr-md-moniruzzaman-moni',
        'dr-md-sultan-mahbub',
        'dr-mohammad-kamruzzaman-ped',
        'dr-paramita-roy',
        'dr-md-asaduzzaman-asad-dimla',
        'dr-md-mazharul-islam',
        'dr-iqbal-ahmed-dimla',
        'dr-rebeka-sultana-khushi',
        'dr-md-jahangir-alam-dimla',
        'dr-saiful-islam-dental-dimla',
        'dr-md-atikul-islam-dimla',
        'dr-sanjida-rahman-dental',
        'dr-partha-pratim-pramanik',
        'dr-md-mazharul-islam',
        'dr-iqbal-ahmed-dimla',
        'dr-md-moniruzzaman-sonarbangla',
        'dr-md-shafiqul-islam-surg',
        'dr-md-moniruzzaman-uhc-dimla',
        'dr-mahjabin-liza',
        'dr-sanjib-kumar-singh',
        'dr-mushtary-akhtar-brishti',
        'dr-pradip-kumar-roy',
        'dr-khandakar-shafiqur-rahman',
        'dr-abu-hena-mostafa-kamal',
        'dr-ar-towhid-hasan',
        'dr-hanan-ashavee-sonologist',
        'dr-sohanur-rahman-sohag',
        'dr-md-abu-sayeed-gastro',
        'dr-md-najmus-sakib-bari',
        'dr-km-sakir-ahmed',
        'dr-hazrat-ali-ortho',
        'dr-abdul-kadir-goni',
        'dr-billal-hossain-ped',
        'dr-mezbah-ahmed-ent',
        'dr-mostafizur-rahman-mithu',
        'dr-md-nurul-hasan-babu',
        'dr-alfe-sani-moudud-ahmed',
        'dr-md-ruhul-amin-sarker',
        'dr-mosammat-shamim-ara-begum',
        'dr-bipul-kumar-saha',
        'dr-md-mamunur-rashid-ortho',
        'dr-k-m-mohidul-islam',
        'dr-u-k-m-najmun-ara',
        'dr-md-asaduzzaman-neuromedicine',
        'dr-mahmuda-yasmin-shompa',
        'dr-prof-shakil-gafur',
        'dr-hasanul-islam-cardio',
        'dr-tapash-bose-chest',
        'dr-prof-ranjit-basak-ped',
        'dr-syeda-shahnaz-nasrullah',
        'dr-bablu-kumar-saha-pedsurg',
        'dr-hasina-ferdousy-gyn',
        'dr-nilufar-akter-nila',
        'dr-yeasmin-dil-jannat-munni',
        'dr-abdul-hye-rubel-physmed',
        'dr-md-nurul-islam-khan-hep',
        'dr-abeda-akter-ped',
        'dr-md-rashedul-islam-ranju-uro',
        'dr-md-abdullahel-mafi-surgery',
        'dr-shamoli-akter-surg',
        'dr-maruf-hasan-med',
        'dr-mushfiqur-rahman-surg',
        'dr-mosammat-mukta-akter-gyn',
        'mad-kamrul',
        'eb-saiful-ent',
        'dr-ar-rezaul-alam',
        'mad-jilani-hem',
        'dr-mamun-miya-surg',
        'dr-toufiq-hasan-jishan',
        'dr-nasir-ahmed-ortho',
        'dr-lutful-kabir-med',
        'dr-papri-saha-gyn',
        'dr-allama-iqbal-uro',
        'dr-abdullah-al-mamun-hematology',
        'dr-irfan-rashid-med',
        'dr-sojib-hossain-med',
        'dr-iffat-aziz-sumi',
        'dr-mh-rahman-ent',
        'nl-med2',
        'j-atiur'
      ];
      const mergedDoctors = dbDoctors.length > 0
        ? [
            ...dbDoctors.map(dbD => {
              if (updatedDoctorTargetIds.includes(dbD.id)) {
                const freshDoc = DOCTORS.find(d => d.id === dbD.id);
                // Ensure updated verified details (names, degrees, schedule) are applied while preserving custom photo if set
                return freshDoc ? { ...freshDoc, ...dbD, name: freshDoc.name, degree: freshDoc.degree, specialty: freshDoc.specialty, schedule: freshDoc.schedule, clinics: freshDoc.clinics, image: dbD.image || freshDoc.image } : dbD;
              }
              if (dbD.id === 'pacific-ayesha' || dbD.id === 'pacific-selim') {
                return {
                  ...dbD,
                  clinics: (dbD.clinics || []).filter((c: string) => c !== 'c-pacific')
                };
              }
              if (dbD.id === 'dr-drishti-saha') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-padma-domar', 'c-care-hospital-domar'])),
                  schedule: "কেয়ার হাসপাতাল: প্রতিদিন বিকাল ৩টা - রাত ১০টা | সেভেন স্টার: দুপুর ৩টা - রাত ৯টা | পদ্মা ক্লিনিক: দুপুর ২:৩০টা - রাত ৮টা"
                };
              }
              if (dbD.id === 'dr-akm-faizullah-bipu') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-care-hospital-domar'])),
                  schedule: "কেয়ার হাসপাতাল: প্রতিদিন বিকাল ৩টা - রাত ৮টা | আপডেট হসপিটাল: শনি, সোম ও বুধ বিকাল ৩টা - রাত ১০টা"
                };
              }
              if (dbD.id === 'dr-md-abu-taher-gyn') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-dimla-update-clinic'])),
                  districts: Array.from(new Set([...(dbD.districts || []), 'Dimla', 'ডিমলা'])),
                  schedule: "ডোমার পদ্মা ক্লিনিক: দুপুর ২:৩০টা - রাত ১০টা | ডিমলা আপডেট ক্লিনিক: নির্ধারিত সময়ে (যোগাযোগ সাপেক্ষে)"
                };
              }
              if (dbD.id === 'dr-paramita-roy') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-doctors-dimla'])),
                  districts: Array.from(new Set([...(dbD.districts || []), 'Dimla', 'ডিমলা'])),
                  schedule: "পদ্মা ক্লিনিক ডোমার: প্রতিদিন দুপুর ২:৩০টা - রাত ৯টা | ডক্টরস ডায়াগনস্টিক ডিমলা: প্রতি সোমবার দুপুর ২:৩০টা - বিকাল ৫টা"
                };
              }
              if (dbD.id === 'dr-partha-pratim-pramanik') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-sohel-dimla'])),
                  districts: Array.from(new Set([...(dbD.districts || []), 'Dimla', 'ডিমলা'])),
                  schedule: "সেভেন স্টার ডোমার: মঙ্গলবার দুপুর ২টা - সন্ধ্যা ৬টা | সোহেল ডিজিটাল ডিমলা: শুক্রবার দুপুর ১টা - বিকাল ৫টা"
                };
              }
              if (dbD.id === 'dr-md-mazharul-islam') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-sonar-bangla-dimla'])),
                  schedule: "লাইফ ডায়াগনস্টিক: প্রতিদিন বিকাল ৪টা - রাত ১০টা | সোনার বাংলা: দুপুর ২:৩০টা - বিকাল ৫টা"
                };
              }
              if (dbD.id === 'dr-iqbal-ahmed-dimla') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-sohel-dimla'])),
                  schedule: "লাইফ ডায়াগনস্টিক: শুক্রবার সকাল ১০টা - রাত ৮টা | সোহেল ডিজিটাল: মঙ্গলবার সকাল ১১টা - বিকাল ৫টা"
                };
              }
              if (dbD.id === 'dr-sharmin-sultana-sathi') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-golden-domar'])),
                  schedule: "সেভেন স্টার: প্রতিদিন সন্ধ্যা ৬টা - রাত ৯টা | গোল্ডেন ডায়াগনস্টিক: প্রতিদিন বিকাল ৪টা - রাত ১০টা"
                };
              }
              if (dbD.id === 'dr-mominur-rahman-sonet') {
                return {
                  ...dbD,
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-al-madina-domar'])),
                  schedule: "সেভেন স্টার ও আল-মদিনা: প্রতিদিন বিকাল ৩টা থেকে রাত ৮টা"
                };
              }
              if (dbD.id === 'dr-gaosul-alam-mostakin') {
                return {
                  ...dbD,
                  name: "ডাঃ মোঃ গাওসুল আলম মোস্তাকিন (ইয়েন)",
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-al-madina-domar'])),
                  schedule: "প্রতিদিন সকাল ১০টা থেকে বিকাল ৫টা পর্যন্ত"
                };
              }
              if (dbD.id === 'eb-mezbah-uro') {
                return {
                  ...dbD,
                  name: "ডাঃ মেজবাউল মোকাররম বিন মেজবা",
                  schedule: "প্রতি মঙ্গলবার বিকাল ৩টা থেকে রাত ৯টা পর্যন্ত"
                };
              }
              if (dbD.id === 'dr-pradip-kumar-roy') {
                const localDoc = DOCTORS.find(d => d.id === 'dr-pradip-kumar-roy');
                return {
                  ...dbD,
                  name: localDoc?.name || "ডা. প্রদীপ কুমার রায়",
                  degree: localDoc?.degree || dbD.degree,
                  specialty: localDoc?.specialty || "Endocrinology",
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-ar'])),
                  schedule: localDoc?.schedule || "প্রতি শনিবার থেকে বৃহস্পতিবার বিকাল ৪টা থেকে রাত ১০টা পর্যন্ত",
                  districts: Array.from(new Set([...(dbD.districts || []), 'Nilphamari', 'নীলফামারী'])),
                  consultationFee: localDoc?.consultationFee || 600
                };
              }
              if (dbD.id === 'dr-abdullah-al-mamun-hematology') {
                const localDoc = DOCTORS.find(d => d.id === 'dr-abdullah-al-mamun-hematology');
                return {
                  ...dbD,
                  name: localDoc?.name || "ডাঃ মোঃ আব্দুল্লা আল মামুন প্রধান",
                  degree: localDoc?.degree || dbD.degree,
                  specialty: localDoc?.specialty || "Hematology",
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-newlife'])),
                  schedule: localDoc?.schedule || "প্রতি শুক্রবার দুপুর ২ টা থেকে রাত ৯ টা পর্যন্ত।",
                  districts: Array.from(new Set([...(dbD.districts || []), 'Nilphamari', 'নীলফামারী'])),
                  consultationFee: localDoc?.consultationFee || 800
                };
              }
              if (dbD.id === 'dr-maruf-hasan-med') {
                const localDoc = DOCTORS.find(d => d.id === 'dr-maruf-hasan-med');
                return {
                  ...dbD,
                  name: localDoc?.name || "ডাঃ মারুফ হাসান",
                  degree: localDoc?.degree || dbD.degree,
                  specialty: localDoc?.specialty || "Medicine",
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-new-holy-care'])),
                  schedule: localDoc?.schedule || "প্রতিদিন বিকাল ৪:০০ থেকে রাত ৯:০০ টা পর্যন্ত",
                  districts: Array.from(new Set([...(dbD.districts || []), 'Nilphamari', 'নীলফামারী', 'Rangpur'])),
                  consultationFee: localDoc?.consultationFee || 600
                };
              }
              if (dbD.id === 'dr-irfan-rashid-med') {
                const localDoc = DOCTORS.find(d => d.id === 'dr-irfan-rashid-med');
                return {
                  ...dbD,
                  name: localDoc?.name || "ডাঃ ইরফান রশীদ",
                  degree: localDoc?.degree || dbD.degree,
                  specialty: localDoc?.specialty || "Medicine",
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-new-holy-care'])),
                  schedule: localDoc?.schedule || "প্রতিদিন বিকাল ৪:০০ থেকে রাত ৯:০০ টা পর্যন্ত",
                  districts: Array.from(new Set([...(dbD.districts || []), 'Nilphamari', 'নীলফামারী'])),
                  consultationFee: localDoc?.consultationFee || 600
                };
              }
              if (dbD.id === 'dr-sojib-hossain-med') {
                const localDoc = DOCTORS.find(d => d.id === 'dr-sojib-hossain-med');
                return {
                  ...dbD,
                  name: localDoc?.name || "ডাঃ সজীব হোসেন",
                  degree: localDoc?.degree || dbD.degree,
                  specialty: localDoc?.specialty || "Medicine",
                  clinics: Array.from(new Set([...(dbD.clinics || []), 'c-new-holy-care'])),
                  schedule: localDoc?.schedule || "প্রতি শনি, সোম ও বুধবার সকাল ১০টা থেকে বিকাল ২টা পর্যন্ত",
                  districts: Array.from(new Set([...(dbD.districts || []), 'Nilphamari', 'নীলফামারী'])),
                  consultationFee: localDoc?.consultationFee || 500
                };
              }
              return dbD;
            }),
            ...DOCTORS.filter(d => !dbDoctors.some(dbD => dbD.id === d.id))
          ]
        : DOCTORS;

      // Apply locally persisted custom edits and doctor photo overrides so changes are never lost
      const savedPhotoOverrides: Record<string, string> = (() => {
        try {
          return JSON.parse(localStorage.getItem('jb_doctor_photo_overrides') || '{}');
        } catch {
          return {};
        }
      })();

      const localCustomDocs: Record<string, any> = (() => {
        try {
          return JSON.parse(localStorage.getItem('jb_custom_doctors_override') || '{}');
        } catch {
          return {};
        }
      })();

      let doctorsWithOverrides = mergedDoctors.map(d => {
        let updated = d;
        if (localCustomDocs[d.id]) {
          updated = { ...updated, ...localCustomDocs[d.id] };
        }
        if (savedPhotoOverrides[d.id]) {
          updated = { ...updated, image: savedPhotoOverrides[d.id] };
        }
        return updated;
      });

      // Also ensure any newly created doctors saved locally are retained in list
      Object.values(localCustomDocs).forEach((customDoc: any) => {
        if (customDoc && customDoc.id && !doctorsWithOverrides.some(d => d.id === customDoc.id)) {
          doctorsWithOverrides.unshift(customDoc);
        }
      });

      // Filter out deleted doctors
      doctorsWithOverrides = doctorsWithOverrides.filter(d => d.id !== 'moun-biplab' && d.id !== 'nl-uro1' && d.id !== 'eb-rasedul-ent' && d.id !== 'eb-shakera-gyn' && d.id !== 'mad-skin1' && d.id !== 'dr-ar-muhid' && d.id !== 'nl-med1' && d.id !== 'nl-card1' && d.id !== 'nl-skin1' && d.id !== 'nl-atiar');

      // Sequential list ordering: hospital/clinic/thana doctors appear first in sequential order, and Dr. Habibur Rahman (Dentist) is placed at the very end of the list
      const sortedMergedDoctors = [...doctorsWithOverrides].sort((a, b) => {
        const isAHabib = a.id === 'dr-habibur-rahman-dental' || (a.name && (a.name.includes('হাবিবুর') || a.name.toLowerCase().includes('habibur')));
        const isBHabib = b.id === 'dr-habibur-rahman-dental' || (b.name && (b.name.includes('হাবিবুর') || b.name.toLowerCase().includes('habibur')));
        if (isAHabib && !isBHabib) return 1;
        if (!isAHabib && isBHabib) return -1;
        return 0;
      });

      const mergedHospitalsList = dbHospitals.length > 0
        ? dbHospitals.map(dbH => {
            const localC = CLINICS.find(c => c.id === dbH.id);
            if (localC) {
              const combinedDoctors = (dbH.id === 'c-ar' || dbH.id === 'c-ebadot' || dbH.id === 'c-pacific' || dbH.id === 'c-madina' || dbH.id === 'c-new-holy-care' || dbH.id === 'c-newlife')
                ? (localC.doctors || [])
                : Array.from(new Set([...(dbH.doctors || []), ...(localC.doctors || [])]))
                    .filter(id => id !== 'moun-biplab' && !(dbH.id === 'c-greensign' && id === 'pacific-shahjada') && !(dbH.id === 'c-madina' && (id === 'mad-sakib' || id === 'mad-skin1')));
              
              // If c-madina hospital has mad-sakib or mad-skin1 in its DB doctors array, auto-correct the database
              if (dbH.id === 'c-madina' && (dbH.doctors?.includes('mad-sakib') || dbH.doctors?.includes('mad-skin1') || (profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)))) {
                import('firebase/firestore').then(({ doc, updateDoc }) => {
                  updateDoc(doc(db, 'hospitals', 'c-madina'), {
                    doctors: localC.doctors
                  }).catch(e => console.warn("Auto-syncing c-madina in DB: ", e));
                });
              }

              // If c-moun hospital has moun-biplab in its DB doctors array, and active user is admin, auto-correct the database
              if (dbH.id === 'c-moun' && dbH.doctors?.includes('moun-biplab') && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
                import('firebase/firestore').then(({ doc, updateDoc }) => {
                  updateDoc(doc(db, 'hospitals', 'c-moun'), {
                    doctors: combinedDoctors
                  }).catch(e => console.error("Auto-correcting C-Moun hospital doctors failed: ", e));
                });
              }

              // Auto-sync c-ar hospital details in DB if user is admin/moderator or if doctor list differs from the exact 21 doctors
              if (dbH.id === 'c-ar' && (dbH.name !== localC.name || dbH.address !== localC.address || JSON.stringify(dbH.doctors || []) !== JSON.stringify(localC.doctors) || (profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)))) {
                import('firebase/firestore').then(({ doc, updateDoc }) => {
                  updateDoc(doc(db, 'hospitals', 'c-ar'), {
                    name: localC.name,
                    address: localC.address,
                    doctors: localC.doctors
                  }).catch(e => console.warn("Auto-syncing c-ar in DB: ", e));
                });
              }

              // Auto-sync c-greensign hospital details in DB if user is admin/moderator
              if (dbH.id === 'c-greensign' && profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
                import('firebase/firestore').then(({ doc, updateDoc }) => {
                  updateDoc(doc(db, 'hospitals', 'c-greensign'), {
                    doctors: combinedDoctors
                  }).catch(e => console.warn("Auto-syncing c-greensign in DB: ", e));
                });
              }

              // Auto-sync c-ebadot (ইবাদত হাসপাতাল) hospital details in DB if user is admin/moderator
              if (dbH.id === 'c-ebadot') {
                const ebadotDocs = localC.doctors || [];
                if (profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
                  import('firebase/firestore').then(({ doc, updateDoc }) => {
                    updateDoc(doc(db, 'hospitals', 'c-ebadot'), {
                      name: localC.name,
                      address: localC.address,
                      doctors: ebadotDocs
                    }).catch(e => console.warn("Auto-syncing c-ebadot in DB: ", e));
                  });
                }
                return { ...dbH, ...localC, doctors: ebadotDocs };
              }

              // Auto-sync c-pacific (প্যাসিফিক ল্যাবজোন) hospital details in DB if user is admin/moderator
              if (dbH.id === 'c-pacific') {
                const pacificDocs = localC.doctors || [];
                if (profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
                  import('firebase/firestore').then(({ doc, updateDoc }) => {
                    updateDoc(doc(db, 'hospitals', 'c-pacific'), {
                      name: localC.name,
                      address: localC.address,
                      doctors: pacificDocs
                    }).catch(e => console.warn("Auto-syncing c-pacific in DB: ", e));
                  });
                }
                return { ...dbH, ...localC, doctors: pacificDocs };
              }

              // Auto-sync c-newlife (নিউ লাইফ কেয়ার) hospital details in DB if user is admin/moderator
              if (dbH.id === 'c-newlife') {
                const newlifeDocs = localC.doctors || [];
                if (profile && (profile.role === UserRole.ADMIN || profile.role === UserRole.MODERATOR)) {
                  import('firebase/firestore').then(({ doc, updateDoc }) => {
                    updateDoc(doc(db, 'hospitals', 'c-newlife'), {
                      name: localC.name,
                      address: localC.address,
                      doctors: newlifeDocs
                    }).catch(e => console.warn("Auto-syncing c-newlife in DB: ", e));
                  });
                }
                return { ...dbH, ...localC, doctors: newlifeDocs };
              }

              return { ...dbH, ...localC, doctors: combinedDoctors };
            }
            return dbH;
          })
        : CLINICS;

      const finalHospitals = dbHospitals.length > 0
        ? [...mergedHospitalsList, ...CLINICS.filter(c => !dbHospitals.some(dbH => dbH.id === c.id))]
        : CLINICS;

      const rawFinalTests = dbTests.length > 0
        ? [...dbTests, ...LAB_TESTS.filter(t => !dbTests.some(dbT => dbT.id === t.id))]
        : LAB_TESTS;
      const finalTests = labTestsReopenedInMemoryRef.current
        ? rawFinalTests.map(t => ({ ...t, isActive: true }))
        : rawFinalTests;

      setDoctors(sortedMergedDoctors);
      setHospitals(finalHospitals);
      setLabTests(finalTests);
    } catch (error: any) {
       console.warn("Notice: Using local bundled healthcare repository (Firestore notice):", error?.message || error);
       // Seamless fallback to constants on error
       const sortedDoctors = [...DOCTORS].sort((a, b) => {
         const isAHabib = a.id === 'dr-habibur-rahman-dental' || (a.name && (a.name.includes('হাবিবুর') || a.name.toLowerCase().includes('habibur')));
         const isBHabib = b.id === 'dr-habibur-rahman-dental' || (b.name && (b.name.includes('হাবিবুর') || b.name.toLowerCase().includes('habibur')));
         if (isAHabib && !isBHabib) return 1;
         if (!isAHabib && isBHabib) return -1;
         return 0;
       });
       setDoctors(sortedDoctors);
       setHospitals(CLINICS);
       setLabTests(LAB_TESTS);
    }
  };

  useEffect(() => {
    if (user) {
      if (isAdmin || profile?.role === UserRole.EMPLOYEE) {
        ensureFirebaseAuthSession()
          .then(() => {
            fetchAdminData();
            fetchCouponsList();
          })
          .catch(() => {
            fetchAdminData();
          });
      } else {
        fetchUserData();
      }
    }
  }, [user, isAdmin, profile?.role, activeTab]);

  const fetchAdminData = async () => {
    let rawProfiles: Profile[] = [];
    // 1. Fetch profiles safely
    try {
      let profSnap;
      try {
        profSnap = await getDocs(query(collection(db, 'profiles'), orderBy('full_name', 'asc')));
      } catch (e) {
        profSnap = await getDocs(collection(db, 'profiles'));
      }
      rawProfiles = profSnap.docs.map(d => ({ id: d.id, ...d.data() } as Profile));
    } catch (e) {
      console.warn("Admin fetch profiles error:", e);
    }

    // 2. Fetch prescriptions safely
    try {
      let presSnap;
      try {
        presSnap = await getDocs(query(collection(db, 'prescriptions'), orderBy('created_at', 'desc')));
      } catch (e) {
        presSnap = await getDocs(collection(db, 'prescriptions'));
      }
      const pList = presSnap.docs.map(d => ({ id: d.id, ...d.data() } as Prescription));
      pList.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllPrescriptions(pList);
    } catch (e) {
      console.warn("Admin fetch prescriptions error:", e);
    }

    // 3. Fetch orders safely
    let oList: Order[] = [];
    try {
      let ordSnap;
      try {
        ordSnap = await getDocs(query(collection(db, 'orders'), orderBy('created_at', 'desc')));
      } catch (e) {
        ordSnap = await getDocs(collection(db, 'orders'));
      }
      oList = ordSnap.docs.map(d => ({ id: d.id, ...d.data() } as Order));
      oList.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllOrders(oList);
    } catch (e) {
      console.warn("Admin fetch orders error:", e);
    }

    // 4. Fetch appointments safely
    let aList: any[] = [];
    try {
      let appSnap;
      try {
        appSnap = await getDocs(query(collection(db, 'appointments'), orderBy('created_at', 'desc')));
      } catch (e) {
        appSnap = await getDocs(collection(db, 'appointments'));
      }
      aList = appSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      aList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllAppointments(aList);
    } catch (e) {
      console.warn("Admin fetch appointments error:", e);
    }

    // Combine profiles with unique patients from appointments and orders
    const pList = [...rawProfiles];
    const existingPhones = new Set(pList.map(p => (p.phone || '').trim()).filter(Boolean));
    const existingIds = new Set(pList.map(p => p.id));

    aList.forEach((app: any) => {
      const phone = (app.patient_phone || app.phone || '').trim();
      const name = (app.patient_name || '').trim();
      const id = app.patient_id || (phone ? `phone_${phone}` : null);
      if (id && !existingIds.has(id) && (!phone || !existingPhones.has(phone))) {
        if (name || phone) {
          existingIds.add(id);
          if (phone) existingPhones.add(phone);
          pList.push({
            id: id,
            full_name: name || phone || 'Registered Patient',
            phone: phone,
            role: UserRole.PATIENT,
            status: 'active'
          });
        }
      }
    });

    oList.forEach((ord: any) => {
      const phone = (ord.sender_contact || '').trim();
      const name = (ord.sender_name || '').trim();
      const id = ord.user_id || (phone ? `phone_${phone}` : null);
      if (id && !existingIds.has(id) && (!phone || !existingPhones.has(phone))) {
        if (name || phone) {
          existingIds.add(id);
          if (phone) existingPhones.add(phone);
          pList.push({
            id: id,
            full_name: name || phone || 'Customer',
            phone: phone,
            role: UserRole.PATIENT,
            status: 'active'
          });
        }
      }
    });

    pList.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
    setAllProfiles(pList);

    // Fetch all quizzes
    try {
      const quizSnap = await getDocs(collection(db, 'quizzes'));
      const qList = quizSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      qList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllQuizzes(qList);
    } catch (e) {
      console.warn("Admin fetch quizzes error:", e);
    }

    // Fetch all submissions
    try {
      const subSnap = await getDocs(collection(db, 'quiz_submissions'));
      const sList = subSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      sList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllSubmissions(sList);
    } catch (e) {
      console.warn("Admin fetch submissions error:", e);
    }

    // Fetch all withdrawals
    try {
      const wdSnap = await getDocs(collection(db, 'withdrawals'));
      const wList = wdSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      wList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllWithdrawals(wList);
    } catch (e) {
      console.warn("Admin fetch withdrawals error:", e);
    }

    // Fetch all subscriptions
    try {
      const subListSnap = await getDocs(collection(db, 'subscriptions'));
      const subsList = subListSnap.docs.map(d => ({ id: d.id, ...d.data() } as Subscription));
      subsList.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setAllSubscriptions(subsList);
    } catch (e) {
      console.warn("Admin fetch subscriptions error:", e);
    }

    // Keep logged-in profile wallet balance, role permissions & status synced from fresh rawProfiles
    if (profile?.id && rawProfiles.length > 0) {
      const freshSelf = rawProfiles.find(rp => rp.id === profile.id);
      if (freshSelf) {
        const nextBalance = typeof freshSelf.taka_balance === 'number' ? freshSelf.taka_balance : profile.taka_balance;
        const nextPoints = typeof freshSelf.reward_points === 'number' ? freshSelf.reward_points : profile.reward_points;
        const permsChanged = JSON.stringify(freshSelf.permissions || {}) !== JSON.stringify(profile.permissions || {});
        if (
          nextBalance !== profile.taka_balance ||
          nextPoints !== profile.reward_points ||
          freshSelf.status !== profile.status ||
          freshSelf.designation !== profile.designation ||
          freshSelf.referral_code !== profile.referral_code ||
          permsChanged
        ) {
          setProfile(prev =>
            prev
              ? {
                  ...prev,
                  taka_balance: nextBalance,
                  reward_points: nextPoints,
                  permissions: freshSelf.permissions,
                  status: freshSelf.status || prev.status,
                  designation: freshSelf.designation ?? prev.designation,
                  referral_code: freshSelf.referral_code ?? prev.referral_code
                }
              : prev
          );
        }
      }
    }
  };

  const handleUpdateAppointmentStatus = async (appId: string, status: 'pending' | 'visited' | 'absent') => {
    if (!user || profile?.role !== UserRole.ADMIN) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    try {
      const appRef = doc(db, 'appointments', appId);
      const appSnap = await getDoc(appRef);

      if (!appSnap.exists()) {
        alert("সিরিয়াল ডাটাবেজে পাওয়া যায়নি।");
        return;
      }

      const appData = appSnap.data();
      const oldStatus = appData.status || 'pending';

      if (status === 'visited' && oldStatus !== 'visited') {
        // Find referral code
        let refCode = (appData.referred_by_code || '').trim();
        if (!refCode && appData.patient_id) {
          try {
            const patSnap = await getDoc(doc(db, 'profiles', appData.patient_id));
            if (patSnap.exists()) {
              refCode = (patSnap.data().referred_by_code || '').trim();
            }
          } catch (e) {
            console.error("Patient profile fetch error:", e);
          }
        }

        if (refCode) {
          const refCodeUpper = refCode.toUpperCase();
          const refCodeVars = Array.from(new Set([refCodeUpper, refCode.toLowerCase(), refCode]));

          // Find referrer profile
          const refProfQuery = query(
            collection(db, 'profiles'),
            where('referral_code', 'in', refCodeVars)
          );
          const refProfSnap = await getDocs(refProfQuery);

          if (!refProfSnap.empty) {
            const referrerDoc = refProfSnap.docs[0];
            const referrerId = referrerDoc.id;
            const referrerData = referrerDoc.data() as Profile;

            // Fetch referrer's visited appointments in the current calendar month
            const now = new Date();
            const currentYear = now.getFullYear();
            const currentMonth = now.getMonth();

            const visitedAppQuery = query(
              collection(db, 'appointments'),
              where('referred_by_code', 'in', refCodeVars),
              where('status', '==', 'visited')
            );
            const visitedAppSnap = await getDocs(visitedAppQuery);

            let monthlyVisitedCount = 0;
            visitedAppSnap.docs.forEach(d => {
              if (d.id === appId) return; // exclude current appointment if already visited
              const data = d.data();
              let dateObj = new Date();
              if (data.created_at) {
                if (typeof data.created_at === 'string') dateObj = new Date(data.created_at);
                else if (data.created_at.seconds) dateObj = new Date(data.created_at.seconds * 1000);
              }
              if (dateObj.getFullYear() === currentYear && dateObj.getMonth() === currentMonth) {
                monthlyVisitedCount++;
              }
            });

            // Calculate level-up commission: 50 + (N-1)*10 for N-th patient this month
            const patientSequenceInMonth = monthlyVisitedCount + 1;
            const monthlyCommission = 50 + (patientSequenceInMonth - 1) * 10;

            // Check 10-Referrals condition bonus (50 Taka)
            let unlockBonus = 0;
            if (!referrerData.referral_10_bonus_credited) {
              const refUsersQuery = query(
                collection(db, 'profiles'),
                where('referred_by_code', 'in', refCodeVars)
              );
              const refUsersSnap = await getDocs(refUsersQuery);
              if (refUsersSnap.size >= 10) {
                unlockBonus = 50;
              }
            }

            const totalCredit = monthlyCommission + unlockBonus;

            // Update referrer profile balance in Firestore
            await updateDoc(doc(db, 'profiles', referrerId), {
              taka_balance: increment(totalCredit),
              reward_points: increment(totalCredit),
              ...(unlockBonus > 0 ? { referral_10_bonus_credited: true } : {})
            });

            // Update appointment record
            await updateDoc(appRef, {
              status: 'visited',
              reward_credited: true,
              credited_amount: totalCredit,
              credited_to: referrerId,
              visited_at: serverTimestamp(),
              referred_by_code: refCodeUpper
            });

            alert(`✓ রোগী দেখানোর তথ্য সেভ হয়েছে!\n\nরেফারার (${referrerData.full_name || refCodeUpper}) এর অ্যাকাউন্টে ৳${totalCredit} BDT রিওয়ার্ড ওয়ালেটে যোগ করা হয়েছে।\n(এ মাসের ${patientSequenceInMonth}-তম রোগী রিওয়ার্ড: ৳${monthlyCommission}${unlockBonus > 0 ? ' + ৳৫০ রেফারেল শর্ত বোনাস' : ''})`);
          } else {
            await updateDoc(appRef, { status: 'visited', visited_at: serverTimestamp() });
          }
        } else {
          await updateDoc(appRef, { status: 'visited', visited_at: serverTimestamp() });
        }
      } else if (status !== 'visited' && oldStatus === 'visited' && appData.reward_credited && appData.credited_to) {
        // Reverse credited money if status changed back from visited to absent/pending
        const amountToDeduct = appData.credited_amount || 0;
        if (amountToDeduct > 0) {
          try {
            await updateDoc(doc(db, 'profiles', appData.credited_to), {
              taka_balance: increment(-amountToDeduct),
              reward_points: increment(-amountToDeduct)
            });
          } catch (errDeduct) {
            console.error("Error deducting reward points:", errDeduct);
          }
        }
        await updateDoc(appRef, {
          status,
          reward_credited: false,
          credited_amount: 0
        });
      } else {
        await updateDoc(appRef, { status });
      }

      await fetchAdminData();
      await fetchData();
    } catch (err: any) {
      console.error("Error updating appointment status:", err);
      alert("সিরিয়াল স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে। এরর: " + err.message);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: 'pending' | 'verified' | 'completed' | 'cancelled') => {
    if (!user || profile?.role !== UserRole.ADMIN) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    try {
      const orderRef = doc(db, 'orders', orderId);
      const orderSnap = await getDoc(orderRef);
      const existingOrder = orderSnap.exists() ? ({ id: orderId, ...orderSnap.data() } as Order) : (allOrders.find(o => o.id === orderId) || null);

      await updateDoc(orderRef, { status });

      let commMessage = '';
      if ((status === 'verified' || status === 'completed') && existingOrder) {
        const commRes = await creditOrderCommissionToStaff(orderId, existingOrder, allProfiles);
        if (commRes.credited) {
          commMessage = `\n\n💼 স্টাফ (${commRes.staffName || commRes.staffCode}) এর ওয়ালেটে ৫% কমিশন (+৳${commRes.amount}) যুক্ত হয়েছে!`;
        }
      } else if (status === 'cancelled') {
        const revRes = await reverseOrderCommissionForStaff(orderId);
        if (revRes.reversed) {
          commMessage = `\n\nপূর্বের স্টাফ কমিশন (-৳${revRes.amount}) ওয়ালেট থেকে সমন্বয় করা হয়েছে।`;
        }
      }

      const statusText = 
        status === 'verified' ? 'একসেপ্ট (Verified)' :
        status === 'completed' ? 'সম্পন্ন (Completed)' :
        status === 'cancelled' ? 'ডিনাই / বাতিল (Cancelled)' : 'পেন্ডিং';
      alert(`অর্ডার স্ট্যাটাস সফলভাবে "${statusText}" আপডেট করা হয়েছে!${commMessage}`);
      await fetchAdminData();
      await fetchUserData();
    } catch (err: any) {
      console.error("Order status update error:", err);
      alert("অর্ডার স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  const fetchUserData = async () => {
    if (!profile) return;
    
    const getTimestampMs = (val: any): number => {
      if (!val) return 0;
      if (typeof val === 'string') {
        const parsed = Date.parse(val);
        return isNaN(parsed) ? 0 : parsed;
      }
      if (typeof val.seconds === 'number') {
        return val.seconds * 1000;
      }
      if (typeof val.toDate === 'function') {
        return val.toDate().getTime();
      }
      return 0;
    };
    
    // 1. Fetch prescriptions
    try {
      const presQuery = query(
        collection(db, 'prescriptions'),
        where(profile.role === UserRole.DOCTOR ? 'doctor_id' : 'patient_id', '==', user.uid || user.id)
      );
      const presSnap = await getDocs(presQuery);
      const prescriptions = presSnap.docs.map(d => ({ id: d.id, ...d.data() } as Prescription));
      prescriptions.sort((a, b) => {
        const tA = getTimestampMs(a.created_at);
        const tB = getTimestampMs(b.created_at);
        return tB - tA;
      });
      setAllPrescriptions(prescriptions);
    } catch (err) {
      console.error("Prescriptions fetch error:", err);
    }

    // 2. Fetch orders (by user_id AND by patient phone so staff-confirmed orders appear for the patient)
    try {
      const uid = user.uid || user.id;
      const ordersByUidSnap = await getDocs(
        query(collection(db, 'orders'), where('user_id', '==', uid))
      );
      const mergedMap = new Map<string, Order>();
      ordersByUidSnap.docs.forEach(d => {
        mergedMap.set(d.id, { id: d.id, ...d.data() } as Order);
      });

      const cleanUserPhone = (profile?.phone || '').trim();
      if (cleanUserPhone) {
        try {
          const ordersByPhoneSnap = await getDocs(
            query(collection(db, 'orders'), where('sender_contact', '==', cleanUserPhone))
          );
          ordersByPhoneSnap.docs.forEach(d => {
            if (!mergedMap.has(d.id)) {
              mergedMap.set(d.id, { id: d.id, ...d.data() } as Order);
            }
          });
        } catch (phoneQueryErr) {
          console.warn('Orders by phone query fallback:', phoneQueryErr);
        }
      }

      const orders = Array.from(mergedMap.values());
      orders.sort((a, b) => {
        const tA = getTimestampMs(a.created_at);
        const tB = getTimestampMs(b.created_at);
        return tB - tA;
      });
      setAllOrders(orders);
    } catch (err) {
      console.error("Orders fetch error:", err);
    }

    // 3. Fetch user appointments (by patient_id AND by patient_phone so staff/doctor-booked serials also appear)
    try {
      const uid = user.uid || user.id;
      const appMap = new Map<string, any>();
      const appQuery = query(
        collection(db, 'appointments'),
        where('patient_id', '==', uid)
      );
      const appSnap = await getDocs(appQuery);
      appSnap.docs.forEach(d => appMap.set(d.id, { id: d.id, ...d.data() }));

      const cleanUserPhone = (profile?.phone || '').trim();
      if (cleanUserPhone) {
        try {
          const appByPhoneSnap = await getDocs(
            query(collection(db, 'appointments'), where('patient_phone', '==', cleanUserPhone))
          );
          appByPhoneSnap.docs.forEach(d => {
            if (!appMap.has(d.id)) {
              appMap.set(d.id, { id: d.id, ...d.data() });
            }
          });
        } catch (phoneAppErr) {
          console.warn('Appointments by phone query fallback:', phoneAppErr);
        }
      }

      const apps = Array.from(appMap.values());
      apps.sort((a: any, b: any) => {
        const tA = getTimestampMs(a.created_at) || Date.parse(a.date || '') || 0;
        const tB = getTimestampMs(b.created_at) || Date.parse(b.date || '') || 0;
        return tB - tA;
      });
      setUserAppointments(apps);
    } catch (err) {
      console.error("User appointments fetch error:", err);
    }

    // 3b. Fetch user subscriptions (Health Card status)
    try {
      const uid = user.uid || user.id;
      const subMap = new Map<string, Subscription>();
      const subByUidSnap = await getDocs(query(collection(db, 'subscriptions'), where('user_id', '==', uid)));
      subByUidSnap.docs.forEach(d => subMap.set(d.id, { id: d.id, ...d.data() } as Subscription));
      const cleanUserPhone = (profile?.phone || '').trim();
      if (cleanUserPhone) {
        try {
          const subByPhoneSnap = await getDocs(query(collection(db, 'subscriptions'), where('user_phone', '==', cleanUserPhone)));
          subByPhoneSnap.docs.forEach(d => {
            if (!subMap.has(d.id)) {
              subMap.set(d.id, { id: d.id, ...d.data() } as Subscription);
            }
          });
        } catch {
          // fallback ignore
        }
      }
      const subsArr = Array.from(subMap.values());
      subsArr.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setUserSubscriptionsList(subsArr);
    } catch (err) {
      console.warn('User subscriptions fetch error:', err);
    }

    // 4. Fetch referred patients & appointments for users
    try {
      if (profile?.referral_code) {
        const refCodeRaw = profile.referral_code.trim();
        const refCodeVariations = Array.from(new Set([
          refCodeRaw.toUpperCase(),
          refCodeRaw.toLowerCase(),
          refCodeRaw
        ]));
        
        const refQuery = query(
          collection(db, 'profiles'),
          where('referred_by_code', 'in', refCodeVariations)
        );
        const refSnap = await getDocs(refQuery);
        setReferredPatients(refSnap.docs.map(d => d.data() as Profile));

        // Fetch appointments matching this referral code
        const refAppQuery = query(
          collection(db, 'appointments'),
          where('referred_by_code', 'in', refCodeVariations)
        );
        const refAppSnap = await getDocs(refAppQuery);
        const refApps = refAppSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        refApps.sort((a: any, b: any) => {
          const tA = getTimestampMs(a.created_at);
          const tB = getTimestampMs(b.created_at);
          return tB - tA;
        });
        setReferredAppointments(refApps);
      }

      // 5. Fetch quizzes
      try {
        const qSnap = await getDocs(collection(db, 'quizzes'));
        const qList = qSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        qList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
        setQuizzes(qList);
      } catch (err) {
        console.error("Quizzes fetch error:", err);
      }

      // 6. Fetch user quiz submissions
      try {
        const subQuery = query(
          collection(db, 'quiz_submissions'),
          where('user_id', '==', user.uid || user.id)
        );
        const subSnap = await getDocs(subQuery);
        const subList = subSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        subList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
        setUserSubmissions(subList);
      } catch (err) {
        console.error("User submissions fetch error:", err);
      }

      // 7. Fetch user withdrawals
      try {
        const wdQuery = query(
          collection(db, 'withdrawals'),
          where('user_id', '==', user.uid || user.id)
        );
        const wdSnap = await getDocs(wdQuery);
        const wdList = wdSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        wdList.sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));
        setUserWithdrawals(wdList);
      } catch (err) {
        console.error("User withdrawals fetch error:", err);
      }
    } catch (error) {
      console.error("Referred data fetch error:", error);
    }
  };

  const handleSaveProfileInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.id) return;
    setIsSavingProfileEdit(true);
    try {
      const payload = {
        full_name: editProfileData.full_name.trim() || profile.full_name,
        phone: editProfileData.phone.trim(),
        district: editProfileData.district.trim(),
        upazila: editProfileData.upazila.trim(),
        union: editProfileData.union.trim(),
        village: editProfileData.village.trim()
      };
      await updateDoc(doc(db, 'profiles', profile.id), payload);
      setProfile(prev => (prev ? { ...prev, ...payload } : prev));
      setIsEditingProfile(false);
      alert('আপনার প্রোফাইল তথ্য সফলভাবে সংরক্ষণ করা হয়েছে!');
    } catch (err: any) {
      console.error('Profile update error:', err);
      alert('প্রোফাইল আপডেট করতে সমস্যা হয়েছে: ' + (err?.message || 'আবার চেষ্টা করুন'));
    } finally {
      setIsSavingProfileEdit(false);
    }
  };

  // --- REWARDS & QUIZ HANDLERS ---
  // Convert 100 Reward Points to 50 Taka
  const handleConvertRewards = async () => {
    if (!profile || !user) return;
    const currentPoints = profile.reward_points || 0;
    if (currentPoints < 100) {
      alert("১০০ রিওয়ার্ড পয়েন্ট প্রয়োজন টাকা পরিবর্তন করার জন্য।");
      return;
    }
    
    try {
      const profileRef = doc(db, 'profiles', user.uid);
      await updateDoc(profileRef, {
        reward_points: increment(-100),
        taka_balance: increment(50)
      });
      
      const updatedProfile = {
        ...profile,
        reward_points: currentPoints - 100,
        taka_balance: (profile.taka_balance || 0) + 50
      };
      setProfile(updatedProfile);
      alert("অভিনন্দন! ১০০ রিওয়ার্ড পয়েন্ট সফলভাবে ৫০ টাকায় রূপান্তর করা হয়েছে।");
      await fetchUserData();
    } catch (err: any) {
      console.error("Reward conversion error:", err);
      alert("পয়েন্ট রূপান্তর করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  // Submit Withdrawal Request
  const handleWithdraw = async (method: 'bkash' | 'nagad', accountNumber: string, amount: number) => {
    if (!profile || !user) return;
    const currentBalance = profile.taka_balance || 0;
    if (amount < 50) {
      alert("সর্বনিম্ন উইথড্রয়াল এমাউন্ট ৫০ টাকা।");
      return;
    }
    if (currentBalance < amount) {
      alert("আপনার পর্যাপ্ত ব্যালেন্স নেই।");
      return;
    }
    
    try {
      const withdrawalRef = doc(collection(db, 'withdrawals'));
      const newWd = {
        id: withdrawalRef.id,
        user_id: user.uid,
        user_full_name: profile.full_name,
        user_phone: profile.phone || '',
        method,
        account_number: accountNumber,
        amount,
        status: 'pending',
        created_at: new Date().toISOString()
      };
      
      const profileRef = doc(db, 'profiles', user.uid);
      await setDoc(withdrawalRef, newWd);
      await updateDoc(profileRef, {
        taka_balance: increment(-amount)
      });
      
      setProfile({
        ...profile,
        taka_balance: currentBalance - amount
      });
      
      alert("আপনার উইথড্রয়াল রিকোয়েস্টটি সফলভাবে সাবমিট করা হয়েছে এবং এটি পেন্ডিং আছে।");
      await fetchUserData();
    } catch (err: any) {
      console.error("Withdrawal error:", err);
      alert("উইথড্র রিকোয়েস্ট সাবমিট করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  // Add Quiz (Moderator/Admin only)
  const handleAddQuiz = async (videoTitle: string, uploadDate: string, question: string, prizeAmount: number, answerHint?: string) => {
    if (!isAdmin) {
      alert("শুধুমাত্র এডমিন বা মডারেটর এটি করতে পারেন।");
      return;
    }
    try {
      const quizRef = doc(collection(db, 'quizzes'));
      const newQuiz = {
        id: quizRef.id,
        video_title: videoTitle,
        upload_date: uploadDate,
        question,
        answer_hint: answerHint || '',
        prize_amount: Number(prizeAmount),
        created_at: new Date().toISOString()
      };
      await setDoc(quizRef, newQuiz);
      alert("নতুন কুইজ প্রতিযোগিতা সফলভাবে যুক্ত করা হয়েছে!");
      await fetchAdminData();
    } catch (err: any) {
      console.error("Quiz creation error:", err);
      alert("কুইজ তৈরি করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  // Submit Quiz Answer
  const handleQuizSubmit = async (quizId: string, uploadDateSelected: string, answer: string, submittedPhone?: string, prizeAmount: number = 0) => {
    if (!profile || !user) {
      alert("কুইজে অংশ নিতে দয়া করে প্রথমে লগইন করুন।");
      return;
    }
    
    const finalPhone = submittedPhone || profile.phone || '';
    if (!finalPhone || finalPhone.trim().length < 11) {
      alert("পুরস্কার গ্রহণের জন্য আপনার ১১ ডিজিটের সঠিক মোবাইল নাম্বার দেওয়া আবশ্যক!");
      return;
    }

    const alreadySubmitted = userSubmissions.some(s => s.quiz_id === quizId);
    if (alreadySubmitted) {
      alert("আপনি ইতিমধ্যে এই কুইজে উত্তর দিয়েছেন!");
      return;
    }

    try {
      const subRef = doc(collection(db, 'quiz_submissions'));
      const newSub = {
        id: subRef.id,
        quiz_id: quizId,
        user_id: user.uid,
        user_full_name: profile.full_name,
        user_phone: finalPhone,
        upload_date_selected: uploadDateSelected,
        answer,
        status: 'pending',
        prize_amount: prizeAmount,
        created_at: new Date().toISOString()
      };
      await setDoc(subRef, newSub);

      // Also update profile phone if it was not present
      if (!profile.phone && finalPhone) {
        try {
          const profileRef = doc(db, 'profiles', user.uid);
          await updateDoc(profileRef, { phone: finalPhone });
          setProfile({ ...profile, phone: finalPhone });
        } catch (e) {
          console.error("Profile phone update error:", e);
        }
      }

      alert("আপনার উত্তরটি সফলভাবে পাঠানো হয়েছে! মডারেটর এটি যাচাই করে রিওয়ার্ড প্রদান করবেন।");
      await fetchUserData();
    } catch (err: any) {
      console.error("Quiz submission error:", err);
      alert("উত্তর সাবমিট করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  // Update Quiz Submission Status (Moderator/Admin only)
  const handleUpdateSubmissionStatus = async (submissionId: string, status: 'correct' | 'incorrect', userId: string, prizeAmount: number) => {
    if (!isAdmin) {
      alert("শুধুমাত্র এডমিন বা মডারেটর এটি করতে পারেন।");
      return;
    }
    try {
      const subRef = doc(db, 'quiz_submissions', submissionId);
      await updateDoc(subRef, { status });
      
      if (status === 'correct') {
        const userProfRef = doc(db, 'profiles', userId);
        await updateDoc(userProfRef, {
          taka_balance: increment(prizeAmount)
        });
      }
      
      alert(`সাবমিশনটি সফলভাবে "${status === 'correct' ? 'সঠিক' : 'ভুল'}" হিসেবে আপডেট করা হয়েছে!`);
      await fetchAdminData();
    } catch (err: any) {
      console.error("Submission status update error:", err);
      alert("স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  // Update Withdrawal Request Status (Moderator/Admin only)
  const handleUpdateWithdrawalStatus = async (withdrawalId: string, status: 'completed' | 'rejected', userId: string, amount: number) => {
    if (!isAdmin) {
      alert("শুধুমাত্র এডমিন বা মডারেটর এটি করতে পারেন।");
      return;
    }
    try {
      const wdRef = doc(db, 'withdrawals', withdrawalId);
      await updateDoc(wdRef, { status });
      
      if (status === 'rejected') {
        const userProfRef = doc(db, 'profiles', userId);
        await updateDoc(userProfRef, {
          taka_balance: increment(amount)
        });
      }
      
      alert(`উইথড্রয়াল রিকোয়েস্টটি সফলভাবে "${status === 'completed' ? 'কনফার্ম' : 'রিজেক্ট'}" করা হয়েছে!`);
      await fetchAdminData();
    } catch (err: any) {
      console.error("Withdrawal status update error:", err);
      alert("স্ট্যাটাস আপডেট করতে সমস্যা হয়েছে: " + err.message);
    }
  };

  const handleAuth = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsProcessing(true);
    setAuthErrorMessage('');
    const formData = new FormData(e.currentTarget);
    const rawEmail = (formData.get('email') as string || '').trim();
    const emailVal = toVirtualEmail(rawEmail);
    const passVal = (formData.get('password') as string || '').trim();
    const trimmed = rawEmail.trim().toLowerCase();

    try {
      // Recognized universal admin/moderator passwords (unified: jagad@01750)
      const validAdminPasswords = ['jagad@01750', 'jagad01750', 'admin123', '123456', 'nilpha2026', 'doctorapp0p', 'admin'];

      // 1. Moderator & Admin Universal Handling
      const explicitAdminIdentifiers = [
        'moderator',
        'modaretor',
        'moderator@nilpha.com',
        'modaretor@nilpha.com',
        'admin',
        'doctorapp0p',
        'doctorapp0p@gmail.com',
        'jagadbandhu',
        'jagadbandhutum@gmail.com'
      ];
      const isExplicitAdminId = explicitAdminIdentifiers.includes(trimmed);
      let effectiveAuthMode = authMode;

      // If moderator tab was selected (or left active), verify first that a Staff/non-admin phone/account is NEVER routed to Admin!
      if (effectiveAuthMode === 'moderator' && !isExplicitAdminId && trimmed) {
        try {
          const checkDigits = rawEmail.replace(/\D/g, '');
          const checkSnap = await getDocs(collection(db, 'profiles'));
          const foundNonAdmin = checkSnap.docs.find(d => {
            const p = d.data() as Profile;
            if (p.role === UserRole.ADMIN || p.role === UserRole.MODERATOR) return false;
            const pPhone = normalizePhoneNumber(p.phone || '').replace(/\D/g, '');
            const pRaw = (p.phone || '').replace(/\D/g, '');
            const phoneHit = checkDigits && (pPhone === checkDigits || pRaw === checkDigits || (checkDigits.length >= 10 && pPhone.endsWith(checkDigits.slice(-10))));
            const userHit = p.username && p.username.toLowerCase().trim() === trimmed;
            const emailHit = p.virtual_email && p.virtual_email.toLowerCase().trim() === trimmed;
            const staffCodeHit = p.role === UserRole.EMPLOYEE && p.referral_code && p.referral_code.toLowerCase().trim() === trimmed;
            return phoneHit || userHit || emailHit || staffCodeHit;
          });
          if (foundNonAdmin) {
            // Switch seamlessly into normal login so Staff/Patient logs ONLY into their own account (never Admin!)
            effectiveAuthMode = 'login';
          }
        } catch {
          // Ignore lookup error
        }
      }

      const isModOrAdminUser =
        isExplicitAdminId ||
        effectiveAuthMode === 'moderator';

      if (isModOrAdminUser) {
        if (!isExplicitAdminId) {
          // Also allow if an explicit ADMIN/MODERATOR profile matches `trimmed`
          let matchedAdminProf: Profile | null = null;
          try {
            const adminQuery = query(collection(db, 'profiles'), where('role', 'in', [UserRole.ADMIN, UserRole.MODERATOR]));
            const adminSnap = await getDocs(adminQuery);
            for (const docSnap of adminSnap.docs) {
              const data = docSnap.data() as Profile;
              if (
                (data.username && data.username.toLowerCase().trim() === trimmed) ||
                (data.virtual_email && data.virtual_email.toLowerCase().trim() === trimmed) ||
                (data.phone && normalizePhoneNumber(data.phone) === normalizePhoneNumber(rawEmail))
              ) {
                matchedAdminProf = { id: docSnap.id, ...data };
                break;
              }
            }
          } catch {}
          if (!matchedAdminProf) {
            throw new Error('এই অ্যাকাউন্টটি এডমিন বা মডারেটর নয়! স্টাফ বা সাধারণ ইউজার হিসেবে লগইন করতে "লগইন করুন" ট্যাব ব্যবহার করুন।');
          }
        }

        let isPassCorrect = validAdminPasswords.includes(passVal);

        // Also check if any stored profile with ADMIN or MODERATOR role has this password
        if (!isPassCorrect) {
          try {
            const adminQuery = query(collection(db, 'profiles'), where('role', 'in', [UserRole.ADMIN, UserRole.MODERATOR]));
            const adminSnap = await getDocs(adminQuery);
            adminSnap.forEach(docSnap => {
              const data = docSnap.data() as Profile;
              if (data.created_password === passVal || (data as any).password === passVal) {
                isPassCorrect = true;
              }
            });
          } catch (e) {
            console.warn("Admin Firestore password check:", e);
          }
        }

        if (isPassCorrect) {
          const targetEmail = trimmed.includes('@') ? trimmed : 'jagadbandhutum@gmail.com';
          const targetName = 'Super Admin & Moderator';
          const targetUid = 'admin_master_001';
          let firebaseUser: any = null;
          
          try {
            const cred = await signInWithEmailAndPassword(auth, targetEmail, passVal);
            firebaseUser = cred.user;
          } catch (signInErr: any) {
            if (
              signInErr.code === 'auth/user-not-found' || 
              signInErr.code === 'auth/invalid-credential' || 
              signInErr.code === 'auth/invalid-login-credentials'
            ) {
              try {
                const cred = await createUserWithEmailAndPassword(auth, targetEmail, passVal);
                firebaseUser = cred.user;
              } catch (createErr) {
                // If Auth createUser fails or is disabled, fallback seamlessly
              }
            }
          }

          const activeUid = firebaseUser?.uid || targetUid;
          const profileRef = doc(db, 'profiles', activeUid);
          let modProf: Profile | null = null;
          try {
            const profileSnap = await getDoc(profileRef);
            modProf = profileSnap.exists() ? (profileSnap.data() as Profile) : null;
          } catch (fetchErr) {
            console.warn("Admin profile fetch notice:", fetchErr);
          }
          
          if (!modProf) {
            modProf = { 
              id: activeUid, 
              full_name: targetName, 
              role: UserRole.ADMIN, 
              status: 'active', 
              phone: '01352669100',
              virtual_email: targetEmail,
              created_password: passVal
            };
            try {
              await setDoc(profileRef, modProf);
            } catch (saveErr) {
              console.warn("Could not save admin profile:", saveErr);
            }
          } else if (modProf.role !== UserRole.ADMIN || modProf.status !== 'active') {
            modProf.role = UserRole.ADMIN;
            modProf.status = 'active';
            try {
              await updateDoc(profileRef, { role: UserRole.ADMIN, status: 'active' });
            } catch (upErr) {
              console.warn("Could not update admin profile:", upErr);
            }
          }

          const adminUserObj = firebaseUser || {
            uid: activeUid,
            email: targetEmail,
            displayName: targetName
          };

          setUser(adminUserObj as any);
          setProfile(modProf);
          localStorage.setItem('jb_custom_session', JSON.stringify({
            uid: activeUid,
            email: targetEmail,
            role: UserRole.ADMIN
          }));
          setShowAuthModal(false);
          setAuthErrorMessage('');
          setAuthMode('login');
          return;
        } else {
          throw new Error('ভুল পাসওয়ার্ড! অনুগ্রহ করে সঠিক পাসওয়ার্ড দিয়ে আবার চেষ্টা করুন।');
        }
      }

      if (effectiveAuthMode === 'login') {
        let firebaseUser: any = null;
        let matchedProfile: Profile | null = null;
        const normalizedInputPhone = normalizePhoneNumber(rawEmail);
        const inputDigits = rawEmail.replace(/\D/g, '');

        if (!trimmed || !passVal) {
          throw new Error('অনুগ্রহ করে মোবাইল নম্বর/ইউজারনেম এবং পাসওয়ার্ড পূরণ করুন।');
        }

        // 1. First, search for user in Firestore profiles
        try {
          const phoneQueries = Array.from(new Set([
            normalizedInputPhone,
            trimmed,
            inputDigits,
            `+88${normalizedInputPhone}`,
            `88${normalizedInputPhone}`,
            normalizedInputPhone.startsWith('0') ? normalizedInputPhone.substring(1) : ''
          ])).filter(Boolean);

          for (const pVal of phoneQueries) {
            const snapPhone = await getDocs(query(collection(db, 'profiles'), where('phone', '==', pVal)));
            if (!snapPhone.empty) {
              matchedProfile = { id: snapPhone.docs[0].id, ...(snapPhone.docs[0].data() as Profile) };
              break;
            }
          }

          if (!matchedProfile) {
            const cleanedUsername = trimmed.replace(/\s+/g, '').replace(/[^a-z0-9_.-]/g, '');
            if (cleanedUsername) {
              const snapU = await getDocs(query(collection(db, 'profiles'), where('username', '==', cleanedUsername)));
              if (!snapU.empty) {
                matchedProfile = { id: snapU.docs[0].id, ...(snapU.docs[0].data() as Profile) };
              }
            }
          }

          if (!matchedProfile && trimmed.includes('@')) {
            const snapV = await getDocs(query(collection(db, 'profiles'), where('virtual_email', '==', trimmed)));
            if (!snapV.empty) {
              matchedProfile = { id: snapV.docs[0].id, ...(snapV.docs[0].data() as Profile) };
            }
          }

          // Fallback scan: Search through all registered profiles in Firestore
          if (!matchedProfile) {
            const allSnap = await getDocs(collection(db, 'profiles'));
            for (const d of allSnap.docs) {
              const pData = d.data() as Profile;
              const pPhoneClean = normalizePhoneNumber(pData.phone || '').replace(/\D/g, '');
              const pRawClean = (pData.phone || '').replace(/\D/g, '');
              
              const phoneMatches = inputDigits && (
                pPhoneClean === inputDigits ||
                pRawClean === inputDigits ||
                (inputDigits.length >= 10 && pPhoneClean.endsWith(inputDigits.slice(-10)))
              );

              const userMatches = pData.username && pData.username.toLowerCase().trim() === trimmed;
              const emailMatches = pData.virtual_email && pData.virtual_email.toLowerCase().trim() === trimmed;
              const phoneExact = pData.phone && pData.phone.trim() === trimmed;
              const staffCodeMatches = pData.role === UserRole.EMPLOYEE && pData.referral_code && pData.referral_code.toLowerCase().trim() === trimmed;

              if (phoneMatches || userMatches || emailMatches || phoneExact || staffCodeMatches) {
                matchedProfile = { id: d.id, ...pData };
                break;
              }
            }
          }
        } catch (dbErr) {
          console.warn("Firestore lookup before login:", dbErr);
        }

        // 2. If a profile exists in Firestore, verify password
        if (matchedProfile) {
          const storedPassRaw = matchedProfile.created_password ?? (matchedProfile as any).password;
          const storedPassStr = String(storedPassRaw ?? '').trim();
          const passValStr = passVal.trim();
          const storedPassNorm = normalizeDigits(storedPassStr);
          const passValNorm = normalizeDigits(passValStr);

          const isPassMatch = 
            (storedPassRaw && (
              storedPassStr === passValStr || 
              storedPassNorm === passValNorm || 
              storedPassStr.toLowerCase() === passValStr.toLowerCase()
            )) || 
            (!storedPassRaw && (
              passValNorm === '123456' || 
              passValStr === '123456' || 
              passValStr.length >= 6
            )) ||
            (matchedProfile.role === UserRole.ADMIN && validAdminPasswords.includes(passValStr));

          if (isPassMatch) {
            // Check status
            if (matchedProfile.status === 'pending') {
              throw new Error('আপনার অ্যাকাউন্টটি পেন্ডিং অবস্থায় রয়েছে। অনুমোদনের জন্য অপেক্ষা করুন।');
            }
            if ((matchedProfile.status as string) === 'blocked' || (matchedProfile.status as string) === 'inactive' || matchedProfile.status === 'suspended') {
              throw new Error('আপনার অ্যাকাউন্টটি সাময়িকভাবে বন্ধ রয়েছে। যোগাযোগের জন্য এডমিনকে বলুন।');
            }

            // Auto-persist password in Firestore if it was missing previously
            if (!storedPassRaw) {
              try {
                await updateDoc(doc(db, 'profiles', matchedProfile.id), { created_password: passValStr });
                matchedProfile.created_password = passValStr;
              } catch (updateErr) {
                console.warn("Could not save backfilled password:", updateErr);
              }
            }

            // Sign out any lingering previous Firebase Auth session (e.g. a previous Admin)
            if (auth.currentUser) {
              try {
                await signOut(auth);
              } catch {}
            }

            // Attempt Firebase Auth sign in if possible
            try {
              const candEmails = Array.from(new Set([
                matchedProfile.virtual_email,
                `${matchedProfile.phone}@nilpha.com`,
                `${matchedProfile.phone}@phone.virtual`,
                ...getLoginCandidateEmails(trimmed)
              ])).filter(Boolean) as string[];

              for (const cand of candEmails) {
                try {
                  const cred = await signInWithEmailAndPassword(auth, cand, passValStr);
                  firebaseUser = cred.user;
                  break;
                } catch {
                  // Keep trying next
                }
              }
            } catch {
              // Ignore
            }

            const activeUser = firebaseUser || {
              uid: matchedProfile.id,
              email: matchedProfile.virtual_email || `${matchedProfile.phone}@nilpha.com`,
              displayName: matchedProfile.full_name || 'User'
            };

            if (matchedProfile.role !== UserRole.ADMIN && matchedProfile.role !== UserRole.MODERATOR) {
              setAdminViewMode('website');
              localStorage.removeItem('jb_admin_view_mode');
            }
            if (matchedProfile.role === UserRole.EMPLOYEE) {
              setActiveTab('staff_portal');
            }
            localStorage.setItem('jb_custom_session', JSON.stringify({
              uid: matchedProfile.id,
              email: activeUser.email,
              role: matchedProfile.role
            }));
            setUser(activeUser as any);
            setProfile(matchedProfile);
            setShowAuthModal(false);
            setAuthErrorMessage('');
            setAuthMode('login');
            return;
          } else {
            // Profile was found, but entered password did NOT match stored password!
            // Check Firebase Auth candidates in case password was changed in Auth
            if (auth.currentUser) {
              try {
                await signOut(auth);
              } catch {}
            }
            const candidateEmails = Array.from(new Set([
              matchedProfile.virtual_email,
              `${matchedProfile.phone}@nilpha.com`,
              `${matchedProfile.phone}@phone.virtual`,
              ...getLoginCandidateEmails(trimmed)
            ])).filter(Boolean) as string[];

            for (const cand of candidateEmails) {
              try {
                const cred = await signInWithEmailAndPassword(auth, cand, passVal);
                firebaseUser = cred.user;
                break;
              } catch {
                // Ignore
              }
            }

            if (firebaseUser) {
              matchedProfile.created_password = passVal;
              try {
                await updateDoc(doc(db, 'profiles', matchedProfile.id), { created_password: passVal });
              } catch {
                // Ignore
              }

              if (matchedProfile.role !== UserRole.ADMIN && matchedProfile.role !== UserRole.MODERATOR) {
                setAdminViewMode('website');
                localStorage.removeItem('jb_admin_view_mode');
              }
              if (matchedProfile.role === UserRole.EMPLOYEE) {
                setActiveTab('staff_portal');
              }
              localStorage.setItem('jb_custom_session', JSON.stringify({
                uid: matchedProfile.id,
                email: firebaseUser.email,
                role: matchedProfile.role
              }));
              setUser(firebaseUser);
              setProfile(matchedProfile);
              setShowAuthModal(false);
              setAuthErrorMessage('');
              setAuthMode('login');
              return;
            }

            throw new Error('ভুল পাসওয়ার্ড! অনুগ্রহ করে সঠিক পাসওয়ার্ড দিন, অথবা ডিফল্ট পাসওয়ার্ড "123456" দিয়ে চেষ্টা করুন।');
          }
        }

        // 3. If no Firestore profile was found initially, try Firebase Auth
        if (auth.currentUser) {
          try {
            await signOut(auth);
          } catch {}
        }
        const candidateEmails = getLoginCandidateEmails(trimmed);
        for (const cand of candidateEmails) {
          try {
            const cred = await signInWithEmailAndPassword(auth, cand, passVal);
            firebaseUser = cred.user;
            break;
          } catch (err: any) {
            // Keep trying
          }
        }

        if (!firebaseUser) {
          throw new Error('এই মোবাইল নম্বর বা ইউজারনেম দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে "রেজিস্ট্রেশন" করুন।');
        }

        const profileRef = doc(db, 'profiles', firebaseUser.uid);
        const profileSnap = await getDoc(profileRef);
        let prof = profileSnap.data() as Profile;

        if (!prof) {
          prof = {
            id: firebaseUser.uid,
            full_name: firebaseUser.displayName || 'User',
            phone: normalizedInputPhone || '',
            virtual_email: firebaseUser.email || emailVal,
            role: (firebaseUser.email === 'jagadbandhutum@gmail.com' || firebaseUser.email === 'doctorapp0p@gmail.com') ? UserRole.ADMIN : UserRole.PATIENT,
            status: 'active',
            created_password: passVal
          };
          await setDoc(profileRef, prof);
        }

        if (prof?.status === 'pending') {
          await signOut(auth);
          throw new Error('আপনার অ্যাকাউন্টটি পেন্ডিং অবস্থায় রয়েছে। অনুমোদনের জন্য অপেক্ষা করুন।');
        }

        if ((prof?.status as string) === 'blocked' || (prof?.status as string) === 'inactive' || prof?.status === 'suspended') {
          await signOut(auth);
          throw new Error('আপনার অ্যাকাউন্টটি সাময়িকভাবে বন্ধ রয়েছে। যোগাযোগের জন্য এডমিনকে বলুন।');
        }

        if (prof.role !== UserRole.ADMIN && prof.role !== UserRole.MODERATOR) {
          setAdminViewMode('website');
          localStorage.removeItem('jb_admin_view_mode');
        }
        if (prof.role === UserRole.EMPLOYEE) {
          setActiveTab('staff_portal');
        }
        localStorage.setItem('jb_custom_session', JSON.stringify({
          uid: prof.id,
          email: prof.virtual_email || firebaseUser.email,
          role: prof.role
        }));
        setUser(firebaseUser);
        setProfile(prof);
        setShowAuthModal(false);
        setAuthErrorMessage('');
        setAuthMode('login');
      } else {
        const fullName = formData.get('fullName') as string;
        const rawPhoneInput = formData.get('phone') as string;
        const rawEmailInput = (formData.get('email') as string || '').trim();
        const normalizedPhone = normalizePhoneNumber(rawPhoneInput);
        const isRuralDocChecked = formData.get('isRuralDoctor') === 'on';
        
        if (!fullName || (!rawPhoneInput && !rawEmailInput) || !passVal) {
          throw new Error('দয়া করে সব প্রয়োজনীয় তথ্য পূরণ করুন!');
        }

        if (passVal.length < 6) {
          throw new Error('পাসওয়ার্ডটি অন্তত ৬ অক্ষরের হতে হবে!');
        }

        let regVirtualEmail = '';
        if (rawEmailInput && rawEmailInput.includes('@')) {
          regVirtualEmail = rawEmailInput.toLowerCase();
        } else if (normalizedPhone && normalizedPhone.length === 11) {
          regVirtualEmail = `${normalizedPhone}@nilpha.com`;
        } else if (rawEmailInput) {
          regVirtualEmail = toVirtualEmail(rawEmailInput);
        } else {
          regVirtualEmail = toVirtualEmail(rawPhoneInput);
        }

        const cleanedUsername = rawEmailInput && !rawEmailInput.includes('@') 
          ? rawEmailInput.toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9_.-]/g, '')
          : '';

        const districtRaw = formData.get('district') as string || '';
        let upazilaRaw = formData.get('upazila') as string || '';
        const unionRaw = formData.get('union') as string || '';
        const villageRaw = formData.get('village') as string || '';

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
        const district = districtMap[districtRaw] || districtRaw;

        let upazila = upazilaRaw;
        const matchedUpazilaObj = ALL_DISTRICTS_DATA[districtRaw]?.upazilas.find(u => u.id === upazilaRaw || u.name === upazilaRaw);
        if (matchedUpazilaObj) {
          upazila = matchedUpazilaObj.name;
        } else if (districtRaw === 'Nilphamari') {
          if (upazilaRaw === 'sadar') upazila = 'নীলফামারী সদর উপজেলা';
          else if (upazilaRaw === 'saidpur') upazila = 'সৈয়দপুর উপজেলা';
          else if (upazilaRaw === 'dimla') upazila = 'ডিমলা উপজেলা';
          else if (upazilaRaw === 'domar') upazila = 'ডোমার উপজেলা';
          else if (upazilaRaw === 'jaldhaka') upazila = 'জলঢাকা উপজেলা';
          else if (upazilaRaw === 'kishoreganj') upazila = 'কিশোরগঞ্জ উপজেলা';
        }
        const union = unionRaw;
        const village = villageRaw;

        let docCode = '';
        if (isRuralDocChecked) {
          const ruralDoctorCode = (formData.get('ruralDoctorCode') as string || '').trim().toUpperCase();
          const representativePin = (formData.get('representativePin') as string || '').trim();
          if (!ruralDoctorCode || !representativePin) {
            throw new Error('পল্লী চিকিৎসক কোড এবং প্রতিনিধি পিন আবশ্যক!');
          }
          if (representativePin !== '1971' && representativePin !== 'nilpha2026' && representativePin !== '5560') {
            throw new Error('ভুল প্রতিনিধি পিন! শুধুমাত্র আমাদের অনুমোদিত প্রতিনিধি বা এডমিন এই অ্যাকাউন্ট খুলতে পারেন।');
          }
          docCode = ruralDoctorCode;
        }

        // Check if an existing profile already exists in Firestore for this phone/username/email
        const existingCandidates: string[] = [];
        try {
          if (normalizedPhone) {
            const snapP = await getDocs(query(collection(db, 'profiles'), where('phone', '==', normalizedPhone)));
            snapP.forEach(d => {
              const p = d.data() as Profile;
              if (p.virtual_email) existingCandidates.push(p.virtual_email);
            });
          }
          if (cleanedUsername) {
            const snapU = await getDocs(query(collection(db, 'profiles'), where('username', '==', cleanedUsername)));
            snapU.forEach(d => {
              const p = d.data() as Profile;
              if (p.virtual_email) existingCandidates.push(p.virtual_email);
            });
          }
        } catch (checkErr) {
          console.warn("Pre-registration profile check failed:", checkErr);
        }

        let firebaseUser;

        // If existing profile was found, attempt login with password
        if (existingCandidates.length > 0) {
          for (const cand of existingCandidates) {
            try {
              const cred = await signInWithEmailAndPassword(auth, cand, passVal);
              firebaseUser = cred.user;
              break;
            } catch (loginErr) {
              // Incorrect password or login error
            }
          }
          if (!firebaseUser) {
            setAuthMode('login');
            throw new Error('এই মোবাইল নম্বর/ইউজারনেম দিয়ে ইতোমধ্যে অ্যাকাউন্ট তৈরি রয়েছে। অনুগ্রহ করে সঠিক পাসওয়ার্ড দিয়ে "লগইন" করুন।');
          }
        }
        
        if (!firebaseUser) {
          try {
            const userCredential = await createUserWithEmailAndPassword(auth, regVirtualEmail, passVal);
            firebaseUser = userCredential.user;
            await updateProfile(firebaseUser, { displayName: fullName });
          } catch (createErr: any) {
            if (createErr.code === 'auth/email-already-in-use') {
              const regCandidates = getLoginCandidateEmails(rawEmailInput || rawPhoneInput);
              if (!regCandidates.includes(regVirtualEmail)) regCandidates.unshift(regVirtualEmail);

              for (const cand of regCandidates) {
                try {
                  const cred = await signInWithEmailAndPassword(auth, cand, passVal);
                  firebaseUser = cred.user;
                  break;
                } catch (loginErr) {
                  // Keep trying next candidate
                }
              }

              if (!firebaseUser) {
                setAuthMode('login');
                throw new Error('এই তথ্য (মোবাইল/ইউজারনেম) দিয়ে ইতোমধ্যে অ্যাকাউন্ট তৈরি রয়েছে। অনুগ্রহ করে পাসওয়ার্ড দিয়ে "লগইন" করুন।');
              }
            } else if (createErr.code === 'auth/weak-password') {
              throw new Error('পাসওয়ার্ডটি অন্তত ৬ অক্ষরের হতে হবে!');
            } else if (createErr.code === 'auth/invalid-email') {
              throw new Error('দয়া করে সঠিক মোবাইল নম্বর বা ইউজারনেম দিন!');
            } else {
              console.warn("Firebase Auth fallback on registration:", createErr?.message || createErr);
              const customUid = 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
              firebaseUser = {
                uid: customUid,
                email: regVirtualEmail,
                displayName: fullName
              };
            }
          }
        }
        
        const newProf: Profile = { 
          id: firebaseUser.uid, 
          full_name: fullName, 
          phone: normalizedPhone || rawPhoneInput, 
          virtual_email: regVirtualEmail,
          role: isRuralDocChecked ? UserRole.RURAL_DOCTOR : UserRole.PATIENT, 
          status: 'active',
          created_password: passVal,
          district: district || '',
          upazila: upazila || '',
          union: union || '',
          village: village || '',
          created_at: new Date().toISOString()
        };

        if (cleanedUsername) {
          newProf.username = cleanedUsername;
        }

        if (isRuralDocChecked) {
          newProf.referral_code = docCode;
        } else {
          newProf.referral_code = generateReferralCode(fullName, firebaseUser.uid);
          const referredByCode = (formData.get('referredByCode') as string || '').trim().toUpperCase();
          if (referredByCode) {
            newProf.referred_by_code = referredByCode;
          }
        }
        
        await setDoc(doc(db, 'profiles', firebaseUser.uid), newProf);
        
        setAdminViewMode('website');
        localStorage.removeItem('jb_admin_view_mode');
        setUser(firebaseUser);
        setProfile(newProf);
        localStorage.setItem('jb_custom_session', JSON.stringify({
          uid: newProf.id,
          email: regVirtualEmail,
          role: newProf.role
        }));
        setShowAuthModal(false);
        setAuthErrorMessage('');
        setAuthMode('login');
      }
    } catch (err: any) { 
      console.warn("Auth Notice:", err?.message || err);
      let msg = 'একটি সমস্যা হয়েছে। আবার চেষ্টা করুন।';
      if (
        err.code === 'auth/user-not-found' || 
        err.code === 'auth/wrong-password' || 
        err.code === 'auth/invalid-credential' || 
        err.code === 'auth/invalid-email'
      ) {
        msg = 'ভুল ইউজারনেম/মোবাইল নম্বর বা পাসওয়ার্ড!';
      } else if (err.code === 'auth/email-already-in-use') {
        msg = 'এই মোবাইল নম্বর বা ইউজারনেম দিয়ে ইতোমধ্যে অ্যাকাউন্ট তৈরি করা রয়েছে। দয়া করে লগইন করুন।';
      } else if (err.code === 'auth/weak-password') {
        msg = 'পাসওয়ার্ড অত্যন্ত দুর্বল। অন্তত ৬ অক্ষরের পাসওয়ার্ড দিন।';
      } else if (err.message && !err.message.includes('Firebase:') && !err.message.includes('auth/')) {
        msg = err.message;
      } else {
        msg = 'ভুল ইউজারনেম/মোবাইল নম্বর বা পাসওয়ার্ড!';
      }
      setAuthErrorMessage(msg);
    }
    finally { setIsProcessing(false); }
  };

  const handleGoogleLogin = async () => {
    setIsProcessing(true);
    try {
      const provider = new GoogleAuthProvider();
      const userCredential = await signInWithPopup(auth, provider);
      const { user: firebaseUser } = userCredential;

      const profileRef = doc(db, 'profiles', firebaseUser.uid);
      const profileSnap = await getDoc(profileRef);
      let prof = profileSnap.data() as Profile;
      
      const isAdminEmail = firebaseUser.email === 'jagadbandhutum@gmail.com' || firebaseUser.email === 'doctorapp0p@gmail.com';
      
      if (!prof) {
        const prefilledRef = localStorage.getItem('prefilled_referral_code');
        prof = {
          id: firebaseUser.uid,
          full_name: firebaseUser.displayName || 'ইউজার',
          phone: '',
          role: isAdminEmail ? UserRole.ADMIN : UserRole.PATIENT,
          status: 'active',
          ...(prefilledRef ? { referred_by_code: prefilledRef.trim().toUpperCase() } : {}),
          created_at: new Date().toISOString()
        };
        await setDoc(profileRef, prof);
      } else if (isAdminEmail && prof.role !== UserRole.ADMIN) {
        // Force update role if it's the admin email but role is different
        prof.role = UserRole.ADMIN;
        await updateDoc(profileRef, { role: UserRole.ADMIN });
      }

      if (prof?.status === 'pending') {
        await signOut(auth);
        throw new Error('আপনার অ্যাকাউন্টটি পেন্ডিং অবস্থায় আছে।');
      }

      if (prof.role !== UserRole.ADMIN && prof.role !== UserRole.MODERATOR) {
        setAdminViewMode('website');
        localStorage.removeItem('jb_admin_view_mode');
      }
      if (prof.role === UserRole.EMPLOYEE) {
        setActiveTab('staff_portal');
      }
      setUser(firebaseUser);
      setProfile(prof);
      localStorage.setItem('jb_custom_session', JSON.stringify({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        role: prof.role
      }));
      setShowAuthModal(false);
      setAuthMode('login');
    } catch (err: any) {
      console.error("Google Auth Error:", err);
      alert("গুগল লগইন এরর: " + (err.message || 'একটি সমস্যা হয়েছে'));
    } finally {
      setIsProcessing(false);
    }
  };

  const logout = async () => {
    localStorage.removeItem('jb_custom_session');
    localStorage.removeItem('jb_admin_view_mode');
    setAdminViewMode('website');
    setActiveTab('home');
    try {
      await signOut(auth);
    } catch {
      // Ignore
    }
    setUser(null);
    setProfile(null);
    window.location.reload();
  };

  const toggleCartItem = (item: {id: string, name: string, price: number, type: 'test' | 'emergency', category?: string}) => {
    setCart(prev => {
      const exists = prev.find(i => i.id === item.id);
      if (exists) return prev.filter(i => i.id !== item.id);
      return [...prev, item];
    });
  };

  const startCheckout = () => {
    if (cart.length === 0) return;
    const hasEmergency = cart.some(i => i.type === 'emergency');
    const hasTest = cart.some(i => i.type === 'test');
    const shipping = hasEmergency ? 100 : 0;

    if (!patientName && profile?.full_name) setPatientName(profile.full_name);
    if (!contactPhone && profile?.phone) setContactPhone(profile.phone);

    const testCartItems = cart.filter(c => c.type === 'test');
    const emergencyCartItems = cart.filter(c => c.type !== 'test');

    const labItemsBreakdown = buildLabOrderItemsWithTubes(
      testCartItems.map(c => ({
        id: c.id,
        name: c.name,
        price: c.price,
        quantity: 1,
        category: c.category || 'Pathology'
      }))
    );

    const emergencyOrderItems = emergencyCartItems.map(c => ({
      id: c.id,
      name: c.name,
      price: c.price,
      quantity: 1,
      category: c.type
    }));

    const cartOrderItems = [...labItemsBreakdown.itemsWithTubes, ...emergencyOrderItems];
    const totalAmount = cartOrderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const itemNames = cartOrderItems.map(i => `${i.name} (৳${i.price})`).join(', ');

    setShowPayment({ show: true, amount: totalAmount, item: itemNames, shipping, isTest: hasTest, items: cartOrderItems });
  };

  const submitOrder = async () => {
    if (isProcessing) return;
    if (!user) {
      alert('অর্ডার করতে দয়া করে লগইন করুন।');
      setShowAuthModal(true);
      return;
    }
    if (!patientName || patientName.trim().length < 2) {
      alert('অনুগ্রহ করে সেবা গ্রহণকারী / রোগীর নাম লিখুন।');
      return;
    }
    if (!contactPhone || contactPhone.trim().length < 11) {
      alert('অনুগ্রহ করে সঠিক ১১-ডিজিটের মোবাইল নম্বর দিন।');
      return;
    }
    if (!deliveryAddress || deliveryAddress.trim().length < 3) {
      alert('অনুগ্রহ করে সেবা প্রদান বা ডেলিভারির সম্পূর্ণ ঠিকানা উল্লেখ করুন।');
      return;
    }
    if (paymentType === 'online' && !trxId) {
      alert('অনুগ্রহ করে বিকাশ বা নগদের TrxID দিন।');
      return;
    }

    const sampleCollectionFee = 
      deliveryDistance === 'within_2km' ? 30 :
      deliveryDistance === 'around_5km' ? 50 :
      deliveryDistance === 'around_10km' ? 80 : 0;
    const reportDeliveryFee = showPayment.isTest && includeReportDelivery ? 50 : 0;
    const calculatedShipping = sampleCollectionFee + reportDeliveryFee;

    const baseDeliveryLabel = 
      deliveryDistance === 'within_2km' ? 'নীলফামারী শহর (২ কিমি - ৳৩০)' :
      deliveryDistance === 'around_5km' ? 'নীলফামারী শহর (৫ কিমি - ৳৫০)' :
      deliveryDistance === 'around_10km' ? 'নীলফামারী শহর (১০ কিমি - ৳৮০)' :
      'সরাসরি চেম্বার/সেন্টার (৳০)';
    const deliveryDistanceLabel =
      showPayment.isTest && reportDeliveryFee > 0
        ? `${baseDeliveryLabel} + রিপোর্ট ডেলিভারি (৳৫০)`
        : baseDeliveryLabel;

    const couponDiscPct = appliedCoupon ? appliedCoupon.discount_percent : 0;
    const couponDiscAmt = appliedCoupon ? Math.round((showPayment.amount * couponDiscPct) / 100) : 0;
    const discountedServiceAmount = Math.max(0, showPayment.amount - couponDiscAmt);

    // Resolve 5% Pharmacy Shop Commission (via Shop Coupon Code, Selected Registered Shop, or Matching Referral Code)
    const userRefCodeClean = (orderStaffRefCode || profile?.referred_by_code || localStorage.getItem('prefilled_referral_code') || '').trim().toUpperCase();
    const selectedOrderShop = allPharmacyStores.find(s => s.id === selectedOrderPharmacyId) || null;
    const refOrderShop = userRefCodeClean
      ? allPharmacyStores.find(s => s.coupon_code && s.coupon_code.trim().toUpperCase() === userRefCodeClean)
      : null;
    const commissionBeneficiaryShop = appliedShopCommission || selectedOrderShop || refOrderShop || null;
    const commissionSource: Order['commission_source'] = appliedShopCommission
      ? 'coupon_code'
      : selectedOrderShop
        ? 'registered_location'
        : 'referral_code';
    const shopCommissionAmt = commissionBeneficiaryShop ? Math.round(discountedServiceAmount * 0.05) : 0;

    setIsProcessing(true);

    const matchedStaffForOrder = await resolveEmployeeProfile({
      staffId: profile?.role === UserRole.EMPLOYEE ? profile.id : undefined,
      staffCode: profile?.role === UserRole.EMPLOYEE ? profile.referral_code : undefined,
      referredByCode: userRefCodeClean || undefined,
      coupon: appliedCoupon,
      profilesList: allProfiles
    });
    const staffOrderCommAmt = matchedStaffForOrder
      ? Math.round(discountedServiceAmount * (STAFF_ORDER_COMMISSION_PERCENT / 100))
      : 0;

    const newOrder: Order = {
      user_id: user.uid || user.id,
      user_email: user.email || 'guest@jb.com',
      item_name: showPayment.item || 'সাধারণ হেলথ সেবা',
      order_type: showPayment.isTest ? 'lab_test' : 'service',
      amount: discountedServiceAmount,
      original_amount: showPayment.amount,
      shipping: calculatedShipping,
      sample_collection_fee: showPayment.isTest ? sampleCollectionFee : undefined,
      report_delivery_fee: showPayment.isTest ? reportDeliveryFee : undefined,
      include_report_delivery: showPayment.isTest ? includeReportDelivery : undefined,
      delivery_distance_label: deliveryDistanceLabel,
      payment_method: paymentType === 'offline' ? 'Cash at Delivery/Clinic' : (paymentMethod || 'bkash'),
      payment_type: paymentType,
      sender_name: profile?.full_name || patientName,
      sender_contact: contactPhone.trim(),
      patient_name: patientName.trim(),
      delivery_address: deliveryAddress.trim(),
      trx_id: paymentType === 'offline' ? `OFFLINE-${Math.random().toString(36).substr(2, 6).toUpperCase()}` : trxId.trim(),
      hospital_name: showPayment.isTest
        ? (selectedTestHospital === 'none' ? 'নির্দিষ্ট কোনো হাসপাতাল নেই' : selectedTestHospital)
        : (showPayment.hospitalName || ''),
      items: showPayment.items,
      coupon_code: appliedCoupon ? appliedCoupon.code : undefined,
      coupon_discount_percent: appliedCoupon ? appliedCoupon.discount_percent : undefined,
      coupon_discount_amount: couponDiscAmt > 0 ? couponDiscAmt : undefined,
      pharmacy_store_id: commissionBeneficiaryShop?.id,
      pharmacy_store_name: commissionBeneficiaryShop?.shop_name,
      pharmacy_store_phone: commissionBeneficiaryShop?.phone,
      commission_shop_id: commissionBeneficiaryShop?.id,
      commission_shop_name: commissionBeneficiaryShop?.shop_name,
      commission_shop_owner_id: commissionBeneficiaryShop?.owner_id,
      commission_shop_code: commissionBeneficiaryShop?.coupon_code,
      commission_rate: commissionBeneficiaryShop ? 5 : undefined,
      commission_amount: commissionBeneficiaryShop ? shopCommissionAmt : undefined,
      commission_source: commissionBeneficiaryShop ? commissionSource : undefined,
      subscription_plan_name: profile?.active_subscription?.plan_name || (profile?.active_subscription ? `${profile.active_subscription.package_type === 'test_discount_only' ? 'Package 1 (Test 20% Discount)' : 'Package 2 (Test 20% + Free Doctor Consultation)'} - ${profile.active_subscription.years} Years` : ''),
      referred_by_code: userRefCodeClean || profile?.referral_code || '',
      staff_id: matchedStaffForOrder?.id,
      staff_name: matchedStaffForOrder?.full_name,
      staff_code: matchedStaffForOrder?.referral_code?.toUpperCase(),
      staff_commission_rate: matchedStaffForOrder ? STAFF_ORDER_COMMISSION_PERCENT : undefined,
      staff_commission_amount: matchedStaffForOrder ? staffOrderCommAmt : undefined,
      staff_commission_credited: false,
      status: 'pending',
      created_at: new Date().toISOString()
    };

    const finalizeSuccess = (savedId?: string) => {
      const orderWithId: Order = { ...newOrder, id: savedId || `ORD-${Date.now().toString().slice(-6)}` };
      setLastSubmittedOrder(orderWithId);
      setShowPayment({ show: false, amount: 0, item: '', shipping: 0 });
      setCart([]);
      setTrxId('');
      setContactPhone('');
      setPatientName('');
      setDeliveryAddress('');
      setPaymentType('online');
      setIncludeReportDelivery(true);
      handleRemoveCoupon();
      setActiveTab('orders');
      fetchUserData();
    };

    try {
      const ordersRef = collection(db, 'orders');

      // Fire and forget PHP notification
      fetch('./api.php?path=orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newOrder)
      }).catch(e => console.log("PHP notify fail:", e));

      const cleanOrderPayload = Object.fromEntries(Object.entries(newOrder).filter(([, v]) => v !== undefined));
      const docRef = await addDoc(ordersRef, { ...cleanOrderPayload, created_at: serverTimestamp() });
      finalizeSuccess(docRef.id);
      fetchAdminData().catch(() => {});
    } catch (error) {
      console.error("Order submission failure:", error);
      finalizeSuccess();
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredDoctors = useMemo(() => {
    // 1. Availability Logic (Common helpers)
    const bnDayNames = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
    const todayBn = bnDayNames[new Date().getDay()];
    
    const checkDay = (docSchedule: string, day: string) => {
      if (!docSchedule || !docSchedule.trim()) return true;

      const daysMeta = [
        { key: 'sat', shortBn: 'শনি', fullBn: 'শনিবার', index: 0 },
        { key: 'sun', shortBn: 'রবি', fullBn: 'রবিবার', index: 1 },
        { key: 'mon', shortBn: 'সোম', fullBn: 'সোমবার', index: 2 },
        { key: 'tue', shortBn: 'মঙ্গল', fullBn: 'মঙ্গলবার', index: 3 },
        { key: 'wed', shortBn: 'বুধ', fullBn: 'বুধবার', index: 4 },
        { key: 'thu', shortBn: 'বৃহস্পতি', fullBn: 'বৃহস্পতিবার', altBn: ['বৃহঃ', 'বৃহঃবার'], index: 5 },
        { key: 'fri', shortBn: 'শুক্র', fullBn: 'শুক্রবার', index: 6 },
      ];

      const s = docSchedule.toLowerCase()
        .replace(/[\u2013\u2014–—]/g, '-')
        .replace(/থেকে|হতে|পর্যন্ত|টু|\bto\b/g, '-')
        .replace(/\s*-\s*/g, '-')
        .replace(/\s+/g, ' ');

      const targetDayLower = day.toLowerCase();

      let targetIdx = -1;
      for (const d of daysMeta) {
        if (targetDayLower === d.fullBn || targetDayLower === d.shortBn || targetDayLower.includes(d.fullBn) || d.fullBn.includes(targetDayLower) || targetDayLower.includes(d.shortBn)) {
          targetIdx = d.index;
          break;
        }
      }

      if (targetIdx === -1) return false;

      const activeDays = new Set<number>();

      // 1. Check for 'everyday' / 'daily'
      const isEveryday = s.includes('প্রতিদিন') || 
                        s.includes('সবদিন') || 
                        s.includes('দৈনিক') || 
                        s.includes('সপ্তাহে ৭ দিন') || 
                        s.includes('সপ্তাহের ৭ দিন') || 
                        s.includes('৭ দিন') || 
                        s.includes('24/7') || 
                        s.includes('২৪ ঘণ্টা') || 
                        s.includes('২৪ ঘন্টা') || 
                        s.includes('daily') || 
                        s.includes('everyday');

      if (isEveryday || s.includes('নিয়মিত') || s.includes('নিয়মিত')) {
        daysMeta.forEach(d => activeDays.add(d.index));
      }

      // Helper to find day index from string token
      const findDayIndex = (str: string) => {
        const token = str.trim().toLowerCase();
        for (const d of daysMeta) {
          if (token === d.fullBn || token === d.shortBn) return d.index;
          if (d.altBn && d.altBn.includes(token)) return d.index;
        }
        for (const d of daysMeta) {
          if (token.includes(d.fullBn) || token.includes(d.shortBn)) return d.index;
          if (d.altBn && d.altBn.some(alt => token.includes(alt))) return d.index;
        }
        return -1;
      };

      // 2. Ranges matching: e.g. শনি-বৃহস্পতি, শনিবার-বৃহস্পতিবার, sat-thu
      const dayTokens = 'শনিবার|রবিবার|সোমবার|মঙ্গলবার|বুধবার|বৃহস্পতিবার|শুক্রবার|শনি|রবি|সোম|মঙ্গল|বুধ|বৃহস্পতি|বৃহঃবার|বৃহঃ|sat|sun|mon|tue|wed|thu|fri|saturday|sunday|monday|tuesday|wednesday|thursday|friday';
      const rangeRegex = new RegExp(`(${dayTokens})-(${dayTokens})`, 'gi');

      let rMatch;
      while ((rMatch = rangeRegex.exec(s)) !== null) {
        const startIdx = findDayIndex(rMatch[1]);
        const endIdx = findDayIndex(rMatch[2]);

        if (startIdx !== -1 && endIdx !== -1) {
          let idx = startIdx;
          while (true) {
            activeDays.add(idx);
            if (idx === endIdx) break;
            idx = (idx + 1) % 7;
          }
        }
      }

      // 3. Individual Day mentions
      daysMeta.forEach(d => {
        const hasFull = s.includes(d.fullBn);
        const hasShort = s.includes(d.shortBn);
        const hasAlt = d.altBn ? d.altBn.some(alt => s.includes(alt)) : false;

        if (hasFull || hasShort || hasAlt) {
          activeDays.add(d.index);
        }
      });

      // 4. Closed / Off Day Exclusions (e.g., (শুক্রবার বন্ধ), (বৃহস্পতিবার অফ), শুক্রবার ব্যতীত, শুক্রবার ছাড়া)
      daysMeta.forEach(d => {
        const dayNames = [d.fullBn, d.shortBn, ...(d.altBn || [])];
        const isClosedForThisDay = dayNames.some(dn => {
          const regex1 = new RegExp(`${dn}\\s*(বন্ধ|অফ|অফ-|বন্ধ-|ব্যতীত|ছাড়া|বাদে|closed|off)`, 'i');
          const regex2 = new RegExp(`(বন্ধ|অফ|closed|off)\\s*[:\\-]?\\s*${dn}`, 'i');
          return regex1.test(s) || regex2.test(s);
        });

        if (isClosedForThisDay) {
          activeDays.delete(d.index);
        }
      });

      // Default fallback if no days detected at all in schedule string: assume available on all days
      if (activeDays.size === 0) {
        return true;
      }

      return activeDays.has(targetIdx);
    };

    // Prepare initial list with availability - strictly exclude Live Doctors from general all doctors list
    let list = doctors
      .filter(d => !d.isVideoConsultant)
      .map(d => ({
        ...d,
        availableToday: checkDay(d.schedule, todayBn)
      }));

    // Area and Clinic ID constants for accurate location filtering
    const DOMAR_CLINIC_IDS = ['c-siddhika-domar', 'c-seven-star-domar', 'c-padma-domar', 'c-al-madina-domar', 'c-domar-general', 'c-pulse-domar', 'c-domar-update-hospital', 'c-golden-domar', 'c-care-hospital-domar'];
    const DIMLA_CLINIC_IDS = ['c-new-janata-dimla', 'c-dimla-update-clinic', 'c-shurokkha-dimla', 'c-doctors-dimla', 'c-life-dimla', 'c-sonar-bangla-dimla', 'c-sohel-dimla'];
    const SADAR_CLINIC_IDS = ['c-ar', 'c-ebadot', 'c-moun', 'c-pacific', 'c-janata', 'c-ekota', 'c-madina', 'c-greensign', 'c-newlife', 'c-evercare-spec', 'c-roots', 'c-doctors-dental', 'c-basunia-nilphamari'];
    const RANGPUR_CLINIC_IDS = ['c-popular-rangpur', 'c-people-care-rangpur', 'c-update-rangpur'];
    const JALDHAKA_CLINIC_IDS = ['c-national-jaldhaka'];

    const normalizeSpecialtyId = (specStr: string): string => {
      if (!specStr) return '';
      const s = specStr.trim().toLowerCase();
      
      if (s === 'neurosurgery' || s.includes('নিউরোসার্জারি') || s.includes('নিউরো সার্জারি') || s.includes('ব্রেন সার্জারি')) return 'neurosurgery';
      if (s === 'neuromedicine' || s === 'neurology' || s.includes('নিউরোমেডিসিন') || s.includes('নিউরোলজি') || s.includes('স্নায়ুরোগ') || s.includes('মস্তিষ্ক ও স্নায়ু')) return 'neuromedicine';
      if (s === 'urology' || s.includes('ইউরোলজি') || s.includes('ইউরোলজিস্ট') || s.includes('মূত্র') || s.includes('প্রোস্টেট')) return 'urology';
      if (s === 'gastroenterology' || s === 'gastrology' || s.includes('গ্যাস্ট্রো') || s.includes('গ্যাস্ট্রোলজি') || s.includes('হেপাটোলজি') || s.includes('লিভার বিশেষজ্ঞ') || s.includes('লিভার')) return 'gastroenterology';
      if (s === 'endocrinology' || s.includes('ডায়াবেটিস') || s.includes('ডায়াবেটিস') || s.includes('হরমোন') || s.includes('endocrine') || s.includes('থাইরয়েড')) return 'endocrinology';
      if (s === 'orthopedics' || s === 'orthopaedic' || s === 'orthopedic' || s.includes('অর্থোপেডিক') || s.includes('অর্থপেডিক') || s.includes('হাড়') || s.includes('হাড়') || s.includes('পঙ্গু') || s.includes('ট্রমা') || s.includes('আর্থ্রোস্কোপি') || s.includes('আর্থ্রোপ্লাস্টি')) return 'orthopedics';
      if (s === 'gynecology' || s === 'gynae' || s === 'obs' || s === 'obstetrics' || s.includes('গাইনী') || s.includes('গাইনি') || s.includes('স্ত্রী রোগ') || s.includes('স্ত্রীরোগ') || s.includes('প্রসূতি') || s.includes('প্রসূতী') || s.includes('বন্ধ্যাত্ব')) return 'gynecology';
      if (s === 'cardiology' || s.includes('কার্ডিওলজি') || s.includes('কার্ডিও') || s.includes('হৃদরোগ') || s.includes('হার্ট')) return 'cardiology';
      if (s === 'pediatrics' || s.includes('শিশু রোগ') || s.includes('নবজাতক ও শিশু') || s.includes('শিশু বিশেষজ্ঞ') || s === 'pediatric' || s === 'pediatrics') return 'pediatrics';
      if (s === 'ent' || s.includes('নাক, কান') || s.includes('নাক কান গলা') || s.includes('ইএনটি') || s.includes('হেড নেক') || s === 'ear, nose & throat') return 'ent';
      if (s === 'dermatology' || s.includes('চর্ম ও যৌন') || s.includes('ডার্মাটোলজি') || s.includes('চর্ম') || s.includes('যৌন') || s.includes('এলার্জি ও চর্ম')) return 'dermatology';
      if (s === 'nephrology' || s.includes('নেফ্রোলজি') || s.includes('কিডনি রোগ') || s.includes('কিডনি বিশেষজ্ঞ') || s === 'kidney') return 'nephrology';
      if (s === 'ophthalmology' || s.includes('চক্ষু রোগ') || s.includes('চক্ষু বিশেষজ্ঞ') || s.includes('অপথালমোলজি') || s.includes('চক্ষু') || s === 'eye') return 'ophthalmology';
      if (s === 'pulmonology' || s.includes('বক্ষব্যাধি') || s.includes('পালমোনোলজি') || s.includes('ফুসফুস ও বক্ষব্যাধি') || s.includes('pulmonolog')) return 'pulmonology';
      if (s === 'oncology' || s.includes('ক্যান্সার') || s.includes('অনকোলজি')) return 'oncology';
      if (s === 'psychiatry' || s.includes('মানসিক রোগ') || s.includes('সাইকিয়াট্রি') || s.includes('মনোরোগ') || s.includes('মস্তিষ্ক ও মানসিক')) return 'psychiatry';
      if (s === 'dentistry' || s.includes('দন্তরোগ') || s.includes('ডেন্টাল') || s.includes('দাঁত') || s.includes('dentist')) return 'dentistry';
      if (s === 'physical medicine' || s === 'physical_medicine' || s.includes('ফিজিক্যাল মেডিসিন') || s.includes('বাত-ব্যথা ও ফিজিক্যাল')) return 'physical_medicine';
      if (s === 'rheumatology' || s.includes('রিউমাটোলজি')) return 'rheumatology';
      if (s === 'hematology' || s.includes('হেমাটোলজি') || s.includes('রক্তরোগ')) return 'hematology';
      if (s === 'plastic surgery' || s === 'plastic_surgery' || s.includes('প্লাস্টিক সার্জারি')) return 'plastic_surgery';
      if (s === 'vascular surgery' || s === 'vascular_surgery' || s.includes('ভাসকুলার সার্জারি')) return 'vascular_surgery';
      if (s === 'surgery' || s.includes('সার্জারি') || s.includes('সার্জন') || s.includes('অপারেশন')) return 'surgery';
      if (s === 'medicine' || s.includes('মেডিসিন') || s.includes('ইন্টারনাল মেডিসিন') || s.includes('internal medicine')) return 'medicine';
      if (s === 'sonologist' || s === 'sonology' || s.includes('সোনোলজি') || s.includes('সোনোলজিস্ট') || s.includes('sonolog') || s.includes('আল্ট্রাসাউন্ড') || s.includes('আল্ট্রাসনোগ্রাফি') || s.includes('ultrasound') || s.includes('ultrasonography')) return 'sonologist';
      
      return s;
    };

    const isDoctorMatchSpecialty = (d: any, selectedSpecialty: string | null): boolean => {
      if (!selectedSpecialty) return true;
      const targetId = normalizeSpecialtyId(selectedSpecialty);
      const docSpecId = normalizeSpecialtyId(d.specialty);
      
      if (docSpecId === targetId) return true;

      // Specific check for Pulmonology doctors who have degree in chest diseases
      if (targetId === 'pulmonology') {
        const deg = (d.degree || '').toLowerCase();
        return deg.includes('বক্ষব্যাধি') || deg.includes('pulmonolog') || deg.includes('md (chest');
      }

      // Check for Endocrinology / Diabetes / Hormone specialists who also cover internal medicine
      if (targetId === 'endocrinology') {
        const deg = (d.degree || '').toLowerCase();
        if (deg.includes('এন্ডোক্রাইনোলজী') || deg.includes('ডায়াবেটিস') || deg.includes('ডায়াবেটিস') || deg.includes('হরমোন') || deg.includes('থাইরয়েড') || deg.includes('থাইরয়েড')) return true;
      }

      if (targetId === 'medicine') {
        const deg = (d.degree || '').toLowerCase();
        if (deg.includes('মেডিসিন') || deg.includes('medicine')) return true;
      }

      if (targetId === 'cardiology') {
        const deg = (d.degree || '').toLowerCase();
        if (deg.includes('ডি-কার্ড') || deg.includes('কার্ডিওলজি') || deg.includes('cardiology')) return true;
      }

      if (targetId === 'rheumatology') {
        const deg = (d.degree || '').toLowerCase();
        if (deg.includes('বাত') || deg.includes('rheumat')) return true;
      }

      // Check for Hematology
      if (targetId === 'hematology') {
        const deg = (d.degree || '').toLowerCase();
        const spec = (d.specialty || '').toLowerCase();
        if (spec.includes('hematolog') || deg.includes('হেমাটোলজি') || deg.includes('রক্তরোগ') || deg.includes('ব্লাড ক্যান্সার') || deg.includes('থ্যালাসিমিয়া') || deg.includes('রক্তজনিত')) return true;
      }

      // Check for Sonology / Ultrasound
      if (targetId === 'sonologist' || targetId === 'sonology') {
        const deg = (d.degree || '').toLowerCase();
        const spec = (d.specialty || '').toLowerCase();
        if (spec.includes('sonolog') || spec.includes('সোনোলজিস্ট') || deg.includes('সোনোলজিস্ট') || deg.includes('sonologist') || deg.includes('ultrasound') || deg.includes('আল্ট্রাসাউন্ড') || deg.includes('আল্ট্রাসনোগ্রাফি') || deg.includes('dmu') || deg.includes('cmu')) return true;
      }

      // Check for Gastroenterology
      if (targetId === 'gastroenterology') {
        const deg = (d.degree || '').toLowerCase();
        const spec = (d.specialty || '').toLowerCase();
        if (deg.includes('গ্যাস্ট্রো') || deg.includes('gastro') || deg.includes('লিভার') || spec.includes('gastro') || spec.includes('গ্যাস্ট্রো')) return true;
      }

      // Neurology general: match neuromedicine, neurosurgery, and neuro keywords in degree/specialty
      if (targetId === 'neuromedicine') {
        const deg = (d.degree || '').toLowerCase();
        if (selectedSpecialty.toLowerCase().includes('নিউরোলজি') || selectedSpecialty.toLowerCase().includes('neurology')) {
          return docSpecId === 'neuromedicine' || docSpecId === 'neurosurgery' || (d.specialty || '').toLowerCase().includes('neurology') || deg.includes('নিউরো');
        }
        if (deg.includes('নিউরো') && !deg.includes('নিউরোসার্জারি')) return true;
      }

      // Pediatrics: also match pediatric neurology
      if (targetId === 'pediatrics') {
        const spec = (d.specialty || '').toLowerCase();
        const deg = (d.degree || '').toLowerCase();
        if (spec.includes('pediatric') || deg.includes('শিশু') || spec.includes('শিশু')) return true;
      }

      return false;
    };

    const isDoctorInLocation = (d: any, loc: string | null): boolean => {
      if (!loc || loc === 'all' || loc === 'সকল এলাকা') return true;
      const l = loc.toLowerCase().trim();
      const dClinics = d.clinics || [];
      const dDistricts = (d.districts || []).map((x: string) => x.toLowerCase());
      const dAddr = (d.address || '').toLowerCase();
      const dDeg = (d.degree || '').toLowerCase();

      if (l.includes('domar') || l.includes('ডোমার')) {
        return dClinics.some((c: string) => DOMAR_CLINIC_IDS.includes(c)) ||
               dDistricts.includes('domar') || dDistricts.includes('ডোমার') ||
               dAddr.includes('ডোমার');
      }

      if (l.includes('নীলফামারী') || l.includes('nilphamari')) {
        // Nilphamari Sadar: Doctors practicing in Sadar clinics or Sadar chambers, excluding doctors who only practice in Domar or Dimla
        const hasDomarOnly = dClinics.length > 0 && dClinics.every((c: string) => DOMAR_CLINIC_IDS.includes(c));
        const hasDimlaOnly = dClinics.length > 0 && dClinics.every((c: string) => DIMLA_CLINIC_IDS.includes(c));
        if (hasDomarOnly || hasDimlaOnly) return false;
        
        return dClinics.some((c: string) => SADAR_CLINIC_IDS.includes(c)) ||
               dAddr.includes('নীলফামারী সদর') ||
               dDistricts.includes('nilphamari') ||
               dDistricts.includes('নীলফামারী');
      }

      if (l.includes('rangpur') || l.includes('রংপুর')) {
        return dClinics.some((c: string) => RANGPUR_CLINIC_IDS.includes(c)) ||
               dDistricts.includes('rangpur') || dDistricts.includes('রংপুর') ||
               dAddr.includes('রংপুর') ||
               dDeg.includes('রংপুর');
      }

      if (l.includes('syedpur') || l.includes('sayedpur') || l.includes('saidpur') || l.includes('সৈয়দপুর') || l.includes('সৈয়দপুর')) {
        return dDistricts.includes('syedpur') || dDistricts.includes('সৈয়দপুর') || dDistricts.includes('সৈয়দপুর') ||
               dAddr.includes('সৈয়দপুর') || dAddr.includes('সৈয়দপুর') ||
               dDeg.includes('সৈয়দপুর') || dDeg.includes('সৈয়দপুর');
      }

      if (l.includes('dimla') || l.includes('ডিমলা')) {
        return dClinics.some((c: string) => DIMLA_CLINIC_IDS.includes(c)) ||
               dDistricts.includes('dimla') || dDistricts.includes('ডিমলা') ||
               dDeg.includes('ডিমলা') || dAddr.includes('ডিমলা');
      }

      if (l.includes('jaldhaka') || l.includes('জলঢাকা')) {
        return dClinics.some((c: string) => JALDHAKA_CLINIC_IDS.includes(c)) ||
               dDistricts.includes('jaldhaka') || dDistricts.includes('জলঢাকা') ||
               dDeg.includes('জলঢাকা') || dAddr.includes('জলঢাকা');
      }

      if (l.includes('kishoreganj') || l.includes('kishorganj') || l.includes('কিশোরগঞ্জ')) {
        return dDistricts.includes('kishoreganj') || dDistricts.includes('কিশোরগঞ্জ') ||
               dDeg.includes('কিশোরগঞ্জ') || dAddr.includes('কিশোরগঞ্জ');
      }

      if (l.includes('debiganj') || l.includes('দেবিগঞ্জ')) {
        return dDistricts.includes('debiganj') || dDistricts.includes('দেবিগঞ্জ') ||
               dDeg.includes('দেবিগঞ্জ') || dAddr.includes('দেবিগঞ্জ');
      }

      return true;
    };

    // Apply strict location filter
    if (selectedLocation) {
      list = list.filter(d => isDoctorInLocation(d, selectedLocation));
    }

    if (selectedHospitalId) {
      list = list.filter(d => (d.clinics || []).includes(selectedHospitalId));
    }

    if (selectedSpecialty) {
      list = list.filter(d => isDoctorMatchSpecialty(d, selectedSpecialty));
    }
    
    if (selectedDay) {
      list = list.filter(d => {
        if (selectedDay === 'আজ') return d.availableToday;
        return checkDay(d.schedule, selectedDay);
      });
    }

    if (doctorSearchTerm.trim()) {
      const search = doctorSearchTerm.toLowerCase().trim();
      list = list.filter(d => d.name.toLowerCase().includes(search));
    }

    if (searchTerm.trim()) {
      const search = searchTerm.toLowerCase().trim();
      const searchSpecId = normalizeSpecialtyId(search);

      list = list.filter(d => {
        const docName = d.name.toLowerCase();
        const docSpecialty = d.specialty.toLowerCase();
        const docDegree = (d.degree || '').toLowerCase();
        const docClinics = d.clinics || [];
        const hospitalMatch = hospitals.some(h => docClinics.includes(h.id) && h.name.toLowerCase().includes(search));
        
        // Match by normalized specialty
        const specMatch = searchSpecId ? normalizeSpecialtyId(d.specialty) === searchSpecId : false;
        
        return docName.includes(search) || 
               docSpecialty.includes(search) || 
               docDegree.includes(search) || 
               hospitalMatch || 
               specMatch;
      });
    }

    // Deduplicate by Name + Degree to fix data consistency issues
    const uniqueMap = new Map();
    list.forEach(d => {
      const key = `${d.name}-${d.degree}`.toLowerCase().trim();
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, d);
      } else {
        const existing = uniqueMap.get(key);
        // Merge clinics if duplicate entry found
        existing.clinics = Array.from(new Set([...(existing.clinics || []), ...(d.clinics || [])]));
      }
    });

    const resultList = Array.from(uniqueMap.values());

    // Sequential list ordering: hospital/clinic/thana doctors maintain serial order first, and Dr. Habibur Rahman (Dentist) is placed at the very end of the list
    return resultList.sort((a, b) => {
      const isAHabib = a.id === 'dr-habibur-rahman-dental' || (a.name && (a.name.includes('হাবিবুর') || a.name.toLowerCase().includes('habibur')));
      const isBHabib = b.id === 'dr-habibur-rahman-dental' || (b.name && (b.name.includes('হাবিবুর') || b.name.toLowerCase().includes('habibur')));
      if (isAHabib && !isBHabib) return 1;
      if (!isAHabib && isBHabib) return -1;
      return 0;
    });
  }, [searchTerm, doctorSearchTerm, selectedHospitalId, selectedSpecialty, selectedDay, selectedLocation, doctors, hospitals]);

  const filteredHospitals = useMemo(() => {
    let list = hospitals;
    if (selectedLocation) {
      const loc = selectedLocation.toLowerCase().trim();
      const DOMAR_CLINIC_IDS = ['c-siddhika-domar', 'c-seven-star-domar', 'c-padma-domar', 'c-al-madina-domar', 'c-domar-general', 'c-pulse-domar', 'c-domar-update-hospital', 'c-golden-domar', 'c-care-hospital-domar'];
      const DIMLA_CLINIC_IDS = ['c-new-janata-dimla', 'c-dimla-update-clinic', 'c-shurokkha-dimla', 'c-doctors-dimla', 'c-life-dimla', 'c-sonar-bangla-dimla', 'c-sohel-dimla'];
      const SADAR_CLINIC_IDS = ['c-ar', 'c-ebadot', 'c-moun', 'c-pacific', 'c-janata', 'c-ekota', 'c-madina', 'c-greensign', 'c-newlife', 'c-evercare-spec', 'c-roots', 'c-doctors-dental', 'c-basunia-nilphamari'];
      const RANGPUR_CLINIC_IDS = ['c-popular-rangpur', 'c-people-care-rangpur', 'c-update-rangpur'];
      const JALDHAKA_CLINIC_IDS = ['c-national-jaldhaka'];

      list = list.filter(h => {
        const addr = (h.address || '').toLowerCase();
        const name = h.name.toLowerCase();

        if (loc.includes('domar') || loc.includes('ডোমার')) {
          return DOMAR_CLINIC_IDS.includes(h.id) || addr.includes('ডোমার') || name.includes('ডোমার');
        }
        if (loc.includes('নীলফামারী') || loc.includes('nilphamari')) {
          return SADAR_CLINIC_IDS.includes(h.id) || (
            !DOMAR_CLINIC_IDS.includes(h.id) && 
            !DIMLA_CLINIC_IDS.includes(h.id) && 
            !RANGPUR_CLINIC_IDS.includes(h.id) && 
            !JALDHAKA_CLINIC_IDS.includes(h.id) &&
            h.id !== 'c-prava-dhaka' &&
            !addr.includes('ডোমার') && 
            !addr.includes('ডিমলা') && 
            !addr.includes('রংপুর') && 
            !addr.includes('জলঢাকা') &&
            !addr.includes('ঢাকা')
          );
        }
        if (loc.includes('rangpur') || loc.includes('রংপুর')) {
          return RANGPUR_CLINIC_IDS.includes(h.id) || addr.includes('রংপুর') || name.includes('রংপুর');
        }
        if (loc.includes('syedpur') || loc.includes('sayedpur') || loc.includes('saidpur') || loc.includes('সৈয়দপুর') || loc.includes('সৈয়দপুর')) {
          return (addr.includes('সৈয়দপুর') || addr.includes('সৈয়দপুর')) && !addr.includes('সৈয়দপুর সড়ক, নীলফামারী') && !addr.includes('সৈয়দপুর সড়ক, নীলফামারী');
        }
        if (loc.includes('dimla') || loc.includes('ডিমলা')) return DIMLA_CLINIC_IDS.includes(h.id) || addr.includes('ডিমলা') || name.includes('ডিমলা');
        if (loc.includes('jaldhaka') || loc.includes('জলঢাকা')) return JALDHAKA_CLINIC_IDS.includes(h.id) || addr.includes('জলঢাকা') || name.includes('জলঢাকা');
        if (loc.includes('kishoreganj') || loc.includes('kishorganj') || loc.includes('কিশোরগঞ্জ')) return addr.includes('কিশোরগঞ্জ');
        if (loc.includes('debiganj') || loc.includes('দেবিগঞ্জ')) return addr.includes('দেবিগঞ্জ');
        return true;
      });
    }
    if (searchTerm.trim()) {
      const search = searchTerm.toLowerCase().trim();
      list = list.filter(h => h.name.toLowerCase().includes(search) || (h.address || '').toLowerCase().includes(search));
    }
    return list;
  }, [hospitals, selectedLocation, searchTerm]);

  const filteredLabTests = useMemo(() => {
    // If master service is off, show NO tests in public view
    if (!isLabTestsServiceEnabled) {
      return [];
    }
    return labTests.filter(t => {
      const search = searchTerm.toLowerCase().trim();
      const matchesSearch = !search ||
        t.name.toLowerCase().includes(search) ||
        (t.description || '').toLowerCase().includes(search) ||
        (t.hospital_name || '').toLowerCase().includes(search) ||
        (t.category || '').toLowerCase().includes(search);
      const matchesCategory = selectedTestCategory === 'all' || t.category === selectedTestCategory;
      // Inactive tests (isActive === false) must NEVER be shown in the public list
      const isActive = t.isActive !== false;
      return matchesSearch && matchesCategory && isActive;
    });
  }, [searchTerm, labTests, selectedTestCategory, isLabTestsServiceEnabled]);

  const handleToggleGlobalLabTestsService = async (enabled: boolean) => {
    if (!user || (profile?.role !== UserRole.ADMIN && profile?.role !== UserRole.MODERATOR)) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    try {
      setIsProcessing(true);
      setIsLabTestsServiceEnabled(enabled);
      // Optimistically update all tests active status
      setLabTests(prev => prev.map(t => ({ ...t, isActive: enabled })));
      await setDoc(doc(db, 'settings', 'lab_tests_status'), { enabled, key: 'lab_tests_status' }, { merge: true });

      const batch = writeBatch(db);
      labTests.forEach(t => {
        batch.set(doc(db, 'lab_tests', t.id), { ...t, isActive: enabled }, { merge: true });
      });
      await batch.commit();
      alert(enabled ? "সকল টেস্ট সফলভাবে চালু ও পাবলিক করা হয়েছে!" : "সকল টেস্ট সফলভাবে বন্ধ (OFF) করা হয়েছে!");
    } catch (error: any) {
      console.error("Error toggling global lab tests service status:", error);
      alert("সেবা স্ট্যাটাস সেভ করতে সমস্যা হয়েছে: " + (error?.message || error));
      await fetchData();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleToggleTestActive = async (testItem: LabTest) => {
    if (!user || (profile?.role !== UserRole.ADMIN && profile?.role !== UserRole.MODERATOR)) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    const newActiveState = testItem.isActive === false ? true : false;
    // Optimistic instant UI update
    setLabTests(prev => {
      const next = prev.map(t => t.id === testItem.id ? { ...t, isActive: newActiveState } : t);
      // If we turn on any test while master service was off, turn master service on as well
      if (newActiveState && !isLabTestsServiceEnabled) {
        setIsLabTestsServiceEnabled(true);
        setDoc(doc(db, 'settings', 'lab_tests_status'), { enabled: true, key: 'lab_tests_status' }, { merge: true }).catch(console.error);
      }
      return next;
    });
    try {
      const updatedItem = { ...testItem, isActive: newActiveState };
      await setDoc(doc(db, 'lab_tests', testItem.id), updatedItem, { merge: true });
    } catch (error: any) {
      console.error("Error toggling test active state:", error);
      // Revert if error
      setLabTests(prev => prev.map(t => t.id === testItem.id ? { ...t, isActive: testItem.isActive } : t));
      alert("টেস্ট স্ট্যাটাস সেভ করতে সমস্যা হয়েছে: " + (error?.message || error));
    }
  };

  const handleToggleAllTests = async (active: boolean) => {
    if (!user || (profile?.role !== UserRole.ADMIN && profile?.role !== UserRole.MODERATOR)) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    const actionText = active ? "সকল টেস্ট চালু (পাবলিক)" : "সকল টেস্ট সাময়িক বন্ধ (OFF)";
    if (!window.confirm(`আপনি কি নিশ্চিত যে ${actionText} করতে চান?`)) return;
    try {
      setIsProcessing(true);
      // Optimistic instant update
      setLabTests(prev => prev.map(t => ({ ...t, isActive: active })));
      setIsLabTestsServiceEnabled(active);
      await setDoc(doc(db, 'settings', 'lab_tests_status'), { enabled: active, key: 'lab_tests_status' }, { merge: true });

      const batch = writeBatch(db);
      labTests.forEach(t => {
        batch.set(doc(db, 'lab_tests', t.id), { ...t, isActive: active }, { merge: true });
      });
      await batch.commit();
      alert(active ? "সকল টেস্ট সফলভাবে চালু ও পাবলিক করা হয়েছে!" : "সকল টেস্ট সফলভাবে বন্ধ (OFF) করা হয়েছে!");
    } catch (error: any) {
      console.error("Error toggling all tests:", error);
      alert("সব টেস্ট আপডেট করতে সমস্যা হয়েছে: " + (error?.message || error));
      await fetchData();
    } finally {
      setIsProcessing(false);
    }
  };

  const masterLogFiltered = useMemo(() => {
    return allPrescriptions.filter(p => 
      p.patient_name.toLowerCase().includes(adminSearchTerm.toLowerCase()) ||
      p.doctor_name.toLowerCase().includes(adminSearchTerm.toLowerCase())
    );
  }, [allPrescriptions, adminSearchTerm]);

  // --- Data Management Functions ---
  const handleSaveData = async (type: 'doctor' | 'hospital' | 'lab_test', item: any) => {
    if (!user || (profile?.role !== UserRole.ADMIN && profile?.role !== UserRole.MODERATOR)) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    setIsProcessing(true);
    try {
      // 1. Optimistically update local state so changes take effect immediately
      if (type === 'doctor') {
        setDoctors(prev => {
          const idx = prev.findIndex(d => d.id === item.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], ...item };
            return copy;
          }
          return [item, ...prev];
        });
        try {
          const localCustomDocs = JSON.parse(localStorage.getItem('jb_custom_doctors_override') || '{}');
          localCustomDocs[item.id] = item;
          localStorage.setItem('jb_custom_doctors_override', JSON.stringify(localCustomDocs));
          if (item.image) {
            const savedPhotos = JSON.parse(localStorage.getItem('jb_doctor_photo_overrides') || '{}');
            savedPhotos[item.id] = item.image;
            localStorage.setItem('jb_doctor_photo_overrides', JSON.stringify(savedPhotos));
          }
        } catch (storageErr) {
          console.warn("Local storage write notice:", storageErr);
        }
      } else if (type === 'hospital') {
        setHospitals(prev => {
          const idx = prev.findIndex(h => h.id === item.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], ...item };
            return copy;
          }
          return [item, ...prev];
        });
      } else if (type === 'lab_test') {
        setLabTests(prev => {
          const idx = prev.findIndex(t => t.id === item.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], ...item };
            return copy;
          }
          return [item, ...prev];
        });
      }

      // 2. Ensure Firebase Auth session if not active
      await ensureFirebaseAuthSession();

      // If doctor image is Base64 data URL, upload to Firebase Storage so Base64 is never saved to Firestore
      if (type === "doctor" && item.image && item.image.startsWith("data:")) {
        try {
          const sRef = storageRef(storage, `doctors/${item.id}/profile.jpg`);
          const blob = dataURLToBlob(item.image);
          await uploadBytes(sRef, blob, { contentType: "image/jpeg", cacheControl: "public, max-age=31536000" });
          const downloadUrl = await getDownloadURL(sRef);
          item.image = downloadUrl;
        } catch (uploadErr) {
          console.warn("Storage upload fallback error in handleSaveData:", uploadErr);
        }
      }

      const cleanItem = Object.fromEntries(
        Object.entries(item).filter(([_, v]) => v !== undefined)
      );

      const collectionName = type === 'doctor' ? 'doctors' : type === 'hospital' ? 'hospitals' : 'lab_tests';
      try {
        await setDoc(doc(db, collectionName, item.id), cleanItem, { merge: true });
      } catch (dbErr: any) {
        console.warn("Firestore save notice (saved in app session & storage):", dbErr);
      }
      
      alert('সফলভাবে সেভ হয়েছে!');
      setShowAddModal(false);
      setEditingItem(null);
      await fetchData();
    } catch (err: any) {
      console.error("Save Error:", err);
      alert('সেভ করা সম্ভব হয়নি: ' + (err?.message || err));
    } finally {
      setIsProcessing(false);
    }
  };

  const seedDatabase = useCallback(async () => {
    if (!user || !isAdmin || !confirm('এটি আপনার ফায়ারবেস অ্যাকাউন্টে প্রাথমিক ডেটা যোগ করবে। আপনি কি নিশ্চিত?')) return;
    setIsProcessing(true);
    try {
      const batch = writeBatch(db);
      
      DOCTORS.forEach(d => batch.set(doc(db, 'doctors', d.id), d));
      CLINICS.forEach(c => batch.set(doc(db, 'hospitals', c.id), c));
      LAB_TESTS.forEach(t => batch.set(doc(db, 'lab_tests', t.id), t));
      
      await batch.commit();
      alert('ডেটাবেস সফলভাবে সিড হয়েছে!');
      await fetchData();
    } catch (err: any) {
      alert('সিড করা যায়নি। এরর: ' + err.message);
    } finally {
      setIsProcessing(false);
    }
  }, [user, profile, fetchData]);

  useEffect(() => {
    if (user && isAdmin) {
      (window as any).seedDatabase = seedDatabase;
    }
  }, [seedDatabase, user, isAdmin]);

  const handleDeleteData = async (type: 'doctor' | 'hospital' | 'lab_test', id: string) => {
    if (!user || (profile?.role !== UserRole.ADMIN && profile?.role !== UserRole.MODERATOR)) {
      alert("অ্যাডমিন পারমিশন নেই।");
      return;
    }
    
    // Using a simpler confirm or just proceeding if confirm is unreliable in iframes
    if (!window.confirm('আপনি কি নিশ্চিত যে এটি ডিলিট করতে চান?')) return;

    setIsProcessing(true);
    try {
      if (type === 'doctor') {
        setDoctors(prev => prev.filter(d => d.id !== id));
        try {
          const localCustomDocs = JSON.parse(localStorage.getItem('jb_custom_doctors_override') || '{}');
          delete localCustomDocs[id];
          localStorage.setItem('jb_custom_doctors_override', JSON.stringify(localCustomDocs));
          const savedPhotos = JSON.parse(localStorage.getItem('jb_doctor_photo_overrides') || '{}');
          delete savedPhotos[id];
          localStorage.setItem('jb_doctor_photo_overrides', JSON.stringify(savedPhotos));
        } catch (e) {
          console.warn("Storage deletion notice:", e);
        }
      } else if (type === 'hospital') {
        setHospitals(prev => prev.filter(h => h.id !== id));
      } else if (type === 'lab_test') {
        setLabTests(prev => prev.filter(t => t.id !== id));
      }

      await ensureFirebaseAuthSession();

      const collectionName = type === 'doctor' ? 'doctors' : type === 'hospital' ? 'hospitals' : 'lab_tests';
      try {
        await deleteDoc(doc(db, collectionName, id));
      } catch (dbErr) {
        console.warn("Firestore delete notice (deleted locally in app):", dbErr);
      }
      alert('সফলভাবে ডিলিট হয়েছে!');
      await fetchData();
    } catch (err: any) {
      console.error("Delete Error:", err);
      alert('ডিলিট করা যায়নি: ' + (err?.message || err));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressed = await compressDoctorImage(file, 500, 600, 0.82);
        setTempImage(compressed);
      } catch {
        const reader = new FileReader();
        reader.onloadend = () => {
          setTempImage(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleUpdateDoctorPhoto = async (doctorId: string, newImageUrl: string) => {
    if (!user || (profile?.role !== UserRole.ADMIN && profile?.role !== UserRole.MODERATOR)) {
      alert("ছবি পরিবর্তন করার জন্য অ্যাডমিন এক্সেস প্রয়োজন।");
      return;
    }
    const cleanImageUrl = (newImageUrl || '').trim();
    if (!cleanImageUrl) {
      alert("অনুগ্রহ করে একটি ছবি নির্বাচন বা প্রদান করুন।");
      return;
    }
    try {
      setIsProcessing(true);

      // Ensure Firebase Auth session with full permissions
      await ensureFirebaseAuthSession();

      // If image is a Base64 data URL, upload to Firebase Storage at doctors/{doctorId}/profile.jpg
      let finalImageUrl = cleanImageUrl;
      if (cleanImageUrl.startsWith("data:")) {
        try {
          const sRef = storageRef(storage, `doctors/${doctorId}/profile.jpg`);
          const blob = dataURLToBlob(cleanImageUrl);
          await uploadBytes(sRef, blob, { contentType: "image/jpeg", cacheControl: "public, max-age=31536000" });
          finalImageUrl = await getDownloadURL(sRef);
        } catch (uploadErr) {
          console.warn("Firebase Storage upload in handleUpdateDoctorPhoto notice:", uploadErr);
        }
      }

      // 1. Immediately store photo override in localStorage so it is never lost across reloads/sessions
      try {
        const savedPhotos = JSON.parse(localStorage.getItem('jb_doctor_photo_overrides') || '{}');
        savedPhotos[doctorId] = finalImageUrl;
        localStorage.setItem('jb_doctor_photo_overrides', JSON.stringify(savedPhotos));

        const localCustomDocs = JSON.parse(localStorage.getItem('jb_custom_doctors_override') || '{}');
        if (localCustomDocs[doctorId]) {
          localCustomDocs[doctorId].image = finalImageUrl;
          localStorage.setItem('jb_custom_doctors_override', JSON.stringify(localCustomDocs));
        }
      } catch (storageErr) {
        console.warn("Local storage photo write notice:", storageErr);
      }

      // 2. Optimistically update local doctor list state
      setDoctors(prev => prev.map(d => d.id === doctorId ? { ...d, image: finalImageUrl } : d));

      // 3. Find full doctor object to ensure all fields are persisted in Firestore
      const existingDoc = doctors.find(d => d.id === doctorId) || DOCTORS.find(d => d.id === doctorId);
      const updatePayload = existingDoc ? { ...existingDoc, image: finalImageUrl } : { id: doctorId, image: finalImageUrl };
      const cleanPayload = Object.fromEntries(
        Object.entries(updatePayload).filter(([_, v]) => v !== undefined)
      );

      // 4. Ensure authenticated Firebase Auth session with full permissions
      await ensureFirebaseAuthSession();

      // 5. Write to Firestore 'doctors' collection
      await setDoc(doc(db, 'doctors', doctorId), cleanPayload, { merge: true });

      alert("ডাক্তারের প্রোফাইল ছবি সফলভাবে আপডেট ও সেভ হয়েছে!");
      await fetchData();
    } catch (err: any) {
      console.error("Error updating doctor photo:", err);
      alert("ছবি আপডেট করতে সমস্যা হয়েছে: " + (err?.message || err));
      throw err;
    } finally {
      setIsProcessing(false);
    }
  };

  // --- Update ticker message in database ---
  const updateTicker = async () => {
    if (!user || !isAdmin) return;
    setIsProcessing(true);
    try {
      await setDoc(doc(db, 'settings', 'ticker_message'), { key: 'ticker_message', value: tickerMessage });
      alert('Ticker সফলভাবে আপডেট হয়েছে!');
    } catch (err: any) {
      console.error(err);
      alert('Ticker আপডেট করা যায়নি।');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleBookingSuccess = () => {
    if (profile?.role === UserRole.ADMIN) {
      fetchAdminData();
    } else {
      fetchUserData();
    }
  };

  if (isLoading) return <div className="h-screen flex items-center justify-center font-black text-blue-600 animate-pulse uppercase tracking-[0.3em]">Nilpha...</div>;

  const HOTLINE_CONTACT = "01352669100";
  const YOUTUBE_CHANNEL_URL = "https://youtube.com/@nilphamaridoctor?si=KD9GJSvBute_y2Su";

  const activeSampleCollectionFee = 
    deliveryDistance === 'within_2km' ? 30 :
    deliveryDistance === 'around_5km' ? 50 :
    deliveryDistance === 'around_10km' ? 80 : 0;
  const activeReportDeliveryFee = showPayment.isTest && includeReportDelivery ? 50 : 0;
  const activeTransportFee = activeSampleCollectionFee + activeReportDeliveryFee;

  const couponDiscountPercent = appliedCoupon ? appliedCoupon.discount_percent : 0;
  const couponDiscountAmount = appliedCoupon ? Math.round((showPayment.amount * couponDiscountPercent) / 100) : 0;
  const discountedServiceAmount = Math.max(0, showPayment.amount - couponDiscountAmount);
  const totalPayableAmount = discountedServiceAmount + activeTransportFee;
  const currentPayMethod = (paymentMethod || 'bkash') as 'bkash' | 'nagad';
  const currentPayNumber = PAYMENT_NUMBERS[currentPayMethod] || '01518395772';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans select-none overflow-x-hidden">
      <SecurityGuard />
      <SEO 
        title="Nilpha | নীলফামারীর সেরা ডাক্তারদের তালিকা ও সিরিয়াল বুকিং - Nilphamari Medical Directory"
        description="নীলফামারী জেলার সকল বিশেষজ্ঞ ডাক্তারদের তালিকা, চেম্বারের ঠিকানা, ভিজিটিং সময়সূচী ও সরাসরি সিরিয়াল বুকিং সেবা। ডক্টর কুটুম নীলফামারী সহ সকল ক্লিনিক ও হাসপাতালের ডাক্তারদের তথ্য Nilpha.com-এ।"
        keywords={[
          'Nilpha',
          'Nilpha.com',
          'Nilphamari Doctor',
          'নীলফামারী ডাক্তার',
          'নীলফামারীর ডাক্তারদের তালিকা',
          'নীলফামারীর সেরা ডাক্তার',
          'ডক্টর কুটুম নীলফামারী',
          'Doctor Kutum Nilphamari',
          'ডাক্তার সিরিয়াল নীলফামারী',
          'Doctor Appointment Nilphamari',
          'Nilphamari Medical Directory',
          'Nilphamari Hospital Doctor List',
          'জনতা ক্লিনিক নীলফামারী',
          'এ আর জেনারেল হাসপাতাল নীলফামারী',
          'নীলফামারী ডায়াবেটিস হাসপাতাল',
          'গাইনী ডাক্তার নীলফামারী',
          'শিশু বিশেষজ্ঞ নীলফামারী',
          'মেডিসিন বিশেষজ্ঞ নীলফামারী',
          'সার্জারি বিশেষজ্ঞ নীলফামারী',
          'হৃদরোগ বিশেষজ্ঞ নীলফামারী',
          'চক্ষু বিশেষজ্ঞ নীলফামারী',
          'অর্থোপেডিক বিশেষজ্ঞ নীলফামারী',
          'নাক কান গলা বিশেষজ্ঞ নীলফামারী',
          'চর্ম ও যৌন বিশেষজ্ঞ নীলফামারী'
        ]}
        canonical="/"
        ogUrl="/"
        schemas={[
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            "name": "Nilpha Healthcare Network",
            "alternateName": ["Nilpha", "ডক্টর কুটুম নীলফামারী", "Nilphamari Doctor Portal"],
            "url": "https://nilpha.com",
            "potentialAction": {
              "@type": "SearchAction",
              "target": "https://nilpha.com/?search={search_term_string}",
              "query-input": "required name=search_term_string"
            }
          },
          {
            "@context": "https://schema.org",
            "@type": "MedicalOrganization",
            "name": "Nilpha Healthcare Network",
            "alternateName": "Nilpha.com",
            "url": "https://nilpha.com",
            "logo": "https://nilpha.com/logo.png",
            "telephone": `+88${HOTLINE_CONTACT}`,
            "address": {
              "@type": "PostalAddress",
              "streetAddress": "Nilphamari Sadar",
              "addressLocality": "Nilphamari",
              "addressRegion": "Rangpur",
              "postalCode": "5300",
              "addressCountry": "BD"
            }
          },
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            "name": "Nilphamari Specialist Doctors Directory",
            "description": "Directory of certified doctors and specialists in Nilphamari district",
            "itemListElement": DOCTORS.slice(0, 30).map((d, idx) => ({
              "@type": "ListItem",
              "position": idx + 1,
              "name": d.name,
              "url": `https://nilpha.com/doctors/${slugify(d.name)}`
            }))
          }
        ]}
      />

      <BookingModal 
        isOpen={!!bookingDoctor} 
        onClose={() => setBookingDoctor(null)} 
        doctorName={bookingDoctor?.name || ''} 
        doctorSpecialty={bookingDoctor?.specialty || ''} 
        hotline={HOTLINE_CONTACT} 
        onSuccess={handleBookingSuccess}
        doctor={bookingDoctor}
        isLiveDoctor={Boolean(bookingDoctor?.isVideoConsultant)}
      />

      <Routes>
        {/* Dynamic Landing Pages */}
        <Route path="/doctors/:slug" element={<DoctorProfilePage doctorsList={doctors} clinicsList={hospitals} />} />
        <Route path="/hospitals/:slug" element={<ClinicLandingPage doctorsList={doctors} clinicsList={hospitals} />} />
        <Route path="/specialists/:slug" element={<SpecialistLandingPage doctorsList={doctors} />} />
        <Route path="/districts/:slug" element={<DistrictLandingPage doctorsList={doctors} />} />
        <Route path="/doctor-portal" element={<DoctorPortal currentProfile={profile || { id: 'guest', full_name: 'Doctor', role: UserRole.DOCTOR, phone: '' }} doctorsList={doctors} labTestsList={labTests} onLogout={logout} />} />
        <Route path="/doctor" element={<DoctorPortal currentProfile={profile || { id: 'guest', full_name: 'Doctor', role: UserRole.DOCTOR, phone: '' }} doctorsList={doctors} labTestsList={labTests} onLogout={logout} />} />
        <Route path="/employee-portal" element={<EmployeePortal currentProfile={profile || { id: 'guest', full_name: 'Staff', role: UserRole.EMPLOYEE, phone: '', status: 'active' }} profiles={allProfiles} labTests={labTests} orders={allOrders} doctors={doctors} hospitals={hospitals} appointments={allAppointments} coupons={couponsList} subscriptions={allSubscriptions} withdrawals={allWithdrawals} onBalanceUpdated={(newBal) => setProfile(prev => (prev ? { ...prev, taka_balance: newBal } : prev))} onLogout={logout} onRefreshData={fetchAdminData} onRefreshCoupons={fetchCouponsList} onNavigateHome={() => navigate('/')} />} />
        <Route path="/employee" element={<EmployeePortal currentProfile={profile || { id: 'guest', full_name: 'Staff', role: UserRole.EMPLOYEE, phone: '', status: 'active' }} profiles={allProfiles} labTests={labTests} orders={allOrders} doctors={doctors} hospitals={hospitals} appointments={allAppointments} coupons={couponsList} subscriptions={allSubscriptions} withdrawals={allWithdrawals} onBalanceUpdated={(newBal) => setProfile(prev => (prev ? { ...prev, taka_balance: newBal } : prev))} onLogout={logout} onRefreshData={fetchAdminData} onRefreshCoupons={fetchCouponsList} onNavigateHome={() => navigate('/')} />} />
        <Route path="/staff" element={<EmployeePortal currentProfile={profile || { id: 'guest', full_name: 'Staff', role: UserRole.EMPLOYEE, phone: '', status: 'active' }} profiles={allProfiles} labTests={labTests} orders={allOrders} doctors={doctors} hospitals={hospitals} appointments={allAppointments} coupons={couponsList} subscriptions={allSubscriptions} withdrawals={allWithdrawals} onBalanceUpdated={(newBal) => setProfile(prev => (prev ? { ...prev, taka_balance: newBal } : prev))} onLogout={logout} onRefreshData={fetchAdminData} onRefreshCoupons={fetchCouponsList} onNavigateHome={() => navigate('/')} />} />

        {/* Main App Experience */}
        <Route path="*" element={
          (isAdmin && adminViewMode === 'admin' && profile?.role !== UserRole.EMPLOYEE && profile?.id !== 'rt63aB6TmyQcH8Lo62CEeQcyHyH3') ? (
            <>
               <AdminDashboard 
                profile={profile!} 
                onLogout={logout} 
                ticker={tickerMessage} 
                setTicker={setTickerMessage} 
                onUpdateTicker={updateTicker}
                doctors={doctors}
                hospitals={hospitals}
                labTests={labTests}
                orders={allOrders}
                profiles={allProfiles}
                appointments={allAppointments}
                onAdd={(type) => {
                  setAdminDataTab(type === 'doctor' ? 'doctors' : type === 'hospital' ? 'hospitals' : 'tests');
                  setEditingItem({});
                  setTempImage(null);
                  setShowAddModal(true);
                }}
                onEdit={(type, item) => {
                  setAdminDataTab(type === 'doctor' ? 'doctors' : type === 'hospital' ? 'hospitals' : 'tests');
                  setEditingItem(item);
                  setTempImage(item.image || null);
                  setShowAddModal(true);
                }}
                onDelete={handleDeleteData}
                onRefreshAdminData={fetchAdminData}
                onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                quizzes={allQuizzes}
                submissions={allSubmissions}
                withdrawals={allWithdrawals}
                subscriptions={allSubscriptions}
                onAddQuiz={handleAddQuiz}
                onUpdateSubmissionStatus={handleUpdateSubmissionStatus}
                onUpdateWithdrawalStatus={handleUpdateWithdrawalStatus}
                isLabTestsServiceEnabled={isLabTestsServiceEnabled}
                onToggleGlobalLabTestsService={handleToggleGlobalLabTestsService}
                onToggleTestActive={handleToggleTestActive}
                onToggleAllTests={handleToggleAllTests}
                onCouponsUpdated={fetchCouponsList}
                onChangeDoctorPhoto={(doc) => setPhotoModalDoctor(doc)}
                onViewWebsite={() => handleSwitchAdminViewMode('website')}
              />

              <AdminDataModal
                isOpen={showAddModal}
                onClose={() => {
                  setShowAddModal(false);
                  setEditingItem(null);
                }}
                type={adminDataTab === 'doctors' ? 'doctor' : adminDataTab === 'hospitals' ? 'hospital' : 'lab_test'}
                initialItem={editingItem}
                hospitals={hospitals}
                onSave={handleSaveData}
                isProcessing={isProcessing}
                tempImage={tempImage}
                setTempImage={setTempImage}
                handleImageUpload={handleImageUpload}
              />

              <DoctorPhotoModal
                isOpen={!!photoModalDoctor}
                onClose={() => setPhotoModalDoctor(null)}
                doctor={photoModalDoctor}
                onSavePhoto={handleUpdateDoctorPhoto}
                isProcessing={isProcessing}
              />
            </>
          ) : (
            <>
              {isAdmin && (
                <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-4 py-2 border-b border-indigo-500/30 flex items-center justify-between text-xs font-bold sticky top-0 z-50 shadow-md">
                  <div className="flex items-center gap-2">
                    <span className="bg-amber-400 text-slate-950 text-[10px] uppercase font-black px-2 py-0.5 rounded-md flex items-center gap-1 shadow-xs">
                      👑 এডমিন ভিউ
                    </span>
                    <span className="text-slate-200 text-xs hidden sm:inline">আপনি বর্তমানে মূল ওয়েবসাইটের হোম পেজে আছেন</span>
                  </div>
                  <button
                    onClick={() => handleSwitchAdminViewMode('admin')}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer active:scale-95"
                  >
                    🛠️ এডমিন ড্যাশবোর্ডে যান
                  </button>
                </div>
              )}
              <AnimatePresence>
                {showLanding && (
                  <LandingPage onStart={() => {
                    setShowLanding(false);
                    sessionStorage.setItem('jb_landing_seen', 'true');
                  }} />
                )}
              </AnimatePresence>

              {/* Ticker */}
              <div className="bg-red-600 text-white py-3 overflow-hidden whitespace-nowrap z-50 shadow-md border-b-2 border-red-700">
                <div className="animate-marquee inline-block pl-[100%] font-black text-sm uppercase tracking-wider">
                  {tickerMessage} • ইমারজেন্সি হেল্পলাইন: {HOTLINE_CONTACT} • 
                </div>
              </div>

              {/* Employee Notification Banner */}
              {profile?.role === UserRole.EMPLOYEE && (
                <div className="bg-gradient-to-r from-violet-950 via-indigo-900 to-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-md border-b border-violet-700/50">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span className="p-1 rounded-lg bg-violet-600/60 text-violet-200">
                      <ShieldCheck size={14} />
                    </span>
                    <span>
                      আপনি স্টাফ হিসেবে লগইন আছেন: <strong className="text-white">{profile.full_name}</strong> ({profile.designation || 'স্টাফ'}) | কোড: <strong className="font-mono text-violet-300">{profile.referral_code}</strong>
                    </span>
                  </div>
                  <button
                    onClick={() => setActiveTab(activeTab === 'staff_portal' ? 'home' : 'staff_portal')}
                    className="bg-violet-600 hover:bg-violet-700 text-white text-xs font-black px-3.5 py-1.5 rounded-xl shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    {activeTab === 'staff_portal' ? '🌐 মূল ওয়েবসাইট' : '💼 স্টাফ ওয়ার্কস্পেস ও পোর্টাল'}
                    <ArrowRight size={12} />
                  </button>
                </div>
              )}

              <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md px-3 sm:px-6 py-3.5 sm:py-4 border-b flex justify-between items-center gap-2 shadow-sm">
                <h1 className="text-lg sm:text-xl font-black text-slate-800 tracking-tight cursor-pointer shrink-0" onClick={() => { setActiveTab('home'); setHomeSubCategory('doctors'); setSelectedHospitalId(null); setSelectedSpecialty(null); navigate('/'); }}>
                  <span className="text-blue-600">Nil</span>pha
                </h1>
                <div className="flex gap-1.5 sm:gap-2 items-center">
                   <a 
                     href="https://youtu.be/zX0CJzl15gw?si=DZTS7IEXmx-z3FbC" 
                     target="_blank" 
                     rel="noopener noreferrer" 
                     className="w-8 h-8 sm:w-9 sm:h-9 bg-red-50 hover:bg-red-100 rounded-full flex items-center justify-center text-red-600 border-2 border-red-100 active:scale-90 transition-all cursor-pointer shrink-0" 
                     title="ইউটিউব ভিডিও গাইড ও নিয়মাবলী"
                   >
                     <Youtube size={16} />
                   </a>
                   <button
                     onClick={() => setShowChatbotModal(true)}
                     className="h-8 sm:h-9 px-2 sm:px-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white rounded-full flex items-center justify-center gap-1 text-[10px] sm:text-[11px] font-black shadow-sm shadow-blue-500/25 border border-indigo-400/30 active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
                     title="চ্যাট বোট - ওয়েবসাইটের যেকোনো তথ্য সহজেই খুঁজুন"
                   >
                     <Bot size={14} className="shrink-0" />
                     <span>চ্যাট বোট</span>
                   </button>
                   <button onClick={handleShare} className="w-8 h-8 sm:w-9 sm:h-9 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 border-2 border-slate-50 active:scale-90 transition-all shrink-0" title="Share App">
                     <Share2 size={15} />
                   </button>
                   {isAdmin && (
                     <button 
                       onClick={() => handleSwitchAdminViewMode('admin')} 
                       className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-black px-2.5 py-1.5 rounded-xl transition-all shadow-sm shadow-amber-500/20 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1"
                       title="এডমিন প্যানেলে প্রবেশ করুন"
                     >
                       🛠️ এডমিন
                     </button>
                   )}
                   {user ? (
                     <button onClick={() => { setActiveTab('profile'); navigate('/'); }} className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 text-[11px] font-black border-2 border-blue-50">
                       {profile?.full_name?.[0].toUpperCase() || '👤'}
                     </button>
                   ) : (
                     <div className="flex items-center gap-1.5">
                       <button 
                         onClick={() => { setAuthMode('register'); setShowAuthModal(true); }} 
                         className="text-[10px] sm:text-[11px] font-black uppercase bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl transition-all shadow-sm shadow-emerald-500/20 active:scale-95 cursor-pointer whitespace-nowrap"
                       >
                         রেজিস্ট্রেশন
                       </button>
                       <button 
                         onClick={() => { setAuthMode('login'); setShowAuthModal(true); }} 
                         className="text-[10px] sm:text-[11px] font-black uppercase bg-blue-600 hover:bg-blue-700 text-white px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl transition-all shadow-sm shadow-blue-500/20 active:scale-95 cursor-pointer whitespace-nowrap"
                       >
                         লগিন
                       </button>
                     </div>
                   )}
                </div>
              </header>

              <main className="flex-1 p-6 mobile-p-safe space-y-8 overflow-y-auto no-scrollbar pb-32">
                {activeTab === 'staff_portal' && profile && (
                  <EmployeePortal 
                    currentProfile={profile} 
                    profiles={allProfiles} 
                    labTests={labTests} 
                    orders={allOrders} 
                    doctors={doctors} 
                    hospitals={hospitals} 
                    appointments={allAppointments} 
                    coupons={couponsList}
                    subscriptions={allSubscriptions}
                    withdrawals={allWithdrawals}
                    onBalanceUpdated={(newBal) => setProfile(prev => (prev ? { ...prev, taka_balance: newBal } : prev))}
                    onLogout={logout} 
                    onRefreshData={fetchAdminData} 
                    onRefreshCoupons={fetchCouponsList}
                    onNavigateHome={() => setActiveTab('home')} 
                  />
                )}

                {activeTab === 'home' && (
                  <div className="space-y-6 animate-in fade-in">
                    {/* Top Hero Section: Sponsor Banner at the very top + 4 Compact Action Buttons */}
                    {homeSubCategory === 'doctors' && (
                      <div className="space-y-2.5 animate-in fade-in">
                        {/* 1. Full-width Sponsor Banner Slider at the very top */}
                        <div className="w-full rounded-2xl overflow-hidden shadow-xs">
                          <SponsorBannerSlider 
                            isAdmin={isAdmin}
                            hospitals={hospitals}
                            whatsappNumber={WHATSAPP_NUMBER}
                            onNavigateCategory={(cat) => {
                              setHomeSubCategory(cat);
                              setSelectedHospitalId(null);
                              setSearchTerm('');
                              setSelectedSpecialty(null);
                              setSelectedDay(null);
                            }}
                            onSelectHospital={(hId) => {
                              setSelectedHospitalId(hId);
                              setHomeSubCategory('doctors');
                            }}
                          />
                        </div>

                        {/* 2. Compact 4 Action Buttons (Small, Not Elongated, Sleek 2x2 on Mobile, 4x1 on Desktop) */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                          {/* WhatsApp Button */}
                          <button 
                            onClick={() => handleOpenServiceWhatsAppOrder('medicine')}
                            title="হোয়াটসঅ্যাপে ঔষধ, ল্যাব টেস্ট, এক্সেসরিজ ও জরুরি সেবা অর্ডার করুন"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-2 rounded-xl font-bold text-[11px] shadow-xs active:scale-95 transition-all flex items-center justify-between gap-1.5 border border-emerald-500/30 cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="text-sm leading-none shrink-0">💬</span>
                              <span className="truncate">হোয়াটসঅ্যাপ সেবা অর্ডার</span>
                            </span>
                            <span className="text-[9px] bg-emerald-700 px-1.5 py-0.5 rounded font-black shrink-0">ফর্ম</span>
                          </button>

                          {/* Direct Call Hotline Button */}
                          <a 
                            href={`tel:${HOTLINE_CONTACT}`}
                            title="সরাসরি কল করুন (01352669100)"
                            className="bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-2 rounded-xl font-bold text-[11px] shadow-xs active:scale-95 transition-all flex items-center justify-between gap-1.5 border border-sky-500/30 cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="text-sm leading-none shrink-0">📞</span>
                              <span className="truncate">সরাসরি কল করুন</span>
                            </span>
                            <span className="text-[9px] bg-sky-700 px-1.5 py-0.5 rounded font-black shrink-0">কল</span>
                          </a>

                          {/* YouTube Channel & Video Guide Button */}
                          <a 
                            href={YOUTUBE_CHANNEL_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="আমাদের ইউটিউব চ্যানেল (@nilphamaridoctor) ভিজিট করুন"
                            className="bg-red-600 hover:bg-red-700 text-white px-2.5 py-2 rounded-xl font-bold text-[11px] shadow-xs active:scale-95 transition-all flex items-center justify-between gap-1.5 border border-red-500/30 cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <Youtube size={14} className="fill-white shrink-0" />
                              <span className="truncate">ইউটিউব চ্যানেল</span>
                            </span>
                            <span className="text-[9px] bg-red-700 px-1.5 py-0.5 rounded font-black shrink-0">YouTube</span>
                          </a>

                          {/* Donate to Fund Button */}
                          <button 
                            onClick={() => {
                              setHomeSubCategory('donation');
                              setSelectedHospitalId(null); 
                              setSearchTerm(''); 
                              setSelectedSpecialty(null);
                              setSelectedDay(null);
                            }}
                            title="মানবসেবা ও মায়েদের ফান্ডে ডোনেট করুন"
                            className="bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white px-2.5 py-2 rounded-xl font-bold text-[11px] shadow-xs active:scale-95 transition-all flex items-center justify-between gap-1.5 border border-teal-500/30 cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="text-sm leading-none shrink-0">🤲</span>
                              <span className="truncate">মানবসেবা ও ফান্ডে দান</span>
                            </span>
                            <span className="text-[9px] bg-amber-300 text-slate-950 px-1.5 py-0.5 rounded font-black shrink-0">ডোনেট</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-6">
                      {homeSubCategory !== 'doctors' && (
                        <div className="flex justify-between items-center bg-slate-100/50 p-2 rounded-2xl">
                            <h2 className="text-[11px] font-black text-slate-800 uppercase ml-2 tracking-wide">
                             {homeSubCategory === 'blood_donation' ? '🩸 ব্লাড ডোনেট ও জরুরি রক্তদাতা ডিরেক্টরি' : homeSubCategory === 'live_doctor' ? '🔴 লাইভ ডক্টর — ভিডিও কল কনসালটেশন' : homeSubCategory === 'govt_health' ? '🏛️ সরকারি হাসপাতাল স্বাস্থ্যসেবা ও ই-টিকিট পোর্টাল (আমার স্বাস্থ্য)' : homeSubCategory === 'free_doctors' ? '🎁 আজকের ফ্রি ডাক্তার সেবা ও ডিসকাউন্ট' : homeSubCategory === 'maternity_donation' ? '🤰 গরিব গর্ভবতী মায়েদের সিজার ডেলিভারি অনুদান (৳২,০০০)' : homeSubCategory === 'donation' ? '🤲 মানবতার কল্যাণে ডোনেশন ফান্ড ও ডোনার পোর্টাল' : homeSubCategory === 'hospitals' ? 'হাসপাতাল লিস্ট' : homeSubCategory === 'dental' ? 'ডেন্টাল চেম্বার ও দন্তরোগ সেবা' : homeSubCategory === 'labtests' ? 'ল্যাব টেস্ট' : homeSubCategory === 'buy_medicine' ? 'ঔষধ পণ্য' : homeSubCategory === 'pharmacy_shops' ? '🏪 এলাকার কাছাকাছি ঔষধের দোকানসমূহ' : homeSubCategory === 'medical_accessories' ? 'মেডিকেল এক্সেসরিজ' : homeSubCategory === 'medical_records' ? '📁 চিকিৎসা পত্র জমা করুন (ডিজিটাল প্রেসক্রিপশন ভল্ট)' : 'জরুরি SOS সেবা'}
                           </h2>
                          <div className="relative">
                            <input 
                              type="text" 
                              placeholder="খুঁজুন..." 
                              value={searchTerm} 
                              onChange={(e) => setSearchTerm(sanitizeInput(e.target.value))} 
                              className="bg-white border-none rounded-xl py-2 px-3 text-[10px] font-bold outline-none w-36 shadow-sm" 
                            />
                            <span className="absolute right-2 top-2 text-slate-300 text-[10px]">🔍</span>
                          </div>
                        </div>
                      )}

                       {homeSubCategory !== 'doctors' && (
                         <div className="space-y-2.5 mb-2 animate-in fade-in">
                           <div className="flex items-center justify-between">
                             <h2 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                               <div className="w-2 h-2 bg-blue-600 rounded-full" />
                               আমাদের সেবাসমূহ
                             </h2>
                             <button 
                               onClick={() => {
                                 setHomeSubCategory('doctors');
                                 setSelectedHospitalId(null);
                                 setSearchTerm('');
                                 setSelectedSpecialty(null);
                                 setSelectedDay(null);
                               }}
                               className="text-[10px] font-black text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl flex items-center gap-1 transition-all cursor-pointer shadow-xs active:scale-95"
                             >
                               <span>⬅️</span> ডাক্তারদের তালিকায় ফিরে যান
                             </button>
                           </div>
                           <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                             {HOME_SERVICES_CATEGORIES.map(cat => (
                               <button 
                                 key={cat.id} 
                                 onClick={() => { 
                                   setHomeSubCategory(cat.id); 
                                   setSelectedHospitalId(null); 
                                   setSearchTerm(''); 
                                   setSelectedSpecialty(null); 
                                   setSelectedDay(null); 
                                 }}
                                 className={`relative flex flex-col items-center gap-1.5 py-3 px-1 rounded-2xl transition-all cursor-pointer ${
                                   homeSubCategory === cat.id
                                     ? cat.highlight
                                       ? 'bg-emerald-600 text-white shadow-lg scale-105 ring-2 ring-emerald-300'
                                       : 'bg-blue-600 text-white shadow-lg scale-105'
                                     : cat.highlight
                                       ? 'bg-gradient-to-br from-emerald-50 via-teal-50 to-amber-50 text-emerald-900 border-2 border-emerald-500 shadow-md shadow-emerald-100 ring-2 ring-emerald-200/70 hover:scale-105'
                                       : 'bg-white text-slate-500 border border-slate-100 hover:border-slate-300'
                                 }`}
                               >
                                 {cat.badge && (
                                   <span className={`absolute -top-1.5 right-1 text-[7px] font-black px-1.5 py-0.5 rounded-full shadow-xs ${
                                     homeSubCategory === cat.id ? 'bg-amber-300 text-slate-900' : 'bg-emerald-600 text-white'
                                   }`}>
                                     {cat.badge}
                                   </span>
                                 )}
                                 <span className="text-xl">{cat.icon}</span>
                                 <span className="text-[9px] font-black uppercase tracking-tight text-center leading-none">{cat.label}</span>
                               </button>
                             ))}
                           </div>
                         </div>
                       )}

                       {homeSubCategory === 'doctors' && (
                         <div className="space-y-6">
                            {/* Today's Doctors Highlight Banner (Only inside Doctors section) */}
                            <TodaysDoctorsBanner doctors={doctors} />

                            {/* Category Menu: আমাদের সেবাসমূহ (Directly above এলাকা নির্বাচন করুন) */}
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h2 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                                  <div className="w-2 h-2 bg-blue-600 rounded-full" />
                                  আমাদের সেবাসমূহ
                                </h2>
                              </div>
                              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                                {HOME_SERVICES_CATEGORIES.map(cat => (
                                  <button 
                                    key={cat.id} 
                                    onClick={() => { 
                                      setHomeSubCategory(cat.id); 
                                      setSelectedHospitalId(null); 
                                      setSearchTerm(''); 
                                      setSelectedSpecialty(null); 
                                      setSelectedDay(null); 
                                    }}
                                    className={`relative flex flex-col items-center gap-1.5 py-3 px-1 rounded-2xl transition-all cursor-pointer ${
                                      homeSubCategory === cat.id
                                        ? cat.highlight
                                          ? 'bg-emerald-600 text-white shadow-lg scale-105 ring-2 ring-emerald-300'
                                          : 'bg-blue-600 text-white shadow-lg scale-105'
                                        : cat.highlight
                                          ? 'bg-gradient-to-br from-emerald-50 via-teal-50 to-amber-50 text-emerald-900 border-2 border-emerald-500 shadow-md shadow-emerald-100 ring-2 ring-emerald-200/70 hover:scale-105'
                                          : 'bg-white text-slate-500 border border-slate-100 hover:border-slate-300'
                                    }`}
                                  >
                                    {cat.badge && (
                                      <span className={`absolute -top-1.5 right-1 text-[7px] font-black px-1.5 py-0.5 rounded-full shadow-xs ${
                                        homeSubCategory === cat.id ? 'bg-amber-300 text-slate-900' : 'bg-emerald-600 text-white'
                                      }`}>
                                        {cat.badge}
                                      </span>
                                    )}
                                    <span className="text-xl">{cat.icon}</span>
                                    <span className="text-[9px] font-black uppercase tracking-tight text-center leading-none">{cat.label}</span>
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Location Filter Bar (Right above Saturday/Sunday Day selector) */}
                            <div className="space-y-1.5">
                               <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-500 tracking-wider px-1">
                                 <span className="flex items-center gap-1">
                                   <MapPin size={12} className="text-emerald-600" /> এলাকা নির্বাচন করুন:
                                 </span>
                                 {selectedLocation && (
                                   <button 
                                     onClick={() => setSelectedLocation(null)} 
                                     className="text-emerald-600 hover:underline text-[9px] font-bold"
                                   >
                                     সকল এলাকা দেখুন
                                   </button>
                                 )}
                               </div>
                               <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                                   {[
                                     { id: 'all', label: 'সকল এলাকা' },
                                     { id: 'নীলফামারী', label: 'নীলফামারী সদর' },
                                     { id: 'ডোমার', label: 'ডোমার' },
                                     { id: 'রংপুর', label: 'রংপুর' },
                                     { id: 'সৈয়দপুর', label: 'সৈয়দপুর' },
                                     { id: 'ডিমলা', label: 'ডিমলা' },
                                     { id: 'জলঢাকা', label: 'জলঢাকা' },
                                     { id: 'কিশোরগঞ্জ', label: 'কিশোরগঞ্জ' },
                                     { id: 'দেবিগঞ্জ', label: 'দেবিগঞ্জ' },
                                   ].map(loc => {
                                     const isSelected = loc.id === 'all' ? selectedLocation === null : selectedLocation === loc.id;
                                     return (
                                       <button
                                         key={loc.id}
                                         onClick={() => setSelectedLocation(loc.id === 'all' ? null : (selectedLocation === loc.id ? null : loc.id))}
                                         className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black tracking-tight whitespace-nowrap transition-all border-2 flex items-center gap-1 ${
                                           isSelected 
                                             ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-100 scale-105' 
                                             : 'bg-white text-slate-700 border-slate-100 hover:border-slate-300'
                                         }`}
                                       >
                                         <span>📍</span>
                                         {loc.label}
                                       </button>
                                     );
                                   })}
                               </div>
                            </div>

                            {/* Day Filter Bar */}
                            <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                                {[
                                  { id: 'all', label: 'সকল দিন' },
                                  { id: 'আজ', label: 'আজ (আজকের ডাক্তার)' },
                                  { id: 'শনিবার', label: 'শনিবার' },
                                  { id: 'রবিবার', label: 'রবিবার' },
                                  { id: 'সোমবার', label: 'সোমবার' },
                                  { id: 'মঙ্গলবার', label: 'মঙ্গলবার' },
                                  { id: 'বুধবার', label: 'বুধবার' },
                                  { id: 'বৃহস্পতিবার', label: 'বৃহস্পতিবার' },
                                  { id: 'শুক্রবার', label: 'শুক্রবার' },
                                ].map(day => {
                                  const isSelected = (day.id === 'all' ? selectedDay === null : selectedDay === day.id);
                                  const todayName = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'][new Date().getDay()];
                                  const isToday = day.id === 'আজ' || day.id === todayName;

                                  return (
                                    <button
                                      key={day.id}
                                      onClick={() => day.id === 'all' ? setSelectedDay(null) : setSelectedDay(selectedDay === day.id ? null : day.id)}
                                      className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black tracking-tight whitespace-nowrap transition-all border-2 flex items-center gap-1.5 ${
                                        isSelected 
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-lg shadow-blue-100 scale-105' 
                                          : 'bg-white text-slate-600 border-slate-100 hover:border-blue-200'
                                      }`}
                                    >
                                      {isToday && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>}
                                      <span>{day.label}</span>
                                    </button>
                                  );
                                })}
                            </div>

                            {/* Specialty Bar */}
                            <div className="relative w-full group">
                                <div 
                                  ref={specialtyScrollRef}
                                  className="flex gap-4 overflow-x-auto no-scrollbar pb-3 px-1 scroll-smooth cursor-grab active:cursor-grabbing"
                                >
                                    <button 
                                        onClick={() => setSelectedSpecialty(null)}
                                        className={`flex flex-col items-center gap-2 min-w-[75px] transition-all duration-300 ${selectedSpecialty === null ? 'scale-110 active:scale-100' : 'opacity-40 hover:opacity-100'}`}
                                    >
                                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl shadow-xl transition-all border-2 ${selectedSpecialty === null ? 'bg-blue-600 text-white border-blue-400' : 'bg-white border-slate-100'}`}>✨</div>
                                        <span className={`text-[9px] font-black uppercase tracking-tighter text-center ${selectedSpecialty === null ? 'text-blue-600' : 'text-slate-400'}`}>All Docs</span>
                                    </button>
                                    {SPECIALTIES.map(spec => {
                                      const isSpecSelected = selectedSpecialty?.toLowerCase() === spec.name.toLowerCase() || selectedSpecialty?.toLowerCase() === spec.id.toLowerCase() || selectedSpecialty?.toLowerCase() === spec.bnName.toLowerCase();
                                      return (
                                        <button 
                                            key={spec.id}
                                            onClick={() => setSelectedSpecialty(isSpecSelected ? null : spec.name)}
                                            className={`flex flex-col items-center gap-2 min-w-[75px] transition-all duration-300 ${isSpecSelected ? 'scale-110 active:scale-100' : 'opacity-40 hover:opacity-100'}`}
                                        >
                                            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl shadow-xl transition-all border-2 ${isSpecSelected ? 'bg-blue-600 text-white border-blue-400 shadow-blue-200' : 'bg-white border-slate-100'}`}>
                                              {(spec as any).emoji || (
                                                spec.id === 'dentistry' || spec.icon === '🦷' ? '🦷' : (
                                                  spec.icon === 'Stethoscope' ? '🩺' :
                                                  spec.icon === 'Activity' ? '⚡' :
                                                  spec.icon === 'User' ? '👩‍⚕️' :
                                                  spec.icon === 'Heart' ? '👶' :
                                                  spec.icon === 'HeartPulse' ? '❤️' :
                                                  spec.icon === 'Bone' ? '🦴' :
                                                  spec.icon === 'Shield' ? '🧴' :
                                                  spec.icon === 'Ear' ? '👂' :
                                                  spec.icon === 'Eye' ? '👁️' :
                                                  spec.icon === 'Brain' ? '🧠' :
                                                  spec.icon === 'Smile' ? '😊' :
                                                  spec.icon === 'ShieldAlert' ? '💧' :
                                                  spec.icon === 'Thermometer' ? '🧪' :
                                                  spec.icon === 'Zap' ? '🎗️' : (spec.icon || '🩺')
                                                )
                                              )}
                                            </div>
                                            <div className="flex flex-col items-center">
                                              <span className={`text-[11px] font-black uppercase tracking-tight text-center leading-none ${isSpecSelected ? 'text-blue-600' : 'text-slate-900 border-b-2 border-transparent'}`}>{spec.name}</span>
                                              <span className={`text-[10px] font-black text-center leading-none mt-2 ${isSpecSelected ? 'text-blue-500' : 'text-slate-700'}`}>{spec.bnName}</span>
                                            </div>
                                        </button>
                                      );
                                    })}
                                </div>
                                <div className="absolute top-0 right-0 h-14 w-12 bg-gradient-to-l from-slate-50 to-transparent pointer-events-none group-hover:opacity-0 transition-opacity"></div>
                            </div>

                            <div className="space-y-4">
                               {/* Search Bar directly above doctor list on the left side of page */}
                               <div className="bg-white p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
                                 <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                                   <div className="relative flex-1 max-w-full sm:max-w-md">
                                     <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                     <input 
                                       type="text" 
                                       placeholder="ডাক্তারের নাম, পদবি, হাসপাতাল বা রোগ দিয়ে খুঁজুন..." 
                                       value={searchTerm} 
                                       onChange={(e) => setSearchTerm(sanitizeInput(e.target.value))} 
                                       className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-8 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all placeholder:text-slate-400 placeholder:text-[11px]" 
                                     />
                                     {searchTerm && (
                                       <button 
                                         type="button"
                                         onClick={() => setSearchTerm('')} 
                                         className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs w-5 h-5 flex items-center justify-center rounded-full hover:bg-slate-200 transition-colors"
                                         title="মুছে ফেলুন"
                                       >
                                         ✕
                                       </button>
                                     )}
                                   </div>

                                   <button
                                     type="button"
                                     onClick={() => downloadDoctorsCSV(filteredDoctors, hospitals)}
                                     className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black px-3 py-2 rounded-xl flex items-center justify-center gap-1 transition-all active:scale-95 shrink-0 self-end sm:self-auto cursor-pointer"
                                   >
                                     <Download size={12} /> ডাউনলোড CSV
                                   </button>
                                 </div>

                                 <div className="flex items-center justify-between gap-2 flex-wrap border-t border-slate-100 pt-2.5">
                                   <div className="flex items-center gap-2 flex-wrap">
                                     <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                       🩺 {selectedSpecialty ? `${SPECIALTIES.find(s => s.name.toLowerCase() === selectedSpecialty.toLowerCase() || s.id.toLowerCase() === selectedSpecialty.toLowerCase() || s.bnName.toLowerCase() === selectedSpecialty.toLowerCase())?.bnName || selectedSpecialty} বিশেষজ্ঞ তালিকা` : (selectedHospitalId ? `${hospitals.find(h => h.id === selectedHospitalId)?.name || 'হাসপাতাল'} ডাক্তার তালিকা` : 'সকল বিশেষজ্ঞ ডাক্তার তালিকা')} ({filteredDoctors.length} জন)
                                     </span>
                                     {searchTerm && (
                                       <span className="text-[10px] font-black bg-amber-50 text-amber-800 px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
                                         🔍 &quot;{searchTerm}&quot;
                                         <button type="button" onClick={() => setSearchTerm('')} className="hover:text-amber-950 ml-0.5 font-bold cursor-pointer">✕</button>
                                       </span>
                                     )}
                                     {selectedLocation && (
                                       <span className="text-[10px] font-black bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
                                         📍 {selectedLocation === 'নীলফামারী' ? 'নীলফামারী সদর' : selectedLocation}
                                         <button 
                                           type="button" 
                                           onClick={() => setSelectedLocation(null)} 
                                           className="hover:text-emerald-900 ml-0.5 font-bold cursor-pointer"
                                           title="এলাকা ফিল্টার সরান"
                                         >
                                           ✕
                                         </button>
                                       </span>
                                     )}
                                     {selectedSpecialty && (
                                       <span className="text-[10px] font-black bg-blue-50 text-blue-600 px-2.5 py-0.5 rounded-full border border-blue-200 inline-flex items-center gap-1">
                                         🩺 {SPECIALTIES.find(s => s.name.toLowerCase() === selectedSpecialty.toLowerCase() || s.id.toLowerCase() === selectedSpecialty.toLowerCase() || s.bnName.toLowerCase() === selectedSpecialty.toLowerCase())?.bnName || selectedSpecialty}
                                         <button
                                           type="button"
                                           onClick={() => setSelectedSpecialty(null)}
                                           className="hover:text-blue-900 ml-0.5 font-bold cursor-pointer"
                                           title="বিশেষজ্ঞ ফিল্টার সরান"
                                         >
                                           ✕
                                         </button>
                                       </span>
                                     )}
                                     {selectedHospitalId && (
                                       <span className="text-[10px] font-black bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full border border-indigo-200 inline-flex items-center gap-1">
                                         🏥 {hospitals.find(h => h.id === selectedHospitalId)?.name}
                                         <button
                                           type="button"
                                           onClick={() => setSelectedHospitalId(null)}
                                           className="hover:text-indigo-900 ml-0.5 font-bold cursor-pointer"
                                           title="হাসপাতাল ফিল্টার সরান"
                                         >
                                           ✕
                                         </button>
                                       </span>
                                     )}
                                     {(selectedSpecialty || selectedLocation || selectedHospitalId || searchTerm) && (
                                       <button
                                         type="button"
                                         onClick={() => {
                                           setSelectedSpecialty(null);
                                           setSelectedLocation(null);
                                           setSelectedHospitalId(null);
                                           setSearchTerm('');
                                         }}
                                         className="text-[10px] font-bold text-slate-500 hover:text-slate-800 underline ml-1 cursor-pointer"
                                       >
                                         সব মুছুন
                                       </button>
                                     )}
                                   </div>
                                 </div>
                               </div>

                               {filteredDoctors.length === 0 ? (
                                 <Card className="p-8 text-center text-slate-400 font-bold text-xs space-y-3">
                                   <div className="text-3xl">👨‍⚕️</div>
                                   <p>
                                     {selectedLocation && selectedSpecialty 
                                       ? `${selectedLocation === 'নীলফামারী' ? 'নীলফামারী সদর' : selectedLocation}-এ কোনো ${selectedSpecialty} বিশেষজ্ঞ ডক্টর পাওয়া যায়নি।` 
                                       : 'এই এলাকায় বা ফিল্টারে কোনো ডক্টর পাওয়া যায়নি।'}
                                   </p>
                                   <div className="flex gap-2 justify-center flex-wrap pt-2">
                                     {selectedLocation && (
                                       <button
                                         type="button"
                                         onClick={() => setSelectedLocation(null)}
                                         className="inline-flex items-center gap-1 bg-emerald-600 text-white text-[11px] font-black px-3.5 py-2 rounded-xl shadow hover:bg-emerald-700 transition-all"
                                       >
                                         📍 সব এলাকার ডাক্তার দেখুন
                                       </button>
                                     )}
                                     {selectedSpecialty && (
                                       <button
                                         type="button"
                                         onClick={() => setSelectedSpecialty(null)}
                                         className="inline-flex items-center gap-1 bg-blue-600 text-white text-[11px] font-black px-3.5 py-2 rounded-xl shadow hover:bg-blue-700 transition-all"
                                       >
                                         🩺 সব বিশেষজ্ঞ ডাক্তার দেখুন
                                       </button>
                                     )}
                                   </div>
                                 </Card>
                               ) : (
                                 filteredDoctors.map(d => (
                                 <Card 
                                  key={d.id} 
                                  onClick={() => navigate(`/doctors/${slugify(d.name)}`)}
                                  className="flex items-start gap-4 border-l-4 border-l-blue-600 hover:border-l-8 hover:shadow-lg transition-all cursor-pointer group relative p-5"
                                 >
                                   <div className="relative shrink-0">
                                     <img 
                                       src={d.image || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=400&auto=format&fit=crop&q=80'} 
                                       className="w-20 h-24 rounded-2xl object-cover border bg-slate-50 shadow-sm" 
                                       alt={d.name} 
                                       referrerPolicy="no-referrer"
                                     />
                                     {Boolean(d.isVideoConsultant) && (
                                       <div className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-1 shadow-md animate-pulse" title="নিবন্ধিত লাইভ ডক্টর">
                                         <Video size={10} />
                                       </div>
                                     )}
                                   </div>
                                   <div className="flex-1 space-y-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <h4 className="font-black text-[15px] text-slate-800 leading-tight group-hover:text-blue-600 transition-colors">{d.name}</h4>
                                        {Boolean(d.isVideoConsultant) && (
                                          <span className="bg-rose-50 text-rose-600 border border-rose-200 text-[8px] font-black px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 animate-pulse shadow-2xs">
                                            <Video size={9} className="text-rose-600 shrink-0" />
                                            লাইভ ডক্টর
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-blue-600 font-black uppercase tracking-wider">{d.specialty}</p>
                                      <p className="text-[9px] text-slate-400 font-bold leading-tight line-clamp-2 italic">{d.degree}</p>
                                      
                                      <div className="pt-2 border-t border-slate-50 mt-2 space-y-1.5">
                                         <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-500 uppercase">
                                            <MapPin size={10} className="text-blue-500" />
                                            {selectedHospitalId 
                                               ? (CLINICS.find(c => c.id === selectedHospitalId)?.name || 'চেম্বার')
                                               : (d.clinics.map(cid => CLINICS.find(c => c.id === cid)?.name).filter(Boolean).join(' • ') || 'চেম্বার')
                                            }
                                         </div>
                                         <div className="flex items-center gap-1.5 text-[9px] font-black text-rose-500 uppercase">
                                            <Clock size={10} />
                                            {d.schedule}
                                         </div>
                                      </div>
                                   </div>
                                   <div className="flex flex-col gap-2 shrink-0">
                                      {Boolean(d.isVideoConsultant) && (
                                        <button 
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setLiveDoctorSelectedDoc(d);
                                            setShowLiveDoctorModal(true);
                                          }}
                                          className="bg-gradient-to-r from-red-600 to-rose-600 text-white px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-tight shadow-md shadow-red-200 flex items-center gap-1.5 hover:from-red-700 hover:to-rose-700 active:scale-95 transition-all cursor-pointer animate-pulse"
                                          title="ভিডিও কলে সরাসরি এই ডক্টরকে দেখান"
                                        >
                                          <Video size={10} /> লাইভ কল
                                        </button>
                                      )}
                                      <button 
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setBookingDoctor(d);
                                          setShowSerialModal(true);
                                        }}
                                        className="bg-emerald-600 text-white px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-tight shadow-md shadow-emerald-100 flex items-center gap-1.5 hover:bg-emerald-700 active:scale-95 transition-all"
                                      >
                                        <MessageSquare size={10} /> সিরিয়াল দিন
                                      </button>
                                      <a 
                                        href={`tel:${HOTLINE_CONTACT}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="bg-blue-600 text-white px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-tight shadow-md shadow-blue-100 flex items-center gap-1.5 hover:bg-blue-700 active:scale-95 transition-all"
                                      >
                                        <Phone size={10} /> কল করুন
                                      </a>
                                   </div>
                                   {d.availableToday && (
                                     <div className="absolute top-4 right-4">
                                        <span className="flex h-2 w-2 relative">
                                           <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                           <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                        </span>
                                      </div>
                                   )}
                                 </Card>
                               )))}
                            </div>
                         </div>
                       )}

                       {homeSubCategory === 'live_doctor' && (
                         <div className="space-y-6 text-left">
                            {/* Live Doctor Hero Banner */}
                            <div className="relative overflow-hidden bg-gradient-to-br from-red-600 via-rose-700 to-indigo-900 rounded-[32px] p-6 sm:p-8 text-white shadow-2xl border border-red-500/30 space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="inline-flex items-center gap-2 bg-white/20 backdrop-blur-md px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider text-white border border-white/20">
                                  <span className="flex h-2.5 w-2.5 relative">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
                                  </span>
                                  <span>🔴 অন-ডিউটি লাইভ ভিডিও কনসালটেশন</span>
                                </div>
                                <span className="bg-amber-400 text-slate-950 text-xs font-black px-3 py-1 rounded-full shadow-sm">
                                  ভিজিট ফি: ৳২০০ | সাবস্ক্রিপশনে ফ্রি (৳০)
                                </span>
                              </div>

                              <div className="space-y-2 max-w-2xl">
                                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-snug">
                                  ঘরে বসেই অভিজ্ঞ চিকিৎসকের সাথে সরাসরি লাইভ ভিডিও বা অডিও কলে কথা বলুন
                                </h3>
                                <p className="text-xs sm:text-sm font-bold text-red-100 leading-relaxed">
                                  জরুরি স্বাস্থ্য সমস্যা, প্রেসক্রিপশন রিভিউ, বিশেষজ্ঞ চিকিৎসকের দ্বিতীয় মতামত কিংবা প্রাথমিক চিকিৎসার পরামর্শ নিন সরাসরি অনলাইন লাইভ কনসালটেশনের মাধ্যমে।
                                </p>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                                <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10 space-y-1">
                                  <div className="flex items-center gap-2 font-black text-xs text-amber-300">
                                    <span>💵</span> সাধারণ রোগীর ভিজিট ফি:
                                  </div>
                                  <p className="text-lg font-black text-white">৳২০০ টাকা / ভিজিট</p>
                                  <p className="text-[10px] text-red-100 font-bold">বিকাশ বা নগদ একাউন্টে পেমেন্ট করে তাৎক্ষণিক কলে যুক্ত হন।</p>
                                </div>

                                <div className="bg-emerald-500/20 backdrop-blur-md p-4 rounded-2xl border border-emerald-400/30 space-y-1">
                                  <div className="flex items-center gap-2 font-black text-xs text-emerald-300">
                                    <span>⭐</span> সাবস্ক্রিপশন কার্ডধারী সুবিধা:
                                  </div>
                                  <p className="text-lg font-black text-emerald-300">১০০% ফ্রি (৳০ ভিজিট চার্জ)</p>
                                  <p className="text-[10px] text-emerald-100 font-bold">সাবস্ক্রিপশন থাকলে কোনো ফি দেখাবে না, আনলিমিটেড ফ্রি ডাক্তার + ২০% ল্যাব টেস্ট ডিসকাউন্ট!</p>
                                </div>
                              </div>

                              <div className="pt-2 flex flex-wrap gap-3">
                                <button
                                  onClick={() => {
                                    setLiveDoctorSelectedDoc(null);
                                    setShowLiveDoctorModal(true);
                                  }}
                                  className="px-6 py-3.5 bg-white text-rose-700 hover:bg-rose-50 font-black text-xs rounded-2xl shadow-xl active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
                                >
                                  <Video size={16} className="text-rose-600" />
                                  <span>তাৎক্ষণিক লাইভ ডক্টর কল শুরু করুন</span>
                                </button>
                                <button
                                  onClick={() => {
                                    setHomeSubCategory('subscriptions');
                                    const subTarget = document.getElementById('subscription-section');
                                    if (subTarget) subTarget.scrollIntoView({ behavior: 'smooth' });
                                  }}
                                  className="px-5 py-3.5 bg-white/20 hover:bg-white/30 text-white font-black text-xs rounded-2xl border border-white/30 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
                                >
                                  <span>💳 সাবস্ক্রিপশন কার্ড নিন (ফ্রি ডক্টর)</span>
                                </button>
                              </div>
                            </div>

                            {/* Available Doctors for Live Consultation */}
                            {(() => {
                              const liveDocs = doctors.filter(d => Boolean(d.isVideoConsultant));
                              return (
                                <div className="space-y-4">
                                  <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-100 shadow-2xs">
                                    <div>
                                      <h4 className="font-black text-sm text-slate-800 flex items-center gap-2">
                                        <span>🔴</span> লাইভ কনসালটেশনের জন্য নিবন্ধিত বিশেষজ্ঞ চিকিৎসকমণ্ডলী ({liveDocs.length} জন)
                                      </h4>
                                      <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                                        যেসব ডক্টর লাইভ ভিডিও কনসালটেশনে নিবন্ধিত, শুধুমাত্র তাদের তালিকা এখানে প্রদর্শিত হচ্ছে।
                                      </p>
                                    </div>
                                  </div>

                                  {liveDocs.length === 0 ? (
                                    <div className="bg-white p-8 rounded-3xl border border-slate-100 text-center space-y-2">
                                      <div className="text-3xl">👨‍⚕️</div>
                                      <h4 className="font-black text-sm text-slate-700">বর্তমানে কোনো লাইভ ডক্টর তালিকাভুক্ত নেই</h4>
                                      <p className="text-xs text-slate-400 font-medium">এডমিন প্যানেলে ডাক্তারের প্রোফাইলে "লাইভ ডক্টর" অপশন চালু করলে এখানে প্রদর্শিত হবে।</p>
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                      {liveDocs.map(d => (
                                        <Card key={d.id} className="p-5 border-l-4 border-l-rose-600 flex items-start gap-4 hover:shadow-lg transition-all text-left relative">
                                          <div className="relative shrink-0">
                                            <img src={d.image} className="w-20 h-24 rounded-2xl object-cover border bg-slate-50 shadow-sm" alt={d.name} />
                                            <div className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-1 shadow-md animate-pulse" title="নিবন্ধিত লাইভ ডক্টর">
                                              <Video size={10} />
                                            </div>
                                          </div>
                                          <div className="flex-1 space-y-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <h4 className="font-black text-[15px] text-slate-800 leading-tight">{d.name}</h4>
                                              <span className="bg-rose-50 text-rose-600 border border-rose-200 text-[8px] font-black px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 animate-pulse shadow-2xs">
                                                🔴 লাইভ ডক্টর
                                              </span>
                                            </div>
                                            <p className="text-[10px] text-rose-600 font-black uppercase tracking-wider">{d.specialty}</p>
                                            <p className="text-[9px] text-slate-400 font-bold leading-tight line-clamp-2 italic">{d.degree}</p>
                                            
                                            <div className="pt-2 border-t border-slate-100 mt-2 space-y-1">
                                              <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-500 uppercase">
                                                <Clock size={10} className="text-rose-500" /> {d.schedule}
                                              </div>
                                              <div className="flex items-center gap-1.5 text-[9px] font-black text-emerald-600">
                                                <ShieldCheck size={10} /> অনলাইন ভিডিও/অডিও লাইভ সাপোর্ট
                                              </div>
                                            </div>

                                            <div className="pt-2 flex items-center gap-2">
                                              <button
                                                onClick={() => {
                                                  setLiveDoctorSelectedDoc(d);
                                                  setShowLiveDoctorModal(true);
                                                }}
                                                className="px-3.5 py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-black text-[10px] rounded-xl shadow-md active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer animate-pulse"
                                              >
                                                <Video size={12} /> লাইভ ভিডিও কল
                                              </button>
                                              <button
                                                onClick={() => {
                                                  setBookingDoctor(d);
                                                  setShowSerialModal(true);
                                                }}
                                                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[10px] rounded-xl active:scale-95 transition-all cursor-pointer"
                                              >
                                                চেম্বারে সিরিয়াল
                                              </button>
                                            </div>
                                          </div>
                                        </Card>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                         </div>
                       )}

                       {homeSubCategory === 'dental' && (
                         <div className="space-y-6">
                            {/* Dental Banner Header */}
                            <div className="bg-gradient-to-r from-teal-700 via-emerald-700 to-cyan-800 text-white p-6 rounded-3xl shadow-xl space-y-3 relative overflow-hidden">
                              <div className="absolute right-3 -bottom-4 opacity-15 text-white pointer-events-none">
                                <span className="text-8xl">🦷</span>
                              </div>
                              <div className="inline-flex items-center gap-2 bg-white/20 backdrop-blur-md px-3.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider text-white border border-white/20">
                                <span>🦷</span> ডেন্টাল ও দন্তরোগ সেবা ক্যাটাগরি
                              </div>
                              <h3 className="text-xl font-black text-white tracking-tight leading-tight">
                                ডেন্টাল চেম্বার ও দন্তরোগ বিশেষজ্ঞ তালিকা
                              </h3>
                              <p className="text-xs font-bold text-teal-100 max-w-xl leading-relaxed">
                                আপনার এলাকার অভিজ্ঞ বি.ডি.এস. ও দন্তরোগ বিশেষজ্ঞ ডক্টর, আধুনিক ডেন্টাল চেম্বারের ঠিকানা, বসার সময় এবং সরাসরি সিরিয়াল বুকিং সুবিধা।
                              </p>
                            </div>

                            {/* Location Filter Bar */}
                            <div className="space-y-1.5">
                               <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-500 tracking-wider px-1">
                                 <span className="flex items-center gap-1">
                                   <MapPin size={12} className="text-emerald-600" /> এলাকা অনুযায়ী ডেন্টাল চেম্বার খুঁজুন:
                                 </span>
                                 {selectedLocation && (
                                   <button 
                                     onClick={() => setSelectedLocation(null)} 
                                     className="text-blue-600 hover:underline text-[9px] font-bold"
                                   >
                                     সকল এলাকা দেখুন
                                   </button>
                                 )}
                               </div>
                               <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                                   {[
                                     { id: 'all', label: 'সকল এলাকা' },
                                     { id: 'নীলফামারী', label: 'নীলফামারী' },
                                     { id: 'সৈয়দপুর', label: 'সৈয়দপুর' },
                                     { id: 'ডোমার', label: 'ডোমার' },
                                     { id: 'ডিমলা', label: 'ডিমলা' },
                                     { id: 'জলঢাকা', label: 'জলঢাকা' },
                                     { id: 'কিশোরগঞ্জ', label: 'কিশোরগঞ্জ' },
                                     { id: 'রংপুর', label: 'রংপুর' },
                                   ].map(loc => {
                                     const isSelected = loc.id === 'all' ? selectedLocation === null : selectedLocation === loc.id;
                                     return (
                                       <button
                                         key={loc.id}
                                         onClick={() => setSelectedLocation(loc.id === 'all' ? null : (selectedLocation === loc.id ? null : loc.id))}
                                         className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black tracking-tight whitespace-nowrap transition-all border-2 flex items-center gap-1 ${
                                           isSelected 
                                             ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-100 scale-105' 
                                             : 'bg-white text-slate-700 border-slate-100 hover:border-slate-300'
                                         }`}
                                       >
                                         <span>📍</span>
                                         {loc.label}
                                       </button>
                                     );
                                   })}
                               </div>
                            </div>

                            {/* List of Dental Doctors / Chambers */}
                            {(() => {
                              const dentalDocs = doctors.filter(d => {
                                const spec = (d.specialty || '').toLowerCase();
                                const deg = (d.degree || '').toLowerCase();
                                const name = (d.name || '').toLowerCase();
                                const isDental = spec.includes('dent') || spec.includes('দন্ত') || spec.includes('ডেন্টাল') || deg.includes('বি.ডি.এস') || deg.includes('দন্ত') || deg.includes('ডেন্টাল') || name.includes('ডেন্টাল');
                                if (!isDental) return false;

                                if (selectedLocation) {
                                  const loc = selectedLocation.toLowerCase().trim();
                                  const docDistricts = (d.districts || []).map(dist => dist.toLowerCase());
                                  const docClinics = (d.clinics || []);
                                  const matchesClinicLoc = hospitals.some(h => docClinics.includes(h.id) && (h.district.toLowerCase().includes(loc) || h.address.toLowerCase().includes(loc) || h.name.toLowerCase().includes(loc)));
                                  const matchesDist = docDistricts.some(dist => dist.includes(loc) || loc.includes(dist));
                                  return matchesClinicLoc || matchesDist;
                                }
                                return true;
                              });

                              if (dentalDocs.length === 0) {
                                return (
                                  <Card className="p-8 text-center space-y-4 border-2 border-amber-100 bg-amber-50/50 rounded-3xl">
                                    <div className="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center text-2xl mx-auto shadow-sm">
                                      📍
                                    </div>
                                    <div className="space-y-1.5">
                                      <h4 className="font-black text-sm text-slate-800">
                                        {selectedLocation ? `"${selectedLocation}" এলাকায় আপাতত কোনো সক্রিয় ডেন্টাল চেম্বারের তথ্য পাওয়া যায়নি` : 'কোনো ডেন্টাল ডক্টর পাওয়া যায়নি'}
                                      </h4>
                                      <p className="text-xs font-bold text-slate-500 max-w-md mx-auto leading-relaxed">
                                        বর্তমানে নীলফামারী সদর উকিলের মোড়ে "ডক্টরস ডেন্টাল" চেম্বারে ডা. মো. হাবিবুর রহমান (হাবীব) প্রতিনিয়ত রোগী দেখছেন। শীঘ্রই {selectedLocation || 'অন্যান্য'} এলাকার ডেন্টাল চেম্বার যুক্ত করা হচ্ছে।
                                      </p>
                                    </div>
                                    {selectedLocation && (
                                      <button
                                        onClick={() => setSelectedLocation('নীলফামারী')}
                                        className="bg-emerald-600 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-md hover:bg-emerald-700 transition-all inline-flex items-center gap-2"
                                      >
                                        <span>📍</span> নীলফামারী সদরের ডেন্টাল চেম্বার দেখুন
                                      </button>
                                    )}
                                  </Card>
                                );
                              }

                              return (
                                <div className="space-y-4">
                                  <div className="flex justify-between items-center bg-white p-3.5 rounded-2xl border border-slate-100 shadow-2xs">
                                    <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                      🦷 ডেন্টাল বিশেষজ্ঞ ডক্টর ও চেম্বার তালিকা ({dentalDocs.length} টি)
                                    </span>
                                    <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg">
                                      {selectedLocation ? `ফিল্টার: ${selectedLocation}` : 'সকল এলাকা'}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {dentalDocs.map(d => {
                                      const chambers = d.clinics.map(cid => hospitals.find(h => h.id === cid)).filter(Boolean);
                                      return (
                                        <Card 
                                          key={d.id} 
                                          onClick={() => navigate(`/doctors/${slugify(d.name)}`)}
                                          className="p-5 border-l-4 border-l-teal-600 hover:border-l-8 hover:shadow-xl transition-all cursor-pointer group relative bg-white rounded-2xl"
                                        >
                                          <div className="flex items-start gap-4">
                                            <div className="relative shrink-0">
                                              <img src={d.image} className="w-20 h-24 rounded-2xl object-cover border bg-slate-50 shadow-sm" alt={d.name} />
                                              <div className="absolute -bottom-2 -right-1 bg-teal-600 text-white p-1 rounded-lg text-xs shadow-md">
                                                🦷
                                              </div>
                                            </div>

                                            <div className="flex-1 space-y-1">
                                              <div className="flex items-center gap-2">
                                                <span className="bg-teal-50 text-teal-700 font-black text-[9px] px-2 py-0.5 rounded-md uppercase tracking-wider border border-teal-200/50">
                                                  দন্তরোগ বিশেষজ্ঞ
                                                </span>
                                                {d.availableToday && (
                                                  <span className="bg-emerald-100 text-emerald-800 font-black text-[9px] px-2 py-0.5 rounded-md uppercase tracking-wider flex items-center gap-1">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                    আজ চেম্বার খোলা
                                                  </span>
                                                )}
                                              </div>

                                              <h4 className="font-black text-base text-slate-900 leading-tight group-hover:text-teal-600 transition-colors">
                                                {d.name}
                                              </h4>
                                              <p className="text-[10px] font-bold text-slate-600 leading-relaxed bg-slate-50 p-2 rounded-xl border border-slate-100">
                                                {d.degree}
                                              </p>

                                              {chambers.map(c => (
                                                <div key={c?.id} className="pt-2 mt-2 border-t border-slate-100 space-y-1">
                                                  <div className="flex items-start gap-1.5 text-[10px] font-black text-slate-800">
                                                    <Building size={12} className="text-teal-600 shrink-0 mt-0.5" />
                                                    <span>চেম্বার: <span className="text-teal-700">{c?.name}</span></span>
                                                  </div>
                                                  <div className="flex items-start gap-1.5 text-[10px] font-bold text-slate-500">
                                                    <MapPin size={12} className="text-emerald-600 shrink-0 mt-0.5" />
                                                    <span>{c?.address}</span>
                                                  </div>
                                                </div>
                                              ))}

                                              <div className="flex items-center gap-1.5 text-[10px] font-black text-rose-600 pt-1">
                                                <Clock size={12} className="shrink-0" />
                                                <span>সময়সূচী: {d.schedule}</span>
                                              </div>
                                            </div>
                                          </div>

                                          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                            <a 
                                              href={`tel:${HOTLINE_CONTACT}`}
                                              onClick={(e) => e.stopPropagation()}
                                              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-tight flex items-center gap-1.5 transition-all"
                                            >
                                              <Phone size={12} /> কল করুন
                                            </a>
                                            <button 
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setBookingDoctor(d);
                                                setShowSerialModal(true);
                                              }}
                                              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-tight shadow-md shadow-emerald-100 flex items-center gap-1.5 active:scale-95 transition-all"
                                            >
                                              <MessageSquare size={12} /> সিরিয়াল বুকিং দিন
                                            </button>
                                          </div>
                                        </Card>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}
                         </div>
                       )}

                       {homeSubCategory === 'subscriptions' && (
                         <div className="space-y-6">
                           <SubscriptionSection 
                             profile={profile} 
                             whatsappNumber={WHATSAPP_NUMBER} 
                             profiles={allProfiles}
                             onRefreshData={fetchAdminData}
                             onOpenAuth={() => setShowAuthModal(true)} 
                           />
                         </div>
                       )}

                       {homeSubCategory === 'free_doctors' && (
                         <div className="space-y-6">
                           <FreeDoctorClaimSection profile={profile} whatsappNumber={WHATSAPP_NUMBER} />
                         </div>
                       )}

                       {homeSubCategory === 'maternity_donation' && (
                         <div className="space-y-6">
                           <MaternityDonationSection 
                             profile={profile} 
                             whatsappNumber={WHATSAPP_NUMBER}
                             onOpenDoctorBooking={() => {
                               setHomeSubCategory('doctors');
                               setSelectedSpecialty('Gynecology');
                             }}
                             onNavigateToDonation={() => setHomeSubCategory('donation')}
                           />
                         </div>
                       )}

                       {homeSubCategory === 'donation' && (
                         <div className="space-y-6">
                           <DonationPortalSection 
                             profile={profile}
                             isAdmin={isAdmin}
                             whatsappNumber={WHATSAPP_NUMBER}
                             onNavigateToMaternity={() => setHomeSubCategory('maternity_donation')}
                             onNavigateToDoctors={() => setHomeSubCategory('doctors')}
                           />
                         </div>
                       )}

                       {homeSubCategory === 'blood_donation' && (
                         <div className="space-y-6">
                           <BloodDonationSection 
                             profile={profile}
                             isAdmin={isAdmin}
                             whatsappNumber={WHATSAPP_NUMBER}
                             onOpenAuth={() => setShowAuthModal(true)}
                           />
                         </div>
                       )}

                       {(homeSubCategory === 'buy_medicine' || homeSubCategory === 'pharmacy_shops' || homeSubCategory === 'medical_accessories') && (
                         <BuyMedicineSection 
                           user={user}
                           profile={profile}
                           db={db}
                           onOpenAuth={() => setShowAuthModal(true)}
                           initialCategory={homeSubCategory === 'medical_accessories' ? 'equipment' : 'all'}
                           initialSubTab={homeSubCategory === 'pharmacy_shops' ? 'shops' : 'browse'}
                           onOpenWhatsAppOrder={(type, itemName) => handleOpenServiceWhatsAppOrder(type, itemName || '')}
                         />
                       )}

                       {homeSubCategory === 'medical_records' && (
                         <MedicalRecordsSection 
                           user={user}
                           profile={profile}
                           onOpenAuth={() => setShowAuthModal(true)}
                         />
                       )}

                       {homeSubCategory === 'hospitals' && (
                         <div className="space-y-4">
                            {/* Location Filter Bar for Hospitals */}
                            <div className="space-y-1.5">
                               <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-500 tracking-wider px-1">
                                 <span className="flex items-center gap-1">
                                   <MapPin size={12} className="text-emerald-600" /> এলাকা নির্বাচন করুন:
                                 </span>
                                 {selectedLocation && (
                                   <button 
                                     onClick={() => setSelectedLocation(null)} 
                                     className="text-emerald-600 hover:underline text-[9px] font-bold"
                                   >
                                     সকল এলাকা দেখুন
                                   </button>
                                 )}
                               </div>
                               <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                                   {[
                                     { id: 'all', label: 'সকল এলাকা' },
                                     { id: 'নীলফামারী', label: 'নীলফামারী সদর' },
                                     { id: 'ডোমার', label: 'ডোমার' },
                                     { id: 'রংপুর', label: 'রংপুর' },
                                     { id: 'সৈয়দপুর', label: 'সৈয়দপুর' },
                                     { id: 'ডিমলা', label: 'ডিমলা' },
                                     { id: 'জলঢাকা', label: 'জলঢাকা' },
                                     { id: 'কিশোরগঞ্জ', label: 'কিশোরগঞ্জ' },
                                     { id: 'দেবিগঞ্জ', label: 'দেবিগঞ্জ' },
                                   ].map(loc => {
                                     const isSelected = loc.id === 'all' ? selectedLocation === null : selectedLocation === loc.id;
                                     return (
                                       <button
                                         key={loc.id}
                                         onClick={() => setSelectedLocation(loc.id === 'all' ? null : (selectedLocation === loc.id ? null : loc.id))}
                                         className={`px-3.5 py-1.5 rounded-xl text-[10px] font-black tracking-tight whitespace-nowrap transition-all border-2 flex items-center gap-1 ${
                                           isSelected 
                                             ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-100 scale-105' 
                                             : 'bg-white text-slate-700 border-slate-100 hover:border-slate-300'
                                         }`}
                                       >
                                         <span>📍</span>
                                         {loc.label}
                                       </button>
                                     );
                                   })}
                               </div>
                            </div>

                            {filteredHospitals.length === 0 ? (
                              <Card className="p-8 text-center text-slate-400 font-bold text-xs space-y-3">
                                <p>এই এলাকায় কোনো হাসপাতাল বা ক্লিনিক পাওয়া যায়নি।</p>
                                {selectedLocation && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedLocation(null)}
                                    className="inline-flex items-center gap-1 bg-emerald-600 text-white text-[11px] font-black px-3.5 py-2 rounded-xl shadow hover:bg-emerald-700 transition-all mx-auto"
                                  >
                                    📍 সব এলাকার হাসপাতাল দেখুন
                                  </button>
                                )}
                              </Card>
                            ) : (
                              filteredHospitals.map(c => (
                               <Card key={c.id} className="p-0 overflow-hidden relative cursor-pointer group shadow-lg" onClick={() => { 
                                 setSelectedHospitalId(c.id); 
                                 setHomeSubCategory('doctors'); 
                                 setSearchTerm('');
                                 setSelectedSpecialty(null);
                                 setSelectedDay(null);
                               }}>
                                  <img src={c.image} className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-500" alt={c.name} />
                                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent p-6 text-white">
                                     <div className="flex justify-between items-end">
                                       <div>
                                         <h4 className="font-black text-base uppercase tracking-tight">{c.name}</h4>
                                         <p className="text-[10px] font-bold uppercase opacity-80 mt-1">{c.address}</p>
                                       </div>
                                       <div className="bg-blue-600 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg flex items-center gap-2">
                                         View Doctors <ArrowRight size={12} />
                                       </div>
                                     </div>
                                  </div>
                                  <div className="absolute top-4 right-4 bg-white/20 backdrop-blur-md px-3 py-1 rounded-full text-[9px] font-black text-white border border-white/20" onClick={(e) => { e.stopPropagation(); navigate(`/hospitals/${slugify(c.name)}`); }}>
                                    Full Profile
                                  </div>
                               </Card>
                              ))
                            )}
                         </div>
                       )}

                       {homeSubCategory === 'emergency' && (
                         <div className="space-y-6">
                           {/* WhatsApp Emergency Service Order Banner */}
                           <div className="bg-gradient-to-r from-emerald-600 via-teal-700 to-slate-900 rounded-3xl p-4 sm:p-5 text-white shadow-lg border border-emerald-400/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
                             <div className="flex items-center gap-3">
                               <div className="w-11 h-11 bg-white/20 rounded-2xl flex items-center justify-center text-2xl shrink-0 shadow-inner">
                                 💬
                               </div>
                               <div className="space-y-0.5">
                                 <div className="flex items-center gap-2">
                                   <span className="bg-emerald-400 text-slate-950 font-black text-[9px] px-2 py-0.5 rounded-md uppercase">Nilpha.com হোয়াটসঅ্যাপ সার্ভিস</span>
                                   <span className="text-xs font-black text-white">জরুরী সেবা সরাসরি অর্ডার করুন</span>
                                 </div>
                                 <p className="text-[11px] text-emerald-100 font-medium">
                                   অ্যাম্বুলেন্স, অক্সিজেন সিলিন্ডার বা হোম নার্সিং সেবার দ্রুত বুকিং ফর্ম পূরণ করে WhatsApp-এ পাঠান।
                                 </p>
                               </div>
                             </div>
                             <button
                               onClick={() => handleOpenServiceWhatsAppOrder('emergency')}
                               className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white font-black text-xs rounded-xl shadow-md active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                             >
                               <span>💬</span>
                               <span>জরুরি সেবা অর্ডার ফর্ম</span>
                             </button>
                           </div>

                           {/* Emergency Blood Support Quick Action Banner */}
                           <div className="bg-gradient-to-r from-red-600 via-rose-700 to-slate-900 rounded-3xl p-4 sm:p-5 text-white shadow-lg border border-red-400/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
                             <div className="flex items-center gap-3">
                               <div className="w-11 h-11 bg-white/20 rounded-2xl flex items-center justify-center text-2xl shrink-0 shadow-inner">
                                 🩸
                               </div>
                               <div className="space-y-0.5">
                                 <div className="flex items-center gap-2">
                                   <span className="bg-amber-400 text-slate-950 font-black text-[9px] px-2 py-0.5 rounded-md uppercase">জরুরি রক্ত প্রয়োজন?</span>
                                   <span className="text-xs font-black text-white">রক্তদাতা ডিরেক্টরি ও ডোনার লিস্ট</span>
                                 </div>
                                 <p className="text-[11px] text-red-100 font-medium">
                                   A, B, O, AB (+ ও -) সকল গ্রুপের স্বেচ্ছাসেবী রক্তদাতাদের সরাসরি কল করুন।
                                 </p>
                               </div>
                             </div>
                             <button
                               onClick={() => {
                                 setHomeSubCategory('blood_donation');
                                 const el = document.getElementById('blood-donation-section');
                                 if (el) el.scrollIntoView({ behavior: 'smooth' });
                               }}
                               className="px-4 py-2 bg-white hover:bg-rose-50 text-red-700 font-black text-xs rounded-xl shadow-md active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                             >
                               🩸 ব্লাড ডোনেট পোর্টাল খুলুন
                             </button>
                           </div>

                           {/* Dynamic Premium Ambulance Service Calculator & Fixed Routes */}
                           <AmbulanceCalculator
                             hotline={HOTLINE_CONTACT}
                             onAddToCart={(item) => toggleCartItem(item)}
                             onDirectCheckout={(item) => {
                               toggleCartItem(item);
                               setTimeout(startCheckout, 100);
                             }}
                           />

                           {/* Home Nursing Care Services Section */}
                           <HomeNursingCare
                             hotline={HOTLINE_CONTACT}
                             cart={cart}
                             onAddToCart={(item) => toggleCartItem(item)}
                             onDirectCheckout={(item) => {
                               toggleCartItem(item);
                               setTimeout(startCheckout, 100);
                             }}
                           />

                           {/* Emergency Core Services Grid */}
                           <div className="space-y-3">
                             <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                               <span className="w-2 h-2 rounded-full bg-red-600" />
                               জরুরি সার্ভিসসমূহ (Home Health Services)
                             </h3>
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                               {EMERGENCY_SERVICES.map((serv) => {
                                 const inCart = cart.some(i => i.id === serv.id);
                                 return (
                                   <Card 
                                     key={serv.id} 
                                     className={`p-4 border-2 transition-all flex items-center justify-between gap-3 ${inCart ? 'border-red-500 bg-red-50/50' : 'border-slate-100 hover:border-slate-200'}`}
                                   >
                                     <div className="flex items-center gap-3">
                                       <div className="w-12 h-12 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center text-2xl shrink-0 shadow-sm">
                                         {serv.icon}
                                       </div>
                                       <div>
                                         <h4 className="font-black text-xs text-slate-800">{serv.name}</h4>
                                         <p className="text-[10px] font-bold text-slate-400 mt-0.5">{serv.description}</p>
                                         <p className="text-xs font-black text-red-600 mt-1">৳{serv.price} BDT</p>
                                       </div>
                                     </div>
                                     <button
                                       onClick={() => toggleCartItem({ id: serv.id, name: serv.name, price: serv.price, type: 'emergency' })}
                                       className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-tight shrink-0 transition-all ${
                                         inCart 
                                           ? 'bg-red-600 text-white shadow-md' 
                                           : 'bg-slate-100 text-slate-700 hover:bg-red-600 hover:text-white'
                                       }`}
                                     >
                                       {inCart ? 'যোগ হয়েছে ✓' : '+ বুক করুন'}
                                     </button>
                                   </Card>
                                 );
                               })}
                             </div>
                           </div>

                           {/* Oxygen Support Component with 3-day and 6-day duration plans */}
                           <OxygenSupportCard
                             hotline={HOTLINE_CONTACT}
                             cart={cart}
                             onAddToCart={(item) => toggleCartItem(item)}
                             onDirectCheckout={(item) => {
                               toggleCartItem(item);
                               setTimeout(startCheckout, 100);
                             }}
                           />
                         </div>
                       )}

                       {homeSubCategory === 'govt_health' && (
                         <GovtHealthPortal onBackToHome={() => setHomeSubCategory('doctors')} />
                       )}

                       {homeSubCategory === 'labtests' && (
                         <div className="space-y-5 text-left">
                           <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-purple-800 text-white p-6 rounded-3xl shadow-xl space-y-2 relative overflow-hidden">
                             <div className="absolute right-3 -bottom-4 opacity-15 text-white pointer-events-none">
                               <Microscope size={120} />
                             </div>
                             {!isLabTestsServiceEnabled && (
                               <div className="bg-rose-950/90 text-white p-3.5 rounded-2xl border border-rose-500/50 mb-3 space-y-1 relative z-20 shadow-lg">
                                 <div className="inline-flex items-center gap-1.5 bg-rose-500/30 text-rose-200 border border-rose-400/30 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider">
                                   <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping" />
                                   সার্ভিস নোটিশ (Service Disabled)
                                 </div>
                                 <p className="text-xs font-bold text-rose-100">
                                   🛑 ল্যাব ও ডায়াগনস্টিক টেস্ট সেবা এডমিন প্যানেল থেকে সাময়িকভাবে বন্ধ (OFF) রাখা হয়েছে।
                                 </p>
                               </div>
                             )}
                             <div className="relative z-10">
                               <div className="inline-flex items-center gap-1.5 bg-white/20 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest backdrop-blur-md mb-2">
                                 ✨ অনলাইন ল্যাব ও ডায়াগনস্টিক সার্ভিস
                               </div>
                               <h3 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                                 <Microscope size={22} className="text-blue-300" /> প্যাথলজিক্যাল টেস্ট, এক্স-রে ও আল্ট্রাসোনোগ্রাম (USG)
                               </h3>
                               <p className="text-xs font-medium opacity-90 leading-relaxed max-w-xl mt-1">
                                 নির্ভুল প্যাথলজি পরীক্ষা, ডিজিটাল এক্স-রে ও আল্ট্রাসোনোগ্রাম টেস্টের রেট তালিকা দেখুন। সরাসরি পছন্দমত টেস্ট বেছে বুক করুন এবং বিকাশ/নগদে অনলাইনে পরিশোধ করুন।
                               </p>
                               <div className="mt-3 bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/20 text-xs text-blue-50 font-medium space-y-1">
                                 <div className="flex items-center gap-1.5 font-black text-amber-300">
                                   <span>🏥</span>
                                   <span>হাসপাতাল চয়েস ও রিপোর্ট ডেলিভারি নোটিশ:</span>
                                 </div>
                                 <p className="text-[11px] leading-relaxed text-blue-100">
                                   টেস্ট অর্ডার করার সময় আপনার পছন্দের হাসপাতাল সিলেক্ট করতে পারবেন। <span className="font-bold text-amber-200">পপুলার ডায়াগনস্টিক সেন্টার (রংপুর)</span> অথবা <span className="font-bold text-amber-200">ঢাকা প্রাভা হেলথ কেয়ার (ঢাকা)</span> থেকে রিপোর্ট করাতে ৩ থেকে ৫ দিন সময় লাগবে।
                                 </p>
                               </div>

                               <div className="mt-4 pt-3 border-t border-white/20 flex flex-wrap items-center justify-between gap-3">
                                 <div className="text-xs text-blue-100 font-medium">
                                   📸 প্রেসক্রিপশন বা টেস্টের ছবি সরাসরি হোয়াটসঅ্যাপে পাঠিয়ে অর্ডার করতে চান?
                                 </div>
                                 <button
                                   onClick={() => handleOpenServiceWhatsAppOrder('labtests')}
                                   className="bg-emerald-500 hover:bg-emerald-400 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-md flex items-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                                 >
                                   <span>💬</span>
                                   <span>হোয়াটসঅ্যাপে টেস্ট অর্ডার ফর্ম</span>
                                 </button>
                               </div>
                             </div>
                           </div>

                           {/* Category Filter Pills */}
                           <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                             {[
                               { id: 'all', label: '📋 সকল টেস্ট' },
                               { id: 'Pathology', label: '🧪 প্যাথলজি ও রক্ত' },
                               { id: 'X-Ray', label: '🩻 ডিজিটাল এক্স-রে' },
                               { id: 'Ultrasonogram', label: '🖥️ আল্ট্রাসোনোগ্রাম (USG)' },
                               { id: 'ECG & Echo', label: '💓 ইসিজি ও ইকো' },
                             ].map(cat => (
                               <button
                                 key={cat.id}
                                 onClick={() => setSelectedTestCategory(cat.id)}
                                 className={`px-4 py-2 rounded-2xl text-xs font-black shrink-0 transition-all active:scale-95 flex items-center gap-1.5 ${
                                   selectedTestCategory === cat.id
                                     ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                                     : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                                 }`}
                               >
                                 {cat.label}
                               </button>
                             ))}
                           </div>

                           {filteredLabTests.length === 0 ? (
                             <Card className="p-10 text-center font-bold text-xs space-y-3 bg-white border border-slate-100 shadow-sm">
                               <div className="text-3xl">
                                 {!isLabTestsServiceEnabled ? '🛑' : '🔬'}
                               </div>
                               <div className="space-y-1">
                                 <p className="text-sm font-black text-slate-700">
                                   {!isLabTestsServiceEnabled
                                     ? 'ল্যাব টেস্ট সেবা এডমিন প্যানেল থেকে বন্ধ (OFF) রাখা হয়েছে।'
                                     : 'বর্তমানে এই ক্যাটাগরিতে কোনো টেস্ট উপলব্ধ নেই।'}
                                 </p>
                                 <p className="text-[11px] text-slate-400 font-normal">
                                   {!isLabTestsServiceEnabled
                                     ? 'এডমিন প্যানেল থেকে টেস্ট চালু (ON) করলে পুনরায় প্রদর্শিত হবে।'
                                     : 'অন্য কোনো ক্যাটাগরি বেছে নিন অথবা পরবর্তীতে চেক করুন।'}
                                 </p>
                               </div>
                             </Card>
                           ) : (
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                               {filteredLabTests.map(t => {
                                 const inCart = cart.some(i => i.id === t.id);
                                 const finalPrice = t.discountPrice || t.price;
                                 const hasDiscount = !!t.discountPrice && t.discountPrice < t.price;
                                 const isTestActive = t.isActive !== false && isLabTestsServiceEnabled;
                                 const categoryLabel = 
                                   t.category === 'X-Ray' ? '🩻 ডিজিটাল এক্স-রে' :
                                   t.category === 'Ultrasonogram' ? '🖥️ আল্ট্রাসোনোগ্রাম (USG)' :
                                   t.category === 'ECG & Echo' ? '💓 ইসিজি ও ইকো' : '🧪 প্যাথলজি';

                                 return (
                                   <Card key={t.id} className={`p-4 border transition-all flex flex-col justify-between space-y-3 ${
                                     isTestActive ? 'border-slate-100 hover:border-blue-200 hover:shadow-md' : 'border-rose-100 bg-rose-50/20'
                                   }`}>
                                     <div className="space-y-1.5">
                                       <div className="flex items-center justify-between gap-2">
                                         <span className="text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                                           {categoryLabel}
                                         </span>
                                         <div className="flex items-center gap-1.5">
                                           {t.isActive === false && (
                                             <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                                               🔴 বন্ধ (OFF)
                                             </span>
                                           )}
                                           {hasDiscount && (
                                             <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                               ৳{t.price - t.discountPrice!} ছাড়!
                                             </span>
                                           )}
                                         </div>
                                       </div>

                                       <h4 className="font-black text-sm text-slate-800 leading-snug">{t.name}</h4>
                                       <p className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                                         🏥 {t.hospital_name || 'JB Diagnostic & Consultation Center'}
                                       </p>
                                       {t.description && (
                                         <p className="text-[10px] font-medium text-slate-400 italic bg-slate-50 p-2 rounded-xl border border-slate-100/80">
                                           ℹ️ {t.description}
                                         </p>
                                       )}
                                     </div>

                                     <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                       <div>
                                         <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">টেস্ট ফি:</p>
                                         <div className="flex items-baseline gap-1.5">
                                           <span className="text-sm font-black text-emerald-600">৳{finalPrice} BDT</span>
                                           {hasDiscount && (
                                             <span className="text-xs text-slate-400 line-through font-bold">৳{t.price}</span>
                                           )}
                                         </div>
                                       </div>

                                       <div className="flex items-center gap-1.5">
                                         <button
                                           type="button"
                                           disabled={!isTestActive}
                                           onClick={() => toggleCartItem({ id: t.id, name: t.name, price: finalPrice, type: 'test', category: t.category })}
                                           className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${
                                             !isTestActive
                                               ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                               : inCart ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                           }`}
                                         >
                                           {!isTestActive ? 'বন্ধ রয়েছে' : inCart ? 'কার্টে আছে ✓' : '+ কার্টে যোগ'}
                                         </button>

                                         <button
                                           type="button"
                                           disabled={!isTestActive}
                                           onClick={() => {
                                             if (!patientName && profile?.full_name) setPatientName(profile.full_name);
                                             if (!contactPhone && profile?.phone) setContactPhone(profile.phone);
                                             const labBreakdown = buildLabOrderItemsWithTubes([
                                               {
                                                 id: t.id,
                                                 name: t.name,
                                                 price: finalPrice,
                                                 quantity: 1,
                                                 category: t.category || 'Pathology'
                                               }
                                             ]);
                                             const itemNames = labBreakdown.itemsWithTubes
                                               .map(i => `${i.name} (৳${i.price})`)
                                               .join(', ');
                                             setShowPayment({
                                               show: true,
                                               amount: labBreakdown.combinedTotal,
                                               item: itemNames,
                                               shipping: 0,
                                               isTest: true,
                                               hospitalName: t.hospital_name || 'JB Diagnostic Center',
                                               items: labBreakdown.itemsWithTubes
                                             });
                                           }}
                                           className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-1 ${
                                             !isTestActive
                                               ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                               : 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20 active:scale-95'
                                           }`}
                                         >
                                           💳 পেমেন্ট সহ বুকিং
                                         </button>
                                       </div>
                                     </div>
                                   </Card>
                                 );
                               })}
                             </div>
                           )}
                         </div>
                       )}

                       {/* Floating Cart Action Bar */}
                       {cart.length > 0 && (() => {
                         const testCartItems = cart.filter(c => c.type === 'test');
                         const cartTubes = calculateRequiredLabTubes(
                           testCartItems.map(c => ({ id: c.id, name: c.name, category: c.category || 'Pathology' }))
                         );
                         const cartTubesTotal = cartTubes.reduce((s, tb) => s + tb.price * tb.quantity, 0);
                         const cartCombinedTotal = cart.reduce((s, i) => s + i.price, 0) + cartTubesTotal;
                         return (
                           <div className="fixed bottom-24 left-4 right-4 md:left-auto md:right-8 md:w-[420px] z-40 bg-slate-900 text-white p-4 rounded-3xl shadow-2xl border border-slate-700 space-y-2.5 animate-in slide-in-from-bottom-5">
                             {cartTubes.length > 0 && (
                               <div className="bg-indigo-950/90 border border-indigo-700/70 rounded-2xl px-3 py-2 space-y-1">
                                 <p className="text-[9px] font-black text-indigo-300 uppercase tracking-wider">
                                   🧪 অটো স্যাম্পল টিউব ও কন্টেইনার (প্রতি ধরনে ১টি):
                                 </p>
                                 <div className="flex flex-wrap gap-1.5">
                                   {cartTubes.map(tb => (
                                     <span key={tb.key} className="inline-flex items-center gap-1 bg-indigo-900/90 text-indigo-100 border border-indigo-500/40 px-2 py-0.5 rounded-lg text-[10px] font-bold">
                                       {tb.name} • ৳{tb.price}
                                     </span>
                                   ))}
                                 </div>
                               </div>
                             )}
                             <div className="flex items-center justify-between gap-2">
                               <div>
                                 <p className="text-[9px] text-slate-400 font-black uppercase tracking-wider">
                                   বাছাইকৃত আইটেম ({cart.length}টি{cartTubes.length > 0 ? ` + ${cartTubes.length}টি টিউব` : ''})
                                 </p>
                                 <p className="text-base font-black text-emerald-400 mt-0.5">
                                   ৳{cartCombinedTotal} BDT
                                   {cartTubesTotal > 0 && (
                                     <span className="text-[10px] font-bold text-indigo-300 ml-1.5">
                                       (টিউব ৳{cartTubesTotal} সহ)
                                     </span>
                                   )}
                                 </p>
                               </div>
                               <div className="flex items-center gap-2 shrink-0">
                                 <button
                                   onClick={() => setCart([])}
                                   className="px-3 py-2 bg-slate-800 text-slate-400 hover:text-white rounded-xl text-[10px] font-bold"
                                 >
                                   রিসেট
                                 </button>
                                 <button
                                   onClick={startCheckout}
                                   className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-xl shadow-lg flex items-center gap-1.5 active:scale-95 transition-all"
                                 >
                                   চেকআউট করুন <ArrowRight size={14} />
                                 </button>
                               </div>
                             </div>
                           </div>
                         );
                       })()}
                    </div>
                  </div>
                )}

                {activeTab === 'profile' && (
                  <div className="animate-in slide-in-from-bottom-5 space-y-6">
                    {/* Top Logout Toolbar & Header View */}
                    <div className="flex justify-between items-center bg-rose-50 border border-rose-100 p-3 px-5 rounded-2xl">
                      <p className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                        <span>👤</span> আপনার প্রোফাইল নিয়ন্ত্রণ প্যানেল
                      </p>
                      <button
                        onClick={logout}
                        className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl shadow-md active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
                        title="সহজে লগ আউট করুন"
                      >
                        <LogOut size={14} />
                        <span>লগ আউট (Logout)</span>
                      </button>
                    </div>

                    {/* Profile Header View */}
                    <Card className="flex flex-col sm:flex-row items-start sm:items-center gap-5 p-6 sm:p-8 bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 border-none text-left shadow-sm">
                       <div className="w-16 h-16 bg-blue-600 rounded-[22px] flex items-center justify-center text-white text-3xl font-black shrink-0 shadow-md">
                         {profile?.full_name?.[0] || '👤'}
                       </div>
                       <div className="flex-1 w-full space-y-1">
                          <div className="flex items-center justify-between sm:justify-start gap-2.5 flex-wrap">
                            <h4 className="font-black text-xl text-slate-800 tracking-tight">{profile?.full_name}</h4>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => setShowQuizModal(true)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-black text-[11px] rounded-full shadow-md hover:shadow-lg active:scale-95 transition-all cursor-pointer border border-purple-300/40"
                                title="ডেইলি ইউটিউব কুইজ প্রতিযোগিতা এন্ট্রি বা সাবমিট করুন"
                              >
                                <span className="text-sm">📺</span>
                                <span>কুইজ এন্ট্রি / সাবমিট</span>
                                {allQuizzes.length > 0 && (
                                  <span className="bg-red-500 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full animate-pulse ml-0.5">
                                    {allQuizzes.length}
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>
                          <p className="text-[10px] text-blue-600 uppercase font-black tracking-widest opacity-70">
                            {profile?.role === UserRole.EMPLOYEE ? `কর্মচারী / স্টাফ (${profile.designation || 'মেডিকেল এসিস্ট্যান্ট'}) • কোড: ${profile.referral_code || ''}` : profile?.role === UserRole.RURAL_DOCTOR ? 'পল্লী চিকিৎসক (Rural Doctor)' : profile?.role || 'পেশেন্ট'}
                          </p>
                          {profile?.phone && <p className="text-[11px] text-slate-500 font-bold mt-0.5">📱 {profile.phone}</p>}
                       </div>
                    </Card>

                    {/* Employee Portal Access Card */}
                    {profile?.role === UserRole.EMPLOYEE && (
                      <div className="bg-gradient-to-r from-violet-900 to-indigo-900 text-white p-5 rounded-[28px] shadow-lg flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <span className="text-[10px] font-black text-violet-300 uppercase tracking-wider block">স্টাফ অ্যাক্সেস ড্যাশবোর্ড</span>
                          <h4 className="text-base font-black">💼 স্টাফ ওয়ার্কস্পেস ও পোর্টাল</h4>
                          <p className="text-xs text-violet-200 mt-0.5">এডমিন কর্তৃক নির্ধারিত অনুমোদিত সুবিধাসমূহ পরিচালনা করতে পোর্টাল খুলুন</p>
                        </div>
                        <button
                          onClick={() => setActiveTab('staff_portal')}
                          className="bg-white text-violet-900 hover:bg-violet-50 font-black text-xs px-4 py-2.5 rounded-2xl shadow-md transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          পোর্টালে যান →
                        </button>
                      </div>
                    )}

                    {/* ORGANIZED USER PROFILE INFO + COMPLETE DOCTOR & ORDER HISTORY HUB */}
                    {(() => {
                      const upcomingAppointments = userAppointments.filter(
                        a => a.status !== 'visited' && a.status !== 'absent'
                      );
                      const visitedAppointments = userAppointments.filter(a => a.status === 'visited');
                      const filteredProfileApps =
                        profileAppFilter === 'upcoming'
                          ? upcomingAppointments
                          : profileAppFilter === 'visited'
                            ? visitedAppointments
                            : userAppointments;

                      const medProductOrders = allOrders.filter(
                        o => o.order_type === 'medicine' || o.order_type === 'accessory'
                      );
                      const testServiceOrders = allOrders.filter(
                        o => o.order_type === 'lab_test' || o.order_type === 'service' || (!o.order_type)
                      );
                      const filteredProfileOrders =
                        profileOrderFilter === 'medicine_product'
                          ? medProductOrders
                          : profileOrderFilter === 'test_service'
                            ? testServiceOrders
                            : allOrders;

                      const activeCardSub =
                        (profile as any)?.active_subscription ||
                        userSubscriptionsList.find(s => s.status === 'approved') ||
                        userSubscriptionsList[0] ||
                        null;

                      const fullAddressText = [
                        profile?.village,
                        profile?.union,
                        profile?.upazila,
                        profile?.district
                      ]
                        .filter(Boolean)
                        .join(', ');

                      return (
                        <div className="space-y-5 text-left">
                          {/* 1. Complete Registered User Information Card (with Inline Edit) */}
                          <div className="bg-white rounded-[30px] p-5 sm:p-6 border border-slate-200/80 shadow-sm space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                              <div>
                                <span className="text-[10px] font-black uppercase text-blue-600 tracking-wider block">
                                  নিবন্ধিত রোগী ও ব্যবহারকারীর সম্পূর্ণ তথ্য
                                </span>
                                <h3 className="text-base font-black text-slate-900 flex items-center gap-2 mt-0.5">
                                  <User size={18} className="text-blue-600" /> ব্যক্তিগত প্রোফাইল ও ঠিকানা
                                </h3>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isEditingProfile) {
                                    setEditProfileData({
                                      full_name: profile?.full_name || '',
                                      phone: profile?.phone || '',
                                      district: profile?.district || '',
                                      upazila: profile?.upazila || '',
                                      union: profile?.union || '',
                                      village: profile?.village || ''
                                    });
                                  }
                                  setIsEditingProfile(!isEditingProfile);
                                }}
                                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer"
                              >
                                <Edit3 size={13} />
                                {isEditingProfile ? 'বাতিল করুন' : 'তথ্য আপডেট করুন'}
                              </button>
                            </div>

                            {isEditingProfile ? (
                              <form onSubmit={handleSaveProfileInfo} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="text-[10px] font-black text-slate-500 uppercase">পূর্ণ নাম</label>
                                  <input
                                    type="text"
                                    required
                                    value={editProfileData.full_name}
                                    onChange={e => setEditProfileData(p => ({ ...p, full_name: e.target.value }))}
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-black text-slate-500 uppercase">মোবাইল নম্বর</label>
                                  <input
                                    type="tel"
                                    value={editProfileData.phone}
                                    onChange={e => setEditProfileData(p => ({ ...p, phone: e.target.value }))}
                                    placeholder="017xxxxxxxx"
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-black text-slate-500 uppercase">জেলা</label>
                                  <input
                                    type="text"
                                    value={editProfileData.district}
                                    onChange={e => setEditProfileData(p => ({ ...p, district: e.target.value }))}
                                    placeholder="যেমন: নীলফামারী"
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-black text-slate-500 uppercase">উপজেলা</label>
                                  <input
                                    type="text"
                                    value={editProfileData.upazila}
                                    onChange={e => setEditProfileData(p => ({ ...p, upazila: e.target.value }))}
                                    placeholder="যেমন: নীলফামারী সদর"
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-black text-slate-500 uppercase">ইউনিয়ন / পৌরসভা</label>
                                  <input
                                    type="text"
                                    value={editProfileData.union}
                                    onChange={e => setEditProfileData(p => ({ ...p, union: e.target.value }))}
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-black text-slate-500 uppercase">গ্রাম / পাড়া / বাড়ি</label>
                                  <input
                                    type="text"
                                    value={editProfileData.village}
                                    onChange={e => setEditProfileData(p => ({ ...p, village: e.target.value }))}
                                    className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                                  />
                                </div>
                                <div className="sm:col-span-2 flex justify-end pt-1">
                                  <button
                                    type="submit"
                                    disabled={isSavingProfileEdit}
                                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
                                  >
                                    {isSavingProfileEdit ? 'সংরক্ষণ হচ্ছে...' : '✓ পরিবর্তন সংরক্ষণ করুন'}
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                                  <span className="text-[10px] text-slate-400 font-black uppercase block">পূর্ণ নাম</span>
                                  <span className="font-black text-slate-900">{profile?.full_name || 'উল্লেখ নেই'}</span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                                  <span className="text-[10px] text-slate-400 font-black uppercase block">মোবাইল নম্বর</span>
                                  <span className="font-mono font-black text-blue-700">{profile?.phone || 'যোগ করা নেই'}</span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                                  <span className="text-[10px] text-slate-400 font-black uppercase block">নিবন্ধনের তারিখ</span>
                                  <span className="font-bold text-slate-800">
                                    {profile?.created_at ? new Date(profile.created_at).toLocaleDateString('bn-BD', { year: 'numeric', month: 'long', day: 'numeric' }) : 'নিবন্ধিত অ্যাকাউন্ট'}
                                  </span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 sm:col-span-2">
                                  <span className="text-[10px] text-slate-400 font-black uppercase block">ঠিকানা (গ্রাম / ইউনিয়ন / উপজেলা / জেলা)</span>
                                  <span className="font-bold text-slate-800">{fullAddressText || 'ঠিকানা যোগ করা নেই — উপরে "তথ্য আপডেট করুন" থেকে লিখুন'}</span>
                                </div>
                                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                                  <span className="text-[10px] text-slate-400 font-black uppercase block">হেলথ কার্ড ও রেফার কোড</span>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    {profile?.referral_code && (
                                      <span className="font-mono text-[11px] font-black bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-lg border border-indigo-200">
                                        {profile.referral_code}
                                      </span>
                                    )}
                                    {activeCardSub ? (
                                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${activeCardSub.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                        {activeCardSub.status === 'pending' ? '⏳ কার্ড পেন্ডিং' : `✓ কার্ড: ${activeCardSub.card_number || 'সক্রিয়'}`}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-bold text-slate-500">সাধারণ সদস্য</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* 2. Quick Stats Overview & Interactive History Switcher */}
                          <div className="bg-white rounded-[30px] p-5 sm:p-6 border border-slate-200/80 shadow-sm space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <span className="text-[10px] font-black uppercase text-emerald-600 tracking-wider block">
                                  রোগীর সম্পূর্ণ চিকিৎসা ও অর্ডার রেকর্ড
                                </span>
                                <h3 className="text-base sm:text-lg font-black text-slate-900">
                                  📋 আমার ডাক্তার সিরিয়াল, ভিজিট ও পণ্য/ঔষধ অর্ডার হিস্ট্রি
                                </h3>
                              </div>
                            </div>

                            {/* 4 Summary Stat Tiles */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <button
                                type="button"
                                onClick={() => { setProfileHistoryTab('appointments'); setProfileAppFilter('upcoming'); }}
                                className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-left hover:shadow-xs transition-all cursor-pointer"
                              >
                                <p className="text-[10px] font-black text-amber-800 uppercase">📅 আসন্ন ডাক্তার ভিজিট</p>
                                <p className="text-xl font-black text-amber-950 mt-1">{upcomingAppointments.length} টি</p>
                                <p className="text-[10px] font-bold text-amber-700">কবে দেখাবেন</p>
                              </button>
                              <button
                                type="button"
                                onClick={() => { setProfileHistoryTab('appointments'); setProfileAppFilter('visited'); }}
                                className="p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-left hover:shadow-xs transition-all cursor-pointer"
                              >
                                <p className="text-[10px] font-black text-emerald-800 uppercase">✅ দেখানো সম্পন্ন</p>
                                <p className="text-xl font-black text-emerald-950 mt-1">{visitedAppointments.length} বার</p>
                                <p className="text-[10px] font-bold text-emerald-700">কবে দেখিয়েছেন</p>
                              </button>
                              <button
                                type="button"
                                onClick={() => { setProfileHistoryTab('orders'); setProfileOrderFilter('medicine_product'); }}
                                className="p-3.5 rounded-2xl bg-sky-50/90 border border-sky-200 text-left hover:shadow-xs transition-all cursor-pointer"
                              >
                                <p className="text-[10px] font-black text-sky-800 uppercase">💊 ঔষধ ও পণ্য অর্ডার</p>
                                <p className="text-xl font-black text-sky-950 mt-1">{medProductOrders.length} টি</p>
                                <p className="text-[10px] font-bold text-sky-700">মেডিসিন ও এক্সেসরিজ</p>
                              </button>
                              <button
                                type="button"
                                onClick={() => { setProfileHistoryTab('orders'); setProfileOrderFilter('test_service'); }}
                                className="p-3.5 rounded-2xl bg-indigo-50/90 border border-indigo-200 text-left hover:shadow-xs transition-all cursor-pointer"
                              >
                                <p className="text-[10px] font-black text-indigo-800 uppercase">🧪 টেস্ট ও অন্যান্য সেবা</p>
                                <p className="text-xl font-black text-indigo-950 mt-1">{testServiceOrders.length} টি</p>
                                <p className="text-[10px] font-bold text-indigo-700">প্যাথলজি ও হোম কেয়ার</p>
                              </button>
                            </div>

                            {/* History Navigation Tabs */}
                            <div className="flex flex-wrap gap-2 bg-slate-100 p-1.5 rounded-2xl">
                              {[
                                { id: 'overview', label: '✨ সব হিস্ট্রি একসাথে' },
                                { id: 'appointments', label: `🩺 ডাক্তার সিরিয়াল (${userAppointments.length})` },
                                { id: 'orders', label: `📦 অর্ডার হিস্ট্রি (${allOrders.length})` },
                                { id: 'prescriptions', label: `📄 প্রেসক্রিপশন (${allPrescriptions.length})` }
                              ].map(tabItem => (
                                <button
                                  key={tabItem.id}
                                  type="button"
                                  onClick={() => setProfileHistoryTab(tabItem.id as any)}
                                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                                    profileHistoryTab === tabItem.id
                                      ? 'bg-white text-blue-700 shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {tabItem.label}
                                </button>
                              ))}
                            </div>

                            {/* DOCTOR APPOINTMENTS & VISIT SCHEDULE SECTION */}
                            {(profileHistoryTab === 'overview' || profileHistoryTab === 'appointments') && (
                              <div className="space-y-3 pt-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                    <Stethoscope size={16} className="text-teal-600" />
                                    ডাক্তার সিরিয়াল ও সাক্ষাতের ইতিহাস ({filteredProfileApps.length} টি)
                                  </h4>
                                  <div className="flex flex-wrap gap-1.5">
                                    {[
                                      { id: 'all', label: `সব (${userAppointments.length})` },
                                      { id: 'upcoming', label: `📅 কবে দেখাবেন (${upcomingAppointments.length})` },
                                      { id: 'visited', label: `✅ কবে দেখিয়েছেন (${visitedAppointments.length})` }
                                    ].map(f => (
                                      <button
                                        key={f.id}
                                        type="button"
                                        onClick={() => setProfileAppFilter(f.id as any)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all ${
                                          profileAppFilter === f.id
                                            ? 'bg-teal-600 text-white border-teal-600'
                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        {f.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {filteredProfileApps.length === 0 ? (
                                  <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-2">
                                    <p className="text-xs font-bold text-slate-500">এই বিভাগে কোনো ডাক্তার অ্যাপয়েন্টমেন্ট পাওয়া যায়নি।</p>
                                    <button
                                      type="button"
                                      onClick={() => { setActiveTab('home'); setHomeSubCategory('doctors'); }}
                                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl cursor-pointer"
                                    >
                                      ডাক্তার খুঁজুন ও সিরিয়াল দিন
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    {filteredProfileApps.map((app, aIdx) => {
                                      const isVisited = app.status === 'visited';
                                      const isAbsent = app.status === 'absent';
                                      return (
                                        <div
                                          key={app.id || aIdx}
                                          className={`p-4 rounded-2xl border-l-4 border bg-slate-50/70 space-y-2.5 ${
                                            isVisited
                                              ? 'border-slate-200 border-l-emerald-500'
                                              : isAbsent
                                                ? 'border-slate-200 border-l-rose-500'
                                                : 'border-amber-200/80 border-l-amber-500 bg-amber-50/30'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div>
                                              <h5 className="text-sm font-black text-slate-900">
                                                👨‍⚕️ {app.doctor_name || 'বিশেষজ্ঞ ডাক্তার'}
                                              </h5>
                                              <p className="text-[11px] font-bold text-blue-700">
                                                {app.doctor_specialty || 'চিকিৎসা বিশেষজ্ঞ'}
                                                {app.clinic_name ? ` • 🏥 ${app.clinic_name}` : ''}
                                              </p>
                                            </div>
                                            <span
                                              className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${
                                                isVisited
                                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                  : isAbsent
                                                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                                                    : 'bg-amber-100 text-amber-900 border-amber-200'
                                              }`}
                                            >
                                              {isVisited
                                                ? `✅ ডাক্তার দেখিয়েছেন (${app.date || 'সম্পন্ন'})`
                                                : isAbsent
                                                  ? `❌ আসেননি / বাতিল (${app.date || ''})`
                                                  : `📅 কবে দেখাবেন: ${app.date || 'নির্ধারিত'}`}
                                            </span>
                                          </div>

                                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-bold text-slate-600 bg-white p-3 rounded-xl border border-slate-100">
                                            <p>
                                              🗓️ সাক্ষাতের তারিখ:{' '}
                                              <span className="text-slate-900 font-black">{app.date || 'উল্লেখ নেই'}</span>
                                            </p>
                                            <p>
                                              🏷️ ধরন:{' '}
                                              <span className="text-indigo-700">
                                                {app.booking_type === 'live_consultation' ? 'অনলাইন লাইভ' : 'চেম্বার সিরিয়াল'}
                                              </span>
                                            </p>
                                            <p>
                                              💰 ভিজিট ফি:{' '}
                                              <span className="text-emerald-700 font-black">
                                                {app.consultation_fee ? `৳${app.consultation_fee}` : 'চেম্বারে নির্ধারিত'}
                                              </span>
                                            </p>
                                            {app.problems && (
                                              <p className="sm:col-span-3 text-slate-700">
                                                🩺 রোগীর সমস্যা: <span className="font-medium">{app.problems}</span>
                                              </p>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* ORDERS HISTORY SECTION (MEDICINES, PRODUCTS, LAB TESTS & SERVICES) */}
                            {(profileHistoryTab === 'overview' || profileHistoryTab === 'orders') && (
                              <div className="space-y-3 pt-2 border-t border-slate-100">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                    <Package size={16} className="text-sky-600" />
                                    ঔষধ, পণ্য ও প্যাথলজিক্যাল টেস্ট অর্ডার হিস্ট্রি ({filteredProfileOrders.length} টি)
                                  </h4>
                                  <div className="flex flex-wrap gap-1.5">
                                    {[
                                      { id: 'all', label: `সব অর্ডার (${allOrders.length})` },
                                      { id: 'medicine_product', label: `💊 ঔষধ ও পণ্য (${medProductOrders.length})` },
                                      { id: 'test_service', label: `🧪 টেস্ট ও সেবা (${testServiceOrders.length})` }
                                    ].map(f => (
                                      <button
                                        key={f.id}
                                        type="button"
                                        onClick={() => setProfileOrderFilter(f.id as any)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all ${
                                          profileOrderFilter === f.id
                                            ? 'bg-sky-600 text-white border-sky-600'
                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        {f.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {filteredProfileOrders.length === 0 ? (
                                  <div className="bg-slate-50 p-6 rounded-2xl border border-dashed border-slate-200 text-center space-y-2">
                                    <p className="text-xs font-bold text-slate-500">এখনো কোনো ঔষধ, মেডিকেল পণ্য বা ল্যাব টেস্ট অর্ডার করা হয়নি।</p>
                                    <div className="flex flex-wrap justify-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => { setActiveTab('home'); setHomeSubCategory('medicines'); }}
                                        className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-black rounded-xl cursor-pointer"
                                      >
                                        💊 ঔষধ ও পণ্য অর্ডার করুন
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => { setActiveTab('home'); setHomeSubCategory('tests'); }}
                                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black rounded-xl cursor-pointer"
                                      >
                                        🧪 ল্যাব টেস্ট বুক করুন
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    {filteredProfileOrders.map((order, oIdx) => {
                                      const breakdown = getOrderBreakdown(order);
                                      const ordKey = order.id || `prof_ord_${oIdx}`;
                                      const categoryLabel =
                                        order.order_type === 'medicine'
                                          ? '💊 ঔষধ অর্ডার'
                                          : order.order_type === 'accessory'
                                            ? '🩺 মেডিকেল পণ্য'
                                            : order.order_type === 'lab_test'
                                              ? '🧪 ল্যাব / প্যাথলজি টেস্ট'
                                              : '🚑 স্বাস্থ্য সেবা';
                                      const statusBadge =
                                        order.status === 'verified'
                                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                          : order.status === 'completed'
                                            ? 'bg-blue-100 text-blue-800 border-blue-200'
                                            : order.status === 'cancelled'
                                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                                              : 'bg-amber-100 text-amber-800 border-amber-200';
                                      const statusText =
                                        order.status === 'verified'
                                          ? '✅ কনফার্মকৃত'
                                          : order.status === 'completed'
                                            ? '🎉 সম্পন্ন'
                                            : order.status === 'cancelled'
                                              ? '❌ বাতিল'
                                              : '⏳ পেন্ডিং';
                                      const waMsg = buildOrderWhatsAppMessage(order, undefined, 'clinic_confirmation');
                                      const waHref = buildWhatsAppHref(order.pharmacy_store_phone || WHATSAPP_NUMBER, waMsg, true);

                                      return (
                                        <div key={ordKey} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                                          <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="space-y-1">
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800">
                                                  {categoryLabel}
                                                </span>
                                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg border ${statusBadge}`}>
                                                  {statusText}
                                                </span>
                                                {order.created_at && (
                                                  <span className="text-[10px] font-bold text-slate-500">
                                                    🗓️ {new Date(order.created_at).toLocaleDateString('bn-BD')}
                                                  </span>
                                                )}
                                              </div>
                                              <h5 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                                                {order.item_name}
                                              </h5>
                                            </div>
                                            <div className="text-right shrink-0">
                                              <span className="text-[10px] text-slate-400 font-bold block">সর্বমোট</span>
                                              <span className="text-sm font-black text-emerald-700 font-mono">৳{breakdown.finalTotal}</span>
                                            </div>
                                          </div>

                                          {Array.isArray(order.items) && order.items.length > 0 && (
                                            <div className="bg-white p-2.5 rounded-xl border border-slate-100 space-y-1">
                                              {order.items.map((it, idx) => (
                                                <div key={idx} className="flex justify-between text-[11px] font-bold text-slate-700">
                                                  <span>{idx + 1}. {it.name} × {it.quantity || 1}</span>
                                                  <span className="font-mono">৳{(Number(it.price) || 0) * (Number(it.quantity) || 1)}</span>
                                                </div>
                                              ))}
                                            </div>
                                          )}

                                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                                            <div className="space-y-0.5">
                                              {(order.pharmacy_store_name || order.hospital_name) && (
                                                <p>
                                                  {order.pharmacy_store_name ? `🏪 দোকান: ${order.pharmacy_store_name}` : `🏥 কেন্দ্র: ${order.hospital_name}`}
                                                </p>
                                              )}
                                              {order.delivery_address && <p>📍 {order.delivery_address}</p>}
                                              {order.order_type === 'lab_test' && (order.report_delivery_fee || order.sample_collection_fee !== undefined) && (
                                                <p className="text-indigo-700">
                                                  🧪 স্যাম্পল: ৳{order.sample_collection_fee ?? 0} + 📄 রিপোর্ট ডেলিভারি: ৳{order.report_delivery_fee ?? 0}
                                                </p>
                                              )}
                                              {order.delivery_speed_label && (
                                                <p className="text-amber-700 font-extrabold">⏱️ ডেলিভারির সময়: {order.delivery_speed_label}</p>
                                              )}
                                              {breakdown.discountAmount > 0 && (
                                                <p className="text-pink-700">🎟️ ছাড়: -৳{breakdown.discountAmount} ({breakdown.discountPercent}%)</p>
                                              )}
                                            </div>
                                            <a
                                              href={waHref}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-black inline-flex items-center gap-1"
                                            >
                                              <MessageSquare size={12} /> WhatsApp সাপোর্ট
                                            </a>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* PRESCRIPTIONS HISTORY SECTION */}
                            {(profileHistoryTab === 'overview' || profileHistoryTab === 'prescriptions') && (
                              <div className="space-y-3 pt-2 border-t border-slate-100">
                                <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                  <FileText size={16} className="text-purple-600" />
                                  ডিজিটাল প্রেসক্রিপশন হিস্ট্রি ({allPrescriptions.length} টি)
                                </h4>
                                {allPrescriptions.length === 0 ? (
                                  <p className="text-xs font-bold text-slate-400 bg-slate-50 p-4 rounded-2xl border border-dashed border-slate-200 text-center">
                                    এখনো কোনো ডিজিটাল প্রেসক্রিপশন যুক্ত হয়নি।
                                  </p>
                                ) : (
                                  <div className="space-y-2.5">
                                    {allPrescriptions.map((pres, pIdx) => (
                                      <div key={pres.id || pIdx} className="p-4 rounded-2xl border border-purple-100 bg-purple-50/40 space-y-1.5 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <span className="font-black text-slate-900">👨‍⚕️ {pres.doctor_name || 'ডাক্তার'}</span>
                                          <span className="text-[10px] font-bold text-slate-500">
                                            {pres.created_at ? new Date(pres.created_at).toLocaleDateString('bn-BD') : ''}
                                          </span>
                                        </div>
                                        {pres.diagnosis && <p className="font-bold text-purple-900">রোগ নির্ণয়: {pres.diagnosis}</p>}
                                        {pres.advice && <p className="text-slate-600 font-medium">পরামর্শ: {pres.advice}</p>}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Subscription (20% Test Discount & Free Doctor Card) in User Profile */}
                    <div id="subscription-section" className="scroll-mt-20">
                      <SubscriptionSection 
                        profile={profile} 
                        whatsappNumber={WHATSAPP_NUMBER} 
                        onOpenAuth={() => setShowAuthModal(true)} 
                      />
                    </div>

                    {/* Free Doctor & Test Discount Claim Section (In User Profile) */}
                    <div id="free-doctor-claim-section" className="scroll-mt-20">
                      <FreeDoctorClaimSection profile={profile} whatsappNumber={WHATSAPP_NUMBER} />
                    </div>

                    {/* Maternity Donation Section (In User Profile) */}
                    <div id="maternity-donation-section" className="scroll-mt-20">
                      <MaternityDonationSection profile={profile} whatsappNumber={WHATSAPP_NUMBER} />
                    </div>

                    {/* Financial Visibility Card (Wallet & Quiz Earnings) */}
                    {(() => {
                      const userQuizSubmissions = allSubmissions.filter(sub => sub.user_id === profile?.id || (user?.uid && sub.user_id === user.uid));
                      const quizWinningsTotal = userQuizSubmissions.filter(sub => sub.status === 'correct').reduce((acc, curr) => acc + (curr.prize_amount || 50), 0);
                      const correctQuizCount = userQuizSubmissions.filter(sub => sub.status === 'correct').length;

                      return (
                        <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-purple-950 text-white p-6 sm:p-7 rounded-[32px] shadow-xl border border-slate-800 space-y-5 text-left">
                          <div className="flex justify-between items-center border-b border-white/10 pb-4">
                            <div>
                              <span className="bg-amber-400 text-slate-900 text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-1 inline-block">
                                💰 আমার ওয়ালেট ও কুইজ ইনকাম
                              </span>
                              <h3 className="font-black text-base tracking-tight text-white flex items-center gap-2">
                                💳 বর্তমান ব্যালেন্স ও অর্জিত ক্যাশ
                              </h3>
                            </div>
                            <button
                              onClick={() => {
                                const target = document.getElementById('withdraw-section');
                                if (target) target.scrollIntoView({ behavior: 'smooth' });
                              }}
                              className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl shadow-lg active:scale-95 transition-all cursor-pointer"
                            >
                              ৳ ক্যাশআউট করুন
                            </button>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10 text-center">
                              <p className="text-[9px] font-black uppercase tracking-wider text-purple-200">মোট ব্যালেন্স</p>
                              <p className="text-xl font-black text-emerald-400 mt-1">৳{profile?.taka_balance || 0} BDT</p>
                              <p className="text-[8px] text-slate-300 font-bold mt-0.5">({profile?.reward_points || 0} পয়েন্ট)</p>
                            </div>

                            <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10 text-center">
                              <p className="text-[9px] font-black uppercase tracking-wider text-amber-200">কুইজ থেকে আয়</p>
                              <p className="text-xl font-black text-amber-300 mt-1">৳{quizWinningsTotal} BDT</p>
                              <p className="text-[8px] text-slate-300 font-bold mt-0.5">অর্জিত ক্যাশ প্রাইজ</p>
                            </div>

                            <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10 text-center">
                              <p className="text-[9px] font-black uppercase tracking-wider text-blue-200">মোট কুইজ এন্ট্রি</p>
                              <p className="text-xl font-black text-blue-300 mt-1">{userQuizSubmissions.length} টি</p>
                              <p className="text-[8px] text-slate-300 font-bold mt-0.5">অংশগ্রহণ সংখ্যা</p>
                            </div>

                            <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10 text-center">
                              <p className="text-[9px] font-black uppercase tracking-wider text-emerald-200">বিজয়ী কুইজ</p>
                              <p className="text-xl font-black text-emerald-300 mt-1">{correctQuizCount} টি</p>
                              <p className="text-[8px] text-slate-300 font-bold mt-0.5">সঠিক উত্তর দেওয়া</p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* YouTube Quiz competition section - FIRST AT TOP OF PROFILE */}
                    <div id="youtube-quiz-section" className="bg-gradient-to-br from-purple-50/90 via-indigo-50/40 to-white rounded-[32px] p-6 border-2 border-purple-200/80 shadow-xl space-y-6 text-left">
                      <div className="flex justify-between items-center border-b border-purple-100 pb-4">
                        <div>
                          <span className="bg-purple-600 text-white text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-1 inline-block">
                            ★ ডেইলি ইউটিউব প্রতিযোগিতা
                          </span>
                          <h3 className="font-black text-base text-slate-800 tracking-tight flex items-center gap-2">
                            📺 ডেইলি ইউটিউব কুইজ প্রতিযোগিতা
                          </h3>
                          <p className="text-[10px] text-slate-500 font-bold mt-0.5">আমাদের ভিডিও দেখে সঠিক উত্তর ও আপলোড ডেট দিন এবং জিতে নিন আকর্ষণীয় নগদ ক্যাশ!</p>
                        </div>
                        <button
                          onClick={() => setShowQuizModal(true)}
                          className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-black text-[11px] rounded-xl shadow-md active:scale-95 transition-all flex items-center gap-1.5 shrink-0"
                        >
                          <span>এন্ট্রি ফর্ম</span>
                        </button>
                      </div>

                      {allQuizzes.length === 0 ? (
                        <div className="py-6 text-center bg-white/70 rounded-2xl border border-purple-100">
                          <p className="text-[11px] text-slate-400 font-bold uppercase italic">আজকের কোনো নতুন কুইজ এন্ট্রি পাওয়া যায়নি। শীঘ্রই যুক্ত হবে!</p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {allQuizzes.map((quiz) => {
                            const submission = allSubmissions.find(sub => sub.quiz_id === quiz.id && sub.user_id === profile?.id);
                            return (
                              <QuizCardItem 
                                key={quiz.id}
                                quiz={quiz}
                                submission={submission}
                                userPhone={profile?.phone || ''}
                                onSubmitQuiz={handleQuizSubmit}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Address display card */}
                    {(profile?.district || profile?.upazila || profile?.union || profile?.village) && (
                      <Card className="p-5 bg-slate-50 border border-slate-100 text-left space-y-2">
                        <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">📍 নিবন্ধিত ঠিকানা (Registered Address)</h4>
                        <div className="text-xs font-bold text-slate-700 space-y-1.5">
                          <p>জেলা (District): <span className="text-slate-900 font-extrabold">{profile.district || 'উল্লেখ নেই'}</span></p>
                          <p>উপজেলা (Upazila): <span className="text-slate-900 font-extrabold">{profile.upazila || 'উল্লেখ নেই'}</span></p>
                          <p>ইউনিয়ন (Union): <span className="text-slate-900 font-extrabold">{profile.union || 'উল্লেখ নেই'}</span></p>
                          <p>গ্রাম/পাড়া/মহল্লা (Village/Para): <span className="text-slate-900 font-extrabold">{profile.village || 'উল্লেখ নেই'}</span></p>
                        </div>
                      </Card>
                    )}

                    {/* Reward & Payout Engine */}
                    <div id="withdraw-section" className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-xl space-y-6 text-left">
                      <div className="flex justify-between items-center border-b border-slate-50 pb-4">
                        <div>
                          <h3 className="font-black text-sm text-slate-800 tracking-tight">🌟 রেফারেল রিওয়ার্ড ও ক্যাশআউট</h3>
                          <p className="text-[10px] text-slate-400 font-bold">শেয়ার করুন ও রিওয়ার্ড পয়েন্ট কনভার্ট করে টাকা তুলুন।</p>
                        </div>
                        <span className="bg-amber-100 text-amber-800 text-[9px] font-black px-2.5 py-1 rounded-full uppercase">
                          ৳১ টাকা = ৪ পয়েন্ট
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-center">
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider">রিওয়ার্ড পয়েন্ট</p>
                          <p className="text-xl font-black text-indigo-600 mt-1">{profile?.reward_points || 0} Pt</p>
                        </div>
                        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-center">
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider">কনভার্টকৃত ব্যালেন্স</p>
                          <p className="text-xl font-black text-emerald-600 mt-1">৳{profile?.taka_balance || 0} BDT</p>
                        </div>
                      </div>

                      {/* Convert points section */}
                      <div className="bg-indigo-50/50 p-4 rounded-2xl border border-indigo-100/30 space-y-3">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-extrabold text-slate-700">টাকায় রূপান্তর (BDT Convert)</span>
                          <span className="font-bold text-[10px] text-indigo-600">১০০ পয়েন্ট = ৫০ টাকা</span>
                        </div>
                        
                        {(profile?.reward_points || 0) >= 100 ? (
                          <button
                            onClick={handleConvertRewards}
                            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-indigo-500/15 active:scale-95 transition-all text-center"
                          >
                            কনভার্ট করুন (৫০ টাকা দাবি করুন)
                          </button>
                        ) : (
                          <div className="space-y-2">
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                              <div 
                                className="bg-indigo-600 h-full transition-all duration-500" 
                                style={{ width: `${Math.min(100, ((profile?.reward_points || 0) / 100) * 100)}%` }}
                              />
                            </div>
                            <p className="text-[10px] text-slate-500 font-bold text-center">
                              আর {100 - (profile?.reward_points || 0)} পয়েন্ট হলেই ৫০ টাকা কনভার্ট করতে পারবেন (বর্তমানে: {profile?.reward_points || 0}/১০০)
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Cash Withdrawal Section */}
                      <div className="bg-emerald-50/30 p-4 rounded-2xl border border-emerald-100/50 space-y-4">
                        <h4 className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                          💸 ক্যাশআউট রিকোয়েস্ট (bKash / Nagad)
                        </h4>
                        
                        {(profile?.taka_balance || 0) >= 50 ? (
                          <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                onClick={() => setWithdrawMethod('bkash')}
                                className={`py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all text-center ${
                                  withdrawMethod === 'bkash' 
                                    ? 'bg-pink-600 border-pink-600 text-white shadow-md' 
                                    : 'bg-white border-slate-100 text-slate-500 hover:bg-slate-50'
                                }`}
                              >
                                bKash
                              </button>
                              <button
                                onClick={() => setWithdrawMethod('nagad')}
                                className={`py-2 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all text-center ${
                                  withdrawMethod === 'nagad' 
                                    ? 'bg-orange-600 border-orange-600 text-white shadow-md' 
                                    : 'bg-white border-slate-100 text-slate-500 hover:bg-slate-50'
                                }`}
                              >
                                Nagad
                              </button>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[9px] font-black uppercase text-slate-400">একাউন্ট নম্বর (Personal)</label>
                              <input 
                                type="tel" 
                                placeholder="যেমন: ০১৭XXXXXXXX"
                                value={withdrawAccount}
                                onChange={(e) => setWithdrawAccount(e.target.value)}
                                className="w-full bg-white p-3 rounded-xl border border-slate-100 text-xs font-bold outline-none text-slate-800"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[9px] font-black uppercase text-slate-400">উত্তোলনের পরিমাণ (BDT)</label>
                              <input 
                                type="number" 
                                placeholder={`সর্বোচ্চ ৳${profile?.taka_balance}`}
                                value={withdrawAmount}
                                onChange={(e) => setWithdrawAmount(e.target.value)}
                                className="w-full bg-white p-3 rounded-xl border border-slate-100 text-xs font-bold outline-none text-slate-800"
                              />
                            </div>

                            <button
                              onClick={() => {
                                if (!withdrawAccount || !withdrawAmount) {
                                  alert("নম্বর ও টাকা সঠিকভাবে দিন!");
                                  return;
                                }
                                handleWithdraw(withdrawMethod, withdrawAccount, Number(withdrawAmount));
                              }}
                              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-500/10 active:scale-95 transition-all text-center"
                            >
                              টাকা উত্তোলনের আবেদন করুন
                            </button>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-500 font-bold text-center py-2">
                            মিনিমাম ৫০ টাকা ব্যালেন্স হলে উইথড্র রিকোয়েস্ট সাবমিট করতে পারবেন।
                          </p>
                        )}
                      </div>

                      {/* Share and Referral Code Link generator */}
                      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-3">
                        <p className="text-xs font-black text-slate-700">🔗 আপনার পার্সোনাল রেফারেল লিংক</p>
                        <p className="text-[10px] text-slate-400 font-bold leading-normal">
                          নিচের লিংকটি কপি করে আপনার বন্ধুদের শেয়ার করুন। তারা রেজিষ্ট্রেশন করলে আপনি পেয়ে যাবেন ২০ রিওয়ার্ড পয়েন্ট!
                        </p>
                        <div className="flex gap-2 items-center bg-white p-2.5 rounded-xl border border-slate-100">
                          <input 
                            type="text" 
                            readOnly 
                            value={`${window.location.origin}?ref=${profile?.referral_code || ''}`}
                            className="bg-transparent text-[10px] font-bold text-slate-500 outline-none flex-1 truncate"
                          />
                          <button
                            onClick={() => {
                              const refUrl = `${window.location.origin}?ref=${profile?.referral_code || ''}`;
                              navigator.clipboard.writeText(refUrl);
                              alert("রেফারেল লিংক কপি করা হয়েছে!");
                            }}
                            className="bg-blue-50 hover:bg-blue-100 text-blue-600 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase shrink-0 transition-all"
                          >
                            Copy Link
                          </button>
                        </div>
                      </div>

                      {/* Level Up Reward System Section */}
                      <LevelUpRewardSection
                        referredPatientsCount={referredPatients.length}
                        referredAppointments={referredAppointments}
                        takaBalance={profile?.taka_balance || 0}
                      />
                    </div>

                    {/* Rural Doctor Section */}
                    {profile?.role === UserRole.RURAL_DOCTOR && (
                      <div className="space-y-6 text-left">
                        {/* Stats cards Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                          <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-blue-100 p-3 rounded-[20px] text-center flex flex-col justify-center">
                            <p className="text-[8px] font-black text-blue-500 uppercase tracking-wider mb-0.5">রেফারেল কোড</p>
                            <p className="text-sm font-black text-blue-900 tracking-wider uppercase">{profile.referral_code}</p>
                          </div>
                          <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-100 p-3 rounded-[20px] text-center flex flex-col justify-center">
                            <p className="text-[8px] font-black text-indigo-600 uppercase tracking-wider mb-0.5">নিবন্ধিত রোগী</p>
                            <p className="text-sm font-black text-indigo-950">{referredPatients.length} জন</p>
                          </div>
                          <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-100 p-3 rounded-[20px] text-center flex flex-col justify-center">
                            <p className="text-[8px] font-black text-amber-600 uppercase tracking-wider mb-0.5">রোগীর সিরিয়াল</p>
                            <p className="text-sm font-black text-amber-950">{referredAppointments.length} বার</p>
                          </div>
                          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-100 p-3 rounded-[20px] text-center flex flex-col justify-center">
                            <p className="text-[8px] font-black text-emerald-600 uppercase tracking-wider mb-0.5">ডাক্তার দেখিয়েছেন</p>
                            <p className="text-sm font-black text-emerald-950">
                              {referredAppointments.filter(app => app.status === 'visited').length} জন
                            </p>
                          </div>
                          <div className="bg-gradient-to-br from-rose-50 to-red-50 border border-rose-100 p-3 rounded-[20px] text-center flex flex-col justify-center col-span-2 sm:col-span-1">
                            <p className="text-[8px] font-black text-rose-600 uppercase tracking-wider mb-0.5">আসেননি / রিজেক্ট</p>
                            <p className="text-sm font-black text-rose-950">
                              {referredAppointments.filter(app => app.status === 'absent').length} জন
                            </p>
                          </div>
                        </div>

                        {/* Register patient button triggers logout & register prefills */}
                        <button 
                          onClick={async () => {
                            const rCode = profile.referral_code;
                            await logout();
                            setAuthMode('register');
                            localStorage.setItem('prefilled_referral_code', rCode);
                            setShowAuthModal(true);
                          }}
                          className="w-full bg-blue-600 hover:bg-blue-700 text-white p-4 rounded-3xl font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-500/10 flex items-center justify-center gap-2 active:scale-95 transition-all text-center"
                        >
                          ➕ নতুন রোগী রেজিষ্ট্রেশন করুন
                        </button>

                        {/* Registered Patients List */}
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-extrabold">আপনার নিবন্ধিত রোগী তালিকা ({referredPatients.length})</h3>
                          {referredPatients.length === 0 ? (
                            <p className="text-[10px] text-slate-400 font-extrabold uppercase italic">আপনার কোড ব্যবহার করে রেজিষ্ট্রেশন করা রোগীর সংখ্যা শূন্য।</p>
                          ) : (
                            <div className="space-y-2">
                              {referredPatients.map((p, idx) => (
                                <Card key={p.id || idx} className="bg-white p-4 rounded-2xl flex justify-between items-center border border-slate-100 shadow-sm">
                                  <div>
                                    <h4 className="font-extrabold text-[13px] text-slate-800">{p.full_name}</h4>
                                    <p className="text-[10px] text-slate-500 font-bold">📱 {p.phone}</p>
                                    {p.created_password && (
                                      <p className="text-[10px] text-indigo-600 font-bold mt-1">🔑 পাসওয়ার্ড: <span className="font-mono bg-indigo-50 px-1.5 py-0.5 rounded text-indigo-700">{p.created_password}</span></p>
                                    )}
                                  </div>
                                  <span className="text-[8px] font-black tracking-widest bg-slate-100 text-slate-500 uppercase px-2 py-1 rounded-xl">
                                    নথিভূক্ত
                                  </span>
                                </Card>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Disease/Problem Summary Section */}
                        <div className="space-y-4 pt-4 border-t border-slate-100">
                          <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-extrabold flex items-center justify-between">
                            <span>কোন কোন রোগের সিরিয়াল দেওয়া হল ({appointmentsByProblem.length})</span>
                            <span className="text-[9px] font-black bg-indigo-50 text-indigo-600 px-2.5 py-0.5 rounded-full uppercase tracking-wider">Disease Analysis</span>
                          </h3>
                          {appointmentsByProblem.length === 0 ? (
                            <div className="bg-slate-50/50 p-6 rounded-2xl border border-slate-100 text-center">
                              <p className="text-[10px] text-slate-400 font-extrabold uppercase italic">কোনো রোগের সিরিয়াল বুকিং পাওয়া যায়নি।</p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-3">
                              {appointmentsByProblem.map(({ problem, apps }, idx) => (
                                <Card key={idx} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                                  <div className="flex justify-between items-center bg-indigo-50/50 p-2.5 px-3.5 rounded-xl border border-indigo-100/30">
                                    <div className="flex items-center gap-2">
                                      <span className="text-base">🩺</span>
                                      <span className="font-extrabold text-[12px] text-indigo-950">{problem}</span>
                                    </div>
                                    <span className="bg-indigo-600 text-white text-[9px] font-black px-2.5 py-1 rounded-full uppercase">
                                      {apps.length} টি সিরিয়াল
                                    </span>
                                  </div>
                                  <div className="space-y-2 pl-1">
                                    {apps.map((app, aIdx) => (
                                      <div key={aIdx} className="text-[10px] text-slate-600 border-t border-slate-50 pt-2 first:border-0 first:pt-0 flex justify-between items-start gap-4">
                                        <div>
                                          <p className="font-extrabold text-slate-900">👤 {app.patient_name} <span className="text-slate-500 font-bold">({app.patient_age ? `${app.patient_age} বছর` : 'বয়স উল্লেখ নেই'})</span></p>
                                          <p className="text-[9px] text-slate-500 font-bold">📱 {app.patient_phone}</p>
                                          <p className="text-[9px] text-blue-600 font-bold mt-0.5">👨‍⚕️ {app.doctor_name} ({app.doctor_specialty})</p>
                                        </div>
                                        <div className="text-right flex flex-col items-end">
                                          <span className="text-[9px] text-indigo-700 bg-indigo-50/80 px-2 py-0.5 rounded-lg font-black">{app.date}</span>
                                          <span className={`text-[8px] font-black mt-1 px-1.5 py-0.5 rounded-md ${
                                            app.status === 'visited'
                                              ? 'bg-emerald-50 text-emerald-700'
                                              : app.status === 'absent'
                                                ? 'bg-rose-50 text-rose-700'
                                                : 'bg-amber-50 text-amber-700'
                                          }`}>
                                            {app.status === 'visited' ? 'দেখা হয়েছে' : app.status === 'absent' ? 'আসেননি' : 'পেন্ডিং'}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </Card>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Referred Patients Appointment Serials list */}
                        <div className="space-y-4 pt-4 border-t border-slate-100">
                          <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-extrabold flex items-center justify-between">
                            <span>রোগীদের বুক করা সিরিয়ালসমূহ ({referredAppointments.length})</span>
                            <span className="text-[9px] font-black bg-blue-50 text-blue-600 px-2.5 py-0.5 rounded-full uppercase tracking-wider">Serials</span>
                          </h3>
                          {referredAppointments.length === 0 ? (
                            <div className="bg-slate-50/50 p-6 rounded-2xl border border-slate-100 text-center">
                              <p className="text-[10px] text-slate-400 font-extrabold uppercase italic">আপনার কোনো রোগী এখনও সিরিয়াল বুকিং করেনি।</p>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {referredAppointments.map((app, idx) => (
                                <Card key={app.id || idx} className="border-l-4 border-l-blue-500 bg-white p-4 rounded-2xl space-y-2 text-left shadow-sm animate-in fade-in zoom-in-95 duration-200">
                                  <div className="flex justify-between items-start">
                                    <div>
                                      <h4 className="font-extrabold text-[12px] text-slate-800 leading-tight">👨‍⚕️ {app.doctor_name}</h4>
                                      <p className="text-[9px] text-blue-600 font-bold uppercase tracking-wider mt-0.5">{app.doctor_specialty}</p>
                                    </div>
                                    <span className={`text-[8px] font-black px-2 py-1 rounded-xl uppercase tracking-wider ${
                                      app.status === 'visited'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                        : app.status === 'absent'
                                          ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                          : 'bg-amber-50 text-amber-700 border border-amber-100'
                                    }`}>
                                      {app.status === 'visited' ? 'ডাক্তার দেখিয়েছেন' : app.status === 'absent' ? 'আসেননি/ক্যান্সেল' : 'পেন্ডিং'}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-bold text-slate-600 space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                                    <p className="text-slate-700 font-semibold">👤 রোগীর নাম: <span className="font-extrabold text-slate-900">{app.patient_name}</span></p>
                                    <p>📱 ফোন নম্বর: <span className="font-mono">{app.patient_phone}</span></p>
                                    <p>📅 দেখানোর তারিখ: {app.date}</p>
                                    {app.problems && <p>🩺 সমস্যা: <span className="font-medium text-slate-500 italic">"{app.problems}"</span></p>}
                                  </div>
                                </Card>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="space-y-4 pt-4">
                      <Button onClick={handleShare} variant="primary" className="w-full py-4 rounded-[28px]"><Share2 size={20} /> Share Nilpha</Button>
                      <Button onClick={logout} variant="secondary" className="w-full py-4 rounded-[28px] text-red-500">Logout</Button>
                    </div>
                  </div>
                )}

                {activeTab === 'orders' && (
                  <div className="space-y-6 text-left">
                    <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm space-y-1">
                      <h2 className="text-lg font-black text-slate-800 tracking-tight uppercase flex items-center gap-2">
                        📜 আপনার সার্ভিস ও অর্ডার ইতিহাস ({allOrders.length})
                      </h2>
                      <p className="text-[10px] text-slate-500 font-bold">
                        আপনার জন্য কী কী অর্ডার করা হয়েছে, কত টাকা ডিসকাউন্ট ছাড় পেয়েছেন এবং স্টাফ আইডি কনফার্মেশন — সব বিস্তারিত এখানে ও সরাসরি হোয়াটসঅ্যাপে দেখতে ও কনফার্ম করতে পারবেন।
                      </p>
                    </div>

                    {lastSubmittedOrder && (() => {
                      const waMsg = buildOrderWhatsAppMessage(lastSubmittedOrder, undefined, 'clinic_confirmation');
                      const waHref = buildWhatsAppHref(WHATSAPP_NUMBER, waMsg, true);
                      const breakdown = getOrderBreakdown(lastSubmittedOrder);

                      return (
                        <div className="bg-emerald-50 border-2 border-emerald-300 p-5 rounded-[28px] shadow-md space-y-3 animate-in fade-in">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-black text-emerald-900 flex items-center gap-2">
                                <CheckCircle2 size={18} className="text-emerald-600" />
                                আপনার অর্ডারটি সফলভাবে জমা হয়েছে!
                              </h3>
                              <p className="text-[11px] font-bold text-emerald-800 mt-0.5">
                                এখন সরাসরি WhatsApp-এর মাধ্যমে অর্ডার তালিকা ও ডিসকাউন্ট হিসাব দেখে অর্ডারটি কনফার্ম করতে পারেন।
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setLastSubmittedOrder(null)}
                              className="text-xs font-bold text-slate-500 hover:text-slate-700"
                            >
                              ✕
                            </button>
                          </div>

                          <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 text-xs space-y-1.5">
                            <p className="font-black text-slate-900">📦 আইটেম: {lastSubmittedOrder.item_name}</p>
                            <div className="flex flex-wrap gap-3 text-[11px] font-bold text-slate-700">
                              <span>মূল মূল্য: ৳{breakdown.originalAmount}</span>
                              {breakdown.discountAmount > 0 && (
                                <span className="text-pink-700 font-black">
                                  🎟️ ডিসকাউন্ট: -৳{breakdown.discountAmount} ({breakdown.discountPercent}%)
                                </span>
                              )}
                              <span className="text-emerald-700 font-black">সর্বমোট প্রদেয়: ৳{breakdown.finalTotal}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-w-[210px] py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-all"
                            >
                              <MessageSquare size={15} /> সরাসরি WhatsApp-এ অর্ডার ও ডিসকাউন্ট কনফার্ম করুন
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(waMsg);
                                setCopiedOrderId('last_order');
                                setTimeout(() => setCopiedOrderId(null), 2000);
                              }}
                              className="py-2.5 px-4 bg-white border border-emerald-300 text-emerald-800 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                            >
                              {copiedOrderId === 'last_order' ? <Check size={14} /> : <Copy size={14} />}
                              {copiedOrderId === 'last_order' ? 'কপি হয়েছে' : 'মেসেজ কপি'}
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {allOrders.length === 0 ? (
                      <Card className="p-10 text-center text-slate-400 font-bold text-xs space-y-2">
                        <div className="text-3xl">📦</div>
                        <p>আপনার কোনো সাম্প্রতিক অর্ডার পাওয়া যায়নি।</p>
                      </Card>
                    ) : (
                      <div className="space-y-4">
                        {allOrders.map(order => {
                          const breakdown = getOrderBreakdown(order);
                          const waMessage = buildOrderWhatsAppMessage(order, undefined, 'clinic_confirmation');
                          const waTargetPhone = order.pharmacy_store_phone || WHATSAPP_NUMBER;
                          const waHref = buildWhatsAppHref(waTargetPhone, waMessage, true);
                          const ordKey = order.id || `${order.created_at}_${order.item_name}`;
                          const isPreviewOpen = expandedPatientOrderPreviewId === ordKey;

                          const statusBadgeColor = 
                            order.status === 'verified' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                            order.status === 'completed' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                            order.status === 'cancelled' ? 'bg-rose-100 text-rose-800 border-rose-200' :
                            'bg-amber-100 text-amber-800 border-amber-200';

                          const statusLabel = 
                            order.status === 'verified' ? '✅ একসেপ্টেড / কনফার্মকৃত (Verified)' :
                            order.status === 'completed' ? '🎉 সম্পন্ন (Completed)' :
                            order.status === 'cancelled' ? '❌ ডিনাই / বাতিল (Cancelled)' :
                            '⏳ পেন্ডিং রিভিউ';

                          return (
                            <Card key={ordKey} className="p-5 border border-slate-100 hover:shadow-md transition-all space-y-3">
                              <div className="flex justify-between items-start gap-2 border-b border-slate-100 pb-2.5">
                                <div>
                                  <span className={`text-[9px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider border ${statusBadgeColor}`}>
                                    {statusLabel}
                                  </span>
                                  {order.id && (
                                    <span className="ml-2 text-[9px] font-mono text-slate-400">ID: {order.id.slice(0, 10)}</span>
                                  )}
                                  <h4 className="text-sm font-black text-slate-800 mt-1.5">{order.item_name}</h4>
                                  {order.hospital_name && (
                                    <p className="text-[10px] text-blue-600 font-bold">🏥 {order.hospital_name}</p>
                                  )}
                                  {(order.pharmacy_store_name || order.commission_shop_name) && (
                                    <p className="text-[10px] text-emerald-700 font-bold">
                                      🏪 দোকান: {order.pharmacy_store_name || order.commission_shop_name}
                                      {order.pharmacy_store_phone ? ` (${order.pharmacy_store_phone})` : ''}
                                    </p>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-[9px] text-slate-400 font-bold uppercase">সর্বমোট প্রদেয়:</p>
                                  <p className="text-sm font-black text-emerald-600">৳{breakdown.finalTotal} BDT</p>
                                </div>
                              </div>

                              {(order.confirmed_by_staff_name || order.confirmed_by_staff_code || order.staff_name) && (
                                <div className="bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px] font-black text-indigo-900">
                                  <span>
                                    👨‍💼 কনফার্মকারী স্টাফ: {order.confirmed_by_staff_name || order.staff_name}
                                  </span>
                                  {(order.confirmed_by_staff_code || order.staff_code || order.confirmed_by_staff_id) && (
                                    <span className="font-mono bg-white px-2 py-0.5 rounded border border-indigo-200 text-indigo-700">
                                      স্টাফ আইডি/কোড: {order.confirmed_by_staff_code || order.staff_code || order.confirmed_by_staff_id}
                                    </span>
                                  )}
                                </div>
                              )}

                              {Array.isArray(order.items) && order.items.length > 0 && (
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 space-y-1">
                                  <p className="text-[10px] font-black text-slate-500 uppercase">📦 আপনার জন্য অর্ডারকৃত তালিকা:</p>
                                  {order.items.map((it, iIdx) => (
                                    <div key={iIdx} className="flex justify-between text-xs font-bold text-slate-800">
                                      <span>{iIdx + 1}. {it.name} ({it.quantity || 1}টি × ৳{it.price})</span>
                                      <span>৳{(Number(it.price) || 0) * (Number(it.quantity) || 1)}</span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200/80 text-[11px] font-bold space-y-1">
                                <div className="flex justify-between text-slate-700">
                                  <span>মোট মূল মূল্য:</span>
                                  <span>৳{breakdown.originalAmount}</span>
                                </div>
                                <div className="flex justify-between text-pink-700 font-black">
                                  <span>🎟️ ডিসকাউন্ট / ছাড় {order.coupon_code ? `(${order.coupon_code})` : ''}:</span>
                                  <span>
                                    {breakdown.discountAmount > 0
                                      ? `-৳${breakdown.discountAmount} (${breakdown.discountPercent}% ছাড়)`
                                      : '৳০'}
                                  </span>
                                </div>
                                {order.order_type === 'lab_test' && (breakdown.reportDeliveryFee || breakdown.sampleCollectionFee !== undefined) ? (
                                  <>
                                    <div className="flex justify-between text-slate-700">
                                      <span>স্যাম্পল কালেকশন চার্জ:</span>
                                      <span>+৳{breakdown.sampleCollectionFee ?? 0}</span>
                                    </div>
                                    {(breakdown.reportDeliveryFee ?? 0) > 0 && (
                                      <div className="flex justify-between text-indigo-700 font-black">
                                        <span>📄 রিপোর্ট ডেলিভারি চার্জ (অতিরিক্ত):</span>
                                        <span>+৳{breakdown.reportDeliveryFee}</span>
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  <div className="flex justify-between text-slate-700">
                                    <span>ডেলিভারি / স্যাম্পল চার্জ:</span>
                                    <span>+৳{breakdown.shipping}</span>
                                  </div>
                                )}
                                <div className="flex justify-between text-xs font-black text-emerald-800 pt-1 border-t border-emerald-200">
                                  <span>সর্বমোট প্রদেয়:</span>
                                  <span>৳{breakdown.finalTotal} BDT</span>
                                </div>
                              </div>

                              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100/80 text-[11px] font-bold text-slate-600 space-y-1">
                                <p>👤 সেবা গ্রহীতা: <span className="text-slate-900 font-extrabold">{order.patient_name || order.sender_name}</span> ({order.sender_contact})</p>
                                {order.delivery_address && <p>📍 ঠিকানা: <span className="text-slate-900 font-extrabold">{order.delivery_address}</span></p>}
                                {order.delivery_speed_label && <p>⏱️ ডেলিভারির সময়: <span className="text-amber-700 font-extrabold">{order.delivery_speed_label}</span></p>}
                                {order.delivery_distance_label && <p>🚗 যাতায়াত কাভারেজ: <span className="text-indigo-600 font-extrabold">{order.delivery_distance_label}</span></p>}
                                <p className="text-[10px] text-slate-400 font-mono pt-1">
                                  💳 পেমেন্ট: {order.payment_method} {order.trx_id ? `| TrxID: ${order.trx_id}` : ''}
                                </p>
                              </div>

                              <div className="flex flex-wrap gap-2 pt-1">
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 min-w-[200px] py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 shadow-sm transition-all"
                                >
                                  <MessageSquare size={14} /> WhatsApp-এ বিস্তারিত দেখে অর্ডার কনফার্ম করুন
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(waMessage);
                                    setCopiedOrderId(ordKey);
                                    setTimeout(() => setCopiedOrderId(null), 2000);
                                  }}
                                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedOrderId === ordKey ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                                  {copiedOrderId === ordKey ? 'কপি' : 'কপি'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setExpandedPatientOrderPreviewId(isPreviewOpen ? null : ordKey)}
                                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-black cursor-pointer"
                                >
                                  {isPreviewOpen ? 'মেসেজ লুকান' : 'মেসেজ দেখুন'}
                                </button>
                              </div>

                              {isPreviewOpen && (
                                <pre className="bg-slate-900 text-emerald-100 p-3 rounded-2xl text-[11px] whitespace-pre-wrap font-sans leading-relaxed border border-slate-700">
                                  {waMessage}
                                </pre>
                              )}
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </main>

              {(profile?.role !== UserRole.ADMIN || adminViewMode === 'website') && (
                <nav className="fixed bottom-6 left-6 right-6 z-50 bg-slate-900/95 backdrop-blur-2xl flex justify-around items-center py-5 rounded-[40px] shadow-2xl border border-white/10 overflow-hidden">
                  <button onClick={() => { setActiveTab('home'); setHomeSubCategory('doctors'); setSelectedHospitalId(null); setSelectedSpecialty(null); setSelectedDay(null); setSelectedLocation(null); navigate('/'); }} className={`flex flex-col items-center gap-1 transition-all duration-300 ${activeTab === 'home' ? 'text-blue-400 scale-125' : 'text-slate-500 opacity-60'}`}>
                    <span className="text-2xl">🏠</span>
                    <span className="text-[8px] font-black uppercase tracking-[0.2em]">Home</span>
                  </button>
                  <button onClick={() => { setActiveTab('orders'); navigate('/'); }} className={`flex flex-col items-center gap-1 transition-all duration-300 ${activeTab === 'orders' ? 'text-yellow-400 scale-125' : 'text-slate-500 opacity-60'}`}>
                    <span className="text-2xl">📜</span>
                    <span className="text-[8px] font-black uppercase tracking-[0.2em]">Orders</span>
                  </button>
                  {profile?.role === UserRole.EMPLOYEE && (
                    <button onClick={() => { setActiveTab('staff_portal'); navigate('/'); }} className={`flex flex-col items-center gap-1 transition-all duration-300 ${activeTab === 'staff_portal' ? 'text-violet-400 scale-125' : 'text-slate-500 opacity-60'}`}>
                      <span className="text-2xl">💼</span>
                      <span className="text-[8px] font-black uppercase tracking-[0.2em]">স্টাফ</span>
                    </button>
                  )}
                  {isAdmin && (
                    <button onClick={() => handleSwitchAdminViewMode('admin')} className="flex flex-col items-center gap-1 transition-all duration-300 text-amber-400 hover:scale-125 cursor-pointer">
                      <span className="text-2xl">🛠️</span>
                      <span className="text-[8px] font-black uppercase tracking-[0.2em]">Admin</span>
                    </button>
                  )}
                  <button onClick={() => { setActiveTab('profile'); navigate('/'); }} className={`flex flex-col items-center gap-1 transition-all duration-300 ${activeTab === 'profile' ? 'text-fuchsia-400 scale-125' : 'text-slate-500 opacity-60'}`}>
                    <span className="text-2xl">👤</span>
                    <span className="text-[8px] font-black uppercase tracking-[0.2em]">Profile</span>
                  </button>
                </nav>
              )}
            </>
          )
        } />
      </Routes>


      {/* Checkout Payment Modal */}
      {showPayment.show && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5 my-8 text-left max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                <div>
                  <h3 className="font-black text-lg text-slate-900 tracking-tight flex items-center gap-2">
                    💳 চেকআউট ও পেমেন্ট
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                    আপনার নির্বাচিত সেবার তথ্য, যাতায়াত চার্জ ও পেমেন্ট সম্পন্ন করুন
                  </p>
                </div>
                <button 
                  onClick={() => {
                    setShowPayment({ show: false, amount: 0, item: '', shipping: 0 });
                    setIncludeReportDelivery(true);
                    handleRemoveCoupon();
                  }}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold"
                >
                  ✕
                </button>
              </div>

              {/* Order Items & Price Summary */}
              {(() => {
                const checkoutItems = Array.isArray(showPayment.items) ? showPayment.items : [];
                const serviceItems = checkoutItems.filter(it => it.category !== 'specimen_tube');
                const tubeItems = checkoutItems.filter(it => it.category === 'specimen_tube');
                const serviceSubtotal = serviceItems.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0);
                const tubeSubtotal = tubeItems.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0);

                return (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
                    <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">আইটেম ও সার্ভিস মূল্য বিবরণী</p>
                    {checkoutItems.length > 0 ? (
                      <div className="space-y-2 border-b border-slate-200/70 pb-2.5">
                        <div className="space-y-1">
                          {serviceItems.map((it, idx) => (
                            <div key={it.id || idx} className="flex justify-between items-center text-xs font-extrabold text-slate-800 gap-2">
                              <span>{idx + 1}. {it.name} {(it.quantity || 1) > 1 ? `× ${it.quantity}` : ''}</span>
                              <span className="font-mono text-slate-900 shrink-0">৳{(Number(it.price) || 0) * (Number(it.quantity) || 1)}</span>
                            </div>
                          ))}
                        </div>
                        {tubeItems.length > 0 && (
                          <div className="bg-indigo-50/90 border border-indigo-200/90 p-2.5 rounded-xl space-y-1">
                            <p className="text-[10px] font-black text-indigo-800 uppercase">
                              🧪 স্যাম্পল টিউব ও কন্টেইনার (প্রতি ধরনে ১টি করে):
                            </p>
                            {tubeItems.map((tb, idx) => (
                              <div key={tb.id || idx} className="flex justify-between items-center text-[11px] font-black text-indigo-950 gap-2">
                                <span>• {tb.name}</span>
                                <span className="font-mono shrink-0">৳{(Number(tb.price) || 0) * (Number(tb.quantity) || 1)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs font-extrabold text-slate-800 border-b border-slate-200/60 pb-2">
                        📝 {showPayment.item || 'জরুরি স্বাস্থ্য সার্ভিস'}
                      </div>
                    )}

                    {tubeItems.length > 0 ? (
                      <>
                        <div className="flex justify-between text-xs font-bold text-slate-600 pt-1">
                          <span>পরীক্ষা / সার্ভিস ফি:</span>
                          <span>৳{serviceSubtotal} BDT</span>
                        </div>
                        <div className="flex justify-between text-xs font-bold text-indigo-700">
                          <span>স্যাম্পল টিউব ও কন্টেইনার ({tubeItems.length}টি):</span>
                          <span>+৳{tubeSubtotal} BDT</span>
                        </div>
                        <div className="flex justify-between text-xs font-black text-slate-800">
                          <span>মোট মূল বিল:</span>
                          <span>৳{showPayment.amount} BDT</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between text-xs font-bold text-slate-600 pt-1">
                        <span>সার্ভিস / পরীক্ষার ফি:</span>
                        <span>৳{showPayment.amount} BDT</span>
                      </div>
                    )}

                    {appliedCoupon && couponDiscountAmount > 0 && (
                      <div className="flex justify-between items-center text-xs font-black text-pink-600 bg-pink-50 p-2 rounded-xl border border-pink-200">
                        <span className="flex items-center gap-1.5">
                          <Tag size={13} /> কুপন ডিসকাউন্ট ({appliedCoupon.code} - {appliedCoupon.discount_percent}% ছাড়):
                        </span>
                        <span className="text-sm">-৳{couponDiscountAmount} BDT</span>
                      </div>
                    )}
                    {showPayment.isTest ? (
                      <>
                        <div className="flex justify-between text-xs font-bold text-slate-600">
                          <span>স্যাম্পল কালেকশন / যাতায়াত চার্জ:</span>
                          <span className="text-blue-600">৳{activeSampleCollectionFee} BDT</span>
                        </div>
                        {activeReportDeliveryFee > 0 && (
                          <div className="flex justify-between text-xs font-black text-indigo-700 bg-indigo-50/80 px-2.5 py-1.5 rounded-xl border border-indigo-200">
                            <span>📄 রিপোর্ট ডেলিভারি চার্জ (অতিরিক্ত):</span>
                            <span>+৳{activeReportDeliveryFee} BDT</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex justify-between text-xs font-bold text-slate-600">
                        <span>যাতায়াত / ডেলিভারি চার্জ (নীলফামারী শহর হতে):</span>
                        <span className="text-blue-600">৳{activeTransportFee} BDT</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-black text-blue-600 pt-2 border-t border-slate-200">
                      <span>সর্বমোট প্রদেয় টাকা:</span>
                      <span className="text-base text-emerald-600 font-black">৳{totalPayableAmount} BDT</span>
                    </div>
                  </div>
                );
              })()}

              {/* Coupon Code Section for Test Orders & Services */}
              <div className="bg-gradient-to-r from-pink-50/80 via-purple-50/80 to-blue-50/80 p-4 rounded-2xl border border-pink-200/90 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black uppercase text-slate-800 flex items-center gap-1.5">
                    <Tag size={13} className="text-pink-600" />
                    <span>ডিসকাউন্ট কুপন কোড (Coupon Code)</span>
                  </label>
                  {appliedCoupon && (
                    <span className="text-[9px] bg-pink-600 text-white font-black px-2.5 py-0.5 rounded-full shadow-xs">
                      {appliedCoupon.discount_percent}% ছাড় প্রযোজ্য
                    </span>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="p-3 bg-white rounded-xl border border-emerald-300 flex items-center justify-between gap-2 shadow-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-black text-xs shrink-0">
                        ✓
                      </span>
                      <div>
                        <p className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                          <span>{appliedCoupon.code}</span>
                          <span className="text-[10px] text-emerald-600 font-extrabold">({appliedCoupon.discount_percent}% ছাড়)</span>
                        </p>
                        <p className="text-[10px] text-slate-500 font-medium">
                          {appliedCoupon.title} • মোট সাশ্রয় ৳{couponDiscountAmount} BDT
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="px-2.5 py-1 text-[10px] font-black text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 transition-all active:scale-95 shrink-0"
                    >
                      ✕ কুপন বাতিল
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponCodeInput}
                        onChange={(e) => {
                          setCouponCodeInput(e.target.value.toUpperCase());
                          setCouponError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        placeholder="কুপন কোড লিখুন (যেমন: TEST20)"
                        className="flex-1 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-mono font-black uppercase text-slate-800 outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-100"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        className="px-4 py-2.5 bg-pink-600 hover:bg-pink-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-sm active:scale-95 transition-all shrink-0"
                      >
                        প্রয়োগ করুন
                      </button>
                    </div>

                    {couponError && (
                      <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                        <AlertCircle size={12} /> {couponError}
                      </p>
                    )}

                    {couponSuccess && (
                      <p className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                        <CheckCircle2 size={12} /> {couponSuccess}
                      </p>
                    )}

                    <p className="text-[10px] text-slate-500 font-medium leading-relaxed">
                      💡 আপনার কাছে ডিসকাউন্ট কুপন কোড বা অনুমোদিত ফার্মেসি দোকানের কোড থাকলে এখানে প্রয়োগ করে বিশেষ ছাড় উপভোগ করুন।
                    </p>
                  </div>
                )}
              </div>

              {/* Optional Pharmacy Shop Selector */}
              {allPharmacyStores.length > 0 && (
                <div className="bg-emerald-50/70 p-3.5 rounded-2xl border border-emerald-200 space-y-2">
                  <label className="text-[11px] font-black text-emerald-950 flex items-center justify-between gap-2">
                    <span>🏪 নিবন্ধিত ফার্মেসি দোকানের মাধ্যমে অর্ডার (ঐচ্ছিক)</span>
                    <span className="text-[9px] bg-emerald-600 text-white px-2 py-0.5 rounded-full font-black">নিকটস্থ ফার্মেসি</span>
                  </label>
                  <select
                    value={selectedOrderPharmacyId}
                    onChange={(e) => setSelectedOrderPharmacyId(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                  >
                    <option value="">কোনো নির্দিষ্ট দোকান নির্বাচন করা নেই</option>
                    {allPharmacyStores.map(store => (
                      <option key={store.id} value={store.id}>
                        {store.shop_name} ({store.district}) {store.coupon_code ? `- কোড: ${store.coupon_code}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Optional Field Staff Referral Code Input */}
              <div className="bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-200 space-y-2">
                <label className="text-[11px] font-black text-indigo-950 flex items-center justify-between gap-2">
                  <span>💼 ফিল্ড স্টাফ / রেফারেল আইডি কোড (যদি থাকে)</span>
                  <span className="text-[9px] bg-indigo-600 text-white px-2 py-0.5 rounded-full font-black">রেফারেল আইডি</span>
                </label>
                <input
                  type="text"
                  value={orderStaffRefCode}
                  onChange={(e) => setOrderStaffRefCode(e.target.value.toUpperCase())}
                  placeholder="স্টাফ রেফার কোড লিখুন (যেমন: STF1234)"
                  className="w-full px-3 py-2 bg-white border border-indigo-300 rounded-xl text-xs font-mono font-black uppercase text-slate-900 outline-none focus:border-indigo-600"
                />
              </div>

              {/* Hospital Choice for Test Order */}
              {showPayment.isTest && (
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50/80 p-4 rounded-2xl border border-blue-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black uppercase text-blue-950 flex items-center gap-1.5">
                      <span>🏥</span> টেস্ট করানোর হাসপাতাল / ডায়াগনস্টিক সেন্টার চয়েস করুন *
                    </label>
                    <span className="text-[9px] bg-blue-600 text-white font-extrabold px-2.5 py-0.5 rounded-full shadow-sm">
                      হাসপাতাল চয়েস অপশন
                    </span>
                  </div>

                  <select
                    value={selectedTestHospital}
                    onChange={(e) => setSelectedTestHospital(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-blue-300 rounded-xl text-xs font-black text-slate-900 outline-none focus:ring-2 focus:ring-blue-500/30"
                  >
                    <option value="none">নির্দিষ্ট কোনো হাসপাতাল নেই (অন্য যেকোনো স্থান / বিশ্বস্ত ল্যাব)</option>
                    {hospitals.map(h => (
                      <option key={h.id} value={h.name}>
                        {h.name} {h.district ? `(${h.district})` : ''}
                      </option>
                    ))}
                  </select>

                  {/* Notice for Popular (Rangpur) & Prava Health Care (Dhaka) */}
                  {(selectedTestHospital.includes('পপুলার') || selectedTestHospital.includes('Popular') || selectedTestHospital.includes('প্রাভা') || selectedTestHospital.includes('প্রোভা') || selectedTestHospital.includes('Prava')) ? (
                    <div className="bg-amber-100/90 border-2 border-amber-400 p-3.5 rounded-xl text-amber-950 space-y-1.5 animate-in fade-in duration-200 shadow-sm">
                      <div className="flex items-center gap-1.5 font-black text-xs text-amber-950">
                        <span className="text-base">⏰</span>
                        <span>রিপোর্ট ডেলিভারি সময়সূচী সংক্রান্ত নোটিশ:</span>
                      </div>
                      <p className="text-[11px] font-extrabold text-amber-950 leading-relaxed">
                        পপুলার ডায়াগনস্টিক সেন্টার (রংপুর) অথবা ঢাকা প্রাভা হেলথ কেয়ার (ঢাকা) থেকে টেস্ট করানোর ক্ষেত্রে রিপোর্ট প্রস্তুত ও ডেলিভারি করতে <span className="underline font-black text-rose-800">৩ (তিন) থেকে ৫ (পাঁচ) দিন সময় লাগবে</span>।
                      </p>
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-600 font-bold leading-tight">
                      ℹ️ আপনি যে হাসপাতাল সিলেক্ট করবেন, আমরা সেই হাসপাতাল থেকেই আপনার টেস্ট সম্পন্ন করে রিপোর্ট প্রদান করব। কোনো নির্দিষ্ট হাসপাতাল না থাকলে "নির্দিষ্ট কোনো হাসপাতাল নেই" রাখুন।
                    </p>
                  )}
                </div>
              )}

              {/* Recipient & Transport Address Fields */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">সেবা গ্রহণকারীর তথ্য ও অবস্থান</h4>
                <div className="space-y-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">সেবা গ্রহণকারী / রোগীর নাম *</label>
                    <input
                      type="text"
                      value={patientName}
                      onChange={(e) => setPatientName(sanitizeInput(e.target.value))}
                      placeholder="যেমন: মোঃ রফিকুল ইসলাম"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">মোবাইল নম্বর *</label>
                    <input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(sanitizeInput(e.target.value))}
                      placeholder="যেমন: 01700000000"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">পূর্ণাঙ্গ ঠিকানা / লোকেশন (হোম সার্ভিসের জন্য) *</label>
                    <textarea
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(sanitizeInput(e.target.value))}
                      rows={2}
                      placeholder="যেমন: বাড়ি #৪৫, সড়ক #২, সবুজপাড়া, নীলফামারী সদর"
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-600 focus:bg-white resize-none"
                    />
                  </div>

                  {/* Nilphamari Transport Distance Selector */}
                  <div className="space-y-2.5">
                    <label className="text-[10px] font-black uppercase text-indigo-700 block">
                      {showPayment.isTest
                        ? '🚗 স্যাম্পল কালেকশন দূরত্ব (বাসা থেকে স্যাম্পল সংগ্রহ ফি) *'
                        : '🚗 নীলফামারী শহর থেকে দূরত্ব (হোম ডেলিভারি/যাতায়াত ফি) *'}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDeliveryDistance('within_2km')}
                        className={`p-2.5 rounded-xl border-2 text-[11px] text-left transition-all ${
                          deliveryDistance === 'within_2km'
                            ? 'border-indigo-600 bg-indigo-50/80 text-indigo-900 font-extrabold shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-600 font-bold'
                        }`}
                      >
                        <div className="font-black text-slate-900">২ কিমি এর মধ্যে</div>
                        <div className="text-[10px] text-indigo-600 font-black mt-0.5">৳৩০ {showPayment.isTest ? 'স্যাম্পল কালেকশন' : 'যাতায়াত ফি'}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeliveryDistance('around_5km')}
                        className={`p-2.5 rounded-xl border-2 text-[11px] text-left transition-all ${
                          deliveryDistance === 'around_5km'
                            ? 'border-indigo-600 bg-indigo-50/80 text-indigo-900 font-extrabold shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-600 font-bold'
                        }`}
                      >
                        <div className="font-black text-slate-900">প্রায় ৫ কিমি</div>
                        <div className="text-[10px] text-indigo-600 font-black mt-0.5">৳৫০ {showPayment.isTest ? 'স্যাম্পল কালেকশন' : 'যাতায়াত ফি'}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeliveryDistance('around_10km')}
                        className={`p-2.5 rounded-xl border-2 text-[11px] text-left transition-all ${
                          deliveryDistance === 'around_10km'
                            ? 'border-indigo-600 bg-indigo-50/80 text-indigo-900 font-extrabold shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-600 font-bold'
                        }`}
                      >
                        <div className="font-black text-slate-900">প্রায় ১০ কিমি</div>
                        <div className="text-[10px] text-indigo-600 font-black mt-0.5">৳৮০ {showPayment.isTest ? 'স্যাম্পল কালেকশন' : 'যাতায়াত ফি'}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeliveryDistance('none')}
                        className={`p-2.5 rounded-xl border-2 text-[11px] text-left transition-all ${
                          deliveryDistance === 'none'
                            ? 'border-slate-700 bg-slate-100 text-slate-900 font-extrabold shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-600 font-bold'
                        }`}
                      >
                        <div className="font-black text-slate-900">সরাসরি সেন্টারে সেবা</div>
                        <div className="text-[10px] text-emerald-600 font-black mt-0.5">৳০ (কালেকশন ফ্রি)</div>
                      </button>
                    </div>

                    {showPayment.isTest && (
                      <label className={`flex items-center justify-between gap-3 p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                        includeReportDelivery
                          ? 'border-indigo-600 bg-indigo-50/90 text-indigo-950 shadow-xs'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}>
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={includeReportDelivery}
                            onChange={(e) => setIncludeReportDelivery(e.target.checked)}
                            className="mt-0.5 w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                          />
                          <div>
                            <p className="text-xs font-black text-slate-900">
                              📄 টেস্টের রিপোর্ট পৌঁছে দেওয়া (রিপোর্ট ডেলিভারি)
                            </p>
                            <p className="text-[10px] font-bold text-slate-600">
                              স্যাম্পল কালেকশন ফির সাথে রিপোর্ট ডেলিভারির জন্য অতিরিক্ত ৳৫০ যুক্ত হবে
                            </p>
                          </div>
                        </div>
                        <span className={`text-xs font-black px-2.5 py-1 rounded-xl shrink-0 ${
                          includeReportDelivery ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
                        }`}>
                          +৳৫০
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">পেমেন্ট মাধ্যম নির্বাচন করুন</h4>
                
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentType('online')}
                    className={`py-3 px-3 rounded-2xl border-2 text-xs font-black transition-all flex flex-col items-center gap-1 ${
                      paymentType === 'online' ? 'border-blue-600 bg-blue-50 text-blue-600 shadow-sm' : 'border-slate-100 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <span className="text-base">📱</span>
                    <span>অনলাইন পেমেন্ট</span>
                    <span className="text-[9px] font-bold opacity-75">(bKash / Nagad)</span>
                  </button>
                  
                  <button
                    type="button"
                    onClick={() => setPaymentType('offline')}
                    className={`py-3 px-3 rounded-2xl border-2 text-xs font-black transition-all flex flex-col items-center gap-1 ${
                      paymentType === 'offline' ? 'border-emerald-600 bg-emerald-50 text-emerald-600 shadow-sm' : 'border-slate-100 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <span className="text-base">💵</span>
                    <span>ক্যাশ অন সেবা</span>
                    <span className="text-[9px] font-bold opacity-75">(সেবার পর নগদ দিন)</span>
                  </button>
                </div>

                {/* Online Mobile Banking Tabs (bKash & Nagad) */}
                {paymentType === 'online' && (
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-4 animate-in fade-in duration-200">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('bkash')}
                        className={`py-2.5 rounded-xl border-2 font-black text-xs transition-all flex items-center justify-center gap-1.5 ${
                          currentPayMethod === 'bkash'
                            ? 'border-pink-500 bg-pink-50 text-pink-600 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-500'
                        }`}
                      >
                        <span className="text-base">🌸</span> bKash (বিকাশ)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('nagad')}
                        className={`py-2.5 rounded-xl border-2 font-black text-xs transition-all flex items-center justify-center gap-1.5 ${
                          currentPayMethod === 'nagad'
                            ? 'border-orange-500 bg-orange-50 text-orange-600 shadow-sm'
                            : 'border-slate-200 bg-white text-slate-500'
                        }`}
                      >
                        <span className="text-base">🍊</span> Nagad (নগদ)
                      </button>
                    </div>

                    <div className={`p-3.5 rounded-xl text-xs space-y-2 font-bold ${
                      currentPayMethod === 'bkash' ? 'bg-pink-100/70 text-pink-950 border border-pink-200' : 'bg-orange-100/70 text-orange-950 border border-orange-200'
                    }`}>
                      <div className="flex items-center justify-between gap-2 font-black text-sm">
                        <span>{currentPayMethod === 'bkash' ? '🌸 বিকাশ Personal' : '🍊 নগদ Personal'} নম্বর:</span>
                        <span className="bg-white px-3 py-1 rounded-lg border border-slate-300 font-mono tracking-wider text-slate-900 select-all font-black">
                          {currentPayNumber}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed opacity-95">
                        ১. আমাদের অফিশিয়াল <span className="font-extrabold font-mono text-black">{currentPayMethod === 'bkash' ? 'bKash (01518395772)' : 'Nagad (01846800973)'}</span> নম্বরে ৳{totalPayableAmount} টাকা Send Money / Payment করুন।
                        <br />
                        ২. পেমেন্ট শেষে প্রাপ্ত ট্রানজেকশন আইডি (TrxID) নিচে লিখে সাবমিট করুন।
                      </p>
                    </div>

                    <div>
                      <label className="text-[10px] font-black uppercase text-slate-600 block mb-1">
                        পেমেন্ট TrxID (ট্রানজেকশন আইডি) *
                      </label>
                      <input
                        type="text"
                        value={trxId}
                        onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                        placeholder="যেমন: 9J87HG65"
                        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-mono font-black uppercase tracking-wider outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Submit & WhatsApp Action Buttons */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={submitOrder}
                  disabled={isProcessing}
                  className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs uppercase tracking-wide rounded-2xl shadow-lg shadow-blue-200 flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50"
                >
                  {isProcessing ? 'অর্ডার জমা হচ্ছে...' : '✓ কনফার্ম সার্ভিস অর্ডার'}
                </button>

                <button
                  type="button"
                  onClick={handleWhatsAppBooking}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wide rounded-2xl shadow-md flex items-center justify-center gap-2 active:scale-95 transition-all"
                >
                  <MessageSquare size={14} /> সরাসরি WhatsApp-এ অর্ডার ও ডিসকাউন্ট কনফার্ম করুন
                </button>
              </div>
            </div>
          </div>
      )}

      {/* Daily YouTube Quiz Entry Modal */}
      {showQuizModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-[32px] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl border border-slate-100 text-left relative">
            <div className="flex justify-between items-start border-b border-slate-100 pb-4">
              <div>
                <span className="inline-block bg-purple-100 text-purple-700 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-1">
                  দৈনিক প্রতিযোগিতা
                </span>
                <h3 className="text-lg font-black text-slate-800 tracking-tight flex items-center gap-2">
                  📺 ডেইলি ইউটিউব কুইজ এন্ট্রি ও সাবমিট
                </h3>
                <p className="text-[11px] text-slate-500 font-bold mt-1">
                  ইউটিউব ভিডিও দেখে সঠিক উত্তর ও আপলোড ডেট দিন এবং ক্যাশ প্রাইজ জিতে নিন!
                </p>
              </div>
              <button
                onClick={() => setShowQuizModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center text-sm font-bold transition-all"
              >
                ✕
              </button>
            </div>

            {allQuizzes.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <div className="text-4xl">📺</div>
                <p className="text-xs text-slate-400 font-extrabold uppercase italic">
                  আজকের কোনো নতুন কুইজ এন্ট্রি পাওয়া যায়নি। শীঘ্রই যুক্ত হবে!
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {allQuizzes.map((quiz) => {
                  const submission = allSubmissions.find(
                    sub => sub.quiz_id === quiz.id && sub.user_id === profile?.id
                  );
                  return (
                    <QuizCardItem
                      key={quiz.id}
                      quiz={quiz}
                      submission={submission}
                      userPhone={profile?.phone || ''}
                      onSubmitQuiz={handleQuizSubmit}
                    />
                  );
                })}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setShowQuizModal(false)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs rounded-xl transition-all"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      <LiveDoctorModal
        isOpen={showLiveDoctorModal}
        onClose={() => {
          setShowLiveDoctorModal(false);
          setLiveDoctorSelectedDoc(null);
        }}
        selectedDoctor={liveDoctorSelectedDoc}
        doctors={doctors}
        currentUser={profile ? {
          id: profile.id,
          name: profile.name,
          phone: profile.phone,
          email: profile.email
        } : null}
        onOpenSubscription={() => {
          setShowLiveDoctorModal(false);
          setHomeSubCategory('subscriptions');
          const subTarget = document.getElementById('subscription-section');
          if (subTarget) subTarget.scrollIntoView({ behavior: 'smooth' });
        }}
        onDoctorSelect={(doc) => setLiveDoctorSelectedDoc(doc)}
      />

      <ServiceWhatsAppOrderModal
        isOpen={serviceWhatsAppModalOpen}
        onClose={() => setServiceWhatsAppModalOpen(false)}
        initialServiceType={selectedServiceWhatsAppType}
        initialItemName={selectedServiceWhatsAppItemName}
        whatsappNumber={WHATSAPP_NUMBER}
        userProfile={profile ? {
          full_name: profile.name,
          phone: profile.phone,
          district: profile.district,
          address: profile.address
        } : null}
        db={db}
      />

      <WebsiteSearchChatbotModal
        isOpen={showChatbotModal}
        onClose={() => setShowChatbotModal(false)}
        doctors={doctors}
        hospitals={hospitals}
        labTests={labTests}
        pharmacyStores={allPharmacyStores}
        onNavigateCategory={(category) => {
          setActiveTab('home');
          setHomeSubCategory(category);
          setSelectedHospitalId(null);
          setSelectedSpecialty(null);
          setSelectedDay(null);
          navigate('/');
        }}
        onSelectDoctorBooking={(doc) => {
          setBookingDoctor(doc);
        }}
        onFilterByDoctorName={(query) => {
          setActiveTab('home');
          setHomeSubCategory('doctors');
          setSelectedHospitalId(null);
          setSelectedSpecialty(null);
          setDoctorSearchTerm(query);
          navigate('/');
        }}
        onSelectHospital={(hospId) => {
          setActiveTab('home');
          setHomeSubCategory('doctors');
          setSelectedHospitalId(hospId);
          setSelectedSpecialty(null);
          navigate('/');
        }}
        onOpenUserProfile={() => {
          if (user) {
            setActiveTab('profile');
            navigate('/');
          } else {
            setAuthMode('login');
            setShowAuthModal(true);
          }
        }}
        onOpenUserOrders={() => {
          if (user) {
            setActiveTab('orders');
            navigate('/');
          } else {
            setAuthMode('login');
            setShowAuthModal(true);
          }
        }}
        onOpenWhatsAppOrder={(type) => handleOpenServiceWhatsAppOrder(type || 'medicine')}
      />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => {
          setShowAuthModal(false);
          setAuthErrorMessage('');
          setAuthMode('login');
        }}
        authMode={authMode}
        setAuthMode={(mode) => {
          setAuthErrorMessage('');
          setAuthMode(mode);
        }}
        onSubmit={handleAuth}
        onGoogleLogin={handleGoogleLogin}
        isProcessing={isProcessing}
        errorMessage={authErrorMessage}
        onClearError={() => setAuthErrorMessage('')}
      />
    </div>
  );
}
