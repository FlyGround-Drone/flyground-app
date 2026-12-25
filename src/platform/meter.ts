import type { RefObject } from "react";
type Block = "offline" | "expired";
interface Meter {
  blocked?: Block;
  arm(start: () => boolean): void;
  cancelArm(): void;
  armed(): void;
  stop(at?: number): void;
  refresh(): void;
  mount(callback: (reason?: Block, seconds?: number) => void): () => void;
}

export const useMeter: (
  limited: boolean,
  running: RefObject<boolean>,
) => {
  meter: Meter | null;
  time?: undefined;
  block?: Block;
  setBlock(reason?: Block): void;
  countdown?: number;
  setCountdown(seconds?: number): void;
} = () => ({ meter: null, setBlock() {}, setCountdown() {} });
