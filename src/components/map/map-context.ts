import { createContext, useContext } from "react";

export interface MapActions {
  busy: boolean;
  selectedId: string | null;
  editingId: string | null;
  setEditing: (id: string | null) => void;
  rename: (id: string, label: string) => void;
  addChild: (id: string) => void;
  toggleCollapse: (id: string) => void;
  remove: (id: string) => void;
  accept: (id: string) => void;
  askAbout: (id: string) => void;
  answer: (text: string) => void;
  explain: () => void;
  dismiss: () => void;
  freeAsk: (text: string) => void;
  resume: () => void;
  closeFree: () => void;
}

export const MapCtx = createContext<MapActions | null>(null);
export const useMap = () => {
  const c = useContext(MapCtx);
  if (!c) throw new Error("MapCtx missing");
  return c;
};
