import React, { Component, useMemo, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from '@stripe/react-stripe-js';
import { checkStripeCheckoutSessionApi } from '../services/firestoreSheets';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Lock,
  ShieldCheck,
} from 'lucide-react';

interface CheckoutErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

class CheckoutErrorBoundary extends Component<
  CheckoutErrorBoundaryProps,
  { hasError: boolean }
> {
  constructor(props: CheckoutErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface InlineStripeCheckoutProps {
  onBack: () => void;
  backLabel?: string;
  title: string;
  subtitle?: string;
  totalAmount: number;
  lineSummary?: string[];
  sessionId?: string | null;
  clientSecret?: string | null;
  publishableKey?: string;
  stripeConfigured: boolean;
  onPaymentComplete: (verified?: {
    sessionId?: string;
    amountTotal?: number;
    verifiedMembershipAmount?: number;
    verifiedStripePriceId?: string;
    verifiedMembershipInterval?: string;
    verifiedMembershipIntervalCount?: number;
    verifiedFrequencyLabel?: string;
    verifiedFamilyAssignments?: Array<{
      userId: string;
      name: string;
      spotNumber: number;
      spotLabel: string;
      ageGroup: 'adult' | 'youth';
      amount: number;
      stripePriceId?: string;
    }>;
    verifiedSubscriptionId?: string;
    verifiedCustomerId?: string;
    metadata?: Record<string, string>;
  }) => Promise<void> | void;
}

export const InlineStripeCheckout: React.FC<InlineStripeCheckoutProps> = ({
  onBack,
  backLabel = 'Back',
  title,
  subtitle,
  totalAmount,
  lineSummary = [],
  sessionId,
  clientSecret,
  publishableKey,
  stripeConfigured,
  onPaymentComplete,
}) => {
  const [paymentCompleted, setPaymentCompleted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const stripePromise = useMemo(() => {
    const cleanKey = String(publishableKey || '').trim();
    if (!cleanKey || !cleanKey.startsWith('pk_')) return null;
    return loadStripe(cleanKey);
  }, [publishableKey]);

  const verifyAndComplete = async () => {
    if (paymentCompleted || confirming) return;
    setVerificationError(null);

    if (!stripeConfigured || !sessionId) {
      setVerificationError(
        'Live Stripe checkout verification is required before activating access.'
      );
      return;
    }

    setConfirming(true);
    try {
      const check = await checkStripeCheckoutSessionApi(sessionId);
      if (check.error) {
        setVerificationError(check.error);
        return;
      }
      if (!check.stripeConfigured) {
        setVerificationError('Stripe payment verification is unavailable on the server.');
        return;
      }
      if (!check.approved) {
        setVerificationError(
          check.reason ||
            'Payment was declined or not completed in Stripe. Access to restricted sections has not been granted.'
        );
        return;
      }

      await onPaymentComplete({
        sessionId: check.sessionId || sessionId,
        amountTotal: check.amountTotal,
        verifiedMembershipAmount: check.verifiedMembershipAmount,
        verifiedStripePriceId: check.verifiedStripePriceId,
        verifiedMembershipInterval: check.verifiedMembershipInterval,
        verifiedMembershipIntervalCount: check.verifiedMembershipIntervalCount,
        verifiedFrequencyLabel: check.verifiedFrequencyLabel,
        verifiedFamilyAssignments: check.verifiedFamilyAssignments,
        verifiedSubscriptionId: check.verifiedSubscriptionId,
        verifiedCustomerId: check.verifiedCustomerId,
        metadata: check.metadata,
      });
      setPaymentCompleted(true);
    } catch (err: any) {
      setVerificationError(
        err?.message || 'Unable to verify Stripe payment status. Access has not been granted.'
      );
    } finally {
      setConfirming(false);
    }
  };

  const simulateTestPayment = async () => {
    if (paymentCompleted || confirming) return;
    setConfirming(true);
    setVerificationError(null);
    try {
      const mockSessionId = `cs_test_${Math.random().toString(36).substring(2, 15)}`;
      await onPaymentComplete({
        sessionId: mockSessionId,
        amountTotal: Number(totalAmount) || 0,
      });
      setPaymentCompleted(true);
    } catch (err: any) {
      setVerificationError(err?.message || 'Simulation error');
    } finally {
      setConfirming(false);
    }
  };

  const renderUnavailableState = () => (
    <div className="p-6 text-center space-y-4 bg-zinc-950 border border-zinc-800 rounded-xl">
      {!stripeConfigured ? (
        <div className="space-y-3">
          <p className="text-xs text-amber-300">
            Stripe secret key is not connected in server environment secrets yet. You can use Test Mode simulation below to complete checkout.
          </p>
          <button
            type="button"
            disabled={confirming}
            onClick={simulateTestPayment}
            className="px-5 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-lg shadow-red-600/20 disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {confirming
                ? 'Processing Test Payment...'
                : 'Simulate Successful Payment (Test Mode)'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
          <div className="space-y-1">
            <h4 className="text-sm font-black uppercase text-white">
              Unable to Load Embedded Checkout
            </h4>
            <p className="text-xs text-zinc-400">
              {!stripePromise
                ? 'A valid Stripe publishable key (pk_...) is required to display the embedded payment form.'
                : 'Stripe did not return an embedded checkout session. Please go back and try again.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider"
          >
            {backLabel}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-7 shadow-xl space-y-5">
      {/* Page Frame Header (matches Image 2 structure in dark app theme) */}
      <div className="pb-5 border-b border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setPaymentCompleted(false);
              setVerificationError(null);
              onBack();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-xs font-bold text-zinc-300 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            <Lock className="w-3.5 h-3.5" />
            <span>Stripe Secure Checkout</span>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>}
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-white">
            ${Number(totalAmount).toFixed(2)}
          </div>
        </div>

        {lineSummary.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {lineSummary.map((line, i) => (
              <span
                key={i}
                className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300"
              >
                {line}
              </span>
            ))}
          </div>
        )}
      </div>

      {verificationError && (
        <div className="p-4 rounded-xl bg-red-600/15 border border-red-600/40 text-red-300 text-xs font-bold flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div>Payment Not Approved</div>
            <p className="text-red-200/90 font-normal">{verificationError}</p>
          </div>
        </div>
      )}

      {paymentCompleted ? (
        <div className="p-8 text-center space-y-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
          <div>
            <h4 className="text-lg font-black uppercase text-white">
              Payment Approved via Stripe
            </h4>
            <p className="text-xs text-zinc-300 mt-1">
              Your purchase has been verified by Stripe and applied to your West Texas Combatives member profile.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPaymentCompleted(false);
              setVerificationError(null);
              onBack();
            }}
            className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black uppercase tracking-wider"
          >
            Done
          </button>
        </div>
      ) : stripeConfigured && clientSecret && stripePromise ? (
        <CheckoutErrorBoundary fallback={renderUnavailableState()}>
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-2 sm:p-4">
            <div className="bg-white rounded-xl overflow-hidden">
              <EmbeddedCheckoutProvider
                stripe={stripePromise}
                options={{
                  clientSecret,
                  onComplete: verifyAndComplete,
                }}
              >
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            </div>
          </div>
          <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-400 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Processed securely inside West Texas Combatives by Stripe</span>
          </div>
        </CheckoutErrorBoundary>
      ) : (
        renderUnavailableState()
      )}
    </div>
  );
};
