// State of «Разбор с ИИ» (ui/advisor/AdvisorViewModel.kt). The conversation lives only in memory and is
// cleared when the user leaves the chat; starred answers are stored (favorites, in the backup).
import { useLayoutEffect, useState } from "preact/hooks";
import { advisorAnswer, advisorDigest, type AdvisorAction, type AiQuick } from "../../ai/advisor";
import { AiError } from "../../ai/client";
import { parseProvider } from "../../ai/providers";
import type { Period } from "../../calc/progress";
import { epochDay } from "../../dates";
import { addAdvisorFavorite, analysisOf, deleteAdvisorFavorite, getState, profileOf } from "../../store";
import { progressInput } from "../progress/input";
import { womanRules } from "../../calc/women";
import { aiCycle } from "../../ai/cycle";

/** A chat message. [sent] is what went to the AI (quick buttons show a short label instead). */
export interface AdvisorMsg { id: number; fromUser: boolean; text: string; sent: string; question: string }

interface Request { question: string; display: string; period: Period | null; weeks: number }

export type AdvisorRoute = null | "chat" | "favorites" | "chat-favorites";

const EXPANDED_KEY = "advisorExpanded";

class AdvisorVm {
  route: AdvisorRoute = null;
  messages: AdvisorMsg[] = [];
  running = false;
  /** The answer being written right now (shown while [running]). */
  partial = "";
  error: string | null = null;
  /** The period selected in «Прогресс» (for «Разбор отчёта» and own questions). */
  period: Period = "MONTH";
  expanded = localStorage.getItem(EXPANDED_KEY) === "1";

  /** Chat message id → saved favorite id. */
  private saved = new Map<number, number>();
  private nextId = 1;
  private last: Request | null = null;
  /** Bumped by [clear]: an answer of a cleared conversation is dropped. */
  private generation = 0;
  private listeners = new Set<() => void>();

  subscribe(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }
  private emit() { this.listeners.forEach((l) => l()); }

  toggleExpanded() {
    this.expanded = !this.expanded;
    localStorage.setItem(EXPANDED_KEY, this.expanded ? "1" : "0");
    this.emit();
  }

  open(route: AdvisorRoute) {
    this.route = route;
    window.scrollTo({ top: 0 });
    this.emit();
  }

  /** Back from the chat forgets it; back from favorites returns to where they were opened. */
  back() {
    if (this.route === "chat-favorites") this.route = "chat";
    else {
      if (this.route === "chat") this.clear();
      this.route = null;
    }
    this.emit();
  }

  ask(a: AdvisorAction) { this.openAndSend({ question: a.question, display: a.title, period: a.period, weeks: a.weeks }); }

  /** A ready question from another screen: the chip's label in the chat, the full question to the AI. */
  askQuick(q: AiQuick) { this.openAndSend({ question: q.question, display: q.label, period: "MONTH", weeks: 2 }); }

  send(text: string) {
    const q = text.trim();
    this.sendRequest({ question: q, display: q, period: null, weeks: 0 });
  }

  private openAndSend(r: Request) {
    if (this.route !== "chat") this.open("chat");
    this.sendRequest(r);
  }

  private sendRequest(r: Request) {
    if (!r.question || this.running) return;
    const history = this.messages.map((m) => ({ fromUser: m.fromUser, text: m.sent }));
    this.messages = [...this.messages, { id: this.nextId++, fromUser: true, text: r.display, sent: r.question, question: "" }];
    this.last = r;
    void this.run(history, r);
  }

  retry() {
    if (!this.last || this.running) return;
    // The user message is already in the list; resend it with the history before it.
    void this.run(this.messages.slice(0, -1).map((m) => ({ fromUser: m.fromUser, text: m.sent })), this.last);
  }

  private async run(history: { fromUser: boolean; text: string }[], r: Request) {
    const gen = this.generation;
    this.running = true;
    this.partial = "";
    this.error = null;
    this.emit();
    try {
      const s = getState();
      const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
      if (!provider) throw new AiError("ИИ не подключён. Добавьте ключ в разделе «Профиль → ИИ».");
      const digest = advisorDigest(profileOf(s), analysisOf(s), progressInput(s, epochDay()), r.period ?? this.period, 14, r.weeks);
      const text = await advisorAnswer({ provider, prefs: s.prefs }, digest, history, r.question, (soFar) => {
        if (gen === this.generation) { this.partial = soFar; this.emit(); }
      }, womanRules(profileOf(s)) + aiCycle(s));
      if (gen !== this.generation) return;
      this.messages = [...this.messages, { id: this.nextId++, fromUser: false, text, sent: text, question: r.display }];
    } catch (e) {
      if (gen !== this.generation) return;
      this.error = e instanceof AiError ? e.message : `Ошибка: ${(e as Error)?.message ?? e}`;
    }
    this.running = false;
    this.partial = "";
    this.emit();
  }

  /** Forgets the conversation (favorites stay). */
  clear() {
    this.generation++;
    this.messages = [];
    this.saved.clear();
    this.running = false;
    this.partial = "";
    this.error = null;
    this.last = null;
    this.emit();
  }

  isSaved(m: AdvisorMsg) { return this.saved.has(m.id); }

  async toggleFavorite(m: AdvisorMsg) {
    const existing = this.saved.get(m.id);
    if (existing != null) {
      this.saved.delete(m.id);
      this.emit();
      await deleteAdvisorFavorite(existing);
    } else {
      const id = await addAdvisorFavorite(m.question, m.text);
      this.saved.set(m.id, id);
      this.emit();
    }
  }

  async removeFavorite(id: number) {
    for (const [k, v] of this.saved) if (v === id) this.saved.delete(k);
    await deleteAdvisorFavorite(id);
    this.emit();
  }

  /** Screenshots: a ready conversation without calling the AI. */
  showForDemo(list: Omit<AdvisorMsg, "id">[]) {
    this.messages = list.map((m) => ({ ...m, id: this.nextId++ }));
    this.emit();
  }
}

export const avm = new AdvisorVm();

export function useAvm(): AdvisorVm {
  const [, tick] = useState(0);
  useLayoutEffect(() => avm.subscribe(() => tick((n) => n + 1)), []);
  return avm;
}
