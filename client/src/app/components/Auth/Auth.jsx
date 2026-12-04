"use client";
import { useState } from "react";
import "./Auth.css";
import SignIn from "./SignIn";
import SignUp from "./SignUp";
import ForgotPassword from "./ForgotPassword";
import ThemeToggle from "../ThemeToggle";

// Switches between the Sign In, Sign Up and Forgot Password forms.
export default function Auth() {
  const [mode, setMode] = useState("signin");
  const [successMessage, setSuccessMessage] = useState("");

  const showSignIn = (message = "") => {
    setSuccessMessage(message);
    setMode("signin");
  };

  let screen;
  if (mode === "signup") {
    screen = <SignUp onSwitchToSignIn={() => showSignIn()} onSignedUp={showSignIn} />;
  } else if (mode === "forgot") {
    screen = <ForgotPassword onBackToSignIn={() => showSignIn()} />;
  } else {
    screen = (
      <SignIn
        successMessage={successMessage}
        onSwitchToSignUp={() => {
          setSuccessMessage("");
          setMode("signup");
        }}
        onForgotPassword={() => {
          setSuccessMessage("");
          setMode("forgot");
        }}
      />
    );
  }

  return (
    <>
      <ThemeToggle floating />
      {screen}
    </>
  );
}
