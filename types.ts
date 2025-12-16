export enum QuizStatus {
  WAITING = 'waiting',
  ACTIVE = 'active',
  FINISHED = 'finished',
}

export interface Option {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  text: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
}

export interface Participant {
  id: string;
  name: string;
  rollNumber: string;
  score: number;
  timeTaken: number; // in seconds
  joinedAt: number;
}

export interface QuizSession {
  id: string;
  hostId: string;
  title: string;
  status: QuizStatus;
  questions: Question[];
  participants: Participant[];
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  durationSeconds: number;
}

// For the AI Response parsing
export interface AIQuestionResponse {
  question: string;
  options: string[];
  correct_answer_index: number;
  explanation: string;
}
