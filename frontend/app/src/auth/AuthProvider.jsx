/*
 * Keeps the current session (token, user and decrypted keys)
 * in memory only. Nothing is saved in localStorage: after a reload or a
 * logout, the keys are gone and the user must log in again. signOut can leave a
 * message for the login page.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, setAuthToken, setUnauthorizedHandler } from "../api.js";
import { AuthContext } from "./AuthContext.js";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [farewell, setFarewell] = useState("");

  const signIn = useCallback((newSession) => {
    setAuthToken(newSession.token);
    setSession(newSession);
    setFarewell("");
  }, []);

  const signOut = useCallback((message = "") => {
    setAuthToken(null);
    setSession(null);
    setProfile(null);
    setFarewell(message);
  }, []);

  const updateSession = useCallback((changes) => {
    if (changes.token) setAuthToken(changes.token);
    setSession((current) => current && { ...current, ...changes });
  }, []);

  const updateUser = useCallback((changes) => {
    setSession((current) => current && { ...current, user: { ...current.user, ...changes } });
    setProfile((current) => current && { ...current, ...changes });
  }, []);

  const refreshProfile = useCallback(async () => {
    setProfile(await api("/auth/me"));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => signOut());
  }, [signOut]);

  const value = useMemo(
    () => ({ session, profile, farewell, signIn, signOut, refreshProfile, updateSession, updateUser }),
    [session, profile, farewell, signIn, signOut, refreshProfile, updateSession, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
