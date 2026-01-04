import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { UniversalFormModal, FormField } from '../components/SharedUI';

export type FormModalConfig = {
  title: string;
  subtitle?: string;
  fields: FormField[];
  submitLabel?: string;
  onClose?: () => void;
  onSubmit: (data: any) => Promise<void> | void;
};

type ModalState =
  | { kind: 'NONE' }
  | {
      kind: 'FORM';
      config: FormModalConfig;
    }
  | {
      kind: 'NODE';
      render: (api: { close: () => void }) => React.ReactNode;
    };

type ModalApi = {
  openFormModal: (config: FormModalConfig) => void;
  openNodeModal: (render: (api: { close: () => void }) => React.ReactNode) => void;
  closeModal: () => void;
  isOpen: boolean;
};

const ModalContext = createContext<ModalApi | null>(null);

export const useModal = (): ModalApi => {
  const ctx = useContext(ModalContext);
  if (!ctx) {
    throw new Error('useModal must be used within ModalProvider');
  }
  return ctx;
};

export const ModalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ModalState>({ kind: 'NONE' });

  const closeModal = useCallback(() => {
    setState((cur) => {
      if (cur.kind === 'FORM') {
        try {
          cur.config.onClose?.();
        } catch {
          // ignore close side effects errors
        }
      }
      return { kind: 'NONE' };
    });
  }, []);
  const openFormModal = useCallback((config: FormModalConfig) => setState({ kind: 'FORM', config }), []);
  const openNodeModal = useCallback((render: (api: { close: () => void }) => React.ReactNode) => setState({ kind: 'NODE', render }), []);

  const api = useMemo<ModalApi>(
    () => ({ openFormModal, openNodeModal, closeModal, isOpen: state.kind !== 'NONE' }),
    [closeModal, openFormModal, openNodeModal, state.kind],
  );

  return (
    <ModalContext.Provider value={api}>
      {children}
      {state.kind === 'FORM' && (
        <UniversalFormModal
          title={state.config.title}
          subtitle={state.config.subtitle}
          fields={state.config.fields}
          submitLabel={state.config.submitLabel}
          onClose={closeModal}
          onSubmit={async (data) => {
            // Auto-close on success to match the legacy pattern where callers unmounted modals after submit.
            // Keep modal open on error so the user can adjust inputs / retry.
            await state.config.onSubmit(data);
            closeModal();
          }}
        />
      )}
      {state.kind === 'NODE' && <>{state.render({ close: closeModal })}</>}
    </ModalContext.Provider>
  );
};


