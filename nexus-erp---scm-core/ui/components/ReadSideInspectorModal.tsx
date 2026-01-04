import React from 'react';
import { Card, Button, Badge } from './SharedUI';
import type { ReadSideInspectorKind, ReadSideInspectorProps } from './ReadSideInspector';
import { ReadSideInspector } from './ReadSideInspector';

export interface ReadSideInspectorModalProps {
  isOpen: boolean;
  kind: ReadSideInspectorKind;
  title: string;
  onClose: () => void;
  inspector: Omit<ReadSideInspectorProps, 'kind' | 'title'>;
}

export const ReadSideInspectorModal: React.FC<ReadSideInspectorModalProps> = ({ isOpen, kind, title, onClose, inspector }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[320] bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-6 animate-in fade-in">
      <Card className="max-w-3xl w-full bg-white rounded-[3rem] shadow-3xl p-8 relative border-none">
        <button onClick={onClose} className="absolute top-6 right-6 text-slate-300 hover:text-slate-900 text-xl transition-all">
          ✕
        </button>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <div className="text-xs font-black text-slate-900 uppercase tracking-widest">{title}</div>
            <div className="mt-1 text-[11px] font-bold text-slate-500">Standardized read-side search (backend projection).</div>
          </div>
          <Badge status={kind} size="sm" />
        </div>

        <ReadSideInspector kind={kind} title={title} {...inspector} />

        <div className="mt-6 flex justify-end">
          <Button variant="outline" className="h-10 px-5 rounded-xl text-[10px] font-black uppercase bg-white" onClick={onClose}>
            Close
          </Button>
        </div>
      </Card>
    </div>
  );
};





















