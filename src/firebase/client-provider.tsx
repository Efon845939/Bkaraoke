'use client';

import React, { useMemo, type ReactNode } from 'react';
import { FirebaseProvider } from '@/firebase/provider';
import { initializeFirebase, missingFirebaseConfig } from '@/firebase';

interface FirebaseClientProviderProps {
  children: ReactNode;
}

export function FirebaseClientProvider({ children }: FirebaseClientProviderProps) {
  const missing = useMemo(() => missingFirebaseConfig(), []);
  const firebaseServices = useMemo(() => (missing.length ? null : initializeFirebase()), [missing]);

  if (!firebaseServices) {
    return (
      <main className="min-h-dvh grid place-items-center p-6">
        <div className="sticker max-w-md p-6">
          <h1 className="text-2xl font-extrabold">Firebase ayarları eksik</h1>
          <p className="mt-2 text-ink/80">
            Uygulama veritabanına bağlanamıyor. Ortam değişkenlerine şunları ekleyip yeniden başlat:
          </p>
          <ul className="mt-3 list-disc pl-5 font-mono text-sm">
            {missing.map((k) => (
              <li key={k}>NEXT_PUBLIC_FIREBASE_{k.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()}</li>
            ))}
          </ul>
        </div>
      </main>
    );
  }

  return (
    <FirebaseProvider
      firebaseApp={firebaseServices.firebaseApp}
      auth={firebaseServices.auth}
      firestore={firebaseServices.firestore}
    >
      {children}
    </FirebaseProvider>
  );
}