import { NextRequest, NextResponse } from "next/server";

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";
const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
const MODEL = "sarvam-105b";

type InterviewAction = "question" | "feedback" | "speak";

type InterviewRequest = {
  action?: InterviewAction;
  topic?: string;
  language?: string;
  question?: string;
  answer?: string;
  text?: string;
};

function createPrompt(body: InterviewRequest): string | null {
  if (body.action === "question") {
    return [
      "You are an experienced technical interviewer.",
      `Generate one interview question about ${body.topic}.`,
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
      `Language: ${body.language}`,
      `Question: ${body.question}`,
      `Candidate's answer: ${body.answer}`,
      "",
      "Use these sections:",
      "1. What you did well",
      "2. What is missing or incorrect",
      "3. How to improve",
      "4. A better sample answer",
      "",
      "Keep the feedback clear and suitable for a fresher.",
      "Return the result as valid JSON with exactly these keys:",
      '{"technicalAccuracy":number,"communication":number,"missingConcepts":number,"feedback":string}',
      "Use 0-10 for both scores and a count from 0 upward for missingConcepts.",
    ].join("\n");
  }

  return null;
}

export async function POST(request: NextRequest) {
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
    if (!body.topic?.trim() || !body.language?.trim()) {
      return NextResponse.json(
        { error: "Topic and language are required." },
        { status: 400 },
      );
    }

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
      return NextResponse.json(
        { error: "Sarvam could not process your request.", details: data.error },
        { status: response.status },
      );
    }

    const result = data.choices?.[0]?.message?.content?.trim();
    if (!result) {
      return NextResponse.json(
        { error: "No response received from Sarvam AI." },
        { status: 502 },
      );
    }

    if (body.action === "feedback") {
      const jsonMatch = result.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]) as {
            technicalAccuracy?: number;
            communication?: number;
            missingConcepts?: number;
            feedback?: string;
          };
          if (
            typeof parsed.technicalAccuracy === "number" &&
            typeof parsed.communication === "number" &&
            typeof parsed.missingConcepts === "number" &&
            typeof parsed.feedback === "string"
          ) {
            return NextResponse.json({
              result: parsed.feedback,
              technicalAccuracy: Math.max(0, Math.min(10, parsed.technicalAccuracy)),
              communication: Math.max(0, Math.min(10, parsed.communication)),
              missingConcepts: Math.max(0, parsed.missingConcepts),
            });
          }
        } catch {
          // Fall through to the plain-text response below.
        }
      }
    }

    return NextResponse.json({ result });
  } catch (error) {
    console.error("Interview API error:", error);
    return NextResponse.json(
      { error: "Something went wrong while processing your request." },
      { status: 500 },
    );
  }
}
