import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase";

const SYNC_PREFIX = "coolpro_";

export function startFirebaseSync() {
  const originalSetItem = localStorage.setItem.bind(localStorage);
  let isRemoteUpdate = false;

  localStorage.setItem = (key: string, value: string) => {
    originalSetItem(key, value);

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
          originalSetItem(key, remoteValue);
          isRemoteUpdate = false;

          window.dispatchEvent(new Event("storage"));
        }
      }
    });
  });
}
