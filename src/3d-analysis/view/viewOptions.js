import { create } from 'zustand';

/** What the 3D Calc viewport draws on top of the model (step S3b). Not saved with the project. */
export const useViewOptions = create((set) => ({
  showDeflected: false,
  toggleDeflected: () => set((s) => ({ showDeflected: !s.showDeflected })),
  marqueeRect: null,
  setMarqueeRect: (marqueeRect) => set({ marqueeRect }),
}));
