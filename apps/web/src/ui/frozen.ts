import { createContext, useContext } from 'react';

export const Frozen = createContext(false);

export const useFrozen = (): boolean => useContext(Frozen);
