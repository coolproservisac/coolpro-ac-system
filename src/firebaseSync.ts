import { doc, getDocFromServer, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";

const SYNC_PREFIX = "coolpro_";
let isRemoteUpdate = false;
let originalSetItem: ((key: string, value: string) => void) | null = null;

export async function getFirebaseCollections(keys: string[]): Promise<Record<string, unknown | null>> {
  const entries = await Promise.all(keys.map(async (key) => {
    const snapshot = await getDocFromServer(doc(db, "coolpro_data", key));
    if (!snapshot.exists()) return [key, null] as const;

    const value = snapshot.data().value;
    return [key, typeof value === "string" ? JSON.parse(value) : value] as const;
  }));

  const collections = Object.fromEntries(entries);
  const setItem = originalSetItem ?? localStorage.setItem.bind(localStorage);
  isRemoteUpdate = true;
  try {
    for (const [key, value] of Object.entries(collections)) {
      if (value !== null) setItem(key, JSON.stringify(value));
    }
  } finally {
    isRemoteUpdate = false;
  }
  return collections;
}

export async function saveFirebaseCollection(key: string, value: unknown): Promise<void> {
  await setDoc(doc(db, "coolpro_data", key), {
    value: JSON.stringify(value),
    updatedAt: new Date().toISOString()
  });
}

export function startFirebaseSync() {
  const setItem = localStorage.setItem.bind(localStorage);
  originalSetItem = setItem;

  localStorage.setItem = (key: string, value: string) => {
    setItem(key, value);

    if (key.startsWith(SYNC_PREFIX) && !isRemoteUpdate) {
      setDoc(doc(db, "coolpro_data", key), {
        value,
        updatedAt: new Date().toISOString()
      }).catch((err) => console.error("Gagal simpan ke Firebase:", err));
    }
  };

  const keysToSync = [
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
  ];

  keysToSync.forEach((key) => {
    onSnapshot(doc(db, "coolpro_data", key), (snapshot) => {
      if (snapshot.exists()) {
        const remoteValue = snapshot.data().value;
        const localValue = localStorage.getItem(key);

        if (remoteValue && remoteValue !== localValue) {
          isRemoteUpdate = true;
          try {
            setItem(key, remoteValue);
          } finally {
            isRemoteUpdate = false;
          }

          window.dispatchEvent(new Event("storage"));
        }
      }
    });
  });
}
