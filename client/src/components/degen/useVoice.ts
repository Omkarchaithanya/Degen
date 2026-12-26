import { useEffect, useRef, useState } from "react";
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
export function useVoice(
  onTranscript: (text: string) => void,
  onError: (text: string) => void
) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [audio, setAudio] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const transcriptRef = useRef(onTranscript);
  const errorRef = useRef(onError);
  transcriptRef.current = onTranscript;
  errorRef.current = onError;
  const VoiceRecognition =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;
  const supported = Boolean(VoiceRecognition);
  const outputSupported = "speechSynthesis" in window;
  function stop() {
    recognition.current?.abort();
    setListening(false);
    if (outputSupported) window.speechSynthesis.cancel();
    setSpeaking(false);
  }
  function listen() {
    if (!supported) {
      errorRef.current(
        "Voice input is not supported here. Try Chrome or Edge over HTTPS, or type your message."
      );
      return;
    }
    if (listening) {
      recognition.current?.stop();
      return;
    }
    if (outputSupported) window.speechSynthesis.cancel();
    setSpeaking(false);
    const rec: Recognition = new VoiceRecognition();
    rec.lang = "en-IN";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = event => {
      const text = event.results?.[0]?.[0]?.transcript;
      if (text) transcriptRef.current(text);
    };
    rec.onerror = event => {
      setListening(false);
      if (event.error !== "aborted")
        errorRef.current(
          event.error === "not-allowed"
            ? "Microphone permission was blocked. Allow microphone access or use the text field."
            : "Voice input stopped. Please try again or type your message."
        );
    };
    rec.onend = () => setListening(false);
    recognition.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      errorRef.current(
        "Voice input could not start in this browser. Type your message instead."
      );
    }
  }
  function speak(text: string) {
    if (!audio || !outputSupported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.rate = 1.02;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }
  useEffect(
    () => () => {
      recognition.current?.abort();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    []
  );
  return {
    listening,
    speaking,
    supported,
    audio,
    setAudio: (value: boolean) => {
      setAudio(value);
      if (!value) stop();
    },
    listen,
    speak,
    stop,
  };
}
