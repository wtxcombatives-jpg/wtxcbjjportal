import React, { useState } from 'react';
import { UserProfile } from '../types';
import { compressProductImageFile } from '../services/firestoreSheets';
import { hashKioskCode, isValidKioskCodeInput } from '../utils/kioskCode';
import { ShieldCheck, User, Users, Upload, ArrowRight, CheckCircle2, Calendar, Mail, Phone, MapPin, KeyRound, AlertTriangle } from 'lucide-react';

interface FirstTimeOnboardingModalProps {
  currentUser: UserProfile;
  onCompleteOnboarding: (patch: Partial<UserProfile>) => Promise<void>;
}

export const FirstTimeOnboardingModal: React.FC<FirstTimeOnboardingModalProps> = ({
  currentUser,
  onCompleteOnboarding,
}) => {
  const [step, setStep] = useState<'select' | 'trial_form' | 'guardian_step1' | 'guardian_step2'>('select');
  const [saving, setSaving] = useState(false);

  // Common / Trial / Guardian info
  const [firstName, setFirstName] = useState(currentUser.firstName || currentUser.name?.split(' ')[0] || '');
  const [lastName, setLastName] = useState(currentUser.lastName || currentUser.name?.split(' ').slice(1).join(' ') || '');
  const [dateOfBirth, setDateOfBirth] = useState(currentUser.dateOfBirth || '');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [streetNumber, setStreetNumber] = useState(currentUser.streetNumber || '');
  const [streetName, setStreetName] = useState(currentUser.streetName || '');
  const [city, setCity] = useState(currentUser.city || 'San Angelo');
  const [state, setState] = useState(currentUser.state || 'TX');
  const [zipCode, setZipCode] = useState(currentUser.zipCode || '');
  const [photoURL, setPhotoURL] = useState(currentUser.avatarUrl || '');

  // Guardian student info
  const [studentFirstName, setStudentFirstName] = useState('');
  const [studentLastName, setStudentLastName] = useState('');
  const [studentDob, setStudentDob] = useState('');
  const [studentPhotoURL, setStudentPhotoURL] = useState('');
  const [kioskCode, setKioskCode] = useState('');
  const [kioskCodeError, setKioskCodeError] = useState<string | null>(null);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>, isStudent = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImageFile(file);
      if (isStudent) {
        setStudentPhotoURL(compressed);
      } else {
        setPhotoURL(compressed);
      }
    } catch {
      // ignore
    }
  };

  const handleTrialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setKioskCodeError(null);
    if (kioskCode.trim().length > 0 && !isValidKioskCodeInput(kioskCode)) {
      setKioskCodeError('Kiosk Code must be exactly 4 numeric digits (or leave blank to set later).');
      return;
    }
    setSaving(true);
    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim() || currentUser.name;
      const kioskCodeHash = isValidKioskCodeInput(kioskCode)
        ? await hashKioskCode(kioskCode, currentUser.id)
        : undefined;
      setKioskCode('');
      await onCompleteOnboarding({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        name: fullName,
        email: email.trim(),
        phone: phone.trim(),
        dateOfBirth: dateOfBirth.trim(),
        streetNumber: streetNumber.trim(),
        streetName: streetName.trim(),
        city: city.trim(),
        state: state.trim(),
        zipCode: zipCode.trim(),
        avatarUrl: photoURL || currentUser.avatarUrl,
        membershipType: 'Trial Member',
        accountType: 'trial',
        onboarded: true,
        ...(kioskCodeHash ? { kioskCodeHash, hasKioskCode: true } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGuardianStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setKioskCodeError(null);
    if (!firstName.trim() || !lastName.trim() || !email.trim()) return;
    if (kioskCode.trim().length > 0 && !isValidKioskCodeInput(kioskCode)) {
      setKioskCodeError('Kiosk Code must be exactly 4 numeric digits (or leave blank to set later).');
      return;
    }
    setStep('guardian_step2');
  };

  const handleGuardianFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setKioskCodeError(null);
    if (kioskCode.trim().length > 0 && !isValidKioskCodeInput(kioskCode)) {
      setKioskCodeError('Kiosk Code must be exactly 4 numeric digits (or leave blank to set later).');
      return;
    }
    setSaving(true);
    try {
      const guardianFullName = `${firstName.trim()} ${lastName.trim()}`.trim() || currentUser.name;
      const studentFullName = `${studentFirstName.trim()} ${studentLastName.trim()}`.trim() || 'Youth Athlete';
      const studentId = `dep-${Date.now()}`;
      const kioskCodeHash = isValidKioskCodeInput(kioskCode)
        ? await hashKioskCode(kioskCode, currentUser.id)
        : undefined;
      setKioskCode('');

      const newDependent = {
        id: studentId,
        firstName: studentFirstName.trim(),
        lastName: studentLastName.trim(),
        name: studentFullName,
        dateOfBirth: studentDob.trim(),
        email: email.trim(),
        phone: phone.trim(),
        streetNumber: streetNumber.trim(),
        streetName: streetName.trim(),
        city: city.trim(),
        state: state.trim(),
        zipCode: zipCode.trim(),
        photoURL: studentPhotoURL || currentUser.avatarUrl,
        belt: 'White',
        membershipType: 'Youth (enforcer) Month-to-Month' as any,
      };

      await onCompleteOnboarding({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        name: guardianFullName,
        email: email.trim(),
        phone: phone.trim(),
        streetNumber: streetNumber.trim(),
        streetName: streetName.trim(),
        city: city.trim(),
        state: state.trim(),
        zipCode: zipCode.trim(),
        avatarUrl: photoURL || currentUser.avatarUrl,
        membershipType: 'Guardian',
        accountType: 'guardian',
        onboarded: true,
        dependents: [newDependent],
        ...(kioskCodeHash ? { kioskCodeHash, hasKioskCode: true } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 sm:p-8 relative shadow-2xl my-8">
        
        {/* Header */}
        <div className="text-center space-y-2 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
            Welcome to WTX Combatives
          </h2>
          <p className="text-xs text-zinc-400">
            Please choose your account type to set up your academy profile.
          </p>
        </div>

        {/* STEP 1: SELECT ACCOUNT TYPE */}
        {step === 'select' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setStep('trial_form')}
              className="group text-left bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 rounded-2xl p-5 transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
                  <User className="w-5 h-5" />
                </div>
                <div className="text-sm font-black uppercase tracking-wider text-white">
                  Trial Member
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Individual adult or youth practitioner registering for classes and trial training.
                </p>
              </div>
              <div className="text-xs font-bold text-red-500 group-hover:translate-x-1 transition-transform flex items-center gap-1.5">
                <span>Select Trial Member</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStep('guardian_step1')}
              className="group text-left bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 rounded-2xl p-5 transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-600/15 border border-emerald-600/30 flex items-center justify-center text-emerald-400">
                  <Users className="w-5 h-5" />
                </div>
                <div className="text-sm font-black uppercase tracking-wider text-white">
                  Guardian / Parent
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Parent or guardian managing household accounts and linking dependent athlete profiles.
                </p>
              </div>
              <div className="text-xs font-bold text-emerald-400 group-hover:translate-x-1 transition-transform flex items-center gap-1.5">
                <span>Select Guardian</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          </div>
        )}

        {/* STEP 2: TRIAL MEMBER FORM */}
        {step === 'trial_form' && (
          <form onSubmit={handleTrialSubmit} className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <span className="text-xs font-black uppercase tracking-wider text-red-500">
                Trial Member Registration
              </span>
              <button
                type="button"
                onClick={() => setStep('select')}
                className="text-xs text-zinc-400 hover:text-white"
              >
                ← Back
              </button>
            </div>

            <div className="flex items-center gap-4 bg-zinc-950 border border-zinc-800 rounded-xl p-4">
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 shrink-0">
                <img
                  src={photoURL || currentUser.avatarUrl}
                  alt="Profile"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 space-y-2">
                <label className="text-xs font-bold text-zinc-300">Profile Photograph</label>
                <label className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 border border-zinc-700">
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Upload Photo</span>
                  <input type="file" accept="image/*" onChange={(e) => handlePhotoSelect(e, false)} className="hidden" />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">First Name *</label>
                <input
                  type="text"
                  required
                  placeholder="First name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Last Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  placeholder="email@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Phone *</label>
                <input
                  type="tel"
                  required
                  placeholder="(806) 555-0192"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Date of Birth *</label>
                <input
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  <KeyRound className="w-3 h-3 text-red-500" />
                  <span>Kiosk Code (4 Digits)</span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  placeholder="4-digit class check-in PIN"
                  value={kioskCode}
                  onChange={(e) => {
                    setKioskCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setKioskCodeError(null);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white font-mono tracking-widest focus:outline-none focus:border-red-600"
                />
                <p className="text-[10px] text-zinc-500 mt-1">
                  Used only to verify your identity on the door kiosk.
                </p>
              </div>
            </div>

            {kioskCodeError && (
              <div className="p-2.5 rounded-xl bg-red-600/15 border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{kioskCodeError}</span>
              </div>
            )}

            {/* 5 Separate Address Sections */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-red-500" />
                <span>Physical Address (5 Sections)</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">Street # (Numerics)</label>
                  <input
                    type="text"
                    required
                    placeholder="333"
                    value={streetNumber}
                    onChange={(e) => setStreetNumber(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">Street Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Mat Avenue"
                    value={streetName}
                    onChange={(e) => setStreetName(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">City</label>
                  <input
                    type="text"
                    required
                    placeholder="San Angelo"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">State</label>
                  <input
                    type="text"
                    required
                    placeholder="TX"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">Zip Code</label>
                  <input
                    type="text"
                    required
                    placeholder="76904"
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Creating Trial Profile...' : 'Complete Trial Registration'}</span>
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: GUARDIAN STEP 1 (GUARDIAN INFO) */}
        {step === 'guardian_step1' && (
          <form onSubmit={handleGuardianStep1Next} className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                Step 1 of 2: Guardian Profile
              </span>
              <button
                type="button"
                onClick={() => setStep('select')}
                className="text-xs text-zinc-400 hover:text-white"
              >
                ← Back
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Guardian First Name *</label>
                <input
                  type="text"
                  required
                  placeholder="First name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Guardian Last Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Guardian Email *</label>
                <input
                  type="email"
                  required
                  placeholder="email@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Phone *</label>
                <input
                  type="tel"
                  required
                  placeholder="(806) 555-0192"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            {/* 5 Separate Address Sections */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                <span>Physical Address (5 Sections)</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">Street # (Numerics)</label>
                  <input
                    type="text"
                    required
                    placeholder="333"
                    value={streetNumber}
                    onChange={(e) => setStreetNumber(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">Street Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Mat Avenue"
                    value={streetName}
                    onChange={(e) => setStreetName(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">City</label>
                  <input
                    type="text"
                    required
                    placeholder="San Angelo"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">State</label>
                  <input
                    type="text"
                    required
                    placeholder="TX"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">Zip Code</label>
                  <input
                    type="text"
                    required
                    placeholder="79401"
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                <KeyRound className="w-3 h-3 text-emerald-400" />
                <span>Kiosk Code (4 Digits)</span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={4}
                placeholder="Optional 4-digit class check-in PIN"
                value={kioskCode}
                onChange={(e) => {
                  setKioskCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setKioskCodeError(null);
                }}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white font-mono tracking-widest focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[10px] text-zinc-500 mt-1">
                4-digit code used only for class kiosk check-in. Never shown after saving.
              </p>
            </div>

            {kioskCodeError && (
              <div className="p-2.5 rounded-xl bg-red-600/15 border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{kioskCodeError}</span>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2"
              >
                <span>Next: Add Athlete / Student</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {/* STEP 4: GUARDIAN STEP 2 (ATHLETE / STUDENT FORM) */}
        {step === 'guardian_step2' && (
          <form onSubmit={handleGuardianFinish} className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                Step 2 of 2: First Athlete / Student
              </span>
              <button
                type="button"
                onClick={() => setStep('guardian_step1')}
                className="text-xs text-zinc-400 hover:text-white"
              >
                ← Back
              </button>
            </div>

            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-300">
              <span className="font-bold text-emerald-400">Note:</span> Student profile will automatically inherit contact email, phone number, and address from <span className="font-bold text-white">{firstName} {lastName}</span>.
            </div>

            <div className="flex items-center gap-4 bg-zinc-950 border border-zinc-800 rounded-xl p-4">
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 shrink-0">
                <img
                  src={studentPhotoURL || currentUser.avatarUrl}
                  alt="Student"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 space-y-2">
                <label className="text-xs font-bold text-zinc-300">Student Photograph</label>
                <label className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 border border-zinc-700">
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Upload Student Photo</span>
                  <input type="file" accept="image/*" onChange={(e) => handlePhotoSelect(e, true)} className="hidden" />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Student First Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Student first name"
                  value={studentFirstName}
                  onChange={(e) => setStudentFirstName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Student Last Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Student last name"
                  value={studentLastName}
                  onChange={(e) => setStudentLastName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Student Date of Birth *</label>
              <input
                type="date"
                required
                value={studentDob}
                onChange={(e) => setStudentDob(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{saving ? 'Creating Guardian Account...' : 'Complete Guardian & Athlete Setup'}</span>
              </button>
            </div>
          </form>
        )}

      </div>
    </div>
  );
};
