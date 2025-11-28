import { UserTier, UserProfile, License } from '../types';
import { auth, googleProvider, db } from './firebaseConfig';
import { signInWithPopup, signOut, User } from "firebase/auth";
import { 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  addDoc, 
  query, 
  where, 
  getDocs, 
  deleteDoc,
  updateDoc
} from "firebase/firestore";

const ADMIN_EMAIL = 'km520daisy@gmail.com';

// Helper to map Firebase User to App UserProfile
async function mapUser(firebaseUser: User): Promise<UserProfile> {
  let tier = UserTier.FREE;
  let licenseKey = undefined;
  let proExpiresAt = undefined;

  // 1. Check if Admin (Hardcoded check always works)
  if (firebaseUser.email === ADMIN_EMAIL) {
    tier = UserTier.ADMIN;
  }

  // 2. Try to fetch/create user in Firestore
  try {
    const userRef = doc(db, "users", firebaseUser.email!);
    const userSnap = await getDoc(userRef);
    
    if (tier !== UserTier.ADMIN && userSnap.exists()) {
      const data = userSnap.data();
      tier = data.tier || UserTier.FREE;
      licenseKey = data.licenseKey;
      proExpiresAt = data.proExpiresAt;

      // Check Expiration
      if (tier === UserTier.PRO && proExpiresAt) {
        if (new Date() > new Date(proExpiresAt)) {
           console.log("Pro license expired, downgrading to FREE");
           tier = UserTier.FREE;
           // Update DB to reflect expiration
           await setDoc(userRef, { tier: UserTier.FREE, proExpiresAt: null }, { merge: true });
        }
      }
    }

    // Ensure user document exists (create if new)
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        email: firebaseUser.email,
        name: firebaseUser.displayName,
        tier: tier,
        createdAt: new Date().toISOString()
      }, { merge: true });
    }
  } catch (error: any) {
    console.warn("Firestore access failed (likely permission rules). Defaulting to session data.", error.code);
  }

  return {
    email: firebaseUser.email!,
    name: firebaseUser.displayName || 'User',
    photoURL: firebaseUser.photoURL || undefined,
    tier,
    licenseKey,
    proExpiresAt
  };
}

export const authService = {
  // Firebase Google Login
  async login(): Promise<UserProfile> {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return await mapUser(result.user);
    } catch (error) {
      console.error("Login failed detailed:", error);
      throw error;
    }
  },

  async logout(): Promise<void> {
    await signOut(auth);
  },

  // Helper to get current profile without re-login (for auth state change)
  async getCurrentUserProfile(firebaseUser: User): Promise<UserProfile> {
    return mapUser(firebaseUser);
  },

  // Admin: Update User Tier Directly
  async adminUpdateUserTier(email: string, tier: UserTier): Promise<void> {
    const userRef = doc(db, "users", email);
    await setDoc(userRef, { tier }, { merge: true });
  },

  // Admin: Generate Single-Use License
  async generateLicense(type: License['type'], email: string = ''): Promise<License> {
    const rawKey = Math.random().toString(36).substring(2, 15).toUpperCase();
    const hash = rawKey; 

    const now = new Date();
    const expiry = new Date();
    
    if (type === '1_MONTH') expiry.setMonth(now.getMonth() + 1);
    else if (type === '3_MONTH') expiry.setMonth(now.getMonth() + 3);
    else expiry.setFullYear(now.getFullYear() + 100);

    const licenseData = {
      key: `CANTO-${rawKey}`,
      hash,
      boundEmail: email || null,
      expiryDate: expiry.toISOString(),
      type,
      isShared: false,
      createdAt: now.toISOString()
    };

    await addDoc(collection(db, "licenses"), licenseData);
    return licenseData as License;
  },

  // Admin: Create Shared Monthly Passcode (e.g. "APRIL2025")
  async createSharedLicense(code: string, expiryDate: string): Promise<void> {
    const licenseData = {
      key: code,
      hash: code,
      boundEmail: null, 
      expiryDate: expiryDate, // Admin defined date
      type: 'MONTHLY_SHARED',
      isShared: true,
      createdAt: new Date().toISOString()
    };
    await addDoc(collection(db, "licenses"), licenseData);
  },

  // User: Redeem License (Handles both unique and shared keys)
  async redeemLicense(email: string, key: string): Promise<{ success: boolean; message: string; tier?: UserTier }> {
    try {
      // 1. Find the license
      const q = query(collection(db, "licenses"), where("key", "==", key));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        return { success: false, message: '無效的啟用碼或密碼 (Invalid Key)' };
      }

      const licenseDoc = querySnapshot.docs[0];
      const license = licenseDoc.data() as License;

      // 2. Validate Expiry
      if (new Date(license.expiryDate) < new Date()) {
        return { success: false, message: '此代碼/密碼已過期' };
      }

      // 3. Logic Branch: Shared vs Unique
      const userRef = doc(db, "users", email);

      if (license.isShared) {
         // Shared License: Do NOT bind email to license doc. 
         // Just give user PRO access until expiry.
         await setDoc(userRef, {
            tier: UserTier.PRO,
            licenseKey: key,
            proExpiresAt: license.expiryDate // User loses PRO when this date passes
         }, { merge: true });

         return { success: true, message: `成功啟用！有效期至 ${new Date(license.expiryDate).toLocaleDateString()}`, tier: UserTier.PRO };

      } else {
         // Unique License: Bind to email
         if (license.boundEmail && license.boundEmail !== email) {
            return { success: false, message: '此啟用碼已被綁定至其他帳號' };
         }

         // Bind License
         await updateDoc(licenseDoc.ref, {
           boundEmail: email
         });

         // Update User (Permanent PRO based on this key type logic, usually assumes logic handles expiry or manual downgrade if needed, but here we just set PRO)
         await setDoc(userRef, {
           tier: UserTier.PRO,
           licenseKey: key,
           proExpiresAt: license.expiryDate 
         }, { merge: true });

         return { success: true, message: '成功綁定啟用碼！', tier: UserTier.PRO };
      }

    } catch (error: any) {
      console.error("Redeem error", error);
      if (error.code === 'permission-denied') {
        return { success: false, message: '權限不足：請至 Firebase Console > Firestore > Rules 更新資料庫規則。' };
      }
      return { success: false, message: '系統錯誤，請稍後再試 (' + error.code + ')' };
    }
  },

  // Admin: Get All Licenses
  async getLicenses(): Promise<License[]> {
    try {
        const querySnapshot = await getDocs(collection(db, "licenses"));
        return querySnapshot.docs.map(doc => doc.data() as License);
    } catch (e) {
        console.error("Error fetching licenses", e);
        return [];
    }
  },

  // Admin: Delete License
  async deleteLicense(key: string): Promise<void> {
    const q = query(collection(db, "licenses"), where("key", "==", key));
    const querySnapshot = await getDocs(q);
    querySnapshot.forEach(async (doc) => {
      await deleteDoc(doc.ref);
    });
  }
};