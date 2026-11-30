"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  X,
  Send,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import { ProveukeModal } from "./ProveukeModal";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { sendGAEvent } from "@next/third-parties/google";
import { getOrCreateChatSessionId } from "@/lib/session";
import { useEscapeKey } from "@/lib/hooks";

function trackChatEvent(action: string, params?: Record<string, any>) {
  try {
    sendGAEvent("event", action, params || {});
  } catch {
    // ignore
  }
}

async function logChatQuestion({
  question,
  answer,
  type,
  faqId,
  locale,
  sessionId,
}: {
  question: string;
  answer: string;
  type: "static_faq" | "ai";
  faqId?: string | null;
  locale: string;
  sessionId?: string | null;
}) {
  try {
    await addDoc(collection(db, "chat_logs"), {
      question: question.slice(0, 500),
      answer: answer.slice(0, 9500),
      type,
      faqId: faqId || null,
      locale: locale || "no",
      sessionId: sessionId || null,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.debug("[ChatBot] Kunne ikke logge spørsmål til Firestore:", err);
  }
}

interface ChatActionFlags {
  showTrial?: boolean;
  showBoost?: boolean;
  showSchedule?: boolean;
  showFirstTraining?: boolean;
  showCompetition?: boolean;
  showTrainers?: boolean;
  showContact?: boolean;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  followUps?: string[];
  actions?: ChatActionFlags;
}

interface StaticFaqItem {
  id: string;
  triggerPhrases: string[];
  answer: string;
  followUps: string[];
}

function getStaticFaqs(chatT: any): StaticFaqItem[] {
  return [
    {
      id: "pricing",
      triggerPhrases: [
        "hva koster det å trene",
        "hva koster det",
        "hva er prisene",
        "priser",
        "hva koster medlemskap",
        "månedspris",
        "kontingent",
        "how much does it cost",
        "pricing",
        "membership prices",
        "ile kosztuje",
        "cennik",
        "ceny",
        "скільки коштує",
        "вартість",
        "ціни",
      ],
      answer: chatT.staticPricing,
      followUps: [chatT.promptTrial, chatT.promptGear],
    },
    {
      id: "trial",
      triggerPhrases: [
        "hvordan fungerer gratis prøveuke",
        "gratis prøveuke",
        "prøveuke",
        "prøvetime",
        "kan jeg prøve gratis",
        "prøveperiode",
        "teste en trening",
        "free trial",
        "trial week",
        "try for free",
        "jak działa darmowy okres próbny",
        "okres próbny",
        "trening próbny",
        "як працює безкоштовний пробний період",
        "пробний період",
        "пробне тренування",
      ],
      answer: chatT.staticTrial,
      followUps: [chatT.promptGear, chatT.promptSchedule],
    },
    {
      id: "gear",
      triggerPhrases: [
        "hva trenger jeg til 1. trening",
        "hva trenger jeg",
        "utstyr",
        "hva slags utstyr",
        "må jeg ha sko",
        "sko",
        "klær",
        "hva må jeg ha med",
        "what do i need",
        "equipment",
        "gear",
        "shoes",
        "czego potrzebuję",
        "sprzęt",
        "buty",
        "що потрібно",
        "екіпірування",
        "спорядження",
        "взуття",
      ],
      answer: chatT.staticGear,
      followUps: [chatT.promptTrial, chatT.promptPricing],
    },
    {
      id: "schedule",
      triggerPhrases: [
        "hvor og når trener dere",
        "når trener dere",
        "hvor trener dere",
        "adresse",
        "lokasjon",
        "treningstider",
        "hvor holder dere til",
        "timeplan",
        "parkering",
        "parkere",
        "hvor kan jeg parkere",
        "inngang",
        "hvor er inngangen",
        "finne fram",
        "veibeskrivelse",
        "where and when do you train",
        "schedule",
        "timetable",
        "opening hours",
        "address",
        "parking",
        "entrance",
        "gdzie i kiedy trenujecie",
        "grafik",
        "godziny zajęć",
        "adres",
        "parking",
        "wejście",
        "де і коли ви тренуєтесь",
        "розклад",
        "графік",
        "адреса",
        "парковка",
        "вхід",
      ],
      answer: chatT.staticSchedule,
      followUps: [chatT.promptTrial, chatT.promptGear],
    },
    {
      id: "lounge",
      triggerPhrases: [
        "peisestue",
        "peisestua",
        "peisen",
        "peis",
        "kaffe",
        "kaffekopp",
        "kan foreldre se på",
        "kan foreldre være med",
        "kan foreldre sitte",
        "se på barna",
        "se på treningen",
        "se på treningene",
        "se på barna trene",
        "kan man se på",
        "kan vi se på",
        "kan jeg se på",
        "venterom",
        "vente",
        "oppholdsrom",
        "foreldre",
        "foresatte",
        "tilskuere",
        "hvor kan foreldre sitte",
        "hva gjør foreldre",
        "lounge",
        "parent lounge",
        "parents",
        "coffee",
        "can parents watch",
        "waiting room",
        "spectators",
        "watch the kids",
        "watch kids",
        "strefa dla rodziców",
        "strefa z kominkiem",
        "kawa",
        "poczekalnia",
        "czy rodzice mogą oglądać",
        "rodzice",
        "kominek",
        "камін",
        "кава",
        "зона відпочинку",
        "батьки",
        "чи можуть батьки дивитися",
        "кімната очікування",
        "зала очікування",
      ],
      answer: chatT.staticLounge,
      followUps: [chatT.promptTrial, chatT.promptSchedule],
    },
  ];
}

function findStaticFaq(query: string, chatT: any, inputSource?: string): StaticFaqItem | null {
  const trimmed = query.trim();

  // Kritiskt: Hvis brukeren har skrevet en lengre eller personlig melding (over 45 tegn),
  // eller hvis meldingen inneholder flere setninger/ord, skal den ALDRI kapres av statisk FAQ!
  // Den skal gå direkte til AI-en slik at brukeren får et varmt, personlig og utfyllende svar.
  if (inputSource !== "quick_chip" && (trimmed.length > 45 || trimmed.split(/\s+/).length > 6)) {
    return null;
  }

  const normalized = trimmed
    .toLowerCase()
    .replace(/[🥋⏱️🥊📍👟📅❓?.!,]/g, "")
    .trim();

  const faqs = getStaticFaqs(chatT);
  for (const faq of faqs) {
    if (faq.triggerPhrases.some((phrase) => {
      // For fritekst: krev eksakt match eller at spørringen starter med/er frasen
      if (inputSource !== "quick_chip") {
        return normalized === phrase || normalized.startsWith(phrase + " ");
      }
      return normalized.includes(phrase);
    })) {
      return faq;
    }
  }
  return null;
}

const CHAT_STORAGE_KEY = "ekk_chat_messages_v1";

function pickContextualFollowUps(
  question: string,
  reply: string,
  existingMessages: ChatMessage[],
  chatT: any,
  preferredFollowUps?: string[]
): string[] {
  const combined = `${question} ${reply}`.toLowerCase();

  const askedSet = new Set(
    existingMessages
      .filter((m) => m.role === "user")
      .map((m) => m.content.trim().toLowerCase())
  );
  askedSet.add(question.trim().toLowerCase());

  const candidates: string[] = [];
  if (preferredFollowUps && preferredFollowUps.length > 0) {
    candidates.push(...preferredFollowUps);
  }

  // Velg naturlige neste steg ut fra hva samtalen handlet om
  if (/pris|kost|medlemskap|boost|minidrett|price|cost|ile koszt|скільки коштує/i.test(combined)) {
    candidates.push(chatT.promptTrial, chatT.promptGear, chatT.promptSchedule);
  } else if (/prøve|trial|okres próbny|пробн/i.test(combined)) {
    candidates.push(chatT.promptGear, chatT.promptSchedule, chatT.promptPricing);
  } else if (/utstyr|sko|klær|første trening|1\. trening|gear|equipment|sprzęt|спорядження/i.test(combined)) {
    candidates.push(chatT.promptTrial, chatT.promptSchedule, chatT.promptPricing);
  } else if (/timeplan|når|mandag|tirsdag|onsdag|torsdag|fredag|schedule|grafik|розклад/i.test(combined)) {
    candidates.push(chatT.promptTrial, chatT.promptGear, chatT.promptPricing);
  } else if (/barn|foreldre|peisestue|kaffe|kids|parents|rodzic|батьк/i.test(combined)) {
    candidates.push(chatT.promptLounge, chatT.promptTrial, chatT.promptSchedule);
  } else {
    candidates.push(
      chatT.promptTrial,
      chatT.promptPricing,
      chatT.promptGear,
      chatT.promptSchedule,
      chatT.promptLounge
    );
  }

  // Fyll på med øvrige standardforslag dersom brukeren allerede har klikket på de første
  for (const fallback of [
    chatT.promptTrial,
    chatT.promptPricing,
    chatT.promptGear,
    chatT.promptSchedule,
    chatT.promptLounge,
  ]) {
    if (fallback && !candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }

  const uniqueUnasked: string[] = [];
  for (const item of candidates) {
    if (!item) continue;
    const norm = item.trim().toLowerCase();
    if (!askedSet.has(norm) && !uniqueUnasked.includes(item)) {
      uniqueUnasked.push(item);
    }
    if (uniqueUnasked.length >= 2) break;
  }

  return uniqueUnasked;
}

/**
 * Reusable action cards rendered from Jev typed decisions when available,
 * with automatic keyword fallback for local static FAQ responses.
 */
function MessageActionCards({
  content,
  actions,
  t,
  onCtaClick,
  onInternalNavigate,
}: {
  content: string;
  actions?: ChatActionFlags;
  t: {
    actionTrial: string;
    actionBoost: string;
    actionSchedule: string;
    actionFirstTraining: string;
    actionCompetition: string;
    actionTrainers: string;
    actionEmail: string;
  };
  onCtaClick?: (target: string) => void;
  onInternalNavigate?: () => void;
}) {
  const hasTypedActions = Boolean(actions && typeof actions === "object");

  const isTrial = hasTypedActions
    ? Boolean(actions?.showTrial)
    : /prøveuke|prøveperiode|prøvetrening|prøv gratis|gratis prøve|trial|free trial|okres próbny|darmowy|пробн|безкоштовн|peisestue|peisestua|lounge|kaffe|komink|камін/i.test(content);
  const isBoost = hasTypedActions
    ? Boolean(actions?.showBoost)
    : /boost|innmelding|bli medlem|treningsavgift|kr \d+|membership|join|członkostw|karnet|абонемент|вступ/i.test(content);
  const isSchedule = hasTypedActions
    ? Boolean(actions?.showSchedule)
    : /timeplan|treningstider|mandag|tirsdag|onsdag|torsdag|fredag|sal 1|sal 2|schedule|timetable|grafik|rozpisk|розклад|графік/i.test(content);
  const isFirstTraining = hasTypedActions
    ? Boolean(actions?.showFirstTraining)
    : /forste-trening|første trening|låneutstyr|boksehansker|rashguard|barbent|barefoot|loaner gear|pierwszy trening|перш(е|ого) тренуванн/i.test(content);
  const isCompetition = hasTypedActions
    ? Boolean(actions?.showCompetition)
    : /konkurranse|smoothcomp|ibjjf|stevne|tournament|competition|zawod|змаган/i.test(content);
  const isTrainers = hasTypedActions
    ? Boolean(actions?.showTrainers)
    : /\/om-oss|trener(e|ne)|instruktør|hovedtrener|christer alfheim|kristian sollie|coach|instructor|trenerzy|тренер/i.test(content);
  const isContact = hasTypedActions
    ? Boolean(actions?.showContact)
    : /kontakt@|kontakt oss|contact|kontakt|контакт/i.test(content);

  if (!isTrial && !isBoost && !isSchedule && !isFirstTraining && !isCompetition && !isTrainers && !isContact) {
    return null;
  }

  return (
    <div className="mt-3 pt-2.5 border-t border-border/40 flex flex-col gap-2 w-full">
      {isTrial && (
        <ProveukeModal
          trigger={
            <Button
              size="sm"
              spring={true}
              onClick={() => onCtaClick?.("trial_modal")}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl bg-gradient-to-r from-blue-600 to-primary text-white shadow-md hover:opacity-95 transition-all text-left group"
            >
              <span>{t.actionTrial}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </Button>
          }
        />
      )}

      {isBoost && (
        <a
          href="https://portal.boostsystem.no/rambukk/member"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onCtaClick?.("boost")}
          className="block w-full"
        >
          <Button
            size="sm"
            spring={true}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition-all text-left group"
          >
            <span>{t.actionBoost}</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </Button>
        </a>
      )}

      {isSchedule && (
        <Link
          href="/timeplan"
          onClick={() => {
            onCtaClick?.("schedule");
            onInternalNavigate?.();
          }}
          className="block w-full"
        >
          <Button
            size="sm"
            variant="outline"
            spring={true}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl border-primary/40 hover:bg-primary/10 text-foreground transition-all text-left group"
          >
            <span>{t.actionSchedule}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </Button>
        </Link>
      )}

      {isFirstTraining && (
        <Link
          href="/forste-trening"
          onClick={() => {
            onCtaClick?.("first_training");
            onInternalNavigate?.();
          }}
          className="block w-full"
        >
          <Button
            size="sm"
            variant="outline"
            spring={true}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl border-primary/40 hover:bg-primary/10 text-foreground transition-all text-left group"
          >
            <span>{t.actionFirstTraining}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </Button>
        </Link>
      )}

      {isCompetition && (
        <Link
          href="/konkurranse"
          onClick={() => {
            onCtaClick?.("competition");
            onInternalNavigate?.();
          }}
          className="block w-full"
        >
          <Button
            size="sm"
            variant="outline"
            spring={true}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl border-primary/40 hover:bg-primary/10 text-foreground transition-all text-left group"
          >
            <span>{t.actionCompetition}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </Button>
        </Link>
      )}

      {isTrainers && (
        <Link
          href="/om-oss#trenere"
          onClick={() => {
            onCtaClick?.("trainers");
            onInternalNavigate?.();
          }}
          className="block w-full"
        >
          <Button
            size="sm"
            variant="outline"
            spring={true}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl border-primary/40 hover:bg-primary/10 text-foreground transition-all text-left group"
          >
            <span>{t.actionTrainers}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
          </Button>
        </Link>
      )}

      {isContact && (
        <a href="mailto:kontakt@kampsporteidsvoll.no" onClick={() => onCtaClick?.("email")} className="block w-full">
          <Button
            size="sm"
            variant="outline"
            spring={true}
            className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-semibold rounded-xl border-border/70 hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-all text-left"
          >
            <span>{t.actionEmail}</span>
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          </Button>
        </a>
      )}
    </div>
  );
}

export function ChatBot() {
  const { locale, t } = useLanguage();
  const chatT = t.chat;

  const [isOpen, setIsOpen] = useState(false);
  const [showTeaser, setShowTeaser] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome-1",
      role: "assistant",
      content: chatT?.welcomeMessage || "Hei! 👋 Jeg er Eidsvoll Kampsportklubbs digitale assistent. Hva kan jeg hjelpe deg med? Spør meg gjerne om timeplan, priser, utstyr eller vår 14-dagers gratis prøveperiode!",
    },
  ]);

  // Last inn eventuell lagret samtale fra sessionStorage ved oppstart
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 1) {
          setMessages(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Lagre samtalen i sessionStorage slik at den huskes ved sidebytte
  useEffect(() => {
    try {
      if (messages.length > 1) {
        sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
      }
    } catch {
      // ignore storage errors
    }
  }, [messages]);

  // Oppdater velkomstmelding dersom brukeren skifter språk og samtalen ikke er påbegynt
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === "welcome-1") {
        return [
          {
            id: "welcome-1",
            role: "assistant",
            content: chatT.welcomeMessage,
          },
        ];
      }
      return prev;
    });
  }, [locale, chatT.welcomeMessage]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasUnread, setHasUnread] = useState(false);
  const [botStatus, setBotStatus] = useState<"checking" | "online" | "degraded" | "offline">("checking");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastHealthCheckRef = useRef<number>(0);

  const checkBotHealth = async (force = false) => {
    if (typeof window !== "undefined" && !navigator.onLine) {
      setBotStatus("offline");
      return;
    }

    const now = Date.now();
    if (!force && lastHealthCheckRef.current > 0 && now - lastHealthCheckRef.current < 120_000) {
      return;
    }
    lastHealthCheckRef.current = now;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch("/api/chat", {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.ok) {
          setBotStatus("online");
          return;
        }
      }
      setBotStatus("degraded");
    } catch {
      clearTimeout(timeout);
      if (typeof window !== "undefined" && !navigator.onLine) {
        setBotStatus("offline");
      } else {
        setBotStatus("degraded");
      }
    }
  };

  // Sjekk faktisk AI-status ved oppstart og lytt på nettverksendringer
  useEffect(() => {
    checkBotHealth(true);

    const handleOnline = () => {
      setBotStatus("checking");
      checkBotHealth(true);
    };
    const handleOffline = () => {
      setBotStatus("offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Re-sjekk helse når chatten åpnes (tving ny sjekk dersom den sto som degraded/offline)
  useEffect(() => {
    if (isOpen) {
      checkBotHealth(botStatus !== "online");
    }
  }, [isOpen]);

  // Diskret visning uten påtrengende auto-åpning av hele chatvinduet (kun hvis AI faktisk er online)
  useEffect(() => {
    if (botStatus !== "online") return;

    const dismissed =
      typeof window !== "undefined" &&
      sessionStorage.getItem("ekk_chat_dismissed") === "true";

    if (!dismissed) {
      const timer = setTimeout(() => {
        const hasCookieConsent =
          typeof window !== "undefined" && Boolean(localStorage.getItem("cookieConsent"));
        const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
        if (isMobile && hasCookieConsent) {
          setShowTeaser(true);
        }
      }, 8000);

      return () => clearTimeout(timer);
    }
  }, [botStatus]);

  // Auto-scroll when messages update, but keep at top on initial welcome
  useEffect(() => {
    if (isOpen) {
      if (messages.length > 1 || isLoading) {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      } else {
        // Når chatten åpnes for første gang: vis alltid velkomstmeldingen øverst
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
      }

      if (typeof window !== "undefined" && window.innerWidth >= 640) {
        inputRef.current?.focus({ preventScroll: true });
      }
    }
  }, [messages, isOpen, isLoading]);

  const handleClose = () => {
    setIsOpen(false);
    setShowTeaser(false);
    try {
      sessionStorage.setItem("ekk_chat_dismissed", "true");
    } catch {
      // ignore
    }
  };

  const handleInternalNavigate = () => {
    if (typeof window !== "undefined" && window.innerWidth < 640) {
      setIsOpen(false);
    }
  };

  useEscapeKey(isOpen, handleClose);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || isLoading) return;

    if (text.length > 500) {
      setErrorMessage(chatT.charLimitError);
      return;
    }

    const inputSource = textToSend ? "quick_chip" : "typed_input";

    setErrorMessage(null);
    setInput("");

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setIsLoading(true);

    const sessionId = getOrCreateChatSessionId();

    // 1. Sjekk 0-token lokal FAQ cache kun for korte snarveier eller klikk på chips
    const staticMatch = findStaticFaq(text, chatT, inputSource);
    if (staticMatch) {
      trackChatEvent("chat_message_sent", {
        message_type: "static_faq",
        faq_id: staticMatch.id,
        input_source: inputSource,
        locale: locale || "no",
        character_count: text.length,
      });

      logChatQuestion({
        question: text,
        answer: staticMatch.answer,
        type: "static_faq",
        faqId: staticMatch.id,
        locale: locale || "no",
        sessionId,
      });

      const contextualFollowUps = pickContextualFollowUps(
        text,
        staticMatch.answer,
        newMessages,
        chatT,
        staticMatch.followUps
      );

      setTimeout(() => {
        const assistantMessage: ChatMessage = {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: staticMatch.answer,
          followUps: contextualFollowUps,
        };
        setMessages((prev) => [...prev, assistantMessage]);
        setIsLoading(false);
      }, 250);
      return;
    }

    // 2. Hvis ingen direkte FAQ-treff: Send til Google Gemini via Cloud Function
    trackChatEvent("chat_message_sent", {
      message_type: "ai",
      faq_id: null,
      input_source: inputSource,
      locale: locale || "no",
      character_count: text.length,
    });

    let responseStatus = 0;

    try {
      const historyContext = newMessages
        .filter((m) => m.id !== "welcome-1")
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: text,
          history: historyContext,
          sessionId,
          locale,
        }),
      });

      responseStatus = res.status;

      const contentType = res.headers.get("content-type") || "";
      let data: any = null;
      if (contentType.includes("application/json")) {
        try {
          data = await res.json();
        } catch {
          data = null;
        }
      }

      if (!res.ok || !data) {
        throw new Error(data?.error || chatT.connectionError);
      }

      setBotStatus("online");
      lastHealthCheckRef.current = Date.now();

      const replyContent = data.reply || chatT.defaultError;

      logChatQuestion({
        question: text,
        answer: replyContent,
        type: "ai",
        faqId: data.gatedByJev ? "jev_offtopic" : null,
        locale: locale || "no",
        sessionId,
      });

      const assistantMessage: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: replyContent,
        actions: data.actions && typeof data.actions === "object" ? data.actions : undefined,
        followUps: pickContextualFollowUps(text, replyContent, newMessages, chatT),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: any) {
      console.error("Chat error:", err);
      if (typeof window !== "undefined" && !navigator.onLine) {
        setBotStatus("offline");
      } else if (responseStatus !== 429) {
        setBotStatus("degraded");
      }

      const isSyntaxOrNetworkError =
        err instanceof SyntaxError ||
        /unexpected token|failed to fetch|networkerror/i.test(err?.message || "");
      const displayedError = isSyntaxOrNetworkError
        ? chatT.connectionError
        : (err?.message || chatT.connectionError);

      logChatQuestion({
        question: text,
        answer: `[FEIL] ${displayedError}`,
        type: "ai",
        faqId: null,
        locale: locale || "no",
        sessionId,
      });

      setErrorMessage(displayedError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCtaClick = (ctaTarget: string) => {
    trackChatEvent("chat_cta_clicked", {
      cta_target: ctaTarget,
      locale: locale || "no",
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Formater og render markdown med rene stiler
  const renderFormattedMessage = (content: string) => {
    const withLinks = content.replace(/(?<!\]\()(https?:\/\/[^\s\)]+)/g, (match, url, offset, full) => {
      if (full.slice(offset - 1, offset) === "(" || full.slice(offset - 2, offset) === "](") return match;
      const cleanUrl = url.replace(/[.,!?;:]+$/, "");
      const trailing = url.slice(cleanUrl.length);
      return `[${cleanUrl}](${cleanUrl})${trailing}`;
    });

    return (
      <ReactMarkdown
        components={{
          p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
          strong: ({ children }) => <strong className="font-extrabold text-foreground">{children}</strong>,
          ul: ({ children }) => <ul className="my-2 space-y-1.5 pl-4 list-disc marker:text-primary">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 space-y-1.5 pl-4 list-decimal marker:text-primary">{children}</ol>,
          li: ({ children }) => <li className="pl-0.5 leading-snug">{children}</li>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-primary underline underline-offset-2 hover:opacity-85 break-all"
            >
              {children}
            </a>
          ),
        }}
      >
        {withLinks}
      </ReactMarkdown>
    );
  };

  const effectiveStatus = isLoading ? "thinking" : botStatus;

  const statusDotClass =
    effectiveStatus === "online"
      ? "bg-emerald-500"
      : effectiveStatus === "thinking"
      ? "bg-primary animate-pulse"
      : effectiveStatus === "checking"
      ? "bg-amber-400 animate-pulse"
      : effectiveStatus === "degraded"
      ? "bg-amber-500"
      : "bg-red-500";

  const statusLabel =
    effectiveStatus === "online"
      ? chatT.statusOnline
      : effectiveStatus === "thinking"
      ? chatT.statusThinking
      : effectiveStatus === "checking"
      ? chatT.statusChecking
      : effectiveStatus === "degraded"
      ? chatT.statusDegraded
      : chatT.statusOffline;

  // Baseline: 20px (bottom-5 equivalent) + iOS safe area inset
  return (
    <aside aria-label={chatT.floatingAria} className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] right-5 sm:bottom-6 sm:right-6 z-40 select-none">
      {/* Mobile Teaser Bubble */}
      {showTeaser && !isOpen && (
        <div className="sm:hidden absolute bottom-16 right-0 w-72 p-3.5 bg-background/98 backdrop-blur-xl border border-border shadow-2xl rounded-2xl animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="flex items-start justify-between gap-2.5">
            <div
              onClick={() => {
                setShowTeaser(false);
                setIsOpen(true);
              }}
              className="cursor-pointer flex items-start gap-2.5 flex-1"
            >
              <img
                src="/images/bot-avatar.jpg"
                alt="EKK Assistent"
                className="w-10 h-10 rounded-full object-cover border border-primary/30 shrink-0 mt-0.5 shadow-sm"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5 mb-0.5">
                  <span>{chatT.teaserTitle}</span>
                  <span className={cn("w-2 h-2 rounded-full inline-block", statusDotClass)} />
                </p>
                <p className="text-xs text-muted-foreground leading-snug">
                  {chatT.teaserSubtitle}
                </p>
                <span className="inline-block mt-1.5 text-[11px] font-bold text-primary">
                  {chatT.teaserCta}
                </span>
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              className="text-muted-foreground hover:text-foreground p-1 -mr-1 -mt-1 rounded-md"
              aria-label={chatT.closeChat}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      {!isOpen && (
        <div className="flex items-center gap-2">
          {/* Desktop Attention Badge */}
          <div className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-background/95 backdrop-blur-md border border-border shadow-lg text-xs font-semibold text-foreground pointer-events-none">
            <span className={cn("w-2 h-2 rounded-full shrink-0", statusDotClass)} title={statusLabel} />
            <span>{chatT.floatingBadge}</span>
          </div>

          <button
            onClick={() => {
              setIsOpen(true);
              setShowTeaser(false);
              setHasUnread(false);
            }}
            className="relative flex items-center justify-center w-14 h-14 rounded-full bg-card shadow-2xl hover:scale-105 active:scale-95 transition-all duration-200 border-2 border-primary/30 group focus:outline-none focus:ring-4 focus:ring-primary/30"
            aria-label={chatT.floatingAria}
          >
            <img 
              src="/images/bot-avatar.jpg" 
              alt="EKK Assistent" 
              className="w-full h-full rounded-full object-cover transition-transform group-hover:scale-105" 
            />
            <span
              className={cn(
                "absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-background z-10",
                statusDotClass
              )}
              title={statusLabel}
            />
            {hasUnread && (
              <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-red-500 border-2 border-background z-10" />
            )}
          </button>
        </div>
      )}

      {/* Expanded Chat Window */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={chatT.headerTitle}
          className="w-[calc(100vw-2rem)] sm:w-[395px] h-[550px] max-h-[82vh] flex flex-col bg-background/98 backdrop-blur-2xl border border-border/70 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border-b border-border/50 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-full border border-primary/30 shrink-0 shadow-sm">
                <img 
                  src="/images/bot-avatar.jpg" 
                  alt="EKK Assistent" 
                  className="w-full h-full rounded-full object-cover" 
                />
                <span className={cn("absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-background z-10", statusDotClass)} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground leading-tight flex items-center gap-1.5">
                  {chatT.headerTitle}
                  <span className="text-[10px] uppercase font-black px-1.5 py-0.5 rounded bg-primary/20 text-primary tracking-wider">
                    AI
                  </span>
                </h3>
                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                  <span className={cn("w-1.5 h-1.5 rounded-full inline-block shrink-0", statusDotClass)} />
                  <span>{statusLabel}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  try {
                    sessionStorage.removeItem(CHAT_STORAGE_KEY);
                  } catch {
                    // ignore storage errors
                  }
                  setMessages([
                    {
                      id: "welcome-1",
                      role: "assistant",
                      content: chatT.welcomeMessage,
                    },
                  ]);
                  setErrorMessage(null);
                  if (scrollContainerRef.current) {
                    scrollContainerRef.current.scrollTop = 0;
                  }
                }}
                className="p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted/50 transition-colors"
                title={chatT.resetConversation}
                aria-label={chatT.resetConversation}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                onClick={handleClose}
                className="p-2 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted/50 transition-colors"
                aria-label={chatT.closeChat}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3.5 text-sm">
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              const isLastMessage = idx === messages.length - 1;
              const showFollowUps = !isUser && isLastMessage && !isLoading && msg.followUps && msg.followUps.length > 0;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex gap-2 max-w-[90%] leading-relaxed",
                    isUser ? "ml-auto flex-row-reverse items-end" : "mr-auto items-start"
                  )}
                >
                  {!isUser && (
                    <img 
                      src="/images/bot-avatar.jpg" 
                      alt="EKK Assistent" 
                      className="w-7 h-7 rounded-full object-cover border border-primary/25 shrink-0 mt-0.5 shadow-xs" 
                    />
                  )}
                  <div
                    className={cn(
                      "px-3.5 py-2.5 rounded-2xl text-sm shadow-sm flex-1",
                      isUser
                        ? "bg-primary text-primary-foreground rounded-br-xs whitespace-pre-wrap font-medium"
                        : "bg-card text-card-foreground border border-border/70 rounded-bl-xs leading-relaxed"
                    )}
                  >
                    {isUser ? msg.content : renderFormattedMessage(msg.content)}
                    {!isUser && (
                      <MessageActionCards
                        content={msg.content}
                        actions={msg.actions}
                        t={chatT}
                        onCtaClick={handleCtaClick}
                        onInternalNavigate={handleInternalNavigate}
                      />
                    )}

                    {/* Contextual Follow-up Next Step Chips */}
                    {showFollowUps && (
                      <div className="mt-3 pt-2.5 border-t border-border/40 flex flex-col gap-1.5 w-full">
                        <p className="text-[10px] uppercase font-black text-muted-foreground tracking-wider">
                          {chatT.nextSteps}
                        </p>
                        <div className="flex flex-col gap-1.5">
                          {msg.followUps?.map((chip, chipIdx) => (
                            <button
                              key={chipIdx}
                              onClick={() => handleSendMessage(chip)}
                              className="text-left text-xs font-semibold px-2.5 py-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 hover:border-primary/40 transition-all flex items-center justify-between group"
                            >
                              <span>{chip}</span>
                              <ArrowRight className="w-3 h-3 shrink-0 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Quick Prompts (Only show right after initial welcome) */}
            {messages.length === 1 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  {chatT.commonQuestions}
                </p>
                <div className="flex flex-col gap-1.5">
                  {[
                    chatT.promptPricing,
                    chatT.promptTrial,
                    chatT.promptLounge,
                    chatT.promptGear,
                    chatT.promptSchedule,
                  ].map((prompt, idx) => (
                    <button
                      key={idx}
                      disabled={isLoading}
                      onClick={() => handleSendMessage(prompt)}
                      className="text-left text-xs font-semibold px-3 py-2 rounded-xl bg-card border border-border/60 hover:border-primary/50 hover:bg-primary/5 text-foreground transition-all duration-150 flex items-center justify-between group"
                    >
                      <span>{prompt}</span>
                      <ArrowRight className="w-3 h-3 shrink-0 opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Typing Dots Animation */}
            {isLoading && (
              <div className="mr-auto items-start flex gap-2 max-w-[85%]">
                <img 
                  src="/images/bot-avatar.jpg" 
                  alt="EKK Assistent" 
                  className="w-7 h-7 rounded-full object-cover border border-primary/25 shrink-0 mt-0.5 shadow-xs" 
                />
                <div className="px-4 py-3 rounded-2xl bg-muted/80 border border-border/50 rounded-bl-xs flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary/70 animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-2 h-2 rounded-full bg-primary/70 animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-2 h-2 rounded-full bg-primary/70 animate-bounce" />
                </div>
              </div>
            )}

            {/* Error Message Box */}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Footer Input Form */}
          <div className="p-3 border-t border-border/50 bg-background/50 shrink-0">
            <div className="relative flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isLoading}
                maxLength={500}
                placeholder={chatT.inputPlaceholder}
                className="flex-1 h-11 px-3.5 pr-10 text-sm bg-muted/50 border border-border rounded-xl text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all disabled:opacity-50"
              />
              <Button
                size="sm"
                onClick={() => handleSendMessage()}
                disabled={!input.trim() || isLoading}
                className="absolute right-1.5 h-8 w-8 p-0 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-30 transition-all"
                aria-label={chatT.sendAria}
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex items-center justify-between mt-2 px-1 text-[10px] text-muted-foreground/70">
              <span>{effectiveStatus === "online" ? chatT.instantReply : statusLabel}</span>
              {input.length > 400 && (
                <span className={input.length >= 500 ? "text-red-500 font-bold" : ""}>
                  {input.length}/500 tegn
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
