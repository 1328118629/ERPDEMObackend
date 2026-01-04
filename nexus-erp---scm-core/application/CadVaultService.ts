type CadStoredFile = {
    id: string;
    styleId: string;
    fileName: string;
    mimeType: string;
    size: number;
    uploadedAtIso: string;
    data: ArrayBuffer;
};

type CadFileMeta = Omit<CadStoredFile, 'data'>;

const DB_NAME = 'nexusCadVault:v1';
const STORE_NAME = 'cadFiles';

function canUseIndexedDb(): boolean {
    try {
        return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
    } catch {
        return false;
    }
}

function openDb(): Promise<IDBDatabase> {
    if (!canUseIndexedDb()) {
        return Promise.reject(new Error('IndexedDB is not available in this environment.'));
    }
    return new Promise((resolve, reject) => {
        const req = window.indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                store.createIndex('byStyleId', 'styleId', { unique: false });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
    });
}

function txRequest<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB request failed.'));
    });
}

function txDone(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction error.'));
    });
}

function mintId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function fileToArrayBuffer(file: File): Promise<ArrayBuffer> {
    return await file.arrayBuffer();
}

function safeFileName(name: string): string {
    const s = String(name || '').trim();
    return s ? s : 'file';
}

function safeMimeType(file: File): string {
    const mt = String(file?.type || '').trim();
    return mt ? mt : 'application/octet-stream';
}

export class CadVaultService {
    async addFile(params: { styleId: string; file: File }): Promise<CadFileMeta> {
        const styleId = String(params.styleId || '').trim();
        if (!styleId) throw new Error('styleId is required.');
        const file = params.file;
        if (!file) throw new Error('file is required.');

        const data = await fileToArrayBuffer(file);
        const item: CadStoredFile = {
            id: mintId(`CAD-${styleId}`),
            styleId,
            fileName: safeFileName(file.name),
            mimeType: safeMimeType(file),
            size: Number(file.size || 0),
            uploadedAtIso: new Date().toISOString(),
            data,
        };

        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        await txRequest(store.put(item));
        await txDone(tx);
        db.close();

        const { data: _drop, ...meta } = item;
        return meta;
    }

    async listFiles(styleId: string): Promise<CadFileMeta[]> {
        const sid = String(styleId || '').trim();
        if (!sid) return [];

        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const idx = store.index('byStyleId');
        const req = idx.getAll(IDBKeyRange.only(sid));
        const res = await txRequest<CadStoredFile[]>(req);
        await txDone(tx);
        db.close();

        return (res || [])
            .map((x) => {
                const { data: _drop, ...meta } = x;
                return meta;
            })
            .sort((a, b) => String(b.uploadedAtIso).localeCompare(String(a.uploadedAtIso)));
    }

    async getFile(fileId: string): Promise<{ meta: CadFileMeta; blob: Blob } | null> {
        const id = String(fileId || '').trim();
        if (!id) return null;

        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const item = await txRequest<CadStoredFile | undefined>(store.get(id));
        await txDone(tx);
        db.close();

        if (!item) return null;
        const { data, ...meta } = item;
        return { meta, blob: new Blob([data], { type: meta.mimeType || 'application/octet-stream' }) };
    }

    async deleteFile(fileId: string): Promise<void> {
        const id = String(fileId || '').trim();
        if (!id) return;
        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        await txRequest(store.delete(id));
        await txDone(tx);
        db.close();
    }
}

export const cadVaultService = new CadVaultService();

























