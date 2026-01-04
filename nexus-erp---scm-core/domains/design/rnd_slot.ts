
import { Entity } from '../../types';

export class RndRequestSlot implements Entity<RndRequestSlot> {
    constructor(
        public readonly id: string, // 格式: SLOT-PLANID-WAVE-CAT-SEQ
        public readonly planId: string,
        public readonly waveId: string,
        public category: string,
        public status: 'VACANT' | 'FILLING' | 'COMPLETED',
        public assignedStyleId: string | null = null
    ) {}
    equals(other: RndRequestSlot): boolean { return this.id === other.id; }
}
