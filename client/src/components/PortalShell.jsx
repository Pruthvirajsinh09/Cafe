import React from 'react';
import { Link } from 'react-router-dom';
import { Coffee, LogOut, QrCode, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ROLE_STYLES = {
  owner: {
    label: 'Owner Suite',
    badge: 'bg-[#8E24AA] text-white'
  },
  kitchen: {
    label: 'Kitchen KDS',
    badge: 'bg-[#8E24AA] text-white'
  },
  staff: {
    label: 'Floor Staff POS',
    badge: 'bg-[#48484C] text-[#FAF9F6]'
  },
  cashier: {
    label: 'Cashier Desk',
    badge: 'bg-[#2E2E30] text-[#FCF5FD]'
  }
};

export default function PortalShell({ tabs = [], activeTab, onTabChange, rightExtra, children }) {
  const { user, logout } = useAuth();
  const roleStyle = ROLE_STYLES[user?.role] || ROLE_STYLES.staff;

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-[#FAF9F6] via-[#F5F4F6] to-[#F0EFEF] text-[#2E2E30]">
      <header className="sticky top-0 z-30 border-b border-[#E6E6E8] bg-[#FAF9F6]/90 backdrop-blur-md no-print">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#AB47BC] to-[#7B1FA2] text-white flex items-center justify-center shadow-md shadow-[#8E24AA]/25">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold text-lg sm:text-xl leading-none text-[#2E2E30]">
                  Fursat Cafe
                </h1>
                <span className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${roleStyle.badge}`}>
                  {roleStyle.label}
                </span>
              </div>
              <p className="text-xs text-[#68686E] mt-0.5 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[#8E24AA] font-semibold">
                  <Radio className="w-3 h-3 animate-pulse" />
                  Live Sync
                </span>
                <span>&bull;</span>
                <span>Signed in as {user?.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {rightExtra}
            <Link
              to="/menu?table=T1"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#FCF5FD] text-[#7B1FA2] border border-[#E1BEE7] hover:bg-[#F3E5F5] transition"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mobile QR Menu</span>
            </Link>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#2E2E30] text-[#FAF9F6] hover:bg-[#48484C] transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {tabs.length > 0 && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pb-2.5 flex items-center gap-2 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#AB47BC] to-[#7B1FA2] text-white shadow-sm shadow-[#8E24AA]/25'
                      : 'bg-[#EFEFF1] text-[#48484C] hover:bg-[#E6E6E8]'
                  }`}
                >
                  {Icon && <Icon className="w-4 h-4" />}
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                        active ? 'bg-white text-[#8E24AA]' : 'bg-[#8E24AA] text-white'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">{children}</main>
    </div>
  );
}
