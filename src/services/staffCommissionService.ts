import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db, ensureFirebaseAuthSession, runWithServiceOperatorFirestore } from '../../services/firebase';
import { Coupon, Order, Profile, Subscription, UserRole, Withdrawal } from '../../types';

export const STAFF_SUBSCRIPTION_COMMISSION_BDT = 50;
export const STAFF_ORDER_COMMISSION_PERCENT = 5;
export const STAFF_MIN_WITHDRAWAL_BDT = 50;

/**
 * Resolves the active EMPLOYEE profile associated with a referral code, staff ID, or coupon.
 */
export async function resolveEmployeeProfile(params: {
  staffId?: string;
  staffCode?: string;
  referredByCode?: string;
  confirmedByStaffId?: string;
  confirmedByStaffCode?: string;
  coupon?: Coupon | null;
  profilesList?: Profile[];
}): Promise<Profile | null> {
  const {
    staffId,
    staffCode,
    referredByCode,
    confirmedByStaffId,
    confirmedByStaffCode,
    coupon,
    profilesList = []
  } = params;

  const employees = profilesList.filter(p => p.role === UserRole.EMPLOYEE);

  const candidateIds = [staffId, confirmedByStaffId].filter(Boolean) as string[];
  for (const cid of candidateIds) {
    const byId = employees.find(e => e.id === cid);
    if (byId) return byId;
  }

  const candidateCodes = [staffCode, referredByCode, confirmedByStaffCode]
    .map(c => (c || '').trim().toUpperCase())
    .filter(Boolean);

  for (const code of candidateCodes) {
    const byCode = employees.find(e => (e.referral_code || '').trim().toUpperCase() === code);
    if (byCode) return byCode;
  }

  if (coupon) {
    if (coupon.assigned_staff_ids && coupon.assigned_staff_ids.length > 0) {
      const byCouponId = employees.find(e => coupon.assigned_staff_ids?.includes(e.id));
      if (byCouponId) return byCouponId;
    }
    if (coupon.assigned_staff_codes && coupon.assigned_staff_codes.length > 0) {
      const upperCodes = coupon.assigned_staff_codes.map(c => c.trim().toUpperCase());
      const byCouponCode = employees.find(
        e => e.referral_code && upperCodes.includes(e.referral_code.trim().toUpperCase())
      );
      if (byCouponCode) return byCouponCode;
    }
  }

  // Fallback Firestore lookup if local profilesList didn't contain employees
  try {
    await ensureFirebaseAuthSession();
    for (const cid of candidateIds) {
      try {
        const snap = await getDoc(doc(db, 'profiles', cid));
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as Profile;
          if (data.role === UserRole.EMPLOYEE) return data;
        }
      } catch {
        // continue
      }
    }

    for (const code of candidateCodes) {
      try {
        const codeVars = Array.from(new Set([code, code.toLowerCase()]));
        const q = query(collection(db, 'profiles'), where('referral_code', 'in', codeVars));
        const snap = await getDocs(q);
        const match = snap.docs
          .map(d => ({ id: d.id, ...d.data() } as Profile))
          .find(p => p.role === UserRole.EMPLOYEE);
        if (match) return match;
      } catch {
        // continue
      }
    }
  } catch {
    // Ignore lookup fallback errors
  }

  return null;
}

/**
 * Helper to execute an update against Firestore with automatic service-operator fallback
 * when the logged-in user does not have direct Firestore admin permissions on target docs.
 */
async function updateDocWithServiceFallback(
  collectionName: string,
  docId: string,
  data: Record<string, any>
): Promise<void> {
  try {
    await updateDoc(doc(db, collectionName, docId), data);
  } catch (err: any) {
    const code = String(err?.code || err?.message || '');
    if (
      code.includes('permission-denied') ||
      code.includes('PERMISSION_DENIED') ||
      code.includes('unauthenticated')
    ) {
      await runWithServiceOperatorFirestore(async serviceDb => {
        await updateDoc(doc(serviceDb, collectionName, docId), data);
      });
    } else {
      throw err;
    }
  }
}

async function setDocWithServiceFallback(
  collectionName: string,
  docId: string,
  data: Record<string, any>
): Promise<void> {
  try {
    await setDoc(doc(db, collectionName, docId), data);
  } catch (err: any) {
    const code = String(err?.code || err?.message || '');
    if (
      code.includes('permission-denied') ||
      code.includes('PERMISSION_DENIED') ||
      code.includes('unauthenticated')
    ) {
      await runWithServiceOperatorFirestore(async serviceDb => {
        await setDoc(doc(serviceDb, collectionName, docId), data);
      });
    } else {
      throw err;
    }
  }
}

/**
 * Credits 5% commission to the referring/confirming staff member's wallet (`taka_balance`)
 * once an order is verified or completed. Idempotently guarded by `staff_commission_credited`.
 */
export async function creditOrderCommissionToStaff(
  orderId: string,
  orderData: Partial<Order>,
  profilesList: Profile[] = []
): Promise<{
  credited: boolean;
  amount: number;
  staffId?: string;
  staffName?: string;
  staffCode?: string;
}> {
  if (!orderId) return { credited: false, amount: 0 };

  await ensureFirebaseAuthSession();

  // Read authoritative server state to guarantee idempotency
  let latestOrder: Partial<Order> = orderData;
  try {
    const snap = await getDoc(doc(db, 'orders', orderId));
    if (snap.exists()) {
      latestOrder = { id: snap.id, ...(snap.data() as Order) };
    }
  } catch {
    // Fallback to passed orderData
  }

  if (latestOrder.staff_commission_credited) {
    return {
      credited: false,
      amount: latestOrder.staff_commission_amount || 0,
      staffId: latestOrder.staff_commission_to_id,
      staffCode: latestOrder.staff_commission_to_code
    };
  }

  const netAmount = Math.max(0, Number(latestOrder.amount ?? orderData.amount ?? 0));
  if (netAmount <= 0) return { credited: false, amount: 0 };

  const staffProfile = await resolveEmployeeProfile({
    staffId: latestOrder.staff_id || orderData.staff_id,
    confirmedByStaffId: latestOrder.confirmed_by_staff_id || orderData.confirmed_by_staff_id,
    staffCode: latestOrder.staff_code || orderData.staff_code,
    referredByCode: latestOrder.referred_by_code || orderData.referred_by_code,
    confirmedByStaffCode: latestOrder.confirmed_by_staff_code || orderData.confirmed_by_staff_code,
    profilesList
  });

  if (!staffProfile) {
    return { credited: false, amount: 0 };
  }

  const commissionAmount = Math.round(netAmount * (STAFF_ORDER_COMMISSION_PERCENT / 100));
  if (commissionAmount <= 0) {
    return { credited: false, amount: 0 };
  }

  const nowIso = new Date().toISOString();
  const staffCode = (staffProfile.referral_code || '').trim().toUpperCase();

  await updateDocWithServiceFallback('profiles', staffProfile.id, {
    taka_balance: increment(commissionAmount),
    reward_points: increment(commissionAmount)
  });

  await updateDocWithServiceFallback('orders', orderId, {
    staff_id: latestOrder.staff_id || staffProfile.id,
    staff_name: latestOrder.staff_name || staffProfile.full_name,
    staff_code: latestOrder.staff_code || staffCode,
    staff_commission_rate: STAFF_ORDER_COMMISSION_PERCENT,
    staff_commission_amount: commissionAmount,
    staff_commission_credited: true,
    staff_commission_to_id: staffProfile.id,
    staff_commission_to_code: staffCode,
    staff_commission_credited_at: nowIso
  });

  return {
    credited: true,
    amount: commissionAmount,
    staffId: staffProfile.id,
    staffName: staffProfile.full_name,
    staffCode
  };
}

/**
 * Reverses a previously credited order commission if Admin cancels the order.
 */
export async function reverseOrderCommissionForStaff(
  orderId: string
): Promise<{ reversed: boolean; amount: number; staffId?: string }> {
  if (!orderId) return { reversed: false, amount: 0 };

  try {
    const snap = await getDoc(doc(db, 'orders', orderId));
    if (!snap.exists()) return { reversed: false, amount: 0 };

    const data = snap.data() as Order;
    if (!data.staff_commission_credited || !data.staff_commission_to_id || !data.staff_commission_amount) {
      return { reversed: false, amount: 0 };
    }

    const deductAmount = Math.max(0, Number(data.staff_commission_amount));
    if (deductAmount > 0) {
      await updateDocWithServiceFallback('profiles', data.staff_commission_to_id, {
        taka_balance: increment(-deductAmount),
        reward_points: increment(-deductAmount)
      });
    }

    await updateDocWithServiceFallback('orders', orderId, {
      staff_commission_credited: false
    });

    return {
      reversed: true,
      amount: deductAmount,
      staffId: data.staff_commission_to_id
    };
  } catch (err) {
    console.warn('Error reversing staff order commission:', err);
    return { reversed: false, amount: 0 };
  }
}

/**
 * Credits ৳50 flat commission to the referring staff member's wallet (`taka_balance`)
 * upon Admin approval of a subscription package.
 */
export async function creditSubscriptionCommissionToStaff(
  subscriptionId: string,
  subscriptionData: Partial<Subscription>,
  profilesList: Profile[] = []
): Promise<{
  credited: boolean;
  amount: number;
  staffId?: string;
  staffName?: string;
  staffCode?: string;
}> {
  if (!subscriptionId) return { credited: false, amount: 0 };

  await ensureFirebaseAuthSession();

  let latestSub: Partial<Subscription> = subscriptionData;
  try {
    const snap = await getDoc(doc(db, 'subscriptions', subscriptionId));
    if (snap.exists()) {
      latestSub = { id: snap.id, ...(snap.data() as Subscription) };
    }
  } catch {
    // Fallback to passed subscriptionData
  }

  if (latestSub.commission_credited) {
    return {
      credited: false,
      amount: latestSub.commission_amount || STAFF_SUBSCRIPTION_COMMISSION_BDT,
      staffId: latestSub.commission_to_id
    };
  }

  const staffProfile = await resolveEmployeeProfile({
    staffId: latestSub.staff_id || subscriptionData.staff_id,
    staffCode: latestSub.staff_code || subscriptionData.staff_code,
    referredByCode: latestSub.referred_by_code || subscriptionData.referred_by_code,
    profilesList
  });

  if (!staffProfile) {
    return { credited: false, amount: 0 };
  }

  const nowIso = new Date().toISOString();
  const staffCode = (staffProfile.referral_code || '').trim().toUpperCase();

  await updateDocWithServiceFallback('profiles', staffProfile.id, {
    taka_balance: increment(STAFF_SUBSCRIPTION_COMMISSION_BDT),
    reward_points: increment(STAFF_SUBSCRIPTION_COMMISSION_BDT)
  });

  await updateDocWithServiceFallback('subscriptions', subscriptionId, {
    staff_id: latestSub.staff_id || staffProfile.id,
    staff_name: latestSub.staff_name || staffProfile.full_name,
    staff_code: latestSub.staff_code || staffCode,
    commission_amount: STAFF_SUBSCRIPTION_COMMISSION_BDT,
    commission_credited: true,
    commission_to_id: staffProfile.id,
    commission_credited_at: nowIso
  });

  return {
    credited: true,
    amount: STAFF_SUBSCRIPTION_COMMISSION_BDT,
    staffId: staffProfile.id,
    staffName: staffProfile.full_name,
    staffCode
  };
}

/**
 * Submits a bKash or Nagad withdrawal request directly from a staff member's wallet (`taka_balance`).
 */
export async function submitStaffWithdrawalRequest(
  staffProfile: Profile,
  method: 'bkash' | 'nagad',
  accountNumber: string,
  amount: number
): Promise<{ ok: boolean; error?: string; withdrawal?: Withdrawal; newBalance?: number }> {
  const cleanNum = accountNumber.trim().replace(/[^0-9]/g, '');
  const numericAmount = Math.round(Number(amount) || 0);

  if (cleanNum.length !== 11 || !cleanNum.startsWith('01')) {
    return { ok: false, error: 'সঠিক ১১ ডিজিটের বিকাশ বা নগদ পার্সোনাল নম্বর দিন (যেমন: 017xxxxxxxx)।' };
  }
  if (numericAmount < STAFF_MIN_WITHDRAWAL_BDT) {
    return { ok: false, error: `সর্বনিম্ন উইথড্রয়াল পরিমাণ ৳${STAFF_MIN_WITHDRAWAL_BDT} টাকা।` };
  }

  await ensureFirebaseAuthSession();

  let liveBalance = Number(staffProfile.taka_balance || 0);
  try {
    const profSnap = await getDoc(doc(db, 'profiles', staffProfile.id));
    if (profSnap.exists()) {
      const data = profSnap.data() as Profile;
      if (typeof data.taka_balance === 'number') {
        liveBalance = data.taka_balance;
      }
    }
  } catch {
    // Use local staffProfile balance
  }

  if (numericAmount > liveBalance) {
    return {
      ok: false,
      error: `আপনার ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই (বর্তমান ব্যালেন্স: ৳${liveBalance})।`
    };
  }

  const withdrawalRef = doc(collection(db, 'withdrawals'));
  const newWithdrawal: Withdrawal = {
    id: withdrawalRef.id,
    user_id: staffProfile.id,
    user_full_name: staffProfile.full_name,
    user_phone: staffProfile.phone || '',
    method,
    account_number: cleanNum,
    amount: numericAmount,
    status: 'pending',
    is_staff_withdrawal: true,
    staff_code: (staffProfile.referral_code || '').trim().toUpperCase(),
    designation: staffProfile.designation || 'ফিল্ড স্টাফ',
    created_at: new Date().toISOString()
  };

  await setDocWithServiceFallback('withdrawals', withdrawalRef.id, newWithdrawal);
  await updateDocWithServiceFallback('profiles', staffProfile.id, {
    taka_balance: increment(-numericAmount)
  });

  return {
    ok: true,
    withdrawal: newWithdrawal,
    newBalance: Math.max(0, liveBalance - numericAmount)
  };
}
