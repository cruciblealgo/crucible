'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { CrucibleUser as User, CrucibleSession as Session } from '@/lib/aws/cognito';
import { createClient } from '@/lib/supabase/browser';
import { useRouter } from 'next/navigation';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  isLoading: true,
  signOut: async () => {},
  refreshSession: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();

    // 1. Initial active session check
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      setIsLoading(false);
    }).catch(() => {
      setIsLoading(false);
    });

    // 2. Real-time auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, updatedSession) => {
        setSession(updatedSession);
        setUser(updatedSession?.user ?? null);
        setIsLoading(false);

        if (event === 'SIGNED_OUT') {
          // Clean state and redirect if needed
          setUser(null);
          setSession(null);
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, [router]);

  const signOut = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (e) {
      console.warn('[SignOut notice]:', e);
    } finally {
      setUser(null);
      setSession(null);
      router.push('/login');
    }
  };

  const refreshSession = async () => {
    try {
      const supabase = createClient();
      const { data: { session: refreshed } } = await supabase.auth.refreshSession();
      setSession(refreshed);
      setUser(refreshed?.user ?? null);
    } catch (e) {
      console.warn('[RefreshSession notice]:', e);
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, isLoading, signOut, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
