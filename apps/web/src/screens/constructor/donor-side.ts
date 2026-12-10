import { create } from 'zustand';

interface DonorSide {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useDonorSide = create<DonorSide>(set => ({
  open: false,
  setOpen: open => set({ open }),
}));
