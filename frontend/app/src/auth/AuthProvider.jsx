/*
 * Keeps the current session (token, user and, later, the decrypted keys)
 * in memory only. Nothing is saved in localStorage: after a reload or a
 * logout, the keys are gone and the user must log in again.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, setAuthToken, setUnauthorizedHandler } from "../api.js";
import { AuthContext } from "./AuthContext.js";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);

  const signIn = useCallback((newSession) => {
    setAuthToken(newSession.token);
    setSession(newSession);
  }, []);

  const signOut = useCallback(() => {
    setAuthToken(null);
    setSession(null);
    setProfile(null);
  }, []);

  const updateUser = useCallback((changes) => {
    setSession((current) => current && { ...current, user: { ...current.user, ...changes } });
    setProfile((current) => current && { ...current, ...changes });
  }, []);

  const refreshProfile = useCallback(async () => {
    setProfile(await api("/auth/me"));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
  }, [signOut]);

  const value = useMemo(
    () => ({ session, profile, signIn, signOut, refreshProfile, updateUser }),
    [session, profile, signIn, signOut, refreshProfile, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
