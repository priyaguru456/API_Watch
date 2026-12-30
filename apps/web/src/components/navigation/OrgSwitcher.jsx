import { useState, useRef, useEffect } from 'react';
import { Building2, Check, ChevronDown, Plus } from 'lucide-react';
import { useOrg } from '../../context/OrgContext.jsx';
import { Badge } from '../ui/Badge.jsx';
import { formatRole } from '../../utils/formatters.js';

export function OrgSwitcher() {
  const { organizations, currentOrg, switchOrg, createOrg } = useOrg();
  const [isOpen, setIsOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
        setIsCreating(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      await createOrg(newOrgName.trim());
      setNewOrgName('');
      setIsCreating(false);
      setIsOpen(false);
    } catch (_err) {
      // handled
    }
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-2 rounded-xl bg-stone-100 dark:bg-stone-800/80 hover:bg-stone-200/80 dark:hover:bg-stone-800 transition-colors text-left"
      >
        <div className="flex items-center space-x-2.5 truncate">
          <div className="w-7 h-7 rounded-lg bg-orange-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
            {currentOrg?.name?.charAt(0)?.toUpperCase() || 'O'}
          </div>
          <div className="truncate">
            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
              {currentOrg?.name || 'Workspace'}
            </p>
            {currentOrg?.role && (
              <p className="text-[10px] text-stone-500">{formatRole(currentOrg.role)}</p>
            )}
          </div>
        </div>
        <ChevronDown className="w-4 h-4 text-stone-400 shrink-0 ml-1" />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl overflow-hidden py-1">
          <div className="px-3 py-1.5 text-[10px] font-semibold text-stone-400 uppercase tracking-wider">
            Organizations
          </div>

          <div className="max-h-48 overflow-y-auto">
            {organizations.map((org) => {
              const isSelected = org.id === currentOrg?.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => {
                    switchOrg(org.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors text-left ${
                    isSelected
                      ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-medium'
                      : 'text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/60'
                  }`}
                >
                  <div className="flex items-center space-x-2 truncate">
                    <Building2 className="w-3.5 h-3.5 text-stone-400" />
                    <span className="truncate">{org.name}</span>
                  </div>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-stone-200 dark:border-stone-800 mt-1 pt-1">
            {isCreating ? (
              <form onSubmit={handleCreate} className="p-2 space-y-1.5">
                <input
                  type="text"
                  placeholder="New org name..."
                  autoFocus
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  className="w-full px-2 py-1 text-xs border border-stone-300 dark:border-stone-700 rounded bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100"
                />
                <div className="flex justify-end space-x-1">
                  <button
                    type="button"
                    onClick={() => setIsCreating(false)}
                    className="px-2 py-0.5 text-[10px] text-stone-500 hover:text-stone-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-2 py-0.5 text-[10px] bg-orange-600 text-white rounded font-medium hover:bg-orange-700"
                  >
                    Create
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setIsCreating(true)}
                className="w-full flex items-center px-3 py-2 text-xs text-orange-600 dark:text-orange-400 hover:bg-orange-50/50 dark:hover:bg-orange-950/20 font-medium"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Organization
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default OrgSwitcher;
