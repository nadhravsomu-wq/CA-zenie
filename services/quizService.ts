
import { getSupabase } from "../lib/supabase";
import { QuizSession, Participant, QuizStatus, Question } from "../types";

// --- SUPABASE IMPLEMENTATION ---

// Create a new Quiz Session in the Database
export const createSession = async (hostId: string, title: string, questions: Question[], durationMinutes: number): Promise<QuizSession> => {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase client not initialized");

  const durationSeconds = durationMinutes * 60;

  const { data, error } = await supabase
    .from('quizzes')
    .insert({
      title,
      status: QuizStatus.WAITING,
      questions, // Supabase handles JSONB automatically
      host_id: hostId,
      duration_seconds: durationSeconds
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    hostId: data.host_id,
    title: data.title,
    status: data.status as QuizStatus,
    questions: data.questions,
    participants: [], // Participants will be fetched separately
    createdAt: new Date(data.created_at).getTime(),
    durationSeconds: data.duration_seconds
  };
};

// Join an existing session
export const joinSession = async (sessionId: string, name: string, rollNumber: string): Promise<Participant> => {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase client not initialized");

  // 1. Check if quiz exists
  const { data: quiz, error: quizError } = await supabase
    .from('quizzes')
    .select('id')
    .eq('id', sessionId)
    .single();

  if (quizError || !quiz) throw new Error("Quiz not found. Check the code.");

  // 2. Register participant
  const { data, error } = await supabase
    .from('participants')
    .insert({
      quiz_id: sessionId,
      name,
      roll_number: rollNumber,
      score: 0,
      time_taken: 0
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    name: data.name,
    rollNumber: data.roll_number,
    score: data.score,
    timeTaken: data.time_taken,
    joinedAt: new Date(data.joined_at).getTime()
  };
};

// Fetch Full Session Data (Quiz + Participants)
export const getSession = async (sessionId: string): Promise<QuizSession | null> => {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data: quiz, error } = await supabase
    .from('quizzes')
    .select('*')
    .eq('id', sessionId)
    .single();

  if (error || !quiz) return null;

  const { data: participants } = await supabase
    .from('participants')
    .select('*')
    .eq('quiz_id', sessionId);

  const mappedParticipants: Participant[] = (participants || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    rollNumber: p.roll_number,
    score: p.score,
    timeTaken: p.time_taken,
    joinedAt: new Date(p.joined_at).getTime()
  }));

  return {
    id: quiz.id,
    hostId: quiz.host_id,
    title: quiz.title,
    status: quiz.status as QuizStatus,
    questions: quiz.questions,
    participants: mappedParticipants,
    createdAt: new Date(quiz.created_at).getTime(),
    durationSeconds: quiz.duration_seconds
  };
};

// Update Status (Host Only)
export const updateSessionStatus = async (sessionId: string, status: QuizStatus) => {
  const supabase = getSupabase();
  if (!supabase) return;

  await supabase
    .from('quizzes')
    .update({ status })
    .eq('id', sessionId);
};

// Submit Score (Participant)
export const submitScore = async (sessionId: string, participantId: string, score: number, timeTaken: number) => {
  const supabase = getSupabase();
  if (!supabase) return;

  await supabase
    .from('participants')
    .update({ score, time_taken: timeTaken })
    .eq('id', participantId);
};

// Real-time Subscription
export const subscribeToSession = (sessionId: string, onUpdate: (session: QuizSession) => void) => {
  const supabase = getSupabase();
  if (!supabase) return () => {};

  // Initial fetch
  getSession(sessionId).then((s) => {
    if (s) onUpdate(s);
  });

  const channel = supabase.channel(`quiz:${sessionId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'quizzes', filter: `id=eq.${sessionId}` },
      async () => {
        // When quiz updates (e.g. status change), re-fetch full state
        const s = await getSession(sessionId);
        if (s) onUpdate(s);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'participants', filter: `quiz_id=eq.${sessionId}` },
      async () => {
        // When participants join/update, re-fetch full state
        const s = await getSession(sessionId);
        if (s) onUpdate(s);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};
