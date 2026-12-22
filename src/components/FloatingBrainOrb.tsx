import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { VoiceState } from '../types';
import { UltronMindCanvas } from './UltronMindCanvas';

interface FloatingBrainOrbProps {
  voiceState: VoiceState;
  audioLevel: number;
  batterySaver: boolean;
  lastActionBanner: string;
  onExpand: () => void;
  onClose: () => void;
}

const ORB_SIZE = 76;
const MARGIN = 16;

export const FloatingBrainOrb: React.FC<FloatingBrainOrbProps> = ({
  voiceState,
  audioLevel,
  batterySaver,
  lastActionBanner,
  onExpand,
  onClose,
}) => {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    return {
      x: Math.max(MARGIN, window.innerWidth - ORB_SIZE - 22),
      y: Math.max(MARGIN, window.innerHeight - ORB_SIZE - 96),
    };
  });

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [isDragging, setIsDragging] = useState(false);

  // Keep orb cleanly inside viewport on resize/orientation change
  useEffect(() => {
    const clamp = () => {
      setPos((prev) => ({
        x: Math.max(MARGIN, Math.min(window.innerWidth - ORB_SIZE - MARGIN, prev.x)),
        y: Math.max(MARGIN, Math.min(window.innerHeight - ORB_SIZE - MARGIN, prev.y)),
      }));
    };
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore close button clicks
    if ((e.target as HTMLElement).closest('button[data-orb-close="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
      setIsDragging(true);
    }
    if (dragRef.current.moved) {
      const nextX = Math.max(
        MARGIN,
        Math.min(window.innerWidth - ORB_SIZE - MARGIN, dragRef.current.origX + dx)
      );
      const nextY = Math.max(
        MARGIN,
        Math.min(window.innerHeight - ORB_SIZE - MARGIN, dragRef.current.origY + dy)
      );
      setPos({ x: nextX, y: nextY });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    if (!wasMoved) {
      onExpand();
    }
  };

  // Gentle dynamic ring shadow matching active voice state
  const ringClass =
    voiceState === 'speaking'
      ? 'border-amber-400/80 shadow-[0_0_26px_rgba(251,146,60,0.55)]'
      : voiceState === 'thinking'
        ? 'border-amber-400/70 shadow-[0_0_22px_rgba(245,158,11,0.45)]'
        : voiceState === 'listening'
          ? 'border-amber-500/60 shadow-[0_0_18px_rgba(245,158,11,0.35)]'
          : 'border-amber-500/35 shadow-[0_10px_28px_rgba(0,0,0,0.55)]';

  const labelOnLeft =
    typeof window !== 'undefined' ? pos.x > window.innerWidth * 0.45 : true;

  return (
    <div
      className="fixed z-[55] touch-none select-none"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `${ORB_SIZE}px`,
        height: `${ORB_SIZE}px`,
      }}
    >
      {/* Subtle transient action label tucked beside the brain orb */}
      {lastActionBanner && (
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-amber-500/35 bg-[#08090c]/92 px-3 py-1 text-[11px] font-medium text-amber-100 shadow-lg ${
            labelOnLeft ? 'right-[calc(100%+10px)]' : 'left-[calc(100%+10px)]'
          }`}
        >
          {lastActionBanner}
        </div>
      )}

      {/* Draggable circular Ultron neural brain bubble */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Open Jervise voice mode"
        title="Tap to expand Jervise · Drag to move"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onExpand();
          }
        }}
        className={`relative h-full w-full overflow-hidden rounded-full border-2 bg-[#08090c] transition-shadow duration-200 ${ringClass} ${
          isDragging ? 'cursor-grabbing scale-105' : 'cursor-pointer hover:scale-[1.04]'
        }`}
      >
        <UltronMindCanvas
          voiceState={voiceState}
          audioLevel={audioLevel}
          batterySaver={batterySaver}
          compact
        />
      </div>

      {/* Tiny dismiss button perched cleanly on the top corner */}
      <button
        type="button"
        data-orb-close="true"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close floating Jervise orb"
        title="End voice session"
        className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-zinc-700 bg-[#14161b] text-zinc-300 shadow hover:bg-rose-600 hover:border-rose-500 hover:text-white transition-colors"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
};
