// API keys live only on this device (IndexedDB «kv»), never in the backup file — same rule as Android.
import { getKv, setKv } from "../db";
import type { AiProvider } from "./providers";

const name = (p: AiProvider) => `key_${p}`;

export const getKey = async (p: AiProvider) => ((await getKv<string>(name(p))) || "").trim() || null;
export const setKey = (p: AiProvider, key: string | null) => setKv(name(p), key ? key.trim() : undefined);
export const hasKey = async (p: AiProvider) => (await getKey(p)) != null;

/** «sk-ant-…a1B2»: enough to recognise the key, never the whole of it. */
export const masked = (key: string) => (key.length <= 12 ? "••••" : `${key.slice(0, 7)}…${key.slice(-4)}`);
