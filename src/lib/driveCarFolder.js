// Same car = same Drive folder (Bhaudip 2026-12-28: "Do not create
// empty folders in the drive. For same car.").
//
// Before any car folder is created, existing folders in the section
// (HARIRAM PEPAR / PURCHASE E-SIGN DOC / HARIRAM KARAR) are searched by
// registration suffix across recent year folders — normalised, so
// hyphens/spaces/case and car-name variants ("INNOVA CRYSTA
// GJ-27-DM-5500", "CRYSTA GJ27DM5500", bare "GJ-27-DM-5500") all match
// the same car. An existing folder is always reused, even if it is
// still empty (e.g. an earlier upload failed after creating it), so a
// second folder for the same car is never created. The canonical
// <CAR NAME CAPITAL + REG> folder under the current IST year is used
// only when no folder for the registration exists anywhere searched.
//
// Listing/searching here never creates folders: driveListFolder is
// find-only. Folders come into existence only inside the upload call
// that immediately writes the file into them.
import { driveConfigured, driveListFolder } from './googleDrive.js';

export function istYear(date = new Date()) {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(safe);
}

export function carFolderName(carLabel = '', registration = '') {
  const cleanReg = String(registration || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const formattedReg = cleanReg.match(/^([A-Z]{2})([0-9]{2})([A-Z]{1,3})([0-9]{4})$/)
    ? cleanReg.replace(/^([A-Z]{2})([0-9]{2})([A-Z]{1,3})([0-9]{4})$/, '$1-$2-$3-$4')
    : String(registration || '').toUpperCase().replace(/[^A-Z0-9-]+/g, '').replace(/^-+|-+$/g, '');
  const label = String(carLabel || '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return [label, formattedReg].filter(Boolean).join(' ').trim() || formattedReg || 'UNKNOWN CAR';
}

export const normaliseFolderName = (name) =>
  String(name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// A folder belongs to this car when its normalised name is exactly the
// registration or ends with the full registration. The character
// before the suffix must not extend the registration itself: migrated
// names are "<CAR NAME> <REG>", so after normalisation the suffix is
// preceded by a letter of the car name — that is expected and allowed.
// A different car's folder cannot end with this full registration.
export function folderMatchesRegistration(folderName, registration) {
  const regClean = normaliseFolderName(registration);
  if (!regClean) return false;
  const clean = normaliseFolderName(folderName);
  return clean === regClean || clean.endsWith(regClean);
}

// Pure pick used by tests: from one section listing, choose the folder
// to reuse for this car — canonical name first, then any matching
// folder (stable alphabetical order so every caller picks the same).
export function pickExistingCarFolder(folderNames, registration, canonicalName) {
  const matched = (folderNames || [])
    .filter((f) => typeof f === 'string' && folderMatchesRegistration(f, registration))
    .sort((a, b) => a.localeCompare(b));
  if (!matched.length) return null;
  return matched.find((f) => f === canonicalName) || matched[0];
}

const listWithTimeout = (parts) => Promise.race([
  driveListFolder(parts),
  new Promise((_, rej) => setTimeout(() => rej(new Error('list timeout')), 12000)),
]);

// Search HARIRAM DATA/<year>/<section>/ for an existing folder for this
// registration. Years: caller hints first (e.g. purchase year), then
// current IST year back 3 years. Returns { folderParts, folderName,
// year } for the first match (hint/current years win), or null.
// Never creates anything; listing failures fall through to null so the
// caller uses its exact-folder/canonical fallback.
export async function findExistingCarFolder({ section, registration, carLabel = '', yearHints = [] }) {
  if (!driveConfigured() || !registration) return null;
  const nowYear = Number(istYear());
  const years = [...new Set([
    ...yearHints,
    nowYear, nowYear - 1, nowYear - 2, nowYear - 3,
  ].filter((y) => Number.isInteger(y) && y >= 2020 && y <= nowYear))];
  const canonicalName = carFolderName(carLabel, registration);
  for (const year of years) {
    const sectionParts = ['HARIRAM DATA', String(year), section];
    try {
      const listing = await listWithTimeout(sectionParts);
      const folderName = pickExistingCarFolder(listing.folders, registration, canonicalName);
      if (folderName) return { folderParts: [...sectionParts, folderName], folderName, year };
    } catch { /* try next year; canonical fallback in caller */ }
  }
  return null;
}

// Resolve the folder to write into: existing same-car folder if one
// exists in the section (any searched year), otherwise the canonical
// current-year folder (created only by the upload that writes into it).
export async function resolveCarFolderParts({ section, registration, carLabel = '', yearHints = [] }) {
  const existing = await findExistingCarFolder({ section, registration, carLabel, yearHints });
  if (existing) return existing.folderParts;
  return ['HARIRAM DATA', istYear(), section, carFolderName(carLabel, registration)];
}
