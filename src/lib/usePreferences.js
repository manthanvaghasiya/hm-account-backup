'use client';

import { useSyncExternalStore, useCallback } from 'react';

const PREFS_KEY = 'hm_prefs_v1';
const TEXT_SCALE_KEY = 'hm_text_scale';
const PREF_EVENT = 'hm-pref-change';

const DEFAULT_PREFS = Object.freeze({
  waLang: 'EN', // 'EN' | 'GU'
  lastPaymentAccountId: '',
  lastPaymentMode: '', // 'CASH' | 'BANK' | ''
  inventoryViewMode: 'TABLE', // 'TABLE' | 'GRID'
  billDeskViewMode: 'COMFORT', // 'COMFORT' | 'COMPACT'
  textScale: 'normal', // 'normal' | 'large'
  recentVehicles: [], // max 5 { id, make, model, year, registration, status }
});

let cachedRaw = null;
let cachedSnapshot = DEFAULT_PREFS;

function safeReadPrefs() {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw === cachedRaw && cachedSnapshot) return cachedSnapshot;
    cachedRaw = raw;
    if (!raw) {
      cachedSnapshot = DEFAULT_PREFS;
      return cachedSnapshot;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      cachedSnapshot = DEFAULT_PREFS;
      return cachedSnapshot;
    }
    cachedSnapshot = {
      waLang: parsed.waLang === 'GU' ? 'GU' : 'EN',
      lastPaymentAccountId: typeof parsed.lastPaymentAccountId === 'string' ? parsed.lastPaymentAccountId.slice(0, 80) : '',
      lastPaymentMode: parsed.lastPaymentMode === 'CASH' || parsed.lastPaymentMode === 'BANK' ? parsed.lastPaymentMode : '',
      inventoryViewMode: parsed.inventoryViewMode === 'GRID' ? 'GRID' : 'TABLE',
      billDeskViewMode: parsed.billDeskViewMode === 'COMPACT' ? 'COMPACT' : 'COMFORT',
      textScale: parsed.textScale === 'large' ? 'large' : 'normal',
      recentVehicles: Array.isArray(parsed.recentVehicles)
        ? parsed.recentVehicles
            .filter((v) => v && typeof v.id === 'string')
            .slice(0, 5)
            .map((v) => ({
              id: v.id.slice(0, 80),
              make: String(v.make || '').slice(0, 40),
              model: String(v.model || '').slice(0, 50),
              year: v.year ? String(v.year).slice(0, 4) : '',
              registration: String(v.registration || '').slice(0, 24),
              status: v.status === 'SOLD' ? 'SOLD' : 'IN_STOCK',
            }))
        : [],
    };
    return cachedSnapshot;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writePreferences(patch) {
  if (typeof window === 'undefined' || !patch || typeof patch !== 'object') return;
  try {
    const current = safeReadPrefs();
    const next = { ...current, ...patch };
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(PREFS_KEY, serialized);
    if (patch.textScale === 'large' || patch.textScale === 'normal') {
      window.localStorage.setItem(TEXT_SCALE_KEY, patch.textScale);
      if (patch.textScale === 'large') {
        document.documentElement.setAttribute('data-text-scale', 'large');
      } else {
        document.documentElement.removeAttribute('data-text-scale');
      }
    }
    cachedRaw = serialized;
    cachedSnapshot = next;
    window.dispatchEvent(new CustomEvent(PREF_EVENT, { detail: next }));
  } catch {
    // Private browsing / quota errors fail silently
  }
}

export function recordRecentVehicle(car) {
  if (typeof window === 'undefined' || !car?.id) return;
  const entry = {
    id: String(car.id).slice(0, 80),
    make: String(car.make || '').slice(0, 40),
    model: String(car.model || '').slice(0, 50),
    year: car.year ? String(car.year).slice(0, 4) : '',
    registration: String(car.registration || '').slice(0, 24),
    status: car.status === 'SOLD' ? 'SOLD' : 'IN_STOCK',
  };
  const current = safeReadPrefs();
  const deduped = [entry, ...(current.recentVehicles || []).filter((v) => v.id !== entry.id)].slice(0, 5);
  writePreferences({ recentVehicles: deduped });
}

export function hapticTap(ms = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Silent no-op on iOS / desktop
  }
}

function subscribe(callback) {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e) => {
    if (e.key === PREFS_KEY || e.key === TEXT_SCALE_KEY) {
      cachedRaw = null;
      callback();
    }
  };
  const onLocal = () => callback();
  window.addEventListener('storage', onStorage);
  window.addEventListener(PREF_EVENT, onLocal);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(PREF_EVENT, onLocal);
  };
}

export function usePreferences() {
  const prefs = useSyncExternalStore(subscribe, safeReadPrefs, () => DEFAULT_PREFS);
  const updatePrefs = useCallback((patch) => writePreferences(patch), []);
  return [prefs, updatePrefs];
}
