'use client';

import { useEffect } from 'react';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { toast } from '@/hooks/use-toast';

/**
 * Global 'permission-error' olaylarını dinler.
 * ESKİ HALİ: hatayı `throw` ediyordu → tek bir izin hatası tüm sayfayı
 * beyaz ekrana düşürüyordu. Şimdi sadece konsola yazıp toast gösteriyor.
 */
export function FirebaseErrorListener() {
  useEffect(() => {
    const handleError = (error: FirestorePermissionError) => {
      console.error(error);
      toast({
        variant: 'destructive',
        title: 'işlem reddedildi',
        description: 'Firestore bu işleme izin vermedi.',
      });
    };
    errorEmitter.on('permission-error', handleError);
    return () => {
      errorEmitter.off('permission-error', handleError);
    };
  }, []);

  return null;
}
