import { useOpened } from '../../../store/opened.ts';

export const stepPrefix = (effectLabel: string): string => `step|${effectLabel}|`;

export const stepKey = (effectLabel: string, lane: string, key: string): string => `${stepPrefix(effectLabel)}${lane}|${key}`;

export function openStep(effectLabel: string, lane: string, key: string): void {
  openOnly(stepKey(effectLabel, lane, key), stepPrefix(effectLabel));
}

export function closeStep(effectLabel: string, lane: string, key: string): void {
  useOpened.getState().setOpen([stepKey(effectLabel, lane, key)], false);
}

export function openOnly(key: string, prefix: string): void {
  const state = useOpened.getState();
  const others = Object.keys(state.opened).filter(one => one.startsWith(prefix) && one !== key);
  if (others.length) state.setOpen(others, false);
  if (!state.opened[key]) state.setOpen([key], true);
}

export const closeKey = (key: string): void => useOpened.getState().setOpen([key], false);
