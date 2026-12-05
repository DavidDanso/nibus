import { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';

interface NumberTickerProps {
  value: number;
  format: (n: number) => string;
  className?: string;
}

/**
 * Smoothly animates numeric transitions (totals, scores) while respecting prefers-reduced-motion.
 */
export function NumberTicker({ value, format, className = '' }: NumberTickerProps) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || prevRef.current === value) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const controls = animate(prevRef.current, value, {
      duration: 0.35,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(latest),
      onComplete: () => {
        setDisplay(value);
        prevRef.current = value;
      },
    });

    return () => controls.stop();
  }, [value]);

  return <span className={`font-mono-num ${className}`}>{format(display)}</span>;
}
