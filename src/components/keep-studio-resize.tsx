import { useRef } from "react";

export const MIN_PREVIEW_SIZE = 26;
export const MAX_PREVIEW_SIZE = 67;
export const DEFAULT_PREVIEW_SIZE = 46;
export const constrainPreviewSize = (size: number) =>
  Math.max(MIN_PREVIEW_SIZE, Math.min(MAX_PREVIEW_SIZE, Math.round(size)));

type Props = { size: number; onSize: (size: number) => void };

/** Drag the divider itself vertically to resize the preview and editing tools. */
export function KeepStudioResize({ size, onSize }: Props) {
  const drag = useRef<{
    pointerId: number;
    startY: number;
    startSize: number;
    height: number;
    lastSize: number;
  } | null>(null);

  return (
    <div
      className="keep-studio-splitter"
      role="separator"
      tabIndex={0}
      aria-label="Preview height"
      aria-orientation="horizontal"
      aria-valuemin={MIN_PREVIEW_SIZE}
      aria-valuemax={MAX_PREVIEW_SIZE}
      aria-valuenow={size}
      aria-valuetext={`${size}% preview height`}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        const height = event.currentTarget.parentElement?.getBoundingClientRect().height ?? 0;
        if (height <= 0) return;
        drag.current = {
          pointerId: event.pointerId,
          startY: event.clientY,
          startSize: size,
          height,
          lastSize: size,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.focus({ preventScroll: true });
        event.preventDefault();
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        const next = constrainPreviewSize(
          active.startSize + ((event.clientY - active.startY) / active.height) * 100,
        );
        if (next !== active.lastSize) {
          active.lastSize = next;
          onSize(next);
        }
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
      }}
      onPointerCancel={(event) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
      }}
      onKeyDown={(event) => {
        let next: number;
        switch (event.key) {
          case "ArrowUp":
            next = size - 1;
            break;
          case "ArrowDown":
            next = size + 1;
            break;
          case "Home":
            next = MIN_PREVIEW_SIZE;
            break;
          case "End":
            next = MAX_PREVIEW_SIZE;
            break;
          default:
            return;
        }
        event.preventDefault();
        onSize(constrainPreviewSize(next));
      }}
    >
      <span className="keep-studio-splitter__grip" aria-hidden="true" />
    </div>
  );
}
