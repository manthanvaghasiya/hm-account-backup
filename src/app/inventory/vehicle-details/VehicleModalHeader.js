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
      <div className="px-6 py-5 border-b border-slate-200 bg-white flex justify-between items-start shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight m-0 mb-1 flex items-center gap-2 flex-wrap">
              <span>{car.make} {car.model}</span>
              {car.year ? (
                <span className="text-indigo-600 font-bold text-base bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                  ({car.year})
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditMode(true)}
                  className="text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded border border-dashed border-indigo-300 cursor-pointer"
                  title="Click to enter model year"
                >
                  + Set Year
                </button>
              )}
            </h2>
            {!isEditMode && !isDeleteMode && (
              <div className="flex items-center gap-1.5">
                <a
                  href={`/api/vehicles/${car.id}/dossier?download=1`}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md transition-colors"
                  title="Download Complete RTO Packet (PDF)"
                >
                  <FileArchive size={13} />
                  <span className="hidden sm:inline">RTO Packet</span>
                </a>
                <button
                  type="button"
                  onClick={() => setIsEditMode(true)}
                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                  title="Edit Vehicle"
                >
                  <PenSquare size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsDeleteMode(true)}
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                  title="Delete Vehicle"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </div>
          <div className="flex gap-2 items-center">
            <span className="text-xs bg-slate-100 border border-slate-200 px-2 py-0.5 rounded font-bold text-slate-500 uppercase tracking-widest">
              {car.registration || 'UNREGISTERED'}
            </span>
            {previousCyclesCount > 0 && (
              <button
                type="button"
                onClick={onJumpToCycles}
                className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider bg-indigo-100 hover:bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded font-bold border border-indigo-200 transition-colors cursor-pointer"
                title="View previous Hariram Motors buy/sell deals for this registration"
              >
                <History size={11} />
                Repeat Car (#{previousCyclesCount + 1})
              </button>
            )}
            {car.partnerships && car.partnerships.length > 0 && (
              <span className="text-xs uppercase tracking-widest bg-purple-100 text-purple-700 px-2 py-0.5 rounded font-bold border border-purple-200">
                Partnered
              </span>
            )}
            {car.isLegacy && (
              <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-bold">
                Legacy
              </span>
            )}
          </div>
        </div>
        <button 
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
        >
          <X size={20} />
        </button>
      </div>

      {isDeleteMode && (
        <div className="p-5 bg-red-50 border-b-2 border-red-200 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center gap-3 mb-3 text-red-700">
            <Trash2 size={24} />
            <h3 className="text-lg font-black tracking-tight m-0">Hard Delete Vehicle</h3>
          </div>
          <p className="text-sm font-bold text-red-600/90 mb-2 leading-relaxed">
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
          
          <div className="flex gap-3">
            <button 
              type="button"
              disabled={deleteConfirmText.toLowerCase() !== 'delete' || isDeleting}
              onClick={handleDeleteSubmit}
              className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black py-3 rounded-lg text-sm transition-all shadow-lg shadow-red-600/20 active:scale-[0.98]"
            >
              {isDeleting ? 'Deleting...' : 'Confirm Delete'}
            </button>
            <button 
              type="button"
              onClick={() => { setIsDeleteMode(false); setDeleteConfirmText(''); setDeleteError(null); }}
              className="flex-[0.5] bg-white border-2 border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 font-bold py-3 rounded-lg text-sm transition-all active:scale-[0.98]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
