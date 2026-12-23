"use client";
import { useRef, type PointerEvent } from "react";
import type { InputController } from "../modules/input/controller";
import { STICK_SIDES, stickPosition, type StickSide } from "../modules/input/sticks";
import { clamp } from "@flyground/editor/modules/sim/math";
import { useStickLabels } from "./stick-mode";

interface TouchProps {
  input: InputController;
  interrupt: () => void;
}

function TouchStick({ input, interrupt, side }: TouchProps & { side: StickSide }) {
  const pointer = useRef<number | null>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const axes = input.touchLayout[side];
  const { label, caption } = useStickLabels(side, axes);

  function position() {
    const { x, y } = stickPosition(input.touch, axes);
    return `translate(${x * 30}%, ${-y * 30}%)`;
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = clamp((event.clientX - rect.left - rect.width / 2) / (rect.width * 0.38));
    const y = clamp((rect.top + rect.height / 2 - event.clientY) / (rect.height * 0.38));
    input.setTouch(side, x, y);
    if (thumb.current) thumb.current.style.transform = position();
  }

  function cancel(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    interrupt();
  }

  return (
    <div className="touch-stick-wrap">
      <div
        role="group"
        aria-label={label}
        className="touch-stick"
        data-testid={`touch-${side}`}
        onPointerDown={(event) => {
          if (pointer.current !== null) return;
          event.preventDefault();
          pointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event);
        }}
        onPointerMove={move}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = null;
          input.releaseTouch(side);
          if (thumb.current) thumb.current.style.transform = position();
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <span
          ref={thumb}
          className="pointer-events-none grid size-full place-items-center"
          style={{ transform: position() }}
        >
          <span className="touch-thumb" />
        </span>
      </div>
      <span>{caption}</span>
    </div>
  );
}

export function TouchSticks(props: TouchProps) {
  return (
    <div className="touch-controls">
      {STICK_SIDES.map((side) => (
        <TouchStick key={side} side={side} {...props} />
      ))}
    </div>
  );
}
