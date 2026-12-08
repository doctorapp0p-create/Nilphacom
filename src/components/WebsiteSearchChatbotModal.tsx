import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bot,
  X,
  Send,
  Search,
  Stethoscope,
  Building,
  TestTube,
  Pill,
  Phone,
  MapPin,
  Clock,
  ArrowRight,
  Sparkles,
  Store,
  Calendar,
  MessageCircle,
  RotateCcw
} from 'lucide-react';
import { Doctor, Clinic, LabTest, PharmacyStore } from '../../types';
import { ALL_MEDICINES_DATA, DetailedMedicine } from '../data/medicineData';

export type ChatbotTargetCategory =
  | 'doctors'
  | 'live_doctor'
  | 'govt_health'
  | 'blood_donation'
  | 'hospitals'
  | 'dental'
  | 'labtests'
  | 'emergency'
  | 'buy_medicine'
  | 'pharmacy_shops'
  | 'medical_accessories'
  | 'medical_records'
  | 'free_doctors'
  | 'maternity_donation'
  | 'donation'
  | 'subscriptions';

interface WebsiteSearchChatbotModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctors: Doctor[];
  hospitals: Clinic[];
  labTests: LabTest[];
  pharmacyStores: PharmacyStore[];
  onNavigateCategory: (category: ChatbotTargetCategory) => void;
  onSelectDoctorBooking: (doctor: Doctor) => void;
  onFilterByDoctorName: (query: string) => void;
  onSelectHospital: (hospitalId: string) => void;
  onOpenUserProfile: () => void;
  onOpenUserOrders: () => void;
  onOpenWhatsAppOrder: (type?: 'medicine' | 'labtests' | 'accessories' | 'emergency') => void;
}

interface SearchServiceItem {
  id: string;
  title: string;
  summary: string;
  keywords: string[];
  badge: string;
  category?: ChatbotTargetCategory;
  specialAction?: 'profile' | 'orders' | 'whatsapp';
  actionLabel: string;
  phones?: string[];
}

interface MatchedMedicineItem {
  id: string;
  name: string;
  bnName?: string;
  generic?: string;
  company?: string;
  price: number;
  unit?: string;
  shopName?: string;
  shopPhone?: string;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  timestamp: string;
  services?: SearchServiceItem[];
  doctors?: Doctor[];
  hospitals?: Clinic[];
  labTests?: LabTest[];
  pharmacies?: PharmacyStore[];
  medicines?: MatchedMedicineItem[];
}

const WEBSITE_SERVICES: SearchServiceItem[] = [
  {
    id: 'srv_medicine_home',
    title: 'ঘরে বসে ঔষধ অর্ডার ও হোম ডেলিভারি',
    summary:
      'যেকোনো প্রয়োজনীয় ঔষধ ঘরে বসেই অর্ডার করুন, দ্রুত পৌঁছে যাবে আপনার বাসায়। সরাসরি কল বা হোয়াটসঅ্যাপেও অর্ডার করা যায়।',
    keywords: [
      'ওষুধ', 'ঔষধ', 'অর্ডার', 'হোম ডেলিভারি', 'বাসায়', 'বাসায়', 'মেডিসিন', 'medicine', 'order', 'delivery', 'pharmacy', 'oushod', 'osud'
    ],
    badge: '💊 হোম ডেলিভারি',
    category: 'buy_medicine',
    actionLabel: 'ঔষধ অর্ডার সেকশনে যান',
    phones: ['01352669100', '01846800973']
  },
  {
    id: 'srv_lab_home_sample',
    title: 'ঘরে বসে পরীক্ষা-নিরীক্ষা ও হোম স্যাম্পল কালেকশন',
    summary:
      'পরীক্ষার জন্য আর হসপিটালে আসতে হবে না, বাসায় গিয়ে স্যাম্পল কালেকশন করা হয়। যেখানে খুশি সেখানেই আপনার পরীক্ষা-নিরীক্ষা করুন।',
    keywords: [
      'টেস্ট', 'পরীক্ষা', 'ল্যাব', 'প্যাথলজি', 'স্যাম্পল', 'রক্ত পরীক্ষা', 'এক্সরে', 'আল্ট্রা', 'চেকআপ', 'lab', 'test', 'pathology', 'sample', 'checkup', 'porikkha'
    ],
    badge: '🧪 হোম স্যাম্পল কালেকশন',
    category: 'labtests',
    actionLabel: 'ল্যাব টেস্ট ও চেকআপ দেখুন',
    phones: ['01352669100', '01846800973']
  },
  {
    id: 'srv_pharmacy_shops',
    title: 'এলাকার কাছাকাছি ঔষধের দোকান ও দোকান নিবন্ধন',
    summary:
      'আপনার এলাকার কাছাকাছি নিবন্ধিত ফার্মেসিগুলো খুঁজুন, তাদের ঔষধের তালিকা দেখুন এবং সরাসরি দোকানের নাম্বারে অর্ডার করুন অথবা নতুন দোকান নিবন্ধন করুন।',
    keywords: [
      'দোকান', 'ফার্মেসি', 'ওষুধের দোকান', 'ঔষধের দোকান', 'নিবন্ধন', 'কাছাকাছি', 'shop', 'store', 'pharmacy', 'dokan', 'register shop'
    ],
    badge: '🏪 ঔষধের দোকান',
    category: 'pharmacy_shops',
    actionLabel: 'ঔষধের দোকানগুলো দেখুন'
  },
  {
    id: 'srv_doctors',
    title: 'বিশেষজ্ঞ ডাক্তার তালিকা ও সিরিয়াল বুকিং',
    summary:
      'মেডিসিন, বক্ষব্যাধি (চেস্ট), নিউরো, হৃদরোগ, গাইনি, শিশু, অর্থোপেডিক্স, চর্ম, নাক-কান-গলা, চক্ষু ও ডায়াবেটিস বিশেষজ্ঞ ডাক্তারদের চেম্বার সময় ও ফি দেখে সিরিয়াল দিন।',
    keywords: [
      'ডাক্তার', 'সিরিয়াল', 'চেম্বার', 'বিশেষজ্ঞ', 'চিকিৎসক', 'রোগী', 'doctor', 'serial', 'appointment', 'chamber', 'specialist', 'daktar', 'বক্ষব্যাধি', 'নিউরো', 'কার্ডিওলজি', 'মেডিসিন', 'গাইনি', 'শিশু', 'চর্ম', 'হৃদরোগ'
    ],
    badge: '👨‍⚕️ বিশেষজ্ঞ ডাক্তার',
    category: 'doctors',
    actionLabel: 'ডাক্তার তালিকা দেখুন'
  },
  {
    id: 'srv_live_doctor',
    title: 'লাইভ ডক্টর — ভিডিও কল কনসালটেশন',
    summary: 'ঘরে বসেই ভিডিও কলে অভিজ্ঞ ডাক্তারের সরাসরি পরামর্শ নিন।',
    keywords: ['লাইভ', 'ভিডিও কল', 'অনলাইন ডাক্তার', 'live', 'video', 'telemedicine', 'online doctor'],
    badge: '🔴 লাইভ ডক্টর',
    category: 'live_doctor',
    actionLabel: 'লাইভ ডক্টর দেখুন'
  },
  {
    id: 'srv_medical_accessories',
    title: 'মেডিকেল এক্সেসরিজ ও স্বাস্থ্য সরঞ্জাম',
    summary: 'প্রেসার মেশিন, গ্লুকোমিটার, নেবুলাইজার, থার্মোমিটার, অক্সিমিটারসহ সকল মেডিকেল এক্সেসরিজ অর্ডার করুন।',
    keywords: ['এক্সেসরিজ', 'সরঞ্জাম', 'মেশিন', 'প্রেসার', 'ডায়াবেটিস মেশিন', 'নেবুলাইজার', 'accessories', 'equipment', 'device', 'bp'],
    badge: '🩺 মেডিকেল এক্সেসরিজ',
    category: 'medical_accessories',
    actionLabel: 'এক্সেসরিজ দেখুন'
  },
  {
    id: 'srv_free_doctors',
    title: 'আজকের ফ্রি ডাক্তার সেবা ও ক্যাম্প',
    summary: 'অসহায় ও দুস্থ রোগীদের জন্য বিনামূল্যে বিশেষজ্ঞ ডাক্তার কনসালটেশন ও ফ্রি মেডিকেল ক্যাম্প সুবিধা।',
    keywords: ['ফ্রি', 'বিনামূল্যে', 'ক্যাম্প', 'অসহায়', 'free', 'camp', 'charity'],
    badge: '🎁 ফ্রি ডাক্তার সেবা',
    category: 'free_doctors',
    actionLabel: 'ফ্রি সেবা দেখুন'
  },
  {
    id: 'srv_maternity',
    title: 'গরিব প্রসূতি মায়েদের সিজার ডেলিভারি অনুদান (৳২,০০০)',
    summary: 'অসচ্ছল গর্ভবতী মায়েদের নিরাপদ সিজারের জন্য ২,০০০ টাকা আর্থিক সহায়তার আবেদন করুন।',
    keywords: ['সিজার', 'প্রসূতি', 'গর্ভবতী', 'মা', 'ডেলিভারি', 'অনুদান', '২০০০', 'maternity', 'caesar', 'pregnancy', 'mother'],
    badge: '🤰 মাতৃকল্যাণ অনুদান',
    category: 'maternity_donation',
    actionLabel: 'অনুদানের তথ্য দেখুন'
  },
  {
    id: 'srv_blood',
    title: 'জরুরি ব্লাড ডোনার ও রক্তদাতা ডিরেক্টরি',
    summary: 'নীলফামারী ও আশেপাশের এলাকার সকল রক্তদাতার গ্রুপভিত্তিক নাম্বার খুঁজুন অথবা রক্তদাতা হিসেবে নিবন্ধন করুন।',
    keywords: ['রক্ত', 'ব্লাড', 'ডোনার', 'রক্তদাতা', 'blood', 'donor', 'rokto', 'a+', 'b+', 'o+', 'ab+'],
    badge: '🩸 ব্লাড ডোনেট',
    category: 'blood_donation',
    actionLabel: 'রক্তদাতা খুঁজুন'
  },
  {
    id: 'srv_emergency',
    title: 'জরুরি SOS, অ্যাম্বুলেন্স ও অক্সিজেন সাপোর্ট',
    summary: 'জরুরি অ্যাম্বুলেন্স বুকিং, দূরত্ব অনুযায়ী ভাড়া হিসাব ও অক্সিজেন সিলিন্ডার সহায়তা।',
    keywords: ['জরুরি', 'অ্যাম্বুলেন্স', 'অক্সিজেন', 'sos', 'ambulance', 'oxygen', 'emergency'],
    badge: '🚨 জরুরি SOS',
    category: 'emergency',
    actionLabel: 'জরুরি সেবা খুলুন'
  },
  {
    id: 'srv_dental',
    title: 'ডেন্টাল চেম্বার ও দন্তরোগ সেবা',
    summary: 'অভিজ্ঞ ডেন্টাল সার্জন ও দাঁতের চিকিৎসার চেম্বার খুঁজুন।',
    keywords: ['দাঁত', 'ডেন্টাল', 'দন্ত', 'dental', 'dentist', 'tooth', 'dat'],
    badge: '🦷 ডেন্টাল চেম্বার',
    category: 'dental',
    actionLabel: 'ডেন্টাল চেম্বার দেখুন'
  },
  {
    id: 'srv_govt_health',
    title: 'সরকারি হাসপাতাল ও ই-টিকিট পোর্টাল',
    summary: 'সরকারি হাসপাতালের স্বাস্থ্যসেবা ও অনলাইন ই-টিকিট তথ্য।',
    keywords: ['সরকারি', 'ই-টিকিট', 'সদর হাসপাতাল', 'govt', 'government', 'ticket'],
    badge: '🏛️ সরকারি হাসপাতাল',
    category: 'govt_health',
    actionLabel: 'সরকারি পোর্টাল খুলুন'
  },
  {
    id: 'srv_subscriptions',
    title: 'হেলথ কার্ড সাবস্ক্রিপশন ও বিশেষ ছাড় প্যাকেজ',
    summary: 'স্বাস্থ্য কার্ড সাবস্ক্রিপশন নিলে ডাক্তার ভিজিট, টেস্ট ও সেবায় বিশেষ ডিসকাউন্ট ও অগ্রাধিকার পাওয়া যায়।',
    keywords: ['সাবস্ক্রিপশন', 'হেলথ কার্ড', 'প্যাকেজ', 'কার্ড', 'ডিসকাউন্ট', 'ছাড়', 'subscription', 'card', 'package', 'discount'],
    badge: '💳 হেলথ কার্ড',
    category: 'subscriptions',
    actionLabel: 'সাবস্ক্রিপশন প্যাকেজ দেখুন'
  },
  {
    id: 'srv_donation',
    title: 'মানবতার কল্যাণে ডোনেশন ও যাকাত ফান্ড',
    summary: 'অসহায় রোগীদের চিকিৎসায় অনুদান দিন অথবা চিকিৎসা সহায়তার জন্য আবেদন করুন।',
    keywords: ['ডোনেশন', 'যাকাত', 'দান', 'ফান্ড', 'সহায়তা', 'চিকিৎসা সহায়তা', 'donation', 'zakat', 'help'],
    badge: '🤲 ডোনেশন ও যাকাত',
    category: 'donation',
    actionLabel: 'ডোনেশন পোর্টাল দেখুন'
  },
  {
    id: 'srv_records',
    title: 'ডিজিটাল প্রেসক্রিপশন ভল্ট ও মেডিকেল রেকর্ডস',
    summary: 'আপনার সকল প্রেসক্রিপশন ও টেস্ট রিপোর্ট নিরাপদে সংরক্ষণ ও দেখতে পারবেন।',
    keywords: ['প্রেসক্রিপশন', 'রিপোর্ট', 'চিকিৎসা পত্র', 'ভল্ট', 'prescription', 'report', 'records'],
    badge: '📁 মেডিকেল রেকর্ডস',
    category: 'medical_records',
    actionLabel: 'প্রেসক্রিপশন ভল্ট খুলুন'
  },
  {
    id: 'srv_profile_history',
    title: 'রোগীর প্রোফাইল, সিরিয়াল ও অর্ডার হিস্টোরি',
    summary: 'আপনার রেজিস্ট্রেশন তথ্য, কবে কোন ডাক্তারকে দেখিয়েছেন বা কবে দেখাবেন, এবং ঔষধ ও টেস্ট অর্ডারের পূর্ণাঙ্গ হিসাব প্রোফাইলে দেখতে পারবেন।',
    keywords: ['প্রোফাইল', 'হিস্টোরি', 'আমার অর্ডার', 'কবে দেখাবো', 'profile', 'history', 'my order', 'account'],
    badge: '👤 প্রোফাইল ও হিস্টোরি',
    specialAction: 'profile',
    actionLabel: 'আমার প্রোফাইল দেখুন'
  },
  {
    id: 'srv_contact',
    title: 'হেল্পলাইন, হটলাইন ও সরাসরি যোগাযোগ',
    summary: 'যেকোনো তথ্য, ডাক্তার সিরিয়াল, ঔষধ অর্ডার বা বাসায় গিয়ে টেস্ট স্যাম্পল কালেকশনের জন্য সরাসরি কল বা হোয়াটসঅ্যাপ করুন।',
    keywords: ['যোগাযোগ', 'নাম্বার', 'ফোন', 'কল', 'হটলাইন', 'হেল্পলাইন', 'হোয়াটসঅ্যাপ', 'হোয়াটসঅ্যাপ', 'সাহায্য', 'contact', 'phone', 'number', 'hotline', 'helpline', 'whatsapp', 'support', 'call'],
    badge: '📞 ২৪/৭ হেল্পলাইন',
    specialAction: 'whatsapp',
    actionLabel: 'হোয়াটসঅ্যাপে যোগাযোগ করুন',
    phones: ['01352669100', '01846800973']
  }
];

const QUICK_PROMPTS = [
  'ডাক্তার খুঁজুন',
  'ঘরে বসে ঔষধ অর্ডার',
  'বাসায় স্যাম্পল কালেকশন ও টেস্ট',
  'বক্ষব্যাধি / নিউরো ডাক্তার',
  'নিকটস্থ ঔষধের দোকান',
  'যোগাযোগ নাম্বার',
  'সিজারে ২,০০০ টাকা অনুদান',
  'রক্তদাতা খুঁজুন'
];

const KEYWORD_SYNONYMS: Record<string, string[]> = {
  chest: ['বক্ষব্যাধি', 'চেস্ট', 'শ্বাসকষ্ট', 'হাঁপানি', 'ফুসফুস'],
  neuro: ['নিউরো', 'ব্রেইন', 'স্নায়ু', 'মাথাব্যথা', 'স্ট্রোক'],
  cardio: ['কার্ডিওলজি', 'হৃদরোগ', 'হার্ট', 'heart', 'বুকে ব্যথা'],
  medicine: ['মেডিসিন', 'জ্বর', 'সাধারণ রোগ', 'ওষুধ', 'ঔষধ', 'osud', 'oushod'],
  diabetes: ['ডায়াবেটিস', 'ডায়াবেটিস', 'সুগার', 'সিসিডি', 'insulin'],
  gynae: ['গাইনি', 'প্রসূতি', 'মাতৃ', 'সিজার', 'গর্ভবতী', 'স্ত্রী'],
  child: ['শিশু', 'বাচ্চা', 'পেডিয়াট্রিক'],
  skin: ['চর্ম', 'ত্বক', 'এলার্জি', 'skin'],
  dental: ['ডেন্টাল', 'দাঁত', 'দন্ত'],
  eye: ['চক্ষু', 'চোখ'],
  ortho: ['অর্থোপেডিক', 'হাড়', 'হাড়', 'বাত', 'জয়েন্ট'],
  ent: ['নাক', 'কান', 'গলা'],
  test: ['পরীক্ষা', 'ল্যাব', 'প্যাথলজি', 'স্যাম্পল', 'চেকআপ', 'ডায়াগনস্টিক', 'porikkha', 'cbc', 'xray', 'x-ray', 'ecg', 'usg'],
  hospital: ['হাসপাতাল', 'ক্লিনিক', 'ডায়াগনস্টিক', 'ইবাদত', 'এ আর জেনারেল', 'hospital', 'clinic'],
  pharmacy: ['দোকান', 'ফার্মেসি', 'store', 'shop', 'dokan'],
  contact: ['যোগাযোগ', 'নাম্বার', 'ফোন', 'কল', 'হটলাইন', 'হেল্প', 'whatsapp', 'phone', 'number']
};

function expandQueryTokens(rawQuery: string): string[] {
  const normalized = rawQuery
    .toLowerCase()
    .replace(/[?,।!'"()\-:;]+/g, ' ')
    .trim();
  const baseTokens = normalized.split(/\s+/).filter(t => t.length >= 2);
  const expanded = new Set<string>([normalized, ...baseTokens]);

  for (const token of baseTokens) {
    Object.entries(KEYWORD_SYNONYMS).forEach(([key, synonyms]) => {
      const allTerms = [key, ...synonyms];
      if (allTerms.some(term => term.includes(token) || token.includes(term))) {
        allTerms.forEach(term => expanded.add(term.toLowerCase()));
      }
    });
  }
  return Array.from(expanded);
}

function scoreTextMatch(haystack: string, tokens: string[], fullQuery: string): number {
  const text = haystack.toLowerCase();
  if (!text) return 0;
  let score = 0;
  if (fullQuery && text.includes(fullQuery)) score += 12;
  for (const token of tokens) {
    if (token.length >= 2 && text.includes(token)) {
      score += 3;
    }
  }
  return score;
}

export const WebsiteSearchChatbotModal: React.FC<WebsiteSearchChatbotModalProps> = ({
  isOpen,
  onClose,
  doctors,
  hospitals,
  labTests,
  pharmacyStores,
  onNavigateCategory,
  onSelectDoctorBooking,
  onFilterByDoctorName,
  onSelectHospital,
  onOpenUserProfile,
  onOpenUserOrders,
  onOpenWhatsAppOrder
}) => {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome_bot',
      sender: 'bot',
      text: 'আসসালামু আলাইকুম! আমি Nilpha চ্যাট বোট। ডাক্তার, হাসপাতাল, ল্যাব টেস্ট, ঔষধ, ঔষধের দোকান বা ওয়েবসাইটের যেকোনো সেবা সম্পর্কে নিচে লিখে সার্চ করুন — আমি সাথে সাথে সঠিক তথ্য ও লিংক খুঁজে দিচ্ছি।',
      timestamp: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Flatten approved pharmacy custom medicines so search includes local pharmacy items too
  const storeCustomMedicines = useMemo<MatchedMedicineItem[]>(() => {
    const items: MatchedMedicineItem[] = [];
    pharmacyStores
      .filter(s => s.status === 'approved')
      .forEach(store => {
        (store.medicines || []).forEach((med, idx) => {
          items.push({
            id: `store_med_${store.id}_${med.id || idx}`,
            name: med.name,
            generic: med.generic,
            price: Number(med.price) || 0,
            unit: med.pack_size,
            shopName: store.shop_name,
            shopPhone: store.phone
          });
        });
      });
    return items;
  }, [pharmacyStores]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const runSearch = (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;

    const nowTime = new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: nowTime
    };

    const fullQuery = trimmed.toLowerCase();
    const tokens = expandQueryTokens(trimmed);

    // 1. Match Doctors
    const matchedDoctors = doctors
      .map(doc => {
        const hay = [
          doc.name,
          doc.specialty,
          doc.degrees,
          doc.chamber_name,
          doc.chamber_address,
          doc.visiting_days,
          doc.visiting_hours,
          doc.bio
        ]
          .filter(Boolean)
          .join(' ');
        return { item: doc, score: scoreTextMatch(hay, tokens, fullQuery) };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(x => x.item);

    // 2. Match Hospitals
    const matchedHospitals = hospitals
      .map(hosp => {
        const hay = [
          hosp.name,
          hosp.address,
          hosp.phone,
          hosp.discount_info,
          ...(hosp.specialties || [])
        ]
          .filter(Boolean)
          .join(' ');
        return { item: hosp, score: scoreTextMatch(hay, tokens, fullQuery) };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(x => x.item);

    // 3. Match Lab Tests
    const matchedLabTests = labTests
      .map(test => {
        const hay = [test.name, test.bnName, test.category].filter(Boolean).join(' ');
        return { item: test, score: scoreTextMatch(hay, tokens, fullQuery) };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(x => x.item);

    // 4. Match Pharmacy Stores
    const matchedPharmacies = pharmacyStores
      .filter(s => s.status === 'approved')
      .map(store => {
        const hay = [
          store.shop_name,
          store.address,
          store.district,
          store.upazila,
          store.union,
          store.village,
          store.phone,
          store.tagline
        ]
          .filter(Boolean)
          .join(' ');
        return { item: store, score: scoreTextMatch(hay, tokens, fullQuery) };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(x => x.item);

    // 5. Match Medicines (Store custom + Catalog)
    const matchedStoreMeds = storeCustomMedicines
      .map(med => {
        const hay = [med.name, med.generic, med.shopName].filter(Boolean).join(' ');
        return { item: med, score: scoreTextMatch(hay, tokens, fullQuery) };
      })
      .filter(x => x.score > 0);

    const matchedCatalogMeds = (ALL_MEDICINES_DATA as DetailedMedicine[])
      .map(med => {
        const hay = [med.name, med.bnName, med.generic, med.company, med.companyBn, med.typeBn, med.bnDescription]
          .filter(Boolean)
          .join(' ');
        return {
          item: {
            id: med.id,
            name: med.name,
            bnName: med.bnName,
            generic: med.generic,
            company: med.companyBn || med.company,
            price: med.price,
            unit: med.unit
          } as MatchedMedicineItem,
          score: scoreTextMatch(hay, tokens, fullQuery)
        };
      })
      .filter(x => x.score > 0);

    const matchedMedicines = [...matchedStoreMeds, ...matchedCatalogMeds]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(x => x.item);

    // 6. Match Website Services / Guides
    const matchedServices = WEBSITE_SERVICES.map(srv => {
      const hay = [srv.title, srv.summary, ...srv.keywords].join(' ');
      return { item: srv, score: scoreTextMatch(hay, tokens, fullQuery) };
    })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(x => x.item);

    const totalHits =
      matchedDoctors.length +
      matchedHospitals.length +
      matchedLabTests.length +
      matchedPharmacies.length +
      matchedMedicines.length +
      matchedServices.length;

    let botText = '';
    if (totalHits > 0) {
      const parts: string[] = [];
      if (matchedDoctors.length > 0) parts.push(`${matchedDoctors.length} জন ডাক্তার`);
      if (matchedHospitals.length > 0) parts.push(`${matchedHospitals.length} টি হাসপাতাল`);
      if (matchedLabTests.length > 0) parts.push(`${matchedLabTests.length} টি ল্যাব টেস্ট`);
      if (matchedMedicines.length > 0) parts.push(`${matchedMedicines.length} টি ঔষধ/পণ্য`);
      if (matchedPharmacies.length > 0) parts.push(`${matchedPharmacies.length} টি ঔষধের দোকান`);
      if (matchedServices.length > 0) parts.push(`${matchedServices.length} টি ওয়েবসাইট সেবা`);

      botText = `"${trimmed}" অনুযায়ী ওয়েবসাইটে ${parts.join(', ')} পাওয়া গেছে। নিচের যেকোনো কার্ডে ক্লিক করে সরাসরি তথ্য ও সেবা নিতে পারেন:`;
    } else {
      botText = `দুঃখিত, "${trimmed}" নামে সরাসরি কোনো মিল খুঁজে পাওয়া যায়নি। ডাক্তার বা রোগের নাম, ঔষধের নাম (যেমন: Napa), টেস্টের নাম (যেমন: CBC), বা "অর্ডার", "দোকান", "অনুদান" লিখে আবার চেষ্টা করুন অথবা সরাসরি হেল্পলাইনে কল করুন।`;
    }

    const botMsg: ChatMessage = {
      id: `bot_${Date.now() + 1}`,
      sender: 'bot',
      text: botText,
      timestamp: nowTime,
      services: matchedServices,
      doctors: matchedDoctors,
      hospitals: matchedHospitals,
      labTests: matchedLabTests,
      pharmacies: matchedPharmacies,
      medicines: matchedMedicines
    };

    setMessages(prev => [...prev, userMsg, botMsg]);
    setInput('');
  };

  const handleReset = () => {
    setMessages([
      {
        id: 'welcome_bot_reset',
        sender: 'bot',
        text: 'নতুন সার্চের জন্য প্রস্তুত! ডাক্তার, হাসপাতাল, ল্যাব টেস্ট, ঔষধ বা ওয়েবসাইটের যেকোনো তথ্য জানতে সার্চ করুন।',
        timestamp: new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })
      }
    ]);
    setInput('');
    setTimeout(() => inputRef.current?.focus(), 80);
  };

  const handleServiceNavigate = (srv: SearchServiceItem) => {
    onClose();
    if (srv.specialAction === 'profile') {
      onOpenUserProfile();
      return;
    }
    if (srv.specialAction === 'orders') {
      onOpenUserOrders();
      return;
    }
    if (srv.specialAction === 'whatsapp') {
      onOpenWhatsAppOrder('medicine');
      return;
    }
    if (srv.category) {
      onNavigateCategory(srv.category);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div className="bg-white w-full sm:max-w-2xl h-[92vh] sm:h-[85vh] sm:rounded-3xl rounded-t-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-700 text-white px-4 py-3.5 flex items-center justify-between gap-3 shrink-0 shadow-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-inner">
              <Bot size={22} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-1.5">
                <span>Nilpha চ্যাট বোট</span>
                <span className="text-[9px] bg-emerald-400 text-slate-950 px-2 py-0.5 rounded-full font-black">
                  সার্চ সহায়ক
                </span>
              </h3>
              <p className="text-[11px] text-blue-100 font-medium truncate">
                ডাক্তার, ঔষধ, টেস্ট, হাসপাতাল ও সেবার তথ্য খুঁজুন
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleReset}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
              title="চ্যাট রিসেট করুন"
            >
              <RotateCcw size={16} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-rose-500 text-white transition-colors cursor-pointer"
              title="বন্ধ করুন"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Quick Topic Chips */}
        <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <span className="text-[10px] font-black text-slate-500 flex items-center gap-1 shrink-0 mr-1">
            <Sparkles size={12} className="text-indigo-600" /> দ্রুত সার্চ:
          </span>
          {QUICK_PROMPTS.map(q => (
            <button
              key={q}
              onClick={() => runSearch(q)}
              className="text-[11px] font-bold bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 px-2.5 py-1 rounded-full shrink-0 transition-all cursor-pointer shadow-2xs"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 bg-slate-50/70">
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'} space-y-2`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-indigo-600 text-white font-bold rounded-br-sm'
                    : 'bg-white text-slate-800 border border-slate-200 font-semibold rounded-bl-sm'
                }`}
              >
                <p>{msg.text}</p>
                <span
                  className={`block text-[9px] mt-1 ${
                    msg.sender === 'user' ? 'text-indigo-200 text-right' : 'text-slate-400'
                  }`}
                >
                  {msg.timestamp}
                </span>
              </div>

              {/* Matched Interactive Result Cards for Bot Reply */}
              {msg.sender === 'bot' && msg.id !== 'welcome_bot' && (
                <div className="w-full max-w-[96%] space-y-2.5 pl-1">
                  {/* Services */}
                  {msg.services && msg.services.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black text-indigo-700 uppercase tracking-wider">
                        📌 ওয়েবসাইটের প্রাসঙ্গিক সেবা
                      </p>
                      <div className="grid grid-cols-1 gap-2">
                        {msg.services.map(srv => (
                          <div
                            key={srv.id}
                            className="bg-white border border-indigo-100 rounded-2xl p-3 shadow-xs space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <span className="inline-block text-[10px] font-black bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md">
                                  {srv.badge}
                                </span>
                                <h4 className="text-xs sm:text-sm font-black text-slate-900">{srv.title}</h4>
                              </div>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">{srv.summary}</p>
                            {srv.phones && srv.phones.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {srv.phones.map(p => (
                                  <a
                                    key={p}
                                    href={`tel:${p}`}
                                    className="inline-flex items-center gap-1 text-[11px] font-mono font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-lg hover:bg-emerald-100"
                                  >
                                    <Phone size={10} /> {p}
                                  </a>
                                ))}
                              </div>
                            )}
                            <button
                              onClick={() => handleServiceNavigate(srv)}
                              className="inline-flex items-center gap-1 text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl transition-all cursor-pointer"
                            >
                              <span>{srv.actionLabel}</span>
                              <ArrowRight size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Doctors */}
                  {msg.doctors && msg.doctors.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black text-blue-700 uppercase tracking-wider flex items-center gap-1">
                        <Stethoscope size={12} /> বিশেষজ্ঞ ডাক্তার ({msg.doctors.length})
                      </p>
                      <div className="grid grid-cols-1 gap-2">
                        {msg.doctors.map(doc => (
                          <div
                            key={doc.id}
                            className="bg-white border border-blue-100 rounded-2xl p-3 shadow-xs space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h4 className="text-xs sm:text-sm font-black text-slate-900">{doc.name}</h4>
                                <p className="text-[11px] font-bold text-blue-700">{doc.specialty}</p>
                                {doc.degrees && (
                                  <p className="text-[10px] text-slate-500 line-clamp-1">{doc.degrees}</p>
                                )}
                              </div>
                              <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg shrink-0">
                                ফি: ৳{doc.fee || 500}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-600 space-y-0.5">
                              {doc.chamber_name && (
                                <p className="flex items-center gap-1">
                                  <MapPin size={10} className="text-rose-500 shrink-0" />
                                  <span>
                                    {doc.chamber_name}
                                    {doc.chamber_address ? ` — ${doc.chamber_address}` : ''}
                                  </span>
                                </p>
                              )}
                              {(doc.visiting_hours || doc.visiting_days) && (
                                <p className="flex items-center gap-1">
                                  <Clock size={10} className="text-amber-600 shrink-0" />
                                  <span>
                                    {[doc.visiting_days, doc.visiting_hours].filter(Boolean).join(' • ')}
                                  </span>
                                </p>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <button
                                onClick={() => {
                                  onClose();
                                  onSelectDoctorBooking(doc);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-black bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl cursor-pointer"
                              >
                                <Calendar size={11} /> সিরিয়াল দিন
                              </button>
                              <button
                                onClick={() => {
                                  onClose();
                                  onFilterByDoctorName(doc.name);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-xl cursor-pointer"
                              >
                                ডাক্তার পেজে দেখুন
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Hospitals */}
                  {msg.hospitals && msg.hospitals.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black text-teal-700 uppercase tracking-wider flex items-center gap-1">
                        <Building size={12} /> হাসপাতাল ও ডায়াগনস্টিক ({msg.hospitals.length})
                      </p>
                      <div className="grid grid-cols-1 gap-2">
                        {msg.hospitals.map(hosp => (
                          <div
                            key={hosp.id}
                            className="bg-white border border-teal-100 rounded-2xl p-3 shadow-xs space-y-1.5"
                          >
                            <h4 className="text-xs sm:text-sm font-black text-slate-900">{hosp.name}</h4>
                            {hosp.address && (
                              <p className="text-[10px] text-slate-600 flex items-center gap-1">
                                <MapPin size={10} className="text-teal-600 shrink-0" /> {hosp.address}
                              </p>
                            )}
                            {hosp.phone && (
                              <a
                                href={`tel:${hosp.phone}`}
                                className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-teal-700"
                              >
                                <Phone size={10} /> {hosp.phone}
                              </a>
                            )}
                            <div>
                              <button
                                onClick={() => {
                                  onClose();
                                  onSelectHospital(hosp.id);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-black bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-xl cursor-pointer"
                              >
                                <span>ডাক্তার ও বিস্তারিত দেখুন</span>
                                <ArrowRight size={11} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Lab Tests */}
                  {msg.labTests && msg.labTests.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black text-purple-700 uppercase tracking-wider flex items-center gap-1">
                        <TestTube size={12} /> প্যাথলজিক্যাল ও ল্যাব টেস্ট ({msg.labTests.length})
                      </p>
                      <div className="bg-white border border-purple-100 rounded-2xl p-3 shadow-xs space-y-2">
                        <div className="divide-y divide-slate-100">
                          {msg.labTests.map(test => (
                            <div key={test.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                              <div>
                                <p className="font-black text-slate-800">{test.bnName || test.name}</p>
                                {test.bnName && <p className="text-[10px] text-slate-500">{test.name}</p>}
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-black text-purple-700">৳{test.nilphaPrice}</span>
                                {test.hospitalPrice > test.nilphaPrice && (
                                  <span className="ml-1 text-[10px] text-slate-400 line-through">
                                    ৳{test.hospitalPrice}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-600 bg-purple-50 p-2 rounded-xl font-bold">
                          🏠 বাসায় গিয়ে স্যাম্পল কালেকশন করা হয়। যোগাযোগ: 01352669100, 01846800973
                        </p>
                        <button
                          onClick={() => {
                            onClose();
                            onNavigateCategory('labtests');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-black bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-xl cursor-pointer"
                        >
                          <span>সকল ল্যাব টেস্ট ও অর্ডার</span>
                          <ArrowRight size={11} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Medicines */}
                  {msg.medicines && msg.medicines.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black text-emerald-700 uppercase tracking-wider flex items-center gap-1">
                        <Pill size={12} /> ঔষধ ও পণ্য ({msg.medicines.length})
                      </p>
                      <div className="bg-white border border-emerald-100 rounded-2xl p-3 shadow-xs space-y-2">
                        <div className="divide-y divide-slate-100">
                          {msg.medicines.map(med => (
                            <div key={med.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <p className="font-black text-slate-800 truncate">{med.bnName || med.name}</p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {med.generic || med.company || ''}
                                  {med.shopName ? ` • 🏪 ${med.shopName}` : ''}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-black text-emerald-700">৳{med.price}</span>
                                {med.unit && <span className="block text-[9px] text-slate-400">{med.unit}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                        <button
                          onClick={() => {
                            onClose();
                            onNavigateCategory('buy_medicine');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-black bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl cursor-pointer"
                        >
                          <span>ঔষধ অর্ডার পেজে যান</span>
                          <ArrowRight size={11} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Pharmacy Stores */}
                  {msg.pharmacies && msg.pharmacies.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black text-amber-700 uppercase tracking-wider flex items-center gap-1">
                        <Store size={12} /> নিবন্ধিত ঔষধের দোকান ({msg.pharmacies.length})
                      </p>
                      <div className="grid grid-cols-1 gap-2">
                        {msg.pharmacies.map(store => (
                          <div
                            key={store.id}
                            className="bg-white border border-amber-200 rounded-2xl p-3 shadow-xs space-y-1.5"
                          >
                            <h4 className="text-xs font-black text-slate-900">{store.shop_name}</h4>
                            <p className="text-[10px] text-slate-600 flex items-center gap-1">
                              <MapPin size={10} className="text-amber-600 shrink-0" />
                              {[store.village, store.union, store.upazila, store.district].filter(Boolean).join(', ') ||
                                store.address}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              {store.phone && (
                                <a
                                  href={`tel:${store.phone}`}
                                  className="inline-flex items-center gap-1 text-[10px] font-mono font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1 rounded-lg"
                                >
                                  <Phone size={10} /> {store.phone}
                                </a>
                              )}
                              <button
                                onClick={() => {
                                  onClose();
                                  onNavigateCategory('pharmacy_shops');
                                }}
                                className="inline-flex items-center gap-1 text-[10px] font-black bg-amber-500 hover:bg-amber-600 text-slate-950 px-2.5 py-1 rounded-lg cursor-pointer"
                              >
                                দোকান ভিজিট করুন <ArrowRight size={10} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Helpful Direct Contact Footer if no specific results */}
                  {!msg.services?.length &&
                    !msg.doctors?.length &&
                    !msg.hospitals?.length &&
                    !msg.labTests?.length &&
                    !msg.medicines?.length &&
                    !msg.pharmacies?.length && (
                      <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center gap-2">
                        <a
                          href="tel:01352669100"
                          className="inline-flex items-center gap-1 text-[11px] font-mono font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1.5 rounded-xl"
                        >
                          <Phone size={12} /> 01352669100
                        </a>
                        <a
                          href="tel:01846800973"
                          className="inline-flex items-center gap-1 text-[11px] font-mono font-black bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1.5 rounded-xl"
                        >
                          <Phone size={12} /> 01846800973
                        </a>
                        <button
                          onClick={() => {
                            onClose();
                            onOpenWhatsAppOrder('medicine');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-black bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl cursor-pointer"
                        >
                          <MessageCircle size={12} /> হোয়াটসঅ্যাপ সহায়তা
                        </button>
                      </div>
                    )}
                </div>
              )}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(input);
          }}
          className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
        >
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="ডাক্তার, ঔষধ, টেস্ট, হাসপাতাল বা যেকোনো তথ্য লিখুন..."
              className="w-full bg-slate-100 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-indigo-500 rounded-2xl pl-9 pr-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 outline-none transition-all"
            />
          </div>
          <button
            type="submit"
            disabled={!input.trim()}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
          >
            <Send size={14} />
            <span>খুঁজুন</span>
          </button>
        </form>
      </div>
    </div>
  );
};
