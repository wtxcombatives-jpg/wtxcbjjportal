import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  DEFAULT_LOGIN_SCREEN,
  registerWithEmailPassword,
  resendVerificationEmail,
  sanitizeSafeImageUrl,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithGoogleAccount,
  signOutAccount,
} from '../services/firestoreSheets';
import {
  getSupabasePreviewReturnUrl,
  isSupabaseConfigured,
  sendSupabasePasswordResetEmail,
  signInWithSupabaseEmail,
  signInWithSupabaseGoogle,
  signUpWithSupabaseEmail,
} from '../services/supabaseClient';
import { LoginScreenConfig } from '../types';

interface LoginGatewayProps {
  externalError?: string | null;
  pendingVerificationEmail?: string | null;
  onVerificationConfirmed?: () => Promise<boolean>;
  loginConfig?: LoginScreenConfig;
  isCheckInRedirect?: boolean;
  isKioskRedirect?: boolean;
}

function mapAuthError(err: any): string {
  console.error('[LoginGateway] Sign-in error:', err);
  const code = err?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet. Please contact the coach.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/existing-account-needs-signin-or-reset':
      return 'This email already has an active login (for example, via Google Sign-In or a previous password). Use Google Sign-In, enter your existing password, or send a password reset email below.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with your password or Google.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in yet. Please contact the coach.';
    case 'auth/user-disabled':
      return 'This login has been disabled. Please contact the coach.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Please check your connection and try again.';
    case 'auth/cancelled-popup-request':
      return 'Previous sign-in window was closed. Please click Google sign-in once to continue.';
    case 'auth/internal-error':
      return "Couldn't complete sign-in right now. Please try again or contact the coach.";
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your credentials or reset your password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address (iCloud, Yahoo, Outlook, Gmail, etc.).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return "Couldn't sign you in — please contact the coach";
  }
}

export const LoginGateway: React.FC<LoginGatewayProps> = ({
  externalError,
  pendingVerificationEmail,
  onVerificationConfirmed,
  loginConfig = DEFAULT_LOGIN_SCREEN,
  isCheckInRedirect = false,
  isKioskRedirect = false,
}) => {
  const cfg = loginConfig;
  const safeLogoUrl = sanitizeSafeImageUrl(cfg.logoUrl);
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showResetRecovery, setShowResetRecovery] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const supabaseActive = isSupabaseConfigured();
  const [authEngine, setAuthEngine] = useState<'firebase' | 'supabase'>(() =>
    supabaseActive ? 'supabase' : 'firebase'
  );
  const previewReturnUrl = getSupabasePreviewReturnUrl();

  useEffect(() => {
    if (externalError) {
      setGoogleLoading(false);
      setEmailLoading(false);
    }
  }, [externalError]);

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setShowResetRecovery(false);

    if (authEngine === 'supabase' && supabaseActive) {
      try {
        await signInWithSupabaseGoogle();
      } catch (err: any) {
        console.error('[LoginGateway] Supabase Google sign-in error:', err);
        setErrorMsg(
          err?.message ||
            "Couldn't start Google Sign-In with Supabase. Ensure your Supabase Redirect URLs allow this domain."
        );
        setGoogleLoading(false);
      }
      return;
    }

    try {
      await signInWithGoogleAccount();
    } catch (err: any) {
      setErrorMsg(mapAuthError(err));
      setGoogleLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setEmailLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setShowResetRecovery(false);

    if (authEngine === 'supabase' && supabaseActive) {
      try {
        if (authTab === 'signup') {
          if (!fullName.trim()) {
            setErrorMsg('Please enter your full name to create your athlete profile.');
            setEmailLoading(false);
            return;
          }
          await signUpWithSupabaseEmail(email, password, fullName);
          setInfoMsg(
            'Account created via Supabase! Please check your email to verify your address, then sign in.'
          );
        } else {
          await signInWithSupabaseEmail(email, password);
        }
      } catch (err: any) {
        console.error('[LoginGateway] Supabase email auth error:', err);
        setErrorMsg(err?.message || "Couldn't sign in with Supabase.");
      } finally {
        setEmailLoading(false);
      }
      return;
    }

    try {
      if (authTab === 'signup') {
        if (!fullName.trim()) {
          setErrorMsg('Please enter your full name to create your athlete profile.');
          setEmailLoading(false);
          return;
        }
        const registeredUser = await registerWithEmailPassword(fullName, email, password);
        if (!registeredUser.emailVerified) {
          setInfoMsg(
            'Verification email sent! Please click the link in your inbox (check spam/junk if needed), then continue below.'
          );
        }
      } else {
        await signInWithEmailPassword(email, password);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/existing-account-needs-signin-or-reset' ||
        code === 'auth/email-already-in-use' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password'
      ) {
        setShowResetRecovery(true);
      }
      setErrorMsg(mapAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setErrorMsg('Enter your email address above first, then click Forgot Password.');
      return;
    }
    setEmailLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);

    if (authEngine === 'supabase' && supabaseActive) {
      try {
        await sendSupabasePasswordResetEmail(email);
        setInfoMsg(`Supabase password reset email sent to ${email.trim()}.`);
      } catch (err: any) {
        console.error('[LoginGateway] Supabase reset error:', err);
        setErrorMsg(err?.message || 'Could not send reset email via Supabase.');
      } finally {
        setEmailLoading(false);
      }
      return;
    }

    try {
      await sendPasswordReset(email);
      setInfoMsg(`Password reset email sent to ${email.trim()}.`);
    } catch (err: any) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setEmailLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!onVerificationConfirmed) return;
    setVerifyLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const verified = await onVerificationConfirmed();
      if (!verified) {
        setErrorMsg(
          'Your email is not verified yet. Please click the verification link in your inbox and try again.'
        );
      }
    } catch (err: any) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await resendVerificationEmail();
      setInfoMsg(`Verification email re-sent to ${pendingVerificationEmail}.`);
    } catch (err: any) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleUseDifferentAccount = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    await signOutAccount();
  };

  const rawDisplayError = errorMsg || externalError;
  const displayError =
    rawDisplayError &&
    (rawDisplayError.trim().startsWith('{') ||
      rawDisplayError.toLowerCase().includes('missing or insufficient permissions') ||
      rawDisplayError.toLowerCase().includes('permission-denied') ||
      rawDisplayError.toLowerCase().includes('firestore'))
      ? "Couldn't sign you in — please contact the coach"
      : rawDisplayError;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(220,38,38,0.14)_0%,transparent_70%)] pointer-events-none" />

      <div className="max-w-md w-full bg-zinc-900/95 border border-zinc-800 rounded-2xl p-7 sm:p-8 shadow-2xl relative z-10 backdrop-blur-md">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-600/10 border border-red-600/30 text-red-500 mb-4 shadow-lg shadow-red-600/20 overflow-hidden">
            {safeLogoUrl ? (
              <img
                src={safeLogoUrl}
                alt={cfg.title}
                className="w-full h-full object-contain p-1.5"
              />
            ) : (
              <Flame className="w-7 h-7" />
            )}
          </div>

          <h1 className="text-2xl font-black tracking-wider uppercase text-white">
            {cfg.title || DEFAULT_LOGIN_SCREEN.title}
          </h1>
          {cfg.subtitle && (
            <p className="text-xs font-mono uppercase tracking-widest text-zinc-400 mt-1">
              {cfg.subtitle}
            </p>
          )}
        </div>

        {isCheckInRedirect && (
          <div className="mt-4 bg-blue-500/10 border border-blue-500/30 rounded-xl px-4 py-2.5 text-xs font-semibold text-blue-200 text-center">
            Sign in with Google to return to Today&apos;s Class Check-In.
          </div>
        )}

        {isKioskRedirect && (
          <div className="mt-4 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs font-semibold text-amber-200 text-center">
            Staff sign-in required once to unlock the Gym Door Check-In Kiosk.
          </div>
        )}

        {displayError && (
          <div className="mt-4 bg-red-500/15 border border-red-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-red-400 space-y-2">
            <div>{displayError}</div>
            {showResetRecovery && email.trim() && (
              <button
                type="button"
                disabled={emailLoading}
                onClick={handleForgotPassword}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-[11px] font-black uppercase tracking-wider transition-colors"
              >
                Send Password Reset Email
              </button>
            )}
          </div>
        )}

        {infoMsg && (
          <div className="mt-4 bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-400">
            {infoMsg}
          </div>
        )}

        {pendingVerificationEmail ? (
          <div className="mt-6 space-y-4 text-center">
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-amber-400">
                Verify Your Email Address
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                We sent a verification link to{' '}
                <span className="text-white font-mono font-bold">{pendingVerificationEmail}</span>.
                Click that link in your inbox, then continue below.
              </p>
            </div>

            <button
              type="button"
              disabled={verifyLoading}
              onClick={handleCheckVerification}
              className="w-full py-3.5 px-5 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-black uppercase tracking-wider rounded-xl text-xs shadow-lg shadow-red-600/30 inline-flex items-center justify-center gap-2"
            >
              {verifyLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>I&apos;ve Verified My Email — Continue</span>
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={verifyLoading}
                onClick={handleResendVerification}
                className="flex-1 py-2.5 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl border border-zinc-700 inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Resend Link</span>
              </button>
              <button
                type="button"
                disabled={verifyLoading}
                onClick={handleUseDifferentAccount}
                className="flex-1 py-2.5 px-3 bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-bold rounded-xl border border-zinc-800"
              >
                Switch Account
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Auth Engine Toggle (Appears when VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are configured) */}
            {supabaseActive && (
              <div className="mt-5 p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 pl-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        authEngine === 'supabase'
                          ? 'bg-emerald-400 animate-pulse'
                          : 'bg-red-500'
                      }`}
                    />
                    <span className="font-mono text-[10px] text-zinc-400 uppercase tracking-wider">
                      Auth Engine:
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthEngine('supabase');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                        authEngine === 'supabase'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/20'
                          : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      Supabase (Preview)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthEngine('firebase');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                        authEngine === 'firebase'
                          ? 'bg-red-600/20 text-red-300 border border-red-500/40 shadow-sm shadow-red-500/20'
                          : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      Firebase (Prod)
                    </button>
                  </div>
                </div>

                {authEngine === 'supabase' && (
                  <div className="mt-2 pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[10px] text-zinc-400">
                    <span className="truncate pr-2 font-mono">
                      Return URL: <span className="text-zinc-200">{previewReturnUrl}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText(previewReturnUrl);
                          setCopiedUrl(true);
                          setTimeout(() => setCopiedUrl(false), 2000);
                        }
                      }}
                      className="shrink-0 text-emerald-400 hover:text-emerald-300 font-mono font-bold uppercase tracking-wider text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 transition-colors"
                    >
                      {copiedUrl ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Passwordless One-Tap Google Auth */}
            <button
              type="button"
              disabled={googleLoading || emailLoading}
              onClick={handleGoogleLogin}
              className={`mt-4 w-full py-3.5 px-5 ${
                authEngine === 'supabase' && supabaseActive
                  ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
                  : 'bg-red-600 hover:bg-red-500 shadow-red-600/30'
              } disabled:opacity-60 text-white font-black uppercase tracking-wider rounded-xl transition-all text-xs shadow-lg inline-flex items-center justify-center gap-2.5`}
            >
              {googleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {authEngine === 'supabase' && supabaseActive
                      ? 'Connecting to Google via Supabase...'
                      : 'Signing in with Google...'}
                  </span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.98h5.27c-.23 1.22-.92 2.26-1.96 2.95v2.45h3.17c1.86-1.71 2.93-4.23 2.93-7.21 0-.69-.06-1.35-.18-1.99l-.06.82z"
                    />
                    <path
                      fill="currentColor"
                      d="M12.18 22c2.65 0 4.88-.88 6.51-2.38l-3.17-2.45c-.88.59-2 .94-3.34.94-2.57 0-4.74-1.73-5.52-4.06H3.39v2.55C5.01 19.82 8.33 22 12.18 22z"
                    />
                    <path
                      fill="currentColor"
                      d="M6.66 14.05A5.95 5.95 0 0 1 6.35 12c0-.71.12-1.4.31-2.05V7.4H3.39A9.82 9.82 0 0 0 2.36 12c0 1.59.38 3.09 1.03 4.6l3.27-2.55z"
                    />
                    <path
                      fill="currentColor"
                      d="M12.18 5.89c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.05 2.95 14.83 2 12.18 2 8.33 2 5.01 4.18 3.39 7.4l3.27 2.55c.78-2.33 2.95-4.06 5.52-4.06z"
                    />
                  </svg>
                  <span>
                    {authEngine === 'supabase' && supabaseActive
                      ? 'Sign in with Google (Supabase Preview)'
                      : cfg.googleButtonText || DEFAULT_LOGIN_SCREEN.googleButtonText}
                  </span>
                </>
              )}
            </button>

            <div className="relative my-5 flex items-center">
              <div className="flex-1 border-t border-zinc-800" />
              {cfg.dividerText && (
                <span className="px-3 text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                  {cfg.dividerText}
                </span>
              )}
              <div className="flex-1 border-t border-zinc-800" />
            </div>

            {/* Sign In / Create Account Toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800 mb-4">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signin');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setShowResetRecovery(false);
                }}
                className={`py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                  authTab === 'signin'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Email Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signup');
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setShowResetRecovery(false);
                }}
                className={`py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                  authTab === 'signup'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {authTab === 'signup' && (
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  placeholder="Email (iCloud, Yahoo, Gmail, etc.)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Dedicated Password (6+ chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-zinc-500 hover:text-zinc-300"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {authTab === 'signin' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-[11px] font-mono text-zinc-400 hover:text-red-400 transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={emailLoading || googleLoading}
                className="w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-60 text-white font-black uppercase tracking-wider rounded-xl text-xs border border-zinc-700 transition-colors inline-flex items-center justify-center gap-2"
              >
                {emailLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{authTab === 'signup' ? 'Creating Account...' : 'Signing In...'}</span>
                  </>
                ) : (
                  <span>
                    {authTab === 'signup'
                      ? cfg.signupButtonText || DEFAULT_LOGIN_SCREEN.signupButtonText
                      : cfg.emailButtonText || DEFAULT_LOGIN_SCREEN.emailButtonText}
                  </span>
                )}
              </button>
            </form>
          </>
        )}

        {cfg.noticeText && (
          <div className="wtx-login-notice mt-5 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex items-start gap-2.5 text-left">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-zinc-400 leading-relaxed">{cfg.noticeText}</p>
          </div>
        )}

        {cfg.footerText && (
          <div className="mt-5 pt-4 border-t border-zinc-800/80 text-center">
            <p className="text-[11px] text-zinc-500 font-mono uppercase tracking-wider">
              {cfg.footerText}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
