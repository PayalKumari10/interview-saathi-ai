"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type InterviewAction = "question" | "feedback" | "speak";

type FeedbackScores = {
  technicalAccuracy: number;
  communication: number;
  missingConcepts: number;
};

type FeedbackSections = {
  whatYouDidWell: string;
  whatIsMissingOrIncorrect: string;
  howToImprove: string;
  betterSampleAnswer: string;
  practicalExamples: string;
};

type DailyCredits = {
  used: number;
  remaining: number;
  limit: number;
  resetAt: string;
};

const topics = [
  "Java",
  "Python",
  "JavaScript",
  "React",
  "HR",
  "C++",
  "Computer Networks",
  "Operating Systems",
  "DBMS",
  "System Design",
  "Cloud Computing",
  "DevOps",
  "AI/ML",
  "Generative AI",
  "AI Engineering",
];
const roles = ["SDE", "Cloud Engineer", "DevOps Engineer", "Data Engineer", "AI Engineer"];
const languages = ["English", "Hindi", "Hinglish"];

const topicStyles: Record<string, string> = {
  Java: "border-yellow-300 bg-yellow-100",
  Python: "border-sky-300 bg-sky-100",
  JavaScript: "border-amber-300 bg-amber-100",
  React: "border-violet-300 bg-violet-100",
  HR: "border-pink-300 bg-pink-100",
  "C++": "border-blue-300 bg-blue-100",
  "Computer Networks": "border-cyan-300 bg-cyan-100",
  "Operating Systems": "border-indigo-300 bg-indigo-100",
  DBMS: "border-teal-300 bg-teal-100",
  "System Design": "border-orange-300 bg-orange-100",
  "Cloud Computing": "border-sky-300 bg-sky-100",
  DevOps: "border-purple-300 bg-purple-100",
  "AI/ML": "border-fuchsia-300 bg-fuchsia-100",
  "Generative AI": "border-rose-300 bg-rose-100",
  "AI Engineering": "border-lime-300 bg-lime-100",
};

export function InterviewWorkspace() {
  const [topic, setTopic] = useState("Java");
  const [role, setRole] = useState("");
  const [language, setLanguage] = useState("English");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [feedbackScores, setFeedbackScores] = useState<FeedbackScores | null>(null);
  const [feedbackSections, setFeedbackSections] = useState<FeedbackSections | null>(null);
  const [loadingAction, setLoadingAction] = useState<InterviewAction | null>(null);
  const [error, setError] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [credits, setCredits] = useState<DailyCredits | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const spokenAudioRef = useRef<HTMLAudioElement | null>(null);
  const spokenUrlRef = useRef("");
  const evaluationSubmissionRef = useRef("");
  const questionGenerationRef = useRef(false);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("interview-saathi-theme");
    const timer = window.setTimeout(() => {
      if (savedTheme === "light" || savedTheme === "dark") {
        setTheme(savedTheme);
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      mediaRecorderRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      spokenAudioRef.current?.pause();
      if (spokenUrlRef.current) {
        URL.revokeObjectURL(spokenUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    window.localStorage.setItem("interview-saathi-theme", theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    void fetch("/api/interview")
      .then((response) => response.json())
      .then((data: { credits?: DailyCredits }) => {
        if (data.credits) setCredits(data.credits);
      })
      .catch(() => {
        setError("Could not load your daily practice credits.");
      });
  }, []);

  async function callInterviewAPI(
    action: InterviewAction,
    selectedTopic = topic,
    selectedLanguage = language,
  ) {
    if (action === "question") {
      if (questionGenerationRef.current) return;
      questionGenerationRef.current = true;
    }
    if (action === "feedback") {
      if (evaluationSubmissionRef.current) return;
      evaluationSubmissionRef.current =
        `${selectedTopic}:${selectedLanguage}:${question}:${answer}`.slice(0, 240);
    }
    setLoadingAction(action);
    setError("");
    if (action === "feedback") {
      setFeedback("");
      setFeedbackScores(null);
      setFeedbackSections(null);
      window.speechSynthesis?.cancel();
      setIsSpeaking(false);
    }

    try {
      const response = await fetch("/api/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          topic: selectedTopic,
          language: selectedLanguage,
          role: role || undefined,
          question,
          answer,
          text: feedback,
          submissionId:
            action === "feedback"
              ? evaluationSubmissionRef.current
              : undefined,
        }),
      });
      const data = (await response.json()) as {
        result?: string;
        audio?: string;
        error?: string;
        technicalAccuracy?: number;
        communication?: number;
        missingConcepts?: number;
        credits?: DailyCredits;
        whatYouDidWell?: string;
        whatIsMissingOrIncorrect?: string;
        howToImprove?: string;
        betterSampleAnswer?: string;
        practicalExamples?: string;
      };

      if (data.credits) {
        setCredits(data.credits);
      }

      if (!response.ok) {
        throw new Error(data.error || "Something went wrong.");
      }

      if (action === "speak") {
        if (!data.audio) {
          throw new Error("No spoken audio received from Sarvam AI.");
        }
        const binary = atob(data.audio);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }
        if (spokenUrlRef.current) {
          URL.revokeObjectURL(spokenUrlRef.current);
        }
        const url = URL.createObjectURL(
          new Blob([bytes], { type: "audio/wav" }),
        );
        spokenUrlRef.current = url;
        const audio = new Audio(url);
        audio.preload = "auto";
        spokenAudioRef.current = audio;
        audio.onended = () => setIsSpeaking(false);
        audio.onerror = () => {
          setIsSpeaking(false);
          setError("The generated audio could not be played.");
        };
        setIsSpeaking(true);
        await audio.play();
      } else if (action === "question") {
        setQuestion(data.result || "");
        setAnswer("");
        setFeedback("");
        setFeedbackScores(null);
        setFeedbackSections(null);
      } else {
        setFeedback(data.result || "");
        setFeedbackScores({
          technicalAccuracy: data.technicalAccuracy ?? 7,
          communication: data.communication ?? 8,
          missingConcepts: data.missingConcepts ?? 2,
        });
        setFeedbackSections(
          data.whatYouDidWell ||
          data.whatIsMissingOrIncorrect ||
          data.howToImprove ||
          data.betterSampleAnswer ||
          data.practicalExamples
            ? {
                whatYouDidWell: data.whatYouDidWell || "",
                whatIsMissingOrIncorrect: data.whatIsMissingOrIncorrect || "",
                howToImprove: data.howToImprove || "",
                betterSampleAnswer: data.betterSampleAnswer || "",
                practicalExamples: data.practicalExamples || "",
              }
            : null,
        );
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Something went wrong.",
      );
    } finally {
      setLoadingAction(null);
      questionGenerationRef.current = false;
      evaluationSubmissionRef.current = "";
    }
  }

  function handleQuestionRequest(event: FormEvent) {
    event.preventDefault();
    void callInterviewAPI("question");
  }

  function skipQuestion() {
    setQuestion("");
    setAnswer("");
    setFeedback("");
    setFeedbackScores(null);
    setFeedbackSections(null);
  }

  function resetResetTime(resetAt: string) {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      day: "numeric",
      month: "short",
    }).format(new Date(resetAt));
  }

  async function transcribeRecording() {
    const blob = new Blob(audioChunksRef.current, {
      type: mediaRecorderRef.current?.mimeType || "audio/webm",
    });
    if (blob.size === 0) {
      setError("No audio was recorded. Please try again.");
      return;
    }

    setLoadingAction("feedback");
    setError("");
    try {
      const formData = new FormData();
      formData.append("action", "transcribe");
      formData.append("language", language);
      formData.append("audio", blob, "answer.webm");

      const response = await fetch("/api/interview", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        result?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Could not transcribe the recording.");
      }
      setAnswer((currentAnswer) =>
        currentAnswer.trim()
          ? `${currentAnswer.trim()} ${data.result || ""}`
          : data.result || "",
      );
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Could not transcribe the recording.",
      );
    } finally {
      setLoadingAction(null);
    }
  }

  async function toggleRecording() {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError(
        "Audio recording is not supported in this browser. Use Chrome or Edge.",
      );
      return;
    }

    try {
      setError("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg",
      ];
      const mimeType =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) ||
        "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        void transcribeRecording();
      };

      recorder.start();
      setIsRecording(true);
    } catch (caughtError) {
      setIsRecording(false);
      setError(
        caughtError instanceof DOMException &&
          caughtError.name === "NotAllowedError"
          ? "Microphone permission was denied. Allow microphone access and try again."
          : "Could not start the microphone.",
      );
    }
  }

  function speakFeedback() {
    if (!feedback) {
      setError("Generate feedback before using spoken playback.");
      return;
    }

    if (isSpeaking) {
      spokenAudioRef.current?.pause();
      spokenAudioRef.current = null;
      setIsSpeaking(false);
      return;
    }

    void callInterviewAPI("speak");
  }

  return (
    <main className={`mx-auto min-h-screen w-full max-w-5xl px-4 py-6 transition-colors sm:px-6 sm:py-10 ${
      theme === "dark" ? "bg-[#15171b] text-slate-100" : "bg-[#fffaf5] text-slate-950"
    }`}>
      <section className={`rounded-[28px] border-2 px-5 py-6 shadow-[0_16px_50px_rgba(15,23,42,0.12)] sm:px-8 sm:py-8 ${
        theme === "dark"
          ? "border-slate-600 bg-[#202329]"
          : "border-slate-900 bg-white"
      }`}>
        <header className={`flex items-center justify-between border-b pb-5 ${
          theme === "dark" ? "border-slate-600" : "border-slate-300"
        }`}>
          <div className="flex items-center gap-3">
            <div className={`flex h-11 w-11 items-center justify-center rounded-2xl border-2 text-xl font-black ${
              theme === "dark"
                ? "border-orange-300 bg-orange-300 text-slate-950 shadow-[3px_3px_0_#64748b]"
                : "border-slate-900 bg-orange-100 text-slate-950 shadow-[3px_3px_0_#0f172a]"
            }`}>
              <span aria-hidden="true">AI</span>
            </div>
            <div>
              <p className={`text-[11px] font-bold uppercase tracking-[0.28em] ${
                theme === "dark" ? "text-orange-300" : "text-orange-600"
              }`}>
                Practice workspace
              </p>
              <h1 className={`mt-1 text-xl font-black tracking-[0.04em] sm:text-3xl ${
                theme === "dark" ? "text-slate-100" : "text-slate-950"
              }`}>
                INTERVIEW SAATHI <span className={theme === "dark" ? "text-orange-300" : "text-orange-600"}>AI</span>
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              className={`flex h-11 w-11 items-center justify-center rounded-full border-2 transition ${
                theme === "dark"
                  ? "border-amber-300 bg-amber-300 text-slate-950 shadow-[0_0_14px_rgba(252,211,77,0.35)]"
                  : "border-slate-900 bg-slate-950 text-white shadow-[3px_3px_0_#0f172a]"
              }`}
            >
              {theme === "dark" ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41" />
                </svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
                </svg>
              )}
            </button>
            <div
              aria-label="AI interview active"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 ${
                theme === "dark"
                  ? "border-emerald-300 bg-emerald-300 text-slate-950 shadow-[3px_3px_0_#64748b]"
                  : "border-slate-900 bg-emerald-100 text-slate-950 shadow-[3px_3px_0_#0f172a]"
              }`}
            >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-6 w-6 text-slate-900"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 9h8M8 13h5" />
              <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" />
            </svg>
            </div>
          </div>
        </header>

        {credits && (
          <div className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
            credits.remaining === 0
              ? theme === "dark"
                ? "border-orange-400 bg-orange-950/50 text-orange-100"
                : "border-orange-500 bg-orange-50 text-orange-800"
              : theme === "dark"
                ? "border-slate-500 bg-[#292d33] text-slate-200"
                : "border-slate-300 bg-slate-50 text-slate-700"
          }`}>
            <span>
              Daily Practice: {credits.used}/{credits.limit} used | {credits.remaining} remaining
            </span>
            {credits.remaining === 0 && (
              <span>Next reset: {resetResetTime(credits.resetAt)} IST</span>
            )}
          </div>
        )}

        {credits?.remaining === 0 && (
          <p
            role="status"
            className={`mt-3 rounded-2xl border-2 px-4 py-3 text-sm font-semibold ${
              theme === "dark"
                ? "border-emerald-400/70 bg-emerald-950/40 text-emerald-100"
                : "border-emerald-500 bg-emerald-50 text-slate-800"
            }`}
          >
            You&apos;ve completed your 10 practice answers for today! Great work.
            Come back tomorrow to continue improving your interview skills.
          </p>
        )}

        <form onSubmit={handleQuestionRequest}>
          <h2 className={`mt-6 text-2xl font-semibold ${theme === "dark" ? "text-slate-100" : "text-slate-950"}`}>
            1. Choose your interview
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4">
            {topics.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setTopic(item);
                  setQuestion("");
                  setAnswer("");
                  setFeedback("");
                  setFeedbackScores(null);
                  setFeedbackSections(null);
                  void callInterviewAPI("question", item, language);
                }}
                className={`flex min-h-20 items-center gap-3 rounded-2xl border-2 px-4 text-left text-lg font-semibold transition sm:px-6 sm:text-xl ${
                  topic === item
                    ? theme === "dark"
                      ? "border-orange-400 bg-[#3a352c] text-orange-100"
                      : `${topicStyles[item]} border-slate-900 text-slate-950`
                    : theme === "dark"
                      ? "border-slate-500 bg-[#292d33] text-slate-100"
                      : "border-slate-300 bg-slate-50 text-slate-950"
                }`}
              >
                <span aria-hidden="true">
                  {item === "Java"
                    ? "☕"
                    : item === "Python"
                      ? "</>"
                      : item === "JavaScript"
                        ? "JS"
                        : item === "React"
                          ? "◎"
                          : "♟"}
                </span>
                {item}
              </button>
            ))}
          </div>

          <h2 className={`mt-7 text-2xl font-semibold ${theme === "dark" ? "text-slate-100" : "text-slate-950"}`}>
            Role (optional)
          </h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setRole("")}
              className={`rounded-full border-2 px-5 py-2.5 text-center font-semibold transition ${
                role === ""
                  ? theme === "dark"
                    ? "border-orange-400 bg-orange-950/70 text-orange-100"
                    : "border-orange-500 bg-orange-100 text-slate-950"
                  : theme === "dark"
                    ? "border-slate-500 bg-[#292d33] text-slate-100"
                    : "border-slate-400 bg-white text-slate-950"
              }`}
            >
              Any Role
            </button>
            {roles.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRole(item)}
                className={`rounded-full border-2 px-5 py-2.5 text-center font-semibold transition ${
                  role === item
                    ? theme === "dark"
                      ? "border-orange-400 bg-orange-950/70 text-orange-100"
                      : "border-orange-500 bg-orange-100 text-slate-950"
                    : theme === "dark"
                      ? "border-slate-500 bg-[#292d33] text-slate-100"
                      : "border-slate-400 bg-white text-slate-950"
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <h2 className={`mt-7 text-2xl font-semibold ${theme === "dark" ? "text-slate-100" : "text-slate-950"}`}>
            2. Select your language
          </h2>
          <div className="mt-4 flex flex-wrap gap-3">
            {languages.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setLanguage(item);
                  setQuestion("");
                  setAnswer("");
                  setFeedback("");
                  setFeedbackScores(null);
                  setFeedbackSections(null);
                  void callInterviewAPI("question", topic, item);
                }}
                className={`min-w-32 rounded-full border-2 px-5 py-2.5 text-center font-semibold transition ${
                  language === item
                    ? theme === "dark"
                      ? "border-emerald-400 bg-emerald-950/70 text-emerald-100"
                      : "border-emerald-500 bg-emerald-100 text-slate-950"
                    : theme === "dark"
                      ? "border-slate-500 bg-[#292d33] text-slate-100"
                      : "border-slate-400 bg-white text-slate-950"
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="mt-6 border-t border-slate-300 pt-6">
            <button
              type="submit"
              disabled={loadingAction !== null}
              className="w-full rounded-2xl border-2 border-slate-900 bg-slate-950 px-5 py-3.5 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingAction === "question"
                ? "Generating question..."
                : "Generate interview question"}
            </button>
          </div>
        </form>

        {question && (
          <section className="mt-7 border-t border-slate-300 pt-6">
            <h2 className={`text-2xl font-semibold ${theme === "dark" ? "text-slate-100" : "text-slate-950"}`}>
              3. AI Interview Question
            </h2>
            <div className={`mt-4 rounded-2xl border-2 px-5 py-5 text-xl font-medium leading-8 ${
              theme === "dark"
                ? "border-slate-500 bg-sky-950/40 text-slate-100"
                : "border-slate-900 bg-sky-50"
            }`}>
              {question}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={skipQuestion}
                disabled={loadingAction !== null}
                className={`rounded-xl border-2 px-4 py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  theme === "dark"
                    ? "border-slate-500 bg-[#292d33] text-slate-100"
                    : "border-slate-900 bg-white text-slate-950"
                }`}
              >
                Skip Question
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnswer("");
                  setFeedback("");
                  setFeedbackScores(null);
                  setFeedbackSections(null);
                  void callInterviewAPI("question");
                }}
                disabled={loadingAction !== null}
                className="rounded-xl border-2 border-slate-900 bg-slate-950 px-4 py-3 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingAction === "question" ? "Generating..." : "Next Question"}
              </button>
            </div>

            <div className={`mt-4 rounded-2xl border-2 p-4 sm:p-5 ${
              theme === "dark"
                ? "border-slate-500 bg-[#292d33]"
                : "border-slate-900 bg-white"
            }`}>
              <label className="block text-sm font-semibold text-slate-700">
                Your answer
                <textarea
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  rows={4}
                  placeholder="Speak or type your answer..."
                  className={`mt-2 w-full resize-y rounded-xl border px-3 py-3 text-base outline-none placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 ${
                    theme === "dark"
                      ? "border-slate-500 bg-[#202329] text-slate-100"
                      : "border-slate-300 bg-white text-slate-950"
                  }`}
                />
              </label>

              <button
                type="button"
                onClick={toggleRecording}
                className={`mt-4 flex min-h-28 w-full flex-col items-center justify-center rounded-2xl border-2 px-4 text-center transition ${
                  isRecording
                    ? "border-red-500 bg-red-50"
                    : "border-slate-900 bg-slate-50 hover:bg-sky-50"
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className={`h-10 w-10 ${isRecording ? "text-red-600" : "text-slate-900"}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="9" y="2" width="6" height="12" rx="3" />
                  <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
                </svg>
                <span className="mt-1 text-xl font-bold">
                  {isRecording ? "Stop Recording" : "Start Recording"}
                </span>
                <span className="text-sm text-slate-600">
                  {isRecording ? "Listening..." : "Speak your answer"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void callInterviewAPI("feedback")}
                disabled={
                  loadingAction !== null ||
                  !answer.trim() ||
                  credits?.remaining === 0
                }
                className="mt-4 w-full rounded-2xl border-2 border-slate-900 bg-slate-950 px-5 py-3.5 font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingAction === "feedback"
                  ? "Evaluating answer..."
                  : "Review my answer"}
              </button>
            </div>
          </section>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {feedback && (
          <section className={`mt-7 border-t pt-6 ${
            theme === "dark" ? "border-slate-600" : "border-slate-300"
          }`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={`text-2xl font-semibold ${theme === "dark" ? "text-slate-100" : "text-slate-950"}`}>
                4. Your AI Feedback
              </h2>
              <button
                type="button"
                onClick={speakFeedback}
                className={`rounded-full border-2 px-4 py-2 text-sm font-semibold ${
                  theme === "dark"
                    ? "border-orange-300 bg-[#343840] text-orange-200"
                    : "border-slate-900 bg-white text-slate-950"
                }`}
              >
                {isSpeaking ? "Stop voice" : "Listen"}
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className={`rounded-2xl border-2 px-4 py-5 text-center ${
                theme === "dark"
                  ? "border-emerald-400/70 bg-emerald-950/70 text-emerald-100"
                  : "border-slate-900 bg-emerald-100 text-slate-950"
              }`}>
                <p className="text-sm font-semibold">Technical accuracy</p>
                <p className="mt-2 text-2xl font-bold">
                  {feedbackScores?.technicalAccuracy ?? 0}/10
                </p>
              </div>
              <div className={`rounded-2xl border-2 px-4 py-5 text-center ${
                theme === "dark"
                  ? "border-sky-400/70 bg-sky-950/70 text-sky-100"
                  : "border-slate-900 bg-sky-100 text-slate-950"
              }`}>
                <p className="text-sm font-semibold">Communication</p>
                <p className="mt-2 text-2xl font-bold">
                  {feedbackScores?.communication ?? 0}/10
                </p>
              </div>
              <div className={`rounded-2xl border-2 px-4 py-5 text-center ${
                theme === "dark"
                  ? "border-orange-400/70 bg-orange-950/70 text-orange-100"
                  : "border-slate-900 bg-orange-100 text-slate-950"
              }`}>
                <p className="text-sm font-semibold">Missing concepts</p>
                <p className="mt-2 text-2xl font-bold">
                  {feedbackScores?.missingConcepts ?? 0}
                </p>
              </div>
            </div>

            {feedbackSections ? (
              <div className="mt-4 grid gap-4">
                {[
                  ["What you did well", feedbackSections.whatYouDidWell, "emerald"],
                  ["What is missing or incorrect", feedbackSections.whatIsMissingOrIncorrect, "orange"],
                  ["How to improve", feedbackSections.howToImprove, "sky"],
                  ["Practical examples", feedbackSections.practicalExamples, "violet"],
                ].map(([title, content, accent]) => (
                  <div
                    key={title}
                    className={`rounded-2xl border-2 px-5 py-5 leading-7 ${
                      theme === "dark"
                        ? "border-slate-500 bg-[#292d33] text-slate-200"
                        : "border-slate-900 bg-slate-50 text-slate-700"
                    }`}
                  >
                    <h3 className={`mb-2 text-lg font-black ${
                      accent === "emerald"
                        ? "text-emerald-600"
                        : accent === "orange"
                          ? "text-orange-600"
                          : accent === "sky"
                            ? "text-sky-600"
                            : "text-violet-600"
                    }`}>
                      {title}
                    </h3>
                    <div className="whitespace-pre-wrap">{content}</div>
                  </div>
                ))}
                <div className={`rounded-2xl border-2 px-5 py-5 leading-7 ${
                  theme === "dark"
                    ? "border-amber-300 bg-amber-950/40 text-amber-100"
                    : "border-slate-900 bg-amber-50 text-slate-800"
                }`}>
                  <h3 className="mb-2 text-lg font-black text-amber-600">
                    A better sample answer
                  </h3>
                  <div className="whitespace-pre-wrap font-medium">
                    {feedbackSections.betterSampleAnswer}
                  </div>
                </div>
              </div>
            ) : (
              <div className={`mt-4 whitespace-pre-wrap rounded-2xl border-2 px-5 py-5 leading-7 ${
                theme === "dark"
                  ? "border-slate-500 bg-[#292d33] text-slate-200"
                  : "border-slate-900 bg-slate-50 text-slate-700"
              }`}>
                {feedback}
              </div>
            )}
          </section>
        )}

        <footer className={`mt-10 border-t pt-6 text-center ${
          theme === "dark" ? "border-slate-600" : "border-slate-200"
        }`}>
          <p className="text-lg font-semibold">Interview Saathi AI</p>
          <p className={`mt-2 text-sm ${theme === "dark" ? "text-slate-300" : "text-slate-600"}`}>
            Built with <span aria-label="love">❤️</span> by Payal Kumari
          </p>

          <div className="mt-4 flex justify-center gap-5">
            <a
              href="https://www.linkedin.com/in/payalkumari10/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Payal Kumari on LinkedIn"
              className="text-slate-500 transition hover:text-blue-500"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
                <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.61 0 4.28 2.38 4.28 5.48v6.26ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0Z" />
              </svg>
            </a>

            <a
              href="https://x.com/PayalKumar89652"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Payal Kumari on X"
              className="text-slate-500 transition hover:text-sky-400"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
                <path d="M18.9 2H22l-6.78 7.75L23.2 22h-6.25l-4.9-7.44L5.5 22H2.36l7.25-8.29L1.8 2h6.4l4.43 6.87L18.9 2Zm-1.1 18h1.73L7.27 3.9H5.4L17.8 20Z" />
              </svg>
            </a>

            <a
              href="mailto:kumaripayal7488@gmail.com"
              aria-label="Email Payal Kumari"
              className="text-slate-500 transition hover:text-orange-500"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
              </svg>
            </a>
          </div>

          <p className={`mt-5 text-xs ${theme === "dark" ? "text-slate-400" : "text-slate-500"}`}>
            © 2026 Payal Kumari · Built for Sarvam Year-End Hackathon 2026
          </p>
        </footer>
      </section>
    </main>
  );
}
