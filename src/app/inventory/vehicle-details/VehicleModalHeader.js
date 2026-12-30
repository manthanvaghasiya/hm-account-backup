// Line Count Verification: ~110 lines (Strictly under 300 lines)
/**
 * Vehicle Modal Header Component
 * Path: src/app/inventory/vehicle-details/VehicleModalHeader.js
 */

import { X, PenSquare, Trash2, FileArchive, History } from 'lucide-react';

export default function VehicleModalHeader({
  car,
  previousCyclesCount = 0,
  onJumpToCycles,
  isEditMode,
  setIsEditMode,
  isDeleteMode,
  setIsDeleteMode,
  deleteConfirmText,
  setDeleteConfirmText,
  deleteError,
  setDeleteError,
  isDeleting,
  handleDeleteSubmit,
  onClose
}) {
  return (
    <>
      <div className="px-3.5 sm:px-6 pt-[max(env(safe-area-inset-top,0px),14px)] pb-3 sm:py-5 border-b border-slate-200 bg-white shrink-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
        {/* Row 1: Car Title, Plate, Badges & Full-Size Close Button */}
        <div className="flex items-start justify-between gap-2.5 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] sm:text-xl font-black text-slate-900 tracking-tight m-0 leading-tight break-words">
              {car.make} {car.model}
            </h2>

            <div className="flex gap-1.5 items-center flex-wrap mt-1.5">
              {car.year ? (
                <span className="num text-indigo-700 font-bold text-[11px] bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200 shrink-0">
                  {car.year}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditMode(true)}
                  className="text-[10px] font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-md border border-dashed border-indigo-300 cursor-pointer shrink-0"
                  title="Click to enter model year"
                >
                  + Set Year
                </button>
              )}
              <span className="num font-mono text-[11px] bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md font-bold text-slate-700 uppercase tracking-wider shrink-0">
                {car.registration || 'UNREGISTERED'}
              </span>
              {previousCyclesCount > 0 && (
                <button
                  type="button"
                  onClick={onJumpToCycles}
                  className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider bg-indigo-100 hover:bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded-md font-bold border border-indigo-200 transition-colors cursor-pointer shrink-0"
                  title="View previous Hariram Motors buy/sell deals for this registration"
                >
                  <History size={11} />
                  Repeat #{previousCyclesCount + 1}
                </button>
              )}
              {car.partnerships && car.partnerships.length > 0 && (
                <span className="text-[10px] uppercase tracking-wider bg-purple-100 text-purple-700 px-2 py-0.5 rounded-md font-bold border border-purple-200 shrink-0">
                  Partnered
                </span>
              )}
              {car.isLegacy && (
                <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded-md text-[10px] uppercase tracking-wider font-bold shrink-0">
                  Legacy
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close vehicle details"
            onClick={onClose}
            className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            <X size={19} strokeWidth={2.4} />
          </button>
        </div>

        {/* Row 2: Dedicated Flutter-Grade Action Pill Bar (Full Labels & 40px Tap Height) */}
        {!isEditMode && !isDeleteMode && (
          <div className="grid grid-cols-3 gap-2 min-w-0">
            <a
              href={`/api/vehicles/${car.id}/dossier?download=1`}
              className="h-10 min-w-0 px-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 text-indigo-700 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] whitespace-nowrap"
              title="Download Complete RTO Packet (PDF)"
            >
              <FileArchive size={14} className="shrink-0" />
              <span className="truncate">RTO Packet</span>
            </a>
            <button
              type="button"
              onClick={() => setIsEditMode(true)}
              className="h-10 min-w-0 px-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200/80 text-blue-700 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer whitespace-nowrap"
              title="Edit Vehicle"
            >
              <PenSquare size={14} className="shrink-0" />
              <span className="truncate">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDeleteMode(true)}
              className="h-10 min-w-0 px-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-700 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer whitespace-nowrap"
              title="Delete Vehicle"
            >
              <Trash2 size={14} className="shrink-0" />
              <span className="truncate">Delete</span>
            </button>
          </div>
        )}
      </div>

      {isDeleteMode && (
        <div className="p-4 sm:p-5 bg-red-50 border-b-2 border-red-200 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center gap-3 mb-3 text-red-700">
            <Trash2 size={22} className="shrink-0" />
            <h3 className="text-base sm:text-lg font-black tracking-tight m-0">Hard Delete Vehicle</h3>
          </div>
          <p className="text-xs sm:text-sm font-bold text-red-600/90 mb-2 leading-relaxed">
            This action is <span className="underline">irreversible</span>. It will completely erase this vehicle, along with all of its repair expenses, partnerships, and linked financial transactions from the entire system.
          </p>
          <p className="text-[11px] font-black uppercase tracking-wider text-red-800 mb-2 mt-4">
            Type &quot;delete&quot; below to confirm:
          </p>
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="delete"
            className="w-full p-3 font-bold text-sm border-2 border-red-300 rounded-lg outline-none focus:border-red-600 focus:ring-4 focus:ring-red-600/10 mb-4 bg-white transition-all text-red-900"
          />
          {deleteError && <div className="text-xs font-bold text-red-600 mb-3 bg-red-100 p-2 rounded">{deleteError}</div>}

          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={deleteConfirmText.toLowerCase() !== 'delete' || isDeleting}
              onClick={handleDeleteSubmit}
              className="flex-1 min-w-0 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-3 px-3 rounded-lg text-sm transition-all shadow-lg shadow-red-600/20 active:scale-[0.98]"
            >
              {isDeleting ? 'Deleting...' : 'Confirm Delete'}
            </button>
            <button
              type="button"
              onClick={() => { setIsDeleteMode(false); setDeleteConfirmText(''); setDeleteError(null); }}
              className="min-w-[92px] px-4 bg-white border-2 border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 font-bold py-3 rounded-lg text-sm transition-all active:scale-[0.98]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
