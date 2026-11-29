'use client';

import {
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  CollectionReference,
  DocumentReference,
  SetOptions,
  FirestoreError,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';

/**
 * Report a failed non-blocking write. Permission errors get the rich
 * FirestorePermissionError; anything else keeps its real message so the
 * cause (network, invalid data…) isn't hidden behind "permission denied".
 */
function report(error: unknown, ctx: SecurityRuleContext) {
  const code = (error as FirestoreError | undefined)?.code;
  if (code === 'permission-denied') {
    errorEmitter.emit('permission-error', new FirestorePermissionError(ctx));
  } else {
    console.error(`[firestore] ${ctx.operation} ${ctx.path} failed:`, error);
    errorEmitter.emit('write-error', {
      path: ctx.path,
      operation: ctx.operation,
      message: (error as Error)?.message ?? String(error),
    });
  }
}

export function setDocumentNonBlocking(docRef: DocumentReference, data: any, options: SetOptions) {
  setDoc(docRef, data, options).catch((e) =>
    report(e, { path: docRef.path, operation: 'write', requestResourceData: data })
  );
}

export function addDocumentNonBlocking(colRef: CollectionReference, data: any) {
  return addDoc(colRef, data).catch((e) => {
    report(e, { path: colRef.path, operation: 'create', requestResourceData: data });
    throw e;
  });
}

export function updateDocumentNonBlocking(docRef: DocumentReference, data: any) {
  updateDoc(docRef, data).catch((e) =>
    report(e, { path: docRef.path, operation: 'update', requestResourceData: data })
  );
}

export function deleteDocumentNonBlocking(docRef: DocumentReference) {
  deleteDoc(docRef).catch((e) => report(e, { path: docRef.path, operation: 'delete' }));
}
