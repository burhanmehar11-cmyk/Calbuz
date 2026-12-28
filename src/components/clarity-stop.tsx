"use client";

import { useEffect } from "react";

/** `v`, its version, is there only while it records. */
type Recorder = ((command: "stop") => void) & { v?: string };

/**
 * Ends a Clarity recording that began on a public page of ours, which goes on as long as the app moves in the same
 * document. It starts again by itself after a change of address, or when its script arrives late, so keep looking.
 */
export function ClarityStop() {
  useEffect(() => {
    const recorder = () => (window as { clarity?: Recorder }).clarity;
    if (!recorder()) return;
    const stop = () => {
      const clarity = recorder();
      if (clarity?.v) clarity("stop");
    };
    stop();
    const timer = setInterval(stop, 500);
    return () => clearInterval(timer);
  }, []);
  return null;
}
