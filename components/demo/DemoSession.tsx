'use client';

import { createContext, useContext, type ReactNode } from 'react';

// STAND-IN for `next-auth/react`: same hook name, same `status` values, so
// BugReportDialog reads it exactly as it does in the product.

type SessionStatus = 'authenticated' | 'unauthenticated';

const SessionStatusContext = createContext<SessionStatus>('unauthenticated');

export function DemoSessionProvider({ status, children }: { status: SessionStatus; children: ReactNode }) {
  return <SessionStatusContext.Provider value={status}>{children}</SessionStatusContext.Provider>;
}

export function useSession(): { status: SessionStatus } {
  return { status: useContext(SessionStatusContext) };
}
