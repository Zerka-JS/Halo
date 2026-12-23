import { createContext, useContext } from "react";

/** Ouvre une autre page des Réglages (« dock », « widgets:w-clock »…) */
export const NavContext = createContext<(page: string) => void>(() => {});
export const useNav = () => useContext(NavContext);
