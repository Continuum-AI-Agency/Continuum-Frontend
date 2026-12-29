// Paused for non-payment (S5, owner decision 2026-12-29): while the brand's paid features wait for
// it to pay, a paid button on Ahora says «En pausa» and does nothing; what is free (reconnect,
// read, undo) keeps working. Ahora provides it from the Now answer's `pause`.

import { createContext, useContext } from 'react';

const LivePausedContext = createContext(false);
export const LivePausedProvider = LivePausedContext.Provider;
export const useLivePaused = () => useContext(LivePausedContext);
