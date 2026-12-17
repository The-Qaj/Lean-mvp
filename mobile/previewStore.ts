// Browser preview only. Windows and phones use OS-protected storage instead.
// A non-exportable key prevents storing a raw bearer token in browser storage.
// This does not protect against scripts running on the same origin.
type RecordData = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };

async function access(scope: string, value?: RecordData | null) {
  return new Promise<RecordData | undefined>((resolve, reject) => {
    const open = indexedDB.open('lean-preview', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('sessions');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('sessions', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('sessions');
      const read = value === undefined ? store.get(scope) : undefined;
      if (value === null) store.delete(scope);
      else if (value) store.put(value, scope);
      tx.oncomplete = () => resolve(read?.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export async function readPreview(scope: string) {
  const data = await access(scope);
  if (!data) return null;
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.iv },
    data.key,
    data.ciphertext,
  );
  return new TextDecoder().decode(bytes);
}

export async function savePreview(scope: string, token: string | null) {
  if (!token) {
    await access(scope, null);
    return;
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(token),
  );
  await access(scope, { key, iv, ciphertext });
}
