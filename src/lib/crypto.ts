// Standard Web Crypto API E2EE using ECDH P-256 + AES-GCM 256-bit
// Private keys are stored locally in IndexedDB and never leave the browser.

const DB_NAME = 'pulse_crypto_keystore';
const STORE_NAME = 'identity_keys';

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getStoredKeyPair(uid: string): Promise<CryptoKeyPair | null> {
  try {
    const db = await openKeyDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(uid);
      req.onsuccess = () => resolve((req.result as CryptoKeyPair) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveKeyPair(uid: string, pair: CryptoKeyPair): Promise<void> {
  const db = await openKeyDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(pair, uid);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function ensureIdentityKeyPair(
  uid: string
): Promise<{ publicKeyJwk: string; privateKey: CryptoKey }> {
  let pair = await getStoredKeyPair(uid);
  if (!pair) {
    pair = await window.crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      false, // non-extractable private key!
      ['deriveKey']
    );
    await saveKeyPair(uid, pair);
  }
  const jwk = await window.crypto.subtle.exportKey('jwk', pair.publicKey);
  return {
    publicKeyJwk: JSON.stringify(jwk),
    privateKey: pair.privateKey,
  };
}

export async function deriveSharedAesKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyJwkStr: string
): Promise<CryptoKey> {
  const peerJwk = JSON.parse(peerPublicKeyJwkStr) as JsonWebKey;
  const peerPublicKey = await window.crypto.subtle.importKey(
    'jwk',
    peerJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return window.crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPublicKey },
    myPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptMessageText(
  aesKey: CryptoKey,
  plaintext: string
): Promise<{ iv: string; ciphertext: string; alg: 'AES-GCM-256' }> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoded
  );
  return {
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
    alg: 'AES-GCM-256',
  };
}

export async function decryptMessageText(
  aesKey: CryptoKey,
  payload: { iv: string; ciphertext: string }
): Promise<string> {
  const iv = fromBase64(payload.iv);
  const cipherBytes = fromBase64(payload.ciphertext);
  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    aesKey,
    new Uint8Array(cipherBytes)
  );
  return new TextDecoder().decode(decrypted);
}

export async function computeKeyFingerprint(publicKeyJwkStr: string): Promise<string> {
  const bytes = new TextEncoder().encode(publicKeyJwkStr);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  return hex;
}
