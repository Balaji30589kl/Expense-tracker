import ResetPassword from "../components/Auth/ResetPassword";

export const metadata = { title: "Reset password · Expense Tracker" };

// Server Component. In Next.js 15+ `searchParams` is a Promise and must be awaited.
// The token is passed to a Client Component, which posts it with the new password.
export default async function ResetPasswordPage({ searchParams }) {
  const { token } = await searchParams;
  return <ResetPassword token={typeof token === "string" ? token : ""} />;
}
