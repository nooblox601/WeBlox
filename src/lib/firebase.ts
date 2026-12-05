import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { AvatarConfig, StudioBlock } from '../types/roblox';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

let pendingSignIn: Promise<User> | null = null;

export async function signInWithGoogle(): Promise<User> {
  if (pendingSignIn) return pendingSignIn;
  pendingSignIn = signInWithPopup(auth, googleProvider)
    .then((res) => res.user)
    .finally(() => {
      pendingSignIn = null;
    });
  return pendingSignIn;
}

export function formatAuthError(error: unknown): {
  code: string;
  message: string;
  isCancellation: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code || '')
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        message:
          'Google sign-in popup was closed before completing. Re-open the popup to finish signing in.',
        isCancellation: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Sign-in was interrupted by another request. Please click Google Sign In once.',
        isCancellation: true,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Your browser blocked the Google sign-in popup. Allow popups for this site (or open the app in a standalone tab) and try again.',
        isCancellation: false,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message:
          'This domain is not authorized for Firebase Google Sign-In. Add the host in Firebase Console Authentication settings.',
        isCancellation: false,
      };
    default:
      return {
        code: code || 'auth/unknown',
        message:
          error instanceof Error
            ? error.message
            : 'Unable to complete Google sign-in. Please try again.',
        isCancellation: false,
      };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export interface CloudUserAccount {
  uid: string;
  displayName: string;
  robux: number;
  avatar: AvatarConfig;
  ownedIds: string[];
  likedIds: string[];
  dailyClaimedDate?: string;
}

export interface CloudStudioWorld {
  id: string;
  ownerId: string;
  creatorName: string;
  title: string;
  genre: string;
  blocks: StudioBlock[];
  isPublic: boolean;
}

function sanitizeAvatar(av: AvatarConfig): AvatarConfig {
  const cleanName = String(av.displayName || '').trim().slice(0, 24) || 'WeBloxer';
  return {
    displayName: cleanName,
    skinColor: String(av.skinColor || '#F5CD30').slice(0, 16),
    torsoColor: String(av.torsoColor || '#0074E0').slice(0, 16),
    pantsColor: String(av.pantsColor || '#5B9A3E').slice(0, 16),
    shirtStyle: av.shirtStyle,
    faceStyle: av.faceStyle,
    hatId: av.hatId,
    backId: av.backId,
  };
}

export async function loadOrCreateCloudAccount(
  user: User,
  fallback: Omit<CloudUserAccount, 'uid'>
): Promise<CloudUserAccount> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const privatePath = `users/${user.uid}/private/info`;
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as CloudUserAccount;
      // Sync private email separately
      if (user.email) {
        await setDoc(
          privateRef,
          {
            uid: user.uid,
            email: user.email.slice(0, 254),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch((err) => handleFirestoreError(err, OperationType.WRITE, privatePath));
      }
      return data;
    }

    const cleanAvatar = sanitizeAvatar({
      ...fallback.avatar,
      displayName: (user.displayName || fallback.avatar.displayName).slice(0, 24),
    });

    const newAccount = {
      uid: user.uid,
      displayName: cleanAvatar.displayName,
      robux: Math.max(0, Math.floor(fallback.robux)),
      avatar: cleanAvatar,
      ownedIds: fallback.ownedIds.slice(0, 64),
      likedIds: fallback.likedIds.slice(0, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newAccount);
    if (user.email) {
      await setDoc(privateRef, {
        uid: user.uid,
        email: user.email.slice(0, 254),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: user.uid,
      displayName: cleanAvatar.displayName,
      robux: newAccount.robux,
      avatar: cleanAvatar,
      ownedIds: newAccount.ownedIds,
      likedIds: newAccount.likedIds,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function saveCloudAccountPatch(
  uid: string,
  patch: Partial<Omit<CloudUserAccount, 'uid'>>
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.displayName !== undefined) {
      payload.displayName = String(patch.displayName).slice(0, 24);
    }
    if (patch.robux !== undefined) {
      payload.robux = Math.max(0, Math.floor(patch.robux));
    }
    if (patch.avatar !== undefined) {
      payload.avatar = sanitizeAvatar(patch.avatar);
      payload.displayName = String(patch.avatar.displayName || 'WeBloxer').slice(0, 24);
    }
    if (patch.ownedIds !== undefined) {
      payload.ownedIds = patch.ownedIds.slice(0, 64);
    }
    if (patch.likedIds !== undefined) {
      payload.likedIds = patch.likedIds.slice(0, 64);
    }
    if (patch.dailyClaimedDate !== undefined) {
      payload.dailyClaimedDate = String(patch.dailyClaimedDate).slice(0, 16);
    }
    await updateDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveCloudStudioWorld(
  user: User,
  title: string,
  genre: string,
  blocks: StudioBlock[],
  isPublic = true
): Promise<CloudStudioWorld> {
  const worldId = `world-${user.uid.slice(0, 10)}-${Date.now()}`;
  const path = `worlds/${worldId}`;
  const ref = doc(db, 'worlds', worldId);
  try {
    const docData = {
      id: worldId,
      ownerId: user.uid,
      creatorName: (user.displayName || '').trim().slice(0, 24) || 'WeBloxer',
      title: title.trim().slice(0, 60) || 'Untitled WeBlox World',
      genre: genre.slice(0, 24) || 'Sandbox',
      blocks: blocks.slice(0, 120),
      isPublic,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, docData);
    return {
      id: docData.id,
      ownerId: docData.ownerId,
      creatorName: docData.creatorName,
      title: docData.title,
      genre: docData.genre,
      blocks: docData.blocks,
      isPublic: docData.isPublic,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchPublicCloudWorlds(): Promise<CloudStudioWorld[]> {
  const path = 'worlds';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(12)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudStudioWorld);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
