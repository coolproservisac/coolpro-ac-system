import {
  arrayUnion,
  collection,
  doc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc
} from "firebase/firestore";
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
  "coolpro_discounts",
  "coolpro_expenses",
  "coolpro_weekly_profit_shares"
] as const;

type CollectionListener = (key: string, value: unknown | null) => void;
type CollectionErrorListener = (error: Error) => void;
const collectionListeners = new Set<CollectionListener>();
const collectionErrorListeners = new Set<CollectionErrorListener>();
const latestCollections = new Map<string, unknown | null>();
const pendingWrites = new Map<string, Promise<void>>();
let syncStarted = false;
const MAX_FIRESTORE_DOCUMENT_BYTES = 900_000;
const INTERNAL_MESSAGES_COLLECTION = "internal_messages";

export type InternalMessage = {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  imageUrl?: string;
  createdAt: string;
  readBy: string[];
};

export type TechnicianLocation = {
  technicianId: string;
  name: string;
  roleType: string;
  lat: number;
  lng: number;
  accuracy: number;
  updatedAt: string;
  isSharing: boolean;
};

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
  const serializedValue = JSON.stringify(value);
  const payloadBytes = new TextEncoder().encode(serializedValue).length;
  if (payloadBytes > MAX_FIRESTORE_DOCUMENT_BYTES) {
    const sizeInMb = (payloadBytes / (1024 * 1024)).toFixed(2);
    throw new Error(`Dokumen ${key} berukuran ${sizeInMb} MB dan melewati batas aman 0,86 MB. Kompres atau hapus foto Base64 sebelum menyimpan.`);
  }

  const previousWrite = pendingWrites.get(key) ?? Promise.resolve();
  const currentWrite = previousWrite.catch(() => undefined).then(() => setDoc(doc(db, "coolpro_data", key), {
      value: serializedValue,
      updatedAt: new Date().toISOString()
    }));
  pendingWrites.set(key, currentWrite);
  try {
    await currentWrite;
  } finally {
    if (pendingWrites.get(key) === currentWrite) pendingWrites.delete(key);
  }
}

export function subscribeInternalMessages(
  listener: (messages: InternalMessage[]) => void,
  onError: CollectionErrorListener
): () => void {
  const messagesQuery = query(
    collection(db, INTERNAL_MESSAGES_COLLECTION),
    orderBy("createdAt", "desc"),
    limit(500)
  );
  return onSnapshot(messagesQuery, (snapshot) => {
    const messages = snapshot.docs.map((messageDoc) => ({
      ...messageDoc.data(),
      id: messageDoc.id,
      readBy: Array.isArray(messageDoc.data().readBy) ? messageDoc.data().readBy : []
    })) as InternalMessage[];
    listener(messages);
  }, onError);
}

export async function sendInternalMessage(message: InternalMessage): Promise<void> {
  await setDoc(doc(db, INTERNAL_MESSAGES_COLLECTION, message.id), message);
}

export async function markInternalMessageRead(messageId: string, userId: string): Promise<void> {
  await updateDoc(doc(db, INTERNAL_MESSAGES_COLLECTION, messageId), {
    readBy: arrayUnion(userId)
  });
}

export function subscribeTechnicianLocations(
  listener: (locations: TechnicianLocation[]) => void,
  onError: CollectionErrorListener
): () => void {
  return onSnapshot(collection(db, "technician_locations"), (snapshot) => {
    listener(snapshot.docs.map((locationDoc) => ({
      ...locationDoc.data(),
      technicianId: locationDoc.id
    })) as TechnicianLocation[]);
  }, onError);
}

export async function saveTechnicianLocation(location: TechnicianLocation): Promise<void> {
  await setDoc(doc(db, "technician_locations", location.technicianId), location);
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
