'use client';

import { useCallback } from 'react';

export const BIOMETRIC_AUTH_ENABLED = false;

export function usePinAuth() {
  const requireAuth = useCallback(() => Promise.resolve(true), []);
  const noop = useCallback(() => {}, []);

  return {
    requireAuth,
    authDialogOpen: false,
    handleAuthSuccess: noop,
    handleAuthCancel: noop,
    biometricAuthEnabled: false,
  };
}
