
import React, { useState, useEffect } from 'react';
import { Participant, QuizSession, QuizStatus } from '../types';
import { getSession, joinSession, submitScore, subscribeToSession } from '../services/quizService';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Clock, CheckCircle, AlertCircle, RefreshCw, WifiOff, Key } from 'lucide-react';
import { getSupabase, initSupabase, tryAutoConnect } from '../lib/supabase';
import { useSearchParams } from 'react-router-dom';

interface ParticipantViewProps {
  quizId: string;
}

export const ParticipantView: React.FC<ParticipantViewProps> = ({ quizId }) => {
  const [session, setSession] = useState<QuizSession | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({}); 
  const [view, setView] = useState<'join' | 'connecting' | 'waiting' | 'exam' | 'result' | 'error' | 'manual_config'>('join');
  const [errorMsg, setErrorMsg] = useState('');
  const [name, setName] = useState('');
  const [roll, setRoll] = useState('');
  const [timeLeft, setTimeLeft] = useState(0);

  // Manual Config State
  const [manualUrl, setManualUrl] = useState('');
  const [manualKey, setManualKey] = useState('');

  const [searchParams] = useSearchParams();

  // 1. Auto-configure on load
  useEffect(() => {
    // A. Check URL Config (cfg parameter)
    const cfg = searchParams.get('cfg');
    if (cfg && !getSupabase()) {
        try {
            const { u, k } = JSON.parse(atob(cfg));
            if (u && k) {
                const success = initSupabase(u, k);
                if (success) {
                    // Persist for refresh
                    localStorage.setItem('sb_url', u);
                    localStorage.setItem('sb_key', k);
                }
            }
        } catch(e) { console.error("Invalid config in URL"); }
    }

    // B. If still not connected, try localStorage
    if (!getSupabase()) {
        tryAutoConnect();
    }
  }, [searchParams]);

  // Real-time updates
  useEffect(() => {
    if ((view === 'waiting' || view === 'exam') && getSupabase()) {
        const unsubscribe = subscribeToSession(quizId, (updatedSession) => {
            setSession(updatedSession);
            
            if (updatedSession.status === QuizStatus.ACTIVE && view === 'waiting') {
                setView('exam');
                setTimeLeft(updatedSession.durationSeconds);
            }
            
            if (updatedSession.status === QuizStatus.FINISHED && view === 'exam') {
                handleSubmit();
            }
        });
        return () => { unsubscribe(); };
    }
  }, [quizId, view]);

  // Timer Logic
  useEffect(() => {
    if (view === 'exam' && timeLeft > 0) {
      const timer = setInterval(() => {
        setTimeLeft(prev => {
            if (prev <= 1) return 0;
            return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    } else if (view === 'exam' && timeLeft === 0) {
        handleSubmit();
    }
  }, [view, timeLeft]);

  const handleManualConnect = () => {
      if(initSupabase(manualUrl, manualKey)) {
          localStorage.setItem('sb_url', manualUrl);
          localStorage.setItem('sb_key', manualKey);
          setView('join');
          setErrorMsg('');
      } else {
          setErrorMsg('Invalid Credentials');
      }
  }

  const handleJoin = async () => {
    if (!name || !roll) return;

    // Last check for connection
    if (!getSupabase()) {
      if(!tryAutoConnect()) {
        setErrorMsg("Host Database not connected.");
        setView('error');
        return;
      }
    }

    setView('connecting');
    setErrorMsg('');
    try {
        const p = await joinSession(quizId, name, roll);
        if (p) {
          setParticipant(p);
          const initialSession = await getSession(quizId);
          if (initialSession) setSession(initialSession);
          setView('waiting');
        }
    } catch (e: any) {
        console.error(e);
        setErrorMsg(typeof e === 'string' ? e : "Connection failed.");
        setView('error');
    }
  };

  const handleAnswer = (optionIndex: number) => {
    if (!session) return;
    const qId = session.questions[currentQIndex].id;
    setAnswers(prev => ({ ...prev, [qId]: optionIndex }));
  };

  const calculateScore = () => {
    if (!session) return 0;
    let score = 0;
    session.questions.forEach(q => {
      if (answers[q.id] === q.correctAnswerIndex) {
        score += 10;
      }
    });
    return score;
  };

  const handleSubmit = async () => {
    if (!session || !participant || view === 'result') return;
    
    setView('result');
    const score = calculateScore();
    const timeTaken = session.durationSeconds - timeLeft;
    await submitScore(session.id, participant.id, score, timeTaken);
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // --- VIEWS ---

  if (view === 'join') {
    return (
      <div className="max-w-md mx-auto mt-10">
        <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-xl space-y-6">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-white mb-2">Join Quiz</h1>
            <p className="text-slate-400 text-sm mt-2">
              Enter your details to join the lobby.
            </p>
            <div className="mt-4 bg-slate-900/50 py-2 px-4 rounded border border-slate-700 inline-block">
               <span className="text-slate-500 text-xs uppercase tracking-wider block">Session Code</span>
               <span className="font-mono text-lg text-indigo-400 font-bold select-all">{quizId}</span>
            </div>
          </div>
          <div className="space-y-4">
            <Input label="Full Name" value={name} onChange={e => setName(e.target.value)} placeholder="John Doe" />
            <Input label="Roll Number" value={roll} onChange={e => setRoll(e.target.value)} placeholder="CS-2024-001" />
            <Button className="w-full" onClick={handleJoin} disabled={!name || !roll}>Join Lobby</Button>
          </div>
          
          {/* Status Indicator */}
          <div className="pt-4 border-t border-slate-700 text-center">
              {getSupabase() ? (
                  <span className="text-xs text-green-500 flex items-center justify-center gap-1"><CheckCircle className="w-3 h-3"/> Connected to Exam Server</span>
              ) : (
                  <div className="space-y-2">
                     <span className="text-xs text-amber-500 flex items-center justify-center gap-1"><AlertCircle className="w-3 h-3"/> No Connection to Host</span>
                     <button onClick={() => setView('manual_config')} className="text-xs text-indigo-400 underline hover:text-indigo-300">
                         Configure Manually
                     </button>
                  </div>
              )}
          </div>
        </div>
      </div>
    );
  }

  if (view === 'manual_config') {
      return (
        <div className="max-w-md mx-auto mt-10">
            <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-xl space-y-6">
                 <h2 className="text-xl font-bold flex items-center gap-2"><Key className="w-5 h-5"/> Manual Connection</h2>
                 <p className="text-sm text-slate-400">If you were not given a smart link, enter the host's credentials here.</p>
                 {errorMsg && <p className="text-red-400 text-sm">{errorMsg}</p>}
                 <Input label="Supabase URL" value={manualUrl} onChange={e => setManualUrl(e.target.value)} />
                 <Input label="Supabase Key" value={manualKey} onChange={e => setManualKey(e.target.value)} type="password" />
                 <div className="flex gap-2">
                     <Button variant="secondary" onClick={() => setView('join')} className="flex-1">Back</Button>
                     <Button onClick={handleManualConnect} className="flex-1">Connect</Button>
                 </div>
            </div>
        </div>
      );
  }

  if (view === 'connecting') {
    return (
        <div className="flex flex-col items-center justify-center mt-20 text-slate-400">
            <RefreshCw className="w-10 h-10 animate-spin mb-4 text-indigo-500" />
            <p>Connecting to Host...</p>
        </div>
    );
  }

  if (view === 'error') {
    return (
      <div className="max-w-md mx-auto mt-20 text-center space-y-6">
        <div className="w-20 h-20 bg-red-900/30 rounded-full flex items-center justify-center mx-auto border border-red-500/50">
          <WifiOff className="w-10 h-10 text-red-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-white">Connection Failed</h2>
          <p className="text-red-300 mt-2 px-6">{errorMsg}</p>
        </div>
        <div className="bg-slate-800 p-4 rounded text-sm text-slate-400">
          <p>Tip: The host must use the "Direct Link" to invite students if not using a central server.</p>
        </div>
        <div className="flex gap-2 justify-center">
            <Button onClick={() => setView('join')} variant="secondary">Back</Button>
            <Button onClick={() => setView('manual_config')}>Config</Button>
        </div>
      </div>
    );
  }

  if (view === 'waiting') {
    return (
      <div className="max-w-md mx-auto mt-20 text-center space-y-6 animate-pulse">
        <div className="w-20 h-20 bg-indigo-900/50 rounded-full flex items-center justify-center mx-auto border border-indigo-500">
          <Clock className="w-10 h-10 text-indigo-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-white">Waiting for Host...</h2>
          <p className="text-slate-400 mt-2">The exam will start automatically when the host begins.</p>
        </div>
        <div className="inline-block bg-slate-800 px-4 py-2 rounded-lg text-sm text-slate-300">
          Logged in as <span className="text-white font-medium">{name}</span>
        </div>
      </div>
    );
  }

  if (view === 'exam') {
    if (!session) return <div className="text-center mt-10">Syncing Exam Data...</div>;

    const question = session.questions[currentQIndex];
    const isLast = currentQIndex === session.questions.length - 1;

    return (
      <div className="max-w-3xl mx-auto pb-10">
        <div className="sticky top-4 z-10 bg-slate-900/90 backdrop-blur border border-slate-700 rounded-xl p-4 mb-6 flex justify-between items-center shadow-lg">
           <div className="flex items-center gap-2">
             <span className="text-slate-400 text-sm">Question</span>
             <span className="text-xl font-bold text-white">{currentQIndex + 1}<span className="text-slate-500 text-sm">/{session.questions.length}</span></span>
           </div>
           <div className={`flex items-center gap-2 font-mono text-xl font-bold ${timeLeft < 60 ? 'text-red-500' : 'text-indigo-400'}`}>
             <Clock className="w-5 h-5" />
             {formatTime(timeLeft)}
           </div>
        </div>

        <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-sm min-h-[400px]">
           <h2 className="text-xl font-medium leading-relaxed mb-8">{question.text}</h2>
           <div className="space-y-3">
             {question.options.map((opt, idx) => (
               <button
                 key={idx}
                 onClick={() => handleAnswer(idx)}
                 className={`w-full text-left p-4 rounded-xl border transition-all duration-200 flex items-center gap-3 group
                   ${answers[question.id] === idx 
                     ? 'bg-indigo-600 border-indigo-500 text-white shadow-md' 
                     : 'bg-slate-700/30 border-slate-700 hover:bg-slate-700 hover:border-slate-600 text-slate-200'}
                 `}
               >
                 <div className={`w-6 h-6 rounded-full border flex items-center justify-center text-xs
                   ${answers[question.id] === idx ? 'border-white bg-white/20' : 'border-slate-500 text-slate-500 group-hover:border-slate-400'}
                 `}>
                   {String.fromCharCode(65 + idx)}
                 </div>
                 {opt}
               </button>
             ))}
           </div>
        </div>

        <div className="mt-6 flex justify-between">
          <Button 
            variant="secondary" 
            disabled={currentQIndex === 0}
            onClick={() => setCurrentQIndex(prev => prev - 1)}
          >
            Previous
          </Button>
          {isLast ? (
            <Button onClick={handleSubmit} variant="primary" className="bg-green-600 hover:bg-green-700">Submit Exam</Button>
          ) : (
            <Button onClick={() => setCurrentQIndex(prev => prev + 1)}>Next Question</Button>
          )}
        </div>
      </div>
    );
  }

  if (view === 'result') {
    const score = calculateScore();
    const total = (session?.questions.length || 0) * 10;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

    return (
      <div className="max-w-md mx-auto mt-10 text-center space-y-8 animate-fade-in">
        <div className="bg-slate-800 p-8 rounded-3xl border border-slate-700 shadow-2xl">
           <div className="w-24 h-24 bg-gradient-to-tr from-green-400 to-emerald-600 rounded-full flex items-center justify-center mx-auto mb-6 shadow-lg shadow-green-500/20">
             <CheckCircle className="w-12 h-12 text-white" />
           </div>
           <h2 className="text-3xl font-bold text-white mb-2">Exam Submitted!</h2>
           <p className="text-slate-400 mb-8">You have successfully completed the exam.</p>
           
           <div className="grid grid-cols-2 gap-4 mb-8">
             <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700">
               <div className="text-slate-400 text-xs uppercase tracking-wider mb-1">Score</div>
               <div className="text-2xl font-bold text-white">{score}/{total}</div>
             </div>
             <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700">
               <div className="text-slate-400 text-xs uppercase tracking-wider mb-1">Accuracy</div>
               <div className="text-2xl font-bold text-emerald-400">{percentage}%</div>
             </div>
           </div>

           <div className="text-sm text-slate-500">
             Check the host screen for the leaderboard.
           </div>
        </div>
      </div>
    );
  }

  return null;
};
