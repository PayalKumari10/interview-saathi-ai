import { NextRequest, NextResponse } from "next/server";
import {
  randomUUID,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import {
  getDailyCredits,
  hasDailySubmission,
  reserveDailyCredit,
  rollbackDailyCredit,
} from "@/lib/dailyCredits";

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";
const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
const MODEL = "sarvam-105b";

type InterviewAction = "question" | "feedback" | "speak";

type InterviewRequest = {
  action?: InterviewAction;
  topic?: string;
  language?: string;
  role?: string;
  question?: string;
  answer?: string;
  text?: string;
  submissionId?: string;
};

const pendingEvaluations = new Set<string>();
const creditCookieSecret =
  process.env.CREDIT_COOKIE_SECRET ||
  process.env.SARVAM_API_KEY ||
  `local-${randomUUID()}`;
const allowedTopics = new Set([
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
]);
const allowedLanguages = new Set(["English", "Hindi", "Hinglish"]);
const allowedRoles = new Set([
  "SDE",
  "Cloud Engineer",
  "DevOps Engineer",
  "Data Engineer",
  "AI Engineer",
]);

function getPracticeUser(request: NextRequest) {
  const cookieValue = request.cookies.get("interview-practice-id")?.value;
  if (cookieValue) {
    const separator = cookieValue.lastIndexOf(".");
    if (separator > 0) {
      const id = cookieValue.slice(0, separator);
      const signature = cookieValue.slice(separator + 1);
      const expected = createHmac("sha256", creditCookieSecret)
        .update(id)
        .digest("hex");
      const signatureBuffer = Buffer.from(signature, "hex");
      const expectedBuffer = Buffer.from(expected, "hex");
      if (
        signatureBuffer.length === expectedBuffer.length &&
        timingSafeEqual(signatureBuffer, expectedBuffer)
      ) {
        return id;
      }
    }
  }
  return randomUUID();
}

function setPracticeCookie(response: NextResponse, userId: string) {
  const signature = createHmac("sha256", creditCookieSecret)
    .update(userId)
    .digest("hex");
  response.cookies.set("interview-practice-id", `${userId}.${signature}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const userId = getPracticeUser(request);
  return setPracticeCookie(
    NextResponse.json({ credits: getDailyCredits(userId) }),
    userId,
  );
}

function createPrompt(body: InterviewRequest): string | null {
  if (body.action === "question") {
    return [
      "You are an experienced technical interviewer.",
      `Generate one interview question about ${body.topic}.`,
      body.role ? `Frame the question for an ${body.role} role.` : "Use the topic at a general fresher level.",
      "The question should be suitable for a student or fresher.",
      `Write it in ${body.language}.`,
      "Do not include the answer or hints.",
      "Return only the interview question.",
    ].join("\n");
  }

  if (body.action === "feedback") {
    if (!body.question?.trim() || !body.answer?.trim()) {
      return null;
    }

    return [
      "You are an experienced interview mentor.",
      "Evaluate the candidate's answer honestly and practically.",
      `Topic: ${body.topic}`,
      body.role ? `Role context: ${body.role}` : "Role context: general",
      `Language: ${body.language}`,
      `Question: ${body.question}`,
      `Candidate's answer: ${body.answer}`,
      "",
      "Use these sections:",
      "whatYouDidWell",
      "whatIsMissingOrIncorrect",
      "howToImprove",
      "betterSampleAnswer",
      "practicalExamples",
      "",
      "If the answer is irrelevant or incorrect, say so constructively and do not give misleadingly positive scores.",
      "Include practical code examples wherever code is relevant.",
      "Keep feedback clear and suitable for a fresher.",
      "Return the result as valid JSON with exactly these keys:",
      '{"technicalAccuracy":number,"communication":number,"missingConcepts":number,"whatYouDidWell":string,"whatIsMissingOrIncorrect":string,"howToImprove":string,"betterSampleAnswer":string,"practicalExamples":string}',
      "Use 0-10 for both scores and a count from 0 upward for missingConcepts.",
    ].join("\n");
  }

  return null;
}

export async function POST(request: NextRequest) {
  let pendingKeyForCatch: string | null = null;
  let practiceUserIdForCatch: string | null = null;
  let submissionIdForCatch: string | null = null;
  try {
    const apiKey = process.env.SARVAM_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Sarvam API key is missing. Add SARVAM_API_KEY to .env.local." },
        { status: 500 },
      );
    }

    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const formData = await request.formData();
      const action = formData.get("action");
      const language = String(formData.get("language") || "");
      const audio = formData.get("audio");

      if (action !== "transcribe" || !(audio instanceof Blob) || audio.size === 0) {
        return NextResponse.json(
          { error: "A recorded audio file is required." },
          { status: 400 },
        );
      }

      const normalizedAudio = new Blob([await audio.arrayBuffer()], {
        type: "audio/webm",
      });
      const upstreamForm = new FormData();
      upstreamForm.append("file", normalizedAudio, "answer.webm");
      upstreamForm.append("model", "saaras:v4");
      upstreamForm.append(
        "mode",
        language === "Hinglish" ? "codemix" : "transcribe",
      );

      const response = await fetch(SARVAM_STT_URL, {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: upstreamForm,
      });
      const data = (await response.json()) as {
        transcript?: string;
        error?: unknown;
      };

      if (!response.ok) {
        console.error("Sarvam transcription error:", data);
        return NextResponse.json(
          { error: "Sarvam could not transcribe the recording.", details: data.error },
          { status: response.status },
        );
      }

      if (!data.transcript?.trim()) {
        return NextResponse.json(
          { error: "No speech was detected in the recording." },
          { status: 422 },
        );
      }

      return NextResponse.json({ result: data.transcript.trim() });
    }

    const body = (await request.json()) as InterviewRequest;
    if (
      !body.topic?.trim() ||
      !allowedTopics.has(body.topic) ||
      !body.language?.trim() ||
      !allowedLanguages.has(body.language)
    ) {
      return NextResponse.json(
        { error: "Choose a valid topic and language." },
        { status: 400 },
      );
    }
    if (body.role && !allowedRoles.has(body.role)) {
      return NextResponse.json(
        { error: "Choose a valid role." },
        { status: 400 },
      );
    }
    if (!body.action || !["question", "feedback", "speak"].includes(body.action)) {
      return NextResponse.json(
        { error: "Choose a valid interview action." },
        { status: 400 },
      );
    }
    if (body.question && body.question.length > 3000) {
      return NextResponse.json(
        { error: "The interview question is too long." },
        { status: 400 },
      );
    }
    if (body.answer && body.answer.length > 20000) {
      return NextResponse.json(
        { error: "The answer is too long." },
        { status: 400 },
      );
    }

    let pendingKey: string | null = null;
    let practiceUserId: string | null = null;
    let reservedCredits: ReturnType<typeof reserveDailyCredit> | null = null;

    if (body.action === "speak") {
      if (!body.text?.trim()) {
        return NextResponse.json(
          { error: "Text is required for spoken feedback." },
          { status: 400 },
        );
      }

      const response = await fetch(SARVAM_TTS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model: "bulbul:v3",
          text: body.text.slice(0, 2500),
          language_code:
            body.language === "English" ? "en-IN" : "hi-IN",
          speaker: "shubh",
        }),
      });
      const data = (await response.json()) as {
        audios?: string[];
        error?: unknown;
      };

      if (!response.ok || !data.audios?.[0]) {
        console.error("Sarvam speech error:", data);
        return NextResponse.json(
          { error: "Sarvam could not generate spoken feedback.", details: data.error },
          { status: response.ok ? 502 : response.status },
        );
      }

      return NextResponse.json({ audio: data.audios[0], format: "wav" });
    }

    const prompt = createPrompt(body);
    if (!prompt) {
      if (body.action === "feedback") {
        return NextResponse.json(
          { error: "Question and answer are required." },
          { status: 400 },
        );
      }

      return NextResponse.json(
        { error: "Choose a valid interview action." },
        { status: 400 },
      );
    }

    if (body.action === "feedback") {
      practiceUserId = getPracticeUser(request);
      const submissionId =
        body.submissionId ||
        createHash("sha256")
          .update(`${body.question || ""}\n${body.answer || ""}`)
          .digest("hex");
      submissionIdForCatch = submissionId;
      if (hasDailySubmission(practiceUserId, submissionId)) {
        return setPracticeCookie(
          NextResponse.json(
            {
              error: "This answer has already been evaluated.",
              duplicate: true,
              credits: getDailyCredits(practiceUserId),
            },
            { status: 409 },
          ),
          practiceUserId,
        );
      }

      const credits = getDailyCredits(practiceUserId);
      if (credits.remaining <= 0) {
        return setPracticeCookie(
          NextResponse.json(
            {
              error: "Daily practice limit reached.",
              credits,
            },
            { status: 429 },
          ),
          practiceUserId,
        );
      }

      pendingKey = `${practiceUserId}:${submissionId}`;
      pendingKeyForCatch = pendingKey;
      practiceUserIdForCatch = practiceUserId;
      if (pendingEvaluations.has(pendingKey)) {
        return setPracticeCookie(
          NextResponse.json(
            { error: "This answer is already being evaluated.", duplicate: true },
            { status: 409 },
          ),
          practiceUserId,
        );
      }
      pendingEvaluations.add(pendingKey);
      body.submissionId = submissionId;
      reservedCredits = reserveDailyCredit(practiceUserId, submissionId);
      if (!reservedCredits.reserved) {
        pendingEvaluations.delete(pendingKey);
        return setPracticeCookie(
          NextResponse.json(
            reservedCredits.duplicate
              ? {
                  error: "This answer has already been evaluated.",
                  duplicate: true,
                  credits: reservedCredits,
                }
              : {
                  error: "Daily practice limit reached.",
                  credits: reservedCredits,
                },
            { status: reservedCredits.duplicate ? 409 : 429 },
          ),
          practiceUserId,
        );
      }
    }

    const response = await fetch(SARVAM_CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "user", content: prompt }],
        reasoning_effort: null,
        temperature: 0.6,
        max_tokens: 1000,
      }),
    });

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: unknown;
    };

    if (!response.ok) {
      console.error("Sarvam API error:", data);
      if (pendingKey) pendingEvaluations.delete(pendingKey);
      const failedCredits =
        practiceUserId && body.submissionId
          ? rollbackDailyCredit(practiceUserId, body.submissionId)
          : null;
      const errorResponse = NextResponse.json(
        {
          error: "Sarvam could not process your request.",
          details: data.error,
          ...(failedCredits ? { credits: failedCredits } : {}),
        },
        { status: response.status },
      );
      return practiceUserId
        ? setPracticeCookie(errorResponse, practiceUserId)
        : errorResponse;
    }

    const result = data.choices?.[0]?.message?.content?.trim();
    if (!result) {
      if (pendingKey) pendingEvaluations.delete(pendingKey);
      const failedCredits =
        practiceUserId && body.submissionId
          ? rollbackDailyCredit(practiceUserId, body.submissionId)
          : null;
      const errorResponse = NextResponse.json(
        {
          error: "No response received from Sarvam AI.",
          ...(failedCredits ? { credits: failedCredits } : {}),
        },
        { status: 502 },
      );
      return practiceUserId
        ? setPracticeCookie(errorResponse, practiceUserId)
        : errorResponse;
    }

    if (body.action === "feedback") {
      const credits = reservedCredits || getDailyCredits(practiceUserId || "");
      if (pendingKey) pendingEvaluations.delete(pendingKey);

      const jsonMatch = result.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]) as {
            technicalAccuracy?: number;
            communication?: number;
            missingConcepts?: number;
            whatYouDidWell?: string;
            whatIsMissingOrIncorrect?: string;
            howToImprove?: string;
            betterSampleAnswer?: string;
            practicalExamples?: string;
          };
          if (
            typeof parsed.technicalAccuracy === "number" &&
            typeof parsed.communication === "number" &&
            typeof parsed.missingConcepts === "number" &&
            typeof parsed.whatYouDidWell === "string" &&
            typeof parsed.whatIsMissingOrIncorrect === "string" &&
            typeof parsed.howToImprove === "string" &&
            typeof parsed.betterSampleAnswer === "string" &&
            typeof parsed.practicalExamples === "string"
          ) {
            const successResponse = NextResponse.json({
              result: [
                "What you did well",
                parsed.whatYouDidWell,
                "What is missing or incorrect",
                parsed.whatIsMissingOrIncorrect,
                "How to improve",
                parsed.howToImprove,
                "A better sample answer",
                parsed.betterSampleAnswer,
                "Practical examples",
                parsed.practicalExamples,
              ].join("\n\n"),
              technicalAccuracy: Math.max(0, Math.min(10, parsed.technicalAccuracy)),
              communication: Math.max(0, Math.min(10, parsed.communication)),
              missingConcepts: Math.max(0, parsed.missingConcepts),
              whatYouDidWell: parsed.whatYouDidWell,
              whatIsMissingOrIncorrect: parsed.whatIsMissingOrIncorrect,
              howToImprove: parsed.howToImprove,
              betterSampleAnswer: parsed.betterSampleAnswer,
              practicalExamples: parsed.practicalExamples,
              credits,
            });
            return practiceUserId
              ? setPracticeCookie(successResponse, practiceUserId)
              : successResponse;
          }
        } catch {
          // Fall through to the plain-text response below.
        }
      }
    }

    if (body.action === "feedback" && practiceUserId) {
      const credits = reservedCredits || getDailyCredits(practiceUserId);
      if (pendingKey) pendingEvaluations.delete(pendingKey);
      return setPracticeCookie(
        NextResponse.json({ result, credits }),
        practiceUserId,
      );
    }

    return NextResponse.json({ result });
  } catch (error) {
    console.error("Interview API error:", error);
    if (pendingKeyForCatch) pendingEvaluations.delete(pendingKeyForCatch);
    const failedCredits =
      practiceUserIdForCatch && submissionIdForCatch
        ? rollbackDailyCredit(practiceUserIdForCatch, submissionIdForCatch)
        : null;
    const errorResponse = NextResponse.json(
      {
        error: "Something went wrong while processing your request.",
        ...(failedCredits ? { credits: failedCredits } : {}),
      },
      { status: 500 },
    );
    return practiceUserIdForCatch
      ? setPracticeCookie(errorResponse, practiceUserIdForCatch)
      : errorResponse;
  }
}
