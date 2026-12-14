// The app schemas both projects read. Billing internals live behind ./server, which the Frontend
// may not import (server-boundary.test.ts).
export * from './database.types';
