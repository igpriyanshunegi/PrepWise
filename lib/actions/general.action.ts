"use server";

import { generateObject } from "ai";
import { google } from "@ai-sdk/google";
import { db } from "@/firebase/admin";
import { feedbackSchema } from "@/constants";

// ------------------ FEEDBACK ------------------ //
export async function createFeedback(params: CreateFeedbackParams) {
  const { interviewId, userId, transcript, feedbackId } = params;

  try {
    const formattedTranscript = transcript
      .map((s: { role: string; content: string }) => `- ${s.role}: ${s.content}\n`)
      .join("");

    const { object } = await generateObject({
      model: google("gemini-2.0-flash-001"),
      schema: feedbackSchema,
      prompt: `
        You are an AI interviewer analyzing a mock interview.
        Be detailed, objective, and critical in your analysis.

        Transcript:
        ${formattedTranscript}
      `,
    });

    const feedback = {
      interviewId,
      userId,
      totalScore: object.totalScore,
      categoryScores: object.categoryScores,
      strengths: object.strengths,
      areasForImprovement: object.areasForImprovement,
      finalAssessment: object.finalAssessment,
      createdAt: new Date().toISOString(),
    };

    const feedbackRef = feedbackId
      ? db.collection("feedback").doc(feedbackId)
      : db.collection("feedback").doc();

    await feedbackRef.set(feedback);

    return { success: true, feedbackId: feedbackRef.id };
  } catch (error) {
    console.error("Error saving feedback:", error);
    return { success: false };
  }
}

// ------------------ INTERVIEWS ------------------ //
export async function getInterviewById(id: string): Promise<Interview | null> {
  const snap = await db.collection("interviews").doc(id).get();
  return snap.exists ? (snap.data() as Interview) : null;
}

export async function getFeedbackByInterviewId(
  params: GetFeedbackByInterviewIdParams
): Promise<Feedback | null> {
  const { interviewId, userId } = params;
  const snap = await db
    .collection("feedback")
    .where("interviewId", "==", interviewId)
    .where("userId", "==", userId)
    .limit(1)
    .get();

  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, ...doc.data() } as Feedback;
}

export async function getLatestInterviews(
  params: GetLatestInterviewsParams
): Promise<Interview[] | null> {
  const { userId, limit = 20 } = params;

  try {
    const snap = await db
      .collection("interviews")
      .where("finalized", "==", true)
      .where("userId", "!=", userId) // 🚨 requires composite index
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();

    return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as Interview[];
  } catch (error: any) {
    if (error.code === 9) {
      console.error("⚠️ Missing Firestore index. Create it in the Firebase Console.");
    } else {
      console.error("Error fetching interviews:", error);
    }
    return null;
  }
}

export async function getInterviewsByUserId(
  userId: string
): Promise<Interview[] | null> {
  const snap = await db
    .collection("interviews")
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc") // ✅ Allowed (needs single-field index only)
    .get();

  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as Interview[];
}
