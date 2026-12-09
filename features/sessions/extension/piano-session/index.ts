import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { DISPATCH_ENTRY, DISPATCHED_FROM_FLAG } from "../../../../shared/session/dispatch.ts";

export default function pianoSession(pi: ExtensionAPI) {
  pi.registerFlag(DISPATCHED_FROM_FLAG, {
    type: "string",
    description: "Session that dispatched this one (set by Piano)",
  });
  pi.on("session_start", (_event, ctx) => {
    const parent = pi.getFlag(DISPATCHED_FROM_FLAG);
    if (
      typeof parent === "string" &&
      parent &&
      !ctx.sessionManager
        .getEntries()
        .some((entry) => entry.type === "custom" && entry.customType === DISPATCH_ENTRY)
    )
      pi.appendEntry(DISPATCH_ENTRY, { parentSessionId: parent });
  });
  const refuseReplacement = (_event: unknown, ctx: ExtensionContext) => {
    ctx.ui.notify(
      "Piano keeps this session open. Start or open another session from Piano.",
      "error",
    );
    return { cancel: true };
  };
  pi.on("session_before_switch", refuseReplacement);
  pi.on("session_before_fork", refuseReplacement);
}
