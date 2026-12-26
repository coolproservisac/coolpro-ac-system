import { doc, getDocFromServer, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";

export const FIRESTORE_COLLECTION_KEYS = [
  "coolpro_servicetypes",
  "coolpro_technicians",
  "coolpro_customers",
  "coolpro_units",
  "coolpro_inventory",
  "coolpro_workorders",
  "coolpro_invoices",
  "coolpro_whatsapp_templates",
  "coolpro_settings",
  "coolpro_discounts"
] as const;

type CollectionListener = (key: string, value: unknown | null) => void;
type CollectionErrorListener = (error: Error) => void;
const collectionListeners = new Set<CollectionListener>();
const collectionErrorListeners = new Set<CollectionErrorListener>();
const latestCollections = new Map<string, unknown | null>();
const pendingWrites = new Map<string, Promise<void>>();
let syncStarted = false;

const parseCollectionValue = (value: unknown) =>
  typeof value === "string" ? JSON.parse(value) : value;

export function subscribeFirebaseCollections(listener: CollectionListener, onError?: CollectionErrorListener): () => void {
  collectionListeners.add(listener);
  if (onError) collectionErrorListeners.add(onError);
  latestCollections.forEach((value, key) => listener(key, value));
  return () => {
    collectionListeners.delete(listener);
    if (onError) collectionErrorListeners.delete(onError);
  };
}

export async function getFirebaseCollections(keys: string[]): Promise<Record<string, unknown | null>> {
  const entries = await Promise.all(keys.map(async (key) => {
    const snapshot = await getDocFromServer(doc(db, "coolpro_data", key));
    if (!snapshot.exists()) return [key, null] as const;

    return [key, parseCollectionValue(snapshot.data().value)] as const;
  }));

  return Object.fromEntries(entries);
}

export async function saveFirebaseCollection(key: string, value: unknown): Promise<void> {
  const previousWrite = pendingWrites.get(key) ?? Promise.resolve();
  const currentWrite = previousWrite.catch(() => undefined).then(() => setDoc(doc(db, "coolpro_data", key), {
      value: JSON.stringify(value),
      updatedAt: new Date().toISOString()
    }));
  pendingWrites.set(key, currentWrite);
  try {
    await currentWrite;
  } finally {
    if (pendingWrites.get(key) === currentWrite) pendingWrites.delete(key);
  }
}

export function startFirebaseSync() {
  if (syncStarted) return;
  syncStarted = true;

  FIRESTORE_COLLECTION_KEYS.forEach((key) => {
    onSnapshot(doc(db, "coolpro_data", key), (snapshot) => {
      const value = snapshot.exists() ? parseCollectionValue(snapshot.data().value) : null;
      latestCollections.set(key, value);
      collectionListeners.forEach((listener) => listener(key, value));
    }, (error) => {
      console.error(`Gagal membaca ${key} dari Firebase:`, error);
      collectionErrorListeners.forEach((listener) => listener(error));
    });
  });
}
