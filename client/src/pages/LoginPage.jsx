import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChefHat,
  Coffee,
  CreditCard,
  Crown,
  KeyRound,
  Lock,
  QrCode,
  Sparkles,
  UserCheck,
  Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ROLE_CARDS = [
  {
    role: 'owner',
    title: '1. Owner',
    subtitle: 'Analytics, Menu, Inventory & QR Studio',
    icon: Crown,
    demoUser: 'owner',
    demoPass: 'owner123',
    demoPin: '1111',
    accent: 'from-[#AB47BC] to-[#7B1FA2] text-white'
  },
  {
    role: 'kitchen',
    title: '2. Kitchen',
    subtitle: 'Live KDS Tickets & Prep Queue',
    icon: ChefHat,
    demoUser: 'kitchen',
    demoPass: 'kitchen123',
    demoPin: '2222',
    accent: 'from-[#8E24AA] to-[#7B1FA2] text-white'
  },
  {
    role: 'staff',
    title: '3. Staff',
    subtitle: 'Floor Tables, POS Orders & Serving',
    icon: Users,
    demoUser: 'staff',
    demoPass: 'staff123',
    demoPin: '3333',
    accent: 'from-[#48484C] to-[#2E2E30] text-white'
  },
  {
    role: 'cashier',
    title: '4. Cashier',
    subtitle: 'Billing, Discounts, UPI/Cash & Receipts',
    icon: CreditCard,
    demoUser: 'cashier',
    demoPass: 'cashier123',
    demoPin: '4444',
    accent: 'from-[#7B1FA2] to-[#4A148C] text-white'
  }
];

export default function LoginPage() {
  const { loginWithCredentials, loginWithPin } = useAuth();
  const navigate = useNavigate();

  const [selectedRole, setSelectedRole] = useState('owner');
  const [authMode, setAuthMode] = useState('pin');
  const [pin, setPin] = useState('');
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('owner123');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeCard = ROLE_CARDS.find((r) => r.role === selectedRole) || ROLE_CARDS[0];

  function handleSelectRole(card) {
    setSelectedRole(card.role);
    setUsername(card.demoUser);
    setPassword(card.demoPass);
    setPin('');
    setError('');
  }

  async function handlePinSubmit(e) {
    e?.preventDefault();
    if (pin.length < 4) {
      setError('Enter your 4-digit role PIN');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const user = await loginWithPin(selectedRole, pin);
      navigate(`/${user.role}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickDemoLogin(card) {
    setSelectedRole(card.role);
    setSubmitting(true);
    setError('');
    try {
      const user = await loginWithPin(card.role, card.demoPin);
      navigate(`/${user.role}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const user = await loginWithCredentials(username, password);
      navigate(`/${user.role}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function appendPinDigit(digit) {
    if (pin.length >= 4) return;
    setPin(pin + digit);
    setError('');
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-[#FAF9F6]">
      <div className="w-full max-w-6xl grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand & QR Preview Hero */}
        <div className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-[#2E2E30] via-[#38383B] to-[#262628] text-[#FAF9F6] border border-[#48484C] p-7 sm:p-9 flex flex-col justify-between shadow-xl shadow-[#2E2E30]/15 relative overflow-hidden">
          <div className="absolute -top-16 -right-16 w-52 h-52 rounded-full bg-[#8E24AA]/35 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-16 -left-16 w-52 h-52 rounded-full bg-[#8E24AA]/30 blur-3xl pointer-events-none" />

          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-bold text-[#F3E5F5]">
              <Sparkles className="w-3.5 h-3.5 text-[#BA68C8]" />
              Off-White &bull; Charcoal &bull; Purple
            </div>

            <div className="mt-6 flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#AB47BC] to-[#7B1FA2] text-white flex items-center justify-center shadow-lg shadow-[#8E24AA]/35">
                <Coffee className="w-7 h-7" />
              </div>
              <div>
                <h1 className="font-display text-3xl font-bold text-white leading-tight">Fursat Cafe</h1>
                <p className="text-sm font-medium text-[#E1BEE7]">All-in-One Cafe ERP &amp; QR Ordering</p>
              </div>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-[#D8D8DC]">
              Unified operations for your entire cafe floor: real-time Kitchen Display tickets, Staff table POS, Cashier
              settlement &amp; receipts, Owner analytics, plus instant mobile QR self-ordering.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/8 border border-white/12 p-3.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#CE93D8]">4 Role Portals</p>
                <p className="text-xs text-[#E5E5E7] mt-1">Owner, Kitchen, Staff &amp; Cashier dashboards</p>
              </div>
              <div className="rounded-2xl bg-[#8E24AA]/25 border border-[#BA68C8]/40 p-3.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#E1BEE7]">Mobile QR Menu</p>
                <p className="text-xs text-[#FCF5FD] mt-1">Scan from phone, order &amp; track live</p>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-8 rounded-2xl bg-[#FAF9F6] text-[#2E2E30] p-5 flex items-center justify-between gap-4 shadow-lg">
            <div>
              <p className="text-xs uppercase tracking-wider font-bold text-[#8E24AA]">Guest Experience</p>
              <p className="font-semibold text-sm mt-0.5">Preview Mobile QR Menu (Table 1)</p>
              <p className="text-xs text-[#68686E] mt-0.5">Test placing a mobile order straight to Kitchen</p>
            </div>
            <Link
              to="/menu?table=T1"
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 text-white font-bold text-xs transition shadow-md"
            >
              <QrCode className="w-4 h-4" />
              Open Menu
            </Link>
          </div>
        </div>

        {/* Right 4-Role Login Portal */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#E5E5E7] p-6 sm:p-8 shadow-xl shadow-[#2E2E30]/5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#2E2E30]">Select Portal Login</h2>
                <p className="text-xs sm:text-sm text-[#68686E]">
                  Choose your role to sign in via PIN or username/password
                </p>
              </div>
              <div className="inline-flex rounded-xl bg-[#F5F4F6] p-1 border border-[#E5E5E7]">
                <button
                  type="button"
                  onClick={() => setAuthMode('pin')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    authMode === 'pin' ? 'bg-[#8E24AA] text-white' : 'text-[#48484C]'
                  }`}
                >
                  Quick PIN
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('password')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    authMode === 'password' ? 'bg-[#8E24AA] text-white' : 'text-[#48484C]'
                  }`}
                >
                  Password
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                const active = selectedRole === card.role;
                return (
                  <button
                    key={card.role}
                    type="button"
                    onClick={() => handleSelectRole(card)}
                    className={`text-left rounded-2xl p-3.5 border-2 transition cursor-pointer flex flex-col justify-between ${
                      active
                        ? 'border-[#8E24AA] bg-[#FCF5FD]/70 shadow-md shadow-[#8E24AA]/10'
                        : 'border-[#E5E5E7] bg-[#FAF9F6] hover:border-[#CE93D8]'
                    }`}
                  >
                    <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${card.accent} flex items-center justify-center mb-2.5`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-bold text-sm text-[#2E2E30]">{card.title}</p>
                      <p className="text-[11px] text-[#68686E] leading-snug mt-0.5">{card.subtitle}</p>
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-[#E5E5E7] flex items-center justify-between">
                      <span className="text-[10px] font-mono-num font-bold text-[#8E24AA]">PIN {card.demoPin}</span>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          handleQuickDemoLogin(card);
                        }}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2E2E30] text-white hover:bg-[#8E24AA]"
                      >
                        1-Click
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-[#FCF5FD] border border-[#8E24AA]/40 px-4 py-2.5 text-xs font-semibold text-[#7B1FA2]">
                {error}
              </div>
            )}

            {authMode === 'pin' ? (
              <form onSubmit={handlePinSubmit} className="mt-5 grid sm:grid-cols-2 gap-5 items-center">
                <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5E5E7] p-5">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#8E24AA]">
                    <KeyRound className="w-4 h-4" />
                    <span>{activeCard.title} PIN</span>
                  </div>
                  <p className="text-xs text-[#68686E] mt-1">
                    Demo PIN: <span className="font-mono-num font-bold text-[#2E2E30]">{activeCard.demoPin}</span>
                  </p>

                  <div className="mt-4 flex items-center gap-3 justify-center py-3 bg-white rounded-xl border border-[#E5E5E7]">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className={`w-4 h-4 rounded-full transition ${
                          idx < pin.length ? 'bg-[#8E24AA] scale-110' : 'bg-[#E5E5E7]'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickDemoLogin(activeCard)}
                      disabled={submitting}
                      className="flex-1 py-2.5 rounded-xl bg-[#FCF5FD] hover:bg-[#F3E5F5] text-[#7B1FA2] font-bold text-xs border border-[#E1BEE7] transition cursor-pointer"
                    >
                      Auto-Fill &amp; Enter
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || pin.length < 4}
                      className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 disabled:opacity-50 text-white font-bold text-xs transition cursor-pointer"
                    >
                      {submitting ? 'Signing in...' : 'Unlock Portal'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => appendPinDigit(digit)}
                      className="h-12 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] hover:bg-[#FCF5FD] hover:border-[#E1BEE7] font-mono-num font-bold text-lg text-[#2E2E30] transition cursor-pointer"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPin('')}
                    className="h-12 rounded-xl bg-[#2E2E30] text-xs font-bold text-white hover:bg-[#48484C] transition cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => appendPinDigit('0')}
                    className="h-12 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] hover:bg-[#FCF5FD] font-mono-num font-bold text-lg text-[#2E2E30] transition cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => setPin((p) => p.slice(0, -1))}
                    className="h-12 rounded-xl bg-[#F5F4F6] border border-[#E5E5E7] text-xs font-bold text-[#48484C] hover:bg-[#E5E5E7] transition cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#48484C] mb-1.5">Username</label>
                    <div className="relative">
                      <UserCheck className="w-4 h-4 text-[#68686E] absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] focus:outline-none focus:border-[#8E24AA] text-sm"
                        placeholder="owner / kitchen / staff / cashier"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#48484C] mb-1.5">Password</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#68686E] absolute left-3.5 top-3" />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-[#E5E5E7] focus:outline-none focus:border-[#8E24AA] text-sm"
                        required
                      />
                    </div>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] hover:opacity-95 text-white font-bold text-sm transition cursor-pointer shadow-md shadow-[#8E24AA]/20"
                >
                  {submitting ? 'Signing in...' : `Sign In to ${activeCard.title}`}
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-[#E5E5E7] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#68686E]">
            <span>Default Logins: owner/owner123 &bull; kitchen/kitchen123 &bull; staff/staff123 &bull; cashier/cashier123</span>
            <span className="font-semibold text-[#8E24AA]">SQLite Local Persistence Active</span>
          </div>
        </div>
      </div>
    </div>
  );
}
