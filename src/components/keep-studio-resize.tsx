import type { CSSProperties } from "react";

export const MIN_PREVIEW_SIZE = 26;
export const MAX_PREVIEW_SIZE = 67;
export const DEFAULT_PREVIEW_SIZE = 46;
export const constrainPreviewSize = (size: number) =>
  Math.max(MIN_PREVIEW_SIZE, Math.min(MAX_PREVIEW_SIZE, Math.round(size)));

type Props = { size: number; onSize: (size: number) => void };

/** A single, compact slider adjusts the vertical split on touch and keyboard. */
export function KeepStudioResize({ size, onSize }: Props) {
  const progress = (size - MIN_PREVIEW_SIZE) / (MAX_PREVIEW_SIZE - MIN_PREVIEW_SIZE) * 100;
  return (
    <div className="keep-studio-splitter">
      <span className="keep-studio-splitter__label">Effects</span>
      <label className="keep-studio-splitter__range-label">
        <span className="sr-only">Preview height</span>
        <input
          type="range"
          aria-label="Preview height"
          aria-valuetext={`${size}% preview height`}
          min={MIN_PREVIEW_SIZE}
          max={MAX_PREVIEW_SIZE}
          step={1}
          value={size}
          style={{ "--keep-studio-split-fill": `${progress}%` } as CSSProperties}
          onChange={(event) => onSize(constrainPreviewSize(Number(event.target.value)))}
        />
      </label>
      <span className="keep-studio-splitter__label">Preview</span>
    </div>
  );
}
