import { useCallback, useEffect, useState } from "react";

import { fetchSignupBoard, type SignupBoard } from "@/lib/signup-api";

const EMPTY: SignupBoard = { counts: [], recent: [] };

/** The real sign-up board. Never shows sample numbers: until it loads, it is empty. */
export function useSignupBoard() {
  const [board, setBoard] = useState<SignupBoard>(EMPTY);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const reload = useCallback(async () => {
    const next = await fetchSignupBoard();
    if (next) {
      setBoard(next);
      setStatus("ready");
    } else {
      // Keep whatever is already on screen; only a first load can fail visibly.
      setStatus((current) => (current === "ready" ? current : "error"));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...board, status, reload };
}
