"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import { api, setUnauthorizedHandler } from "../lib/api";

// status: "loading"         -> asking the server whether a session cookie is valid
//         "authenticated"   -> user is signed in
//         "unauthenticated" -> show the sign-in screen
// The same initial state ("loading") is rendered on the server and in the browser,
// so there is no hydration mismatch and no need to read localStorage at all.
const initialState = { status: "loading", user: null, notice: "" };

// Pure reducer: no side effects (no localStorage, no API calls) - just state in, state out.
function authReducer(state, action) {
  switch (action.type) {
    case "SESSION_RESTORED":
    case "SIGNED_IN":
      return { status: "authenticated", user: action.payload, notice: "" };
    case "SIGNED_OUT":
      return { status: "unauthenticated", user: null, notice: action.payload || "" };
    case "SESSION_EXPIRED":
      // Only meaningful if we thought we were signed in (ignore 401s from a failed login).
      return state.status === "authenticated"
        ? { status: "unauthenticated", user: null, notice: "Your session has expired. Please sign in again." }
        : state;
    default:
      return state;
  }
}

export const AuthContext = createContext(null);

export function AuthContextProvider({ children }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // On first load, ask the server who we are. The httpOnly cookie is sent automatically.
  useEffect(() => {
    let cancelled = false;
    api
      .get("/auth/me")
      .then(({ data }) => !cancelled && dispatch({ type: "SESSION_RESTORED", payload: data.user }))
      .catch(() => !cancelled && dispatch({ type: "SIGNED_OUT" }));
    return () => {
      cancelled = true;
    };
  }, []);

  // Any 401 from any API call while signed in means the session ended.
  useEffect(() => {
    setUnauthorizedHandler(() => dispatch({ type: "SESSION_EXPIRED" }));
    return () => setUnauthorizedHandler(null);
  }, []);

  // Actions throw on failure so the calling form can show the error message.
  const signUp = useCallback(async (form) => {
    const { data } = await api.post("/auth/signup", form);
    return data.message;
  }, []);

  const signIn = useCallback(async (credentials) => {
    const { data } = await api.post("/auth/signin", credentials);
    dispatch({ type: "SIGNED_IN", payload: data.user });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post("/auth/signout"); // server clears the httpOnly cookie
    } catch {
      // Network failure: still sign out locally. The cookie expires on its own.
    }
    dispatch({ type: "SIGNED_OUT" });
  }, []);

  // Memoised so consumers only re-render when auth state actually changes.
  const value = useMemo(() => ({ ...state, signUp, signIn, signOut }), [state, signUp, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthContextProvider>");
  return context;
}
