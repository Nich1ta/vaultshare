/*
 * Keeps the current session (token, user and, later, the decrypted keys)
 * in memory only. Nothing is saved in localStorage: after a reload or a
 * logout, the keys are gone and the user must log in again.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { setAuthToken, setUnauthorizedHandler } from "../api.js";
import { AuthContext } from "./AuthContext.js";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);

  const signIn = useCallback((newSession) => {
    setAuthToken(newSession.token);
    setSession(newSession);
  }, []);

  const signOut = useCallback(() => {
    setAuthToken(null);
    setSession(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
  }, [signOut]);

  const value = useMemo(() => ({ session, signIn, signOut }), [session, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
