"use client";

import { useEffect } from "react";
import {
  publishDeferredHomePayload,
  type DeferredHomePayload,
} from "@/lib/home/deferred-home-stream";

export function DeferredHomeHydrator({
  payload,
}: {
  payload: DeferredHomePayload;
}) {
  useEffect(() => {
    publishDeferredHomePayload(payload);
  }, [payload]);

  return null;
}
