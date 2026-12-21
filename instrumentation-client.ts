import { config } from "zod/v4/core";

// Zod otherwise probes Function() when loading client-side schemas.
// Use its interpreter so production scripts need no unsafe-eval permission.
config({ jitless: true });
