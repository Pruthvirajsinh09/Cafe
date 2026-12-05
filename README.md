# Fursat Cafe — Cafe ERP & Mobile QR Ordering System

Full-stack Cafe ERP built with **React**, **Node.js + Express**, **SQLite (`node:sqlite`)**, and **Tailwind CSS** in an **Off-White, Soft Charcoal Grey, and Purple** design palette.

## Features
- **4 Role Portals** (Quick 4-digit PIN or Username/Password):
  1. **Owner** (`owner` / `owner123` • PIN `1111`): Revenue analytics, menu builder, inventory tracking, table & QR Code Studio, team logins, and cafe tax settings.
  2. **Kitchen** (`kitchen` / `kitchen123` • PIN `2222`): Real-time Kitchen Display System (KDS) with live timers, sound chime, and 1-click 86/out-of-stock toggles.
  3. **Staff** (`staff` / `staff123` • PIN `3333`): Live table floor map, waiter/bill call alerts, POS order entry, and ready-order serving.
  4. **Cashier** (`cashier` / `cashier123` • PIN `4444`): Unpaid bill queue, discounts, GST calculation, Cash/UPI/Card settlement, change calculator, and printable thermal receipts.
- **Mobile QR Menu (`/menu?table=T1`)**:
  - Customers scan a table QR code on their phone to browse the menu, customize items, place orders straight to Kitchen, track order status live, and call a waiter or request the bill.

## Quick Start

```bash
# Development (API on :4000 + Vite React on :5173)
npm run dev

# Production (single server serving API + built React app on :4000)
npm run build
npm start
```

> **Tip for Mobile QR Scanning on Wi-Fi**: Open **Owner → QR Code Studio** and click **Use LAN** so generated QR codes use your PC's local Wi-Fi IP address (`http://<LAN-IP>:4000/menu?table=T1` or `:5173` in dev).
