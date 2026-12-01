import { useEffect, useRef, useState, type DragEvent } from "react";

export function isExternalFileDrag(transfer: Pick<DataTransfer, "types"> | null) {
  return Boolean(transfer && Array.from(transfer.types).includes("Files"));
}

/** Mounted by the two property pages, not by tabs that can unmount. */
export function usePreventFileNavigation() {
  useEffect(() => {
    const prevent = (event: globalThis.DragEvent) => {
      if (isExternalFileDrag(event.dataTransfer)) event.preventDefault();
    };
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);
}

export function useExternalFileDrop(onFiles: (files: FileList) => void, enabled = true) {
  const [dragOver, setDragOver] = useState(false);
  const depth = useRef(0);
  const reset = () => { depth.current = 0; setDragOver(false); };
  return {
    dragOver,
    dropHandlers: {
      onDragEnter(event: DragEvent<HTMLElement>) {
        if (!enabled || !isExternalFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        depth.current += 1;
        setDragOver(true);
      },
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!enabled || !isExternalFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragOver(true);
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (!isExternalFileDrag(event.dataTransfer)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        if (depth.current === 0) setDragOver(false);
      },
      onDrop(event: DragEvent<HTMLElement>) {
        if (!isExternalFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        event.stopPropagation();
        reset();
        if (enabled) onFiles(event.dataTransfer.files);
      },
    },
  };
}