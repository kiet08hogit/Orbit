"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import type { Session, User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";

type OrbitUser = {
  id: string;
  imageUrl: string;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  username: string | null;
  primaryEmailAddress: { emailAddress: string } | null;
  delete: () => Promise<void>;
  setProfileImage: (input: { file: File }) => Promise<{ publicUrl: string }>;
};

type AuthContextValue = {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  user: OrbitUser | null;
  getToken: () => Promise<string | null>;
  signOut: (callback?: () => void) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function mapUser(user: User | null, getToken: () => Promise<string | null>): OrbitUser | null {
  if (!user) return null;
  const email = user.email ?? null;
  const fullName =
    (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) ||
    (typeof user.user_metadata?.name === "string" && user.user_metadata.name) ||
    email;
  const [firstName, ...rest] = (fullName || "").split(" ").filter(Boolean);

  return {
    id: user.id,
    imageUrl:
      (typeof user.user_metadata?.avatar_url === "string" && user.user_metadata.avatar_url) ||
      "",
    firstName: firstName || null,
    lastName: rest.join(" ") || null,
    fullName: fullName || null,
    username: typeof user.user_metadata?.username === "string" ? user.user_metadata.username : null,
    primaryEmailAddress: email ? { emailAddress: email } : null,
    delete: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error("Not signed in");
      }
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3000";
      const res = await fetch(`${apiUrl}/users/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error("Failed to delete account");
      }
    },
    setProfileImage: async ({ file }) => {
      const token = await getToken();
      if (!token) {
        throw new Error("Not signed in");
      }
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3000";
      const body = new FormData();
      body.append("image", file);
      const res = await fetch(`${apiUrl}/users/me/avatar`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      if (!res.ok) {
        throw new Error("Failed to upload profile image");
      }
      const data = await res.json();
      return { publicUrl: data.publicUrl };
    },
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setIsLoaded(true);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setIsLoaded(true);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const getToken = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, [supabase]);

  const signOut = useCallback(
    async (callback?: () => void) => {
      await supabase.auth.signOut();
      callback?.();
    },
    [supabase],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoaded,
      isSignedIn: Boolean(session?.user),
      userId: session?.user?.id ?? null,
      user: mapUser(session?.user ?? null, getToken),
      getToken,
      signOut,
    }),
    [getToken, isLoaded, session, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function useAuthContext() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("Auth hooks must be used within AuthProvider");
  }
  return context;
}

export function useAuth() {
  const { isLoaded, isSignedIn, userId, getToken } = useAuthContext();
  return { isLoaded, isSignedIn, userId, getToken };
}

export function useUser() {
  const { isLoaded, user } = useAuthContext();
  return { isLoaded, user, isSignedIn: Boolean(user) };
}

export function useClerk() {
  const { signOut } = useAuthContext();
  return { signOut };
}

export function Show({
  when,
  children,
}: {
  when: "signed-in" | "signed-out";
  children: React.ReactNode;
}) {
  const { isLoaded, isSignedIn } = useAuthContext();
  if (!isLoaded) return null;
  if (when === "signed-in" && !isSignedIn) return null;
  if (when === "signed-out" && isSignedIn) return null;
  return <>{children}</>;
}

export function SignInButton({
  children,
}: {
  children: React.ReactNode;
  mode?: string;
}) {
  return <Link href="/sign-in">{children}</Link>;
}

export function SignUpButton({
  children,
}: {
  children: React.ReactNode;
  mode?: string;
}) {
  return <Link href="/sign-up">{children}</Link>;
}
