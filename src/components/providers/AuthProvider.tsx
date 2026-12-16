'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/browser';
import type { CrucibleUser as User, CrucibleSession as Session } from '@/lib/aws/cognito';
import { UserTierKey, UserTierDetails, getTierDetails, normalizeTierKey } from '@/lib/tier-service';
import { identifyUser, setUserProperties, resetUser } from '@/lib/analytics';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  tier: UserTierKey;
  tierDetails: UserTierDetails;
  isLoadingTier: boolean;
  refreshTier: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  isLoading: true,
  tier: 'starter',
  tierDetails: getTierDetails('starter'),
  isLoadingTier: false,
  refreshTier: async () => {},
  signOut: async () => {},
  refreshSession: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Tier is ALWAYS 'starter' until verified by the server API.
  // We never hydrate from localStorage or user_metadata on the client.
  const [tier, setTierState] = useState<UserTierKey>('starter');
  const [isLoadingTier, setIsLoadingTier] = useState(false);

  const supabase = createClient();
  const provisionedUserIds = useRef(new Set<string>());
  const provisioningUserIds = useRef(new Set<string>());

  const provisionUser = useCallback((activeUser: User | null) => {
    if (!activeUser) return;
    if (
      provisionedUserIds.current.has(activeUser.id) ||
      provisioningUserIds.current.has(activeUser.id)
    ) {
      return;
    }

    provisioningUserIds.current.add(activeUser.id);
    void fetch('/api/auth/provision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify({ userId: activeUser.id }),
    })
      .then(async (response) => {
        if (response.ok) {
          provisionedUserIds.current.add(activeUser.id);
          // Consent is recorded only if a valid signed, short-lived signup token
          // exists. No consent token means no consent row and no analytics PII.
          void fetch('/api/privacy/signup-consent', { method: 'PUT', credentials: 'same-origin' }).catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        provisioningUserIds.current.delete(activeUser.id);
      });
  }, []);

  const fetchUserTier = useCallback(async (activeUser: User | null) => {
    if (!activeUser) {
      setTierState('starter');
      return;
    }

    // Verified fetch from backend /api/user/tier ONLY
    setIsLoadingTier(true);
    try {
      const res = await fetch('/api/user/tier', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.tier) {
          const verifiedTier = normalizeTierKey(data.tier);
          setTierState(verifiedTier);
          setUserProperties({
            tier: verifiedTier,
          });
          return;
        }
      }
    } catch (e) {
      console.warn('[AuthProvider Tier Check Notice]:', e);
    } finally {
      setIsLoadingTier(false);
    }

    // If API fails, stay at starter — never trust client-side data
    setTierState('starter');
  }, []);

  const refreshSession = async () => {
    try {
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      setSession(currentSession);
      const currentUser = currentSession?.user || null;
      setUser(currentUser);
      if (currentUser) {
        provisionUser(currentUser);
        identifyUser(currentUser.id, {
          created_at: currentUser.created_at,
        });
      }
      await fetchUserTier(currentUser);
    } catch (e) {
      console.warn('[AuthProvider Session Refresh]:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const refreshTier = async () => {
    await fetchUserTier(user);
  };

  useEffect(() => {
    refreshSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      const newUser = newSession?.user || null;
      setUser(newUser);
      setIsLoading(false);
      if (newUser) {
        provisionUser(newUser);
        identifyUser(newUser.id, {
          created_at: newUser.created_at,
        });
      }
      await fetchUserTier(newUser);
    });

    return () => {
      authListener?.subscription.unsubscribe();
    };
  }, [fetchUserTier]);

  const signOut = async () => {
    try {
      resetUser();
      await supabase.auth.signOut();
      setUser(null);
      setSession(null);
      setTierState('starter');
      window.location.href = '/';
    } catch (e) {
      console.error('[AuthProvider SignOut Error]:', e);
    }
  };

  const tierDetails = getTierDetails(tier);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        tier,
        tierDetails,
        isLoadingTier,
        refreshTier,
        signOut,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useUserTier() {
  const { tier, tierDetails, isLoadingTier, refreshTier } = useAuth();
  return { tier, tierDetails, isLoadingTier, refreshTier };
}