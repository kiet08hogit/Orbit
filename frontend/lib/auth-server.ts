import { createClient } from "@/utils/supabase/server";

type AuthClaims = {
  sub?: string;
  email?: string;
};

async function verifiedClaims(): Promise<AuthClaims | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) {
    return null;
  }
  return data.claims as AuthClaims;
}

export async function currentUser() {
  const claims = await verifiedClaims();
  if (!claims?.sub) {
    return null;
  }

  const email = typeof claims.email === "string" ? claims.email : undefined;
  return {
    id: claims.sub,
    emailAddresses: email ? [{ emailAddress: email }] : [],
  };
}

export async function auth() {
  const claims = await verifiedClaims();
  const userId = claims?.sub ?? null;

  return {
    userId,
    getToken: async () => {
      if (!userId) return null;
      const supabase = await createClient();
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    },
  };
}
