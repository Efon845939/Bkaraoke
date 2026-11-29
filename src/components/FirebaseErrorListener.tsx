'use client';

import { useEffect } from 'react';
import { errorEmitter, type WriteErrorPayload } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { toast } from '@/hooks/use-toast';

/**
 * Listens for failed background writes and shows a toast.
 * (It used to throw during render, which replaced the whole page with the
 * Next.js error screen after a single rejected write.)
 */
export function FirebaseErrorListener() {
  useEffect(() => {
    const onPermission = (error: FirestorePermissionError) => {
      console.error(error);
      toast({
        variant: 'destructive',
        title: 'Kaydedilemedi: yetki yok',
        description:
          'Firestore bu işlemi reddetti. Bu cihaz yönetici olarak tanımlı değil olabilir (roles_admin).',
      });
    };
    const onWrite = (e: WriteErrorPayload) => {
      toast({ variant: 'destructive', title: 'Kaydedilemedi', description: e.message });
    };
    errorEmitter.on('permission-error', onPermission);
    errorEmitter.on('write-error', onWrite);
    return () => {
      errorEmitter.off('permission-error', onPermission);
      errorEmitter.off('write-error', onWrite);
    };
  }, []);

  return null;
}
