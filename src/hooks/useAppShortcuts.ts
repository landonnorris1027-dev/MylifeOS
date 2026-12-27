import { useEffect, useRef } from 'react';
import { isStorageReadOnly } from '../services/storage/localStorageStore';
import type { ViewMode } from './controller/types';

export interface UseAppShortcutsOptions {
  view: ViewMode;
  isModalOpen: boolean;
  undoCount: number;
  setView: (view: ViewMode) => void;
  openManualTask: () => void;
  openTaskSearch: () => void;
  handleUndoTaskOperation: () => void | Promise<void>;
  openCurrentSession: () => void | Promise<void>;
}

export const isEditingShortcutTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  if (!element) return false;
  if (typeof element.closest === 'function' && element.closest('input,textarea,select,[contenteditable="true"]')) {
    return true;
  }
  return Boolean(element.isContentEditable);
};

export const hasOpenShortcutDialog = (): boolean => {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"],[role="alertdialog"],[aria-modal="true"]'))
    .some(element => !element.closest('[inert]'));
};

/**
 * Local renderer shortcuts that never shadow system-wide bindings.
 * Escape handling for dialogs stays in useModalBehavior.
 */
export const useAppShortcuts = (options: UseAppShortcutsOptions): void => {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.repeat) return;

      const {
        view,
        isModalOpen,
        undoCount,
        setView,
        openManualTask,
        openTaskSearch,
        handleUndoTaskOperation,
        openCurrentSession,
      } = optionsRef.current;
      const editing = isEditingShortcutTarget(event.target);
      const modal = isModalOpen || hasOpenShortcutDialog();
      const key = event.key.toLowerCase();

      if (event.ctrlKey || event.metaKey) {
        if (key === 'z' || key === 'j') {
          if (editing || modal || isStorageReadOnly() || event.altKey || event.shiftKey) return;
          event.preventDefault();
          if (key === 'z') {
            if (undoCount) void handleUndoTaskOperation();
          } else {
            void openCurrentSession();
          }
          return;
        }

        if (key === 'k') {
          if (editing || modal || event.altKey || event.shiftKey) return;
          event.preventDefault();
          openTaskSearch();
          return;
        }

        if (event.key === '1' || event.key === '2') {
          if (isStorageReadOnly() || event.altKey || event.shiftKey) return;
          event.preventDefault();
          setView(event.key === '1' ? 'planner' : 'profile');
          return;
        }

        return;
      }

      if (event.key !== 'n' && event.key !== 'N') return;
      if (isStorageReadOnly() || event.altKey || editing || view !== 'planner' || modal) return;

      event.preventDefault();
      openManualTask();
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);
};
