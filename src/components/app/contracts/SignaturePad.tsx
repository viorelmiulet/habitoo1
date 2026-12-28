import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Pad de semnătură cu mouse și touch. Returnează un PNG transparent
 * (base64) prin `onChange`; `null` când pânza este goală.
 */
export function SignaturePad({
  onChange,
  disabled = false,
  height = 200,
}: {
  onChange: (pngBase64: string | null) => void;
  disabled?: boolean;
  height?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let drawnWidth = 0;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const width = canvas.parentElement?.clientWidth ?? 480;
      // Pe telefon, bara browserului care apare și dispare la derulare trimite „resize” fără ca lățimea să se
      // schimbe; redimensionarea pânzei ar șterge semnătura deja desenată.
      if (width === drawnWidth) return;
      if (drawnWidth !== 0) {
        // Lățime nouă (telefon rotit): pânza se golește, deci și semnătura reținută.
        setHasInk(false);
        onChangeRef.current(null);
      }
      drawnWidth = width;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(ratio, ratio);
        ctx.lineWidth = 2.2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#101828";
      }
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [height]);

  const point = (event: PointerEvent | React.PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    event.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    drawing.current = true;
    canvasRef.current?.setPointerCapture(event.pointerId);
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    event.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = point(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasInk) setHasInk(true);
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (canvas) onChange(canvas.toDataURL("image/png"));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onChange(null);
  };

  return (
    <div className="space-y-2">
      <div className="w-full rounded-[12px] border-2 border-dashed border-border bg-card p-1">
        <canvas
          ref={canvasRef}
          className="w-full touch-none rounded-lg select-none"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {hasInk ? "Semnătură desenată." : "Semnează cu mouse-ul sau cu degetul."}
        </p>
        <Button type="button" size="sm" variant="ghost" className="min-h-[44px] sm:min-h-0" onClick={clear} disabled={!hasInk}>
          <Eraser className="size-4" /> Șterge
        </Button>
      </div>
    </div>
  );
}
