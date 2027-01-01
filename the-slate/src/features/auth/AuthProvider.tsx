import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { profileNameFromEmail } from '../../lib/memberLogin';

interface A {
  user: User | null; session: Session | null; loading: boolean; recovery: boolean; signOut(): Promise<void>; clearRecovery(): void;
  /** A limited-access profile (e.g. SUBJECT_01): works in the owner's workspace, reads most of it and changes only part of it. */
  isMember: boolean;
  /** The profile name of a limited-access profile, otherwise null. */
  memberName: string | null;
  /** The account whose data the signed-in person works in: the owner's for a member, their own otherwise. Used for the folder of stored files. */
  dataUid: string | null;
}
const C = createContext<A>({ user: null, session: null, loading: true, recovery: false, signOut: async () => {}, clearRecovery() {}, isMember: false, memberName: null, dataUid: null });
export const useAuth = () => useContext(C);

type Profile = { ownerId: string; name: string } | null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);
  const [profile, setProfile] = useState<{ uid: string; value: Profile } | null>(null); // which account the answer is for, so a stale answer is never used
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setLoading(false); } });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => { setSession(s); setLoading(false); if (event === 'PASSWORD_RECOVERY') setRecovery(true); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  // Nothing cached for one person may ever be shown to the next: drop everything whenever the signed-in account changes or signs out.
  const lastUid = useRef<string | null>(null); const uid = session?.user?.id ?? null;
  useEffect(() => { if (lastUid.current !== uid) { if (lastUid.current !== null || uid === null) qc.clear(); lastUid.current = uid; } }, [uid, qc]);

  // Is this account a limited-access profile? (One tiny read of the person's own row — filtered to it, whatever the database lets this account see; the answer decides what the menu and every page offer.)
  useEffect(() => {
    if (!uid) return; let alive = true;
    supabase.from('slate_members').select('owner_id, username').eq('user_id', uid).maybeSingle().then(({ data }) => {
      if (alive) setProfile({ uid, value: data ? { ownerId: data.owner_id as string, name: String(data.username).toUpperCase() } : null });
    }, () => { if (alive) setProfile({ uid, value: null }); });
    return () => { alive = false; };
  }, [uid]);

  const known = !!uid && profile?.uid === uid; const p = known ? profile!.value : null;
  const v = useMemo<A>(() => ({
    user: session?.user ?? null, session, loading: loading || (!!uid && !known), recovery, clearRecovery: () => setRecovery(false),
    isMember: !!p, memberName: p?.name ?? profileNameFromEmail(session?.user?.email), dataUid: p?.ownerId ?? uid,
    signOut: async () => { await supabase.auth.signOut(); try { sessionStorage.clear(); } catch { /* ignore */ } },
  }), [session, loading, recovery, uid, known, p]);
  return <C.Provider value={v}>{children}</C.Provider>;
}
