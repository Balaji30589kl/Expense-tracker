import { Inter } from "next/font/google";
import "bootstrap/dist/css/bootstrap.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "./theme.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: "Expense Tracker",
  description: "Track your income and expenses and always know your balance.",
};

// Runs before the page paints, so a dark-mode user never sees a white flash.
// Saved choice wins; otherwise follow the operating system's preference.
const themeScript = `(function(){try{var t=localStorage.getItem("et-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}var d=document.documentElement;d.dataset.theme=t;d.setAttribute("data-bs-theme",t)}catch(e){}})();`;

// Root layout (Server Component). Global third-party CSS is imported once here.
// suppressHydrationWarning: the script above changes <html> attributes before React
// hydrates; that difference is intentional.
export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={inter.className}>{children}</body>
    </html>
  );
}
