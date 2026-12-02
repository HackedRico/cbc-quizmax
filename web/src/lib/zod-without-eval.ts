import { z } from "zod";

// Zod probes `new Function` as it builds object schemas unless jitless, and the CSP in vercel.json blocks eval.
z.config({ jitless: true });
