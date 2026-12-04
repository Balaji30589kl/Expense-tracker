import { AuthContextProvider } from "./Context/AuthContext";
import { TransactionProvider } from "./Context/ExpenseContext";
import Main from "./components/Main";

// The page itself is a Server Component; the providers and Main are Client
// Components (they declare "use client"). No `dynamic(..., { ssr: false })` is
// needed any more: auth starts in a "loading" state on both server and client,
// so the server HTML and the first client render always match.
export default function Page() {
  return (
    <AuthContextProvider>
      <TransactionProvider>
        <Main />
      </TransactionProvider>
    </AuthContextProvider>
  );
}
