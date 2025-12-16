
import React, { useState, useEffect } from 'react';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { generateQuestionsFromPDF } from '../services/geminiService';
import { createSession, updateSessionStatus, subscribeToSession } from '../services/quizService';
import { Question, QuizSession, QuizStatus, Participant } from '../types';
import { Upload, Play, Users, FileText, ChevronRight, ArrowLeft, Link as LinkIcon, AlertTriangle, Cloud, Trophy, StopCircle, AlertCircle, Database, ExternalLink, Share2, Edit2, Check, CheckSquare, Square, QrCode } from 'lucide-react';
import { getSupabase, initSupabase, tryAutoConnect } from '../lib/supabase';

interface HostDashboardProps {
  onJoinSession: (sessionId: string) => void;
}

interface LibraryItem {
  id: string;
  file: File;
  addedAt: number;
}

export const HostDashboard: React.FC<HostDashboardProps> = ({ onJoinSession }) => {
  const [step, setStep] = useState<'setup' | 'library' | 'generate' | 'review' | 'lobby'>('library');
  
  // Setup State
  const [sbUrl, setSbUrl] = useState('');
  const [sbKey, setSbKey] = useState('');

  // Library State
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [selectedItems, setSelectedItems] = useState<LibraryItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Generation State
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(10); // Default 10 minutes
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [session, setSession] = useState<QuizSession | null>(null);

  // Confirmation State
  const [showConfirmStart, setShowConfirmStart] = useState(false);

  // Live Timer State (for visual feedback only on Host side)
  const [liveTimer, setLiveTimer] = useState(0);

  // Generated Link State
  const [baseUrl, setBaseUrl] = useState('');
  const [isEditingLink, setIsEditingLink] = useState(false);

  // Initial check for Supabase & LocalStorage
  useEffect(() => {
    // 1. Try to get client if already init (e.g. via env vars)
    if (getSupabase()) {
      setStep('library');
      return;
    }

    // 2. Check LocalStorage
    if (tryAutoConnect()) {
        const u = localStorage.getItem('sb_url');
        const k = localStorage.getItem('sb_key');
        if(u) setSbUrl(u);
        if(k) setSbKey(k);
        setStep('library');
    } else {
        setStep('setup');
    }
  }, []);

  // Initialize Base URL safely
  useEffect(() => {
    const origin = window.location.origin;
    const path = window.location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '');
    setBaseUrl(`${origin}${path}`);
  }, []);

  // Poll for participant updates
  useEffect(() => {
    if (step === 'lobby' && session) {
      const unsubscribe = subscribeToSession(session.id, (updatedSession) => {
        setSession(updatedSession);
      });
      return () => { unsubscribe(); };
    }
  }, [step, session?.id]);

  // Handle local timer for host view
  useEffect(() => {
    if (session?.status === QuizStatus.ACTIVE) {
      setLiveTimer(session.durationSeconds);
      const interval = setInterval(() => {
        setLiveTimer(prev => prev > 0 ? prev - 1 : 0);
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [session?.status, session?.durationSeconds]);

  const handleConnectSupabase = () => {
    if (!sbUrl || !sbKey) {
      setError("Please provide both URL and Key.");
      return;
    }
    const success = initSupabase(sbUrl, sbKey);
    if (success) {
      localStorage.setItem('sb_url', sbUrl);
      localStorage.setItem('sb_key', sbKey);
      setStep('library');
      setError(null);
    } else {
      setError("Failed to initialize Supabase. Check format.");
    }
  };

  const convertFileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = error => reject(error);
    });
  };

  const processFiles = (files: File[]) => {
    const newItems: LibraryItem[] = [];
    files.forEach((file) => {
      if (file.type === "application/pdf") {
        newItems.push({
          id: Math.random().toString(36).substring(2, 11),
          file,
          addedAt: Date.now()
        });
      }
    });
    if (newItems.length > 0) {
      setLibrary(prev => [...newItems, ...prev]);
      // Auto-select the newly added items
      setSelectedItems(prev => [...prev, ...newItems]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const toggleSelection = (item: LibraryItem) => {
    setSelectedItems(prev => {
      const exists = prev.find(i => i.id === item.id);
      if (exists) {
        return prev.filter(i => i.id !== item.id);
      } else {
        return [...prev, item];
      }
    });
  };

  const handleConfigureExam = () => {
    if (selectedItems.length === 0) return;
    
    // Suggest a title based on selection
    if (selectedItems.length === 1) {
      setTitle(selectedItems[0].file.name.replace(/\.pdf$/i, ''));
    } else {
      setTitle(`${selectedItems[0].file.name.replace(/\.pdf$/i, '')} + ${selectedItems.length - 1} others`);
    }
    
    setStep('generate');
    setError(null);
  };

  const handleGenerate = async () => {
    if (selectedItems.length === 0 || !title.trim()) return;
    setLoading(true);
    setError(null);
    try {
      // Convert all selected files
      const base64List = await Promise.all(selectedItems.map(item => convertFileToBase64(item.file)));
      
      const aiQuestions = await generateQuestionsFromPDF(base64List);
      
      const formattedQuestions: Question[] = aiQuestions.map((q, i) => ({
        id: `q-${i}`,
        text: q.question,
        options: q.options,
        correctAnswerIndex: q.correct_answer_index,
        explanation: q.explanation
      }));
      setQuestions(formattedQuestions);
      setStep('review');
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to generate questions. Ensure API key is set correctly.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateLobby = async () => {
    if (!getSupabase()) {
      setError("Supabase client not initialized. Please reconnect.");
      setStep('setup');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const hostId = (typeof crypto !== 'undefined' && crypto.randomUUID) 
        ? crypto.randomUUID() 
        : `host-${Date.now()}-${Math.random().toString(36).substring(2)}`;
        
      const newSession = await createSession(hostId, title, questions, duration);
      setSession(newSession);
      setStep('lobby');
    } catch (e: any) {
      console.error(e);
      let msg = e.message;
      if (e.message?.includes('duration_seconds')) {
        msg += " (Hint: Your 'quizzes' table might be missing the 'duration_seconds' column. Run the SQL script.)";
      } else if (e.code === '42P01') { 
        msg += " (Hint: The table 'quizzes' does not exist in Supabase. Run the SQL script.)";
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleStartExam = async () => {
    if (session) {
      await updateSessionStatus(session.id, QuizStatus.ACTIVE);
    }
  };
  
  const handleEndExam = async () => {
    if (session) {
      await updateSessionStatus(session.id, QuizStatus.FINISHED);
    }
  };

  const onConfirmStart = async () => {
    setShowConfirmStart(false);
    await handleStartExam();
  };

  const getFullShareLink = () => {
    if (!session) return '';
    const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    let link = `${cleanBase}/#/quiz/${session.id}`;

    // IMPORTANT: If we are using manual credentials (not env vars), we MUST pass them 
    // to the participant so they can connect to the DB.
    // We base64 encode them to keep the URL clean.
    const isEnvSet = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!isEnvSet && sbUrl && sbKey) {
        const config = btoa(JSON.stringify({ u: sbUrl, k: sbKey }));
        link += `?cfg=${config}`;
    }
    return link;
  };

  const copyLink = () => {
    const link = getFullShareLink();
    if (link) {
      navigator.clipboard.writeText(link);
      alert("Link copied to clipboard!\n" + link);
    }
  };
  
  const copyCode = () => {
    if (session) {
      navigator.clipboard.writeText(session.id);
      alert("Code copied: " + session.id);
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // --- RENDER ---
  if (step === 'setup') {
    return (
      <div className="max-w-md mx-auto space-y-6 animate-fade-in mt-10">
        <div className="text-center space-y-2">
           <div className="w-16 h-16 bg-indigo-900/30 rounded-full flex items-center justify-center mx-auto border border-indigo-500/50 mb-4">
               <Database className="w-8 h-8 text-indigo-400" />
           </div>
           <h2 className="text-2xl font-bold text-white">Connect Database</h2>
           <p className="text-slate-400">Enter your Supabase credentials to host exams.</p>
        </div>

        <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 space-y-4">
           {error && (
            <div className="bg-red-900/20 border border-red-500/50 p-3 rounded text-red-300 text-sm flex gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
           )}
           <Input label="Supabase URL" value={sbUrl} onChange={e => setSbUrl(e.target.value)} placeholder="https://your-project.supabase.co" />
           <Input label="Supabase Anon Key" value={sbKey} onChange={e => setSbKey(e.target.value)} placeholder="eyJh..." />
           <Button onClick={handleConnectSupabase} className="w-full">Connect</Button>
           
           <div className="pt-4 border-t border-slate-700/50 flex flex-col items-center gap-2">
             <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="text-indigo-400 hover:text-indigo-300 text-sm flex items-center gap-1">
                <ExternalLink className="w-3 h-3" /> Get credentials from Supabase
             </a>
             <p className="text-xs text-slate-500 text-center">
               Don't forget to run the SQL script in your project's SQL Editor!
             </p>
           </div>
        </div>
      </div>
    );
  }

  if (step === 'library') {
    return (
      <div className="max-w-4xl mx-auto space-y-8 animate-fade-in">
         <div className="flex justify-end">
             <span className={`flex items-center gap-1 text-xs px-2 py-1 rounded border ${getSupabase() ? 'text-green-400 bg-green-900/20 border-green-800' : 'text-red-400 bg-red-900/20 border-red-800'}`}>
               <Cloud className="w-3 h-3" /> {getSupabase() ? 'Supabase Connected' : 'Disconnected'}
             </span>
        </div>
        <div className="text-center space-y-2 mb-8">
          <h2 className="text-3xl font-bold text-white">Chapter Library</h2>
          <p className="text-slate-400">Upload PDF chapters, select multiple, and generate your exam.</p>
        </div>

        {/* Upload Area */}
        <div 
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`bg-slate-800/50 p-6 rounded-xl border border-slate-700 transition-all ${isDragging ? 'ring-2 ring-indigo-500 bg-slate-800' : ''}`}
        >
           <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-600 border-dashed rounded-lg cursor-pointer hover:bg-slate-700/50 transition-all mb-8 relative overflow-hidden">
              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                <Upload className={`w-8 h-8 mb-3 transition-colors ${isDragging ? 'text-indigo-400' : 'text-slate-400'}`} />
                <p className="text-sm text-slate-400">
                  {isDragging ? <span className="text-indigo-400 font-bold">Drop files now</span> : "Click to upload or Drag & Drop multiple PDFs"}
                </p>
              </div>
              <input type="file" className="hidden" accept="application/pdf" multiple onChange={handleFileChange} />
            </label>

            <div className="flex justify-between items-center mb-4">
               <span className="text-slate-400 text-sm">{selectedItems.length} selected</span>
               <Button onClick={handleConfigureExam} disabled={selectedItems.length === 0} size="sm">
                  Configure Exam <ChevronRight className="w-4 h-4 ml-1"/>
               </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {library.length === 0 && (
                  <div className="col-span-2 text-center py-10 text-slate-500 border border-slate-700/50 rounded-lg border-dashed">
                    No files uploaded yet.
                  </div>
                )}
                {library.map((item) => {
                  const isSelected = !!selectedItems.find(i => i.id === item.id);
                  return (
                    <div 
                      key={item.id} 
                      onClick={() => toggleSelection(item)} 
                      className={`flex items-center gap-4 p-4 border rounded-xl cursor-pointer transition-all select-none
                        ${isSelected ? 'bg-indigo-900/20 border-indigo-500 shadow-sm shadow-indigo-500/10' : 'bg-slate-800 border-slate-700 hover:border-slate-500'}`}
                    >
                      <div className={isSelected ? 'text-indigo-400' : 'text-slate-600'}>
                         {isSelected ? <CheckSquare className="w-6 h-6" /> : <Square className="w-6 h-6" />}
                      </div>
                      
                      <FileText className={`w-6 h-6 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
                      
                      <div className="flex-1 min-w-0">
                        <h3 className={`font-medium truncate ${isSelected ? 'text-white' : 'text-slate-300'}`}>{item.file.name}</h3>
                        <p className="text-xs text-slate-500">{new Date(item.addedAt).toLocaleTimeString()}</p>
                      </div>
                    </div>
                  );
                })}
            </div>
        </div>
      </div>
    );
  }

  if (step === 'generate') {
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <Button variant="ghost" onClick={() => setStep('library')}><ArrowLeft className="w-4 h-4 mr-2" /> Back to Library</Button>
        <div className="bg-slate-800/50 p-6 rounded-xl border border-slate-700 space-y-6">
          <h2 className="text-2xl font-bold">Configure Exam</h2>
          
          <div className="bg-slate-900/50 p-4 rounded-lg border border-slate-700 text-sm">
             <h3 className="text-slate-400 mb-2">Selected Materials ({selectedItems.length}):</h3>
             <ul className="list-disc list-inside space-y-1 text-slate-300 max-h-32 overflow-y-auto">
               {selectedItems.map(item => (
                 <li key={item.id} className="truncate">{item.file.name}</li>
               ))}
             </ul>
          </div>
          
          {error && (
            <div className="bg-red-900/20 border border-red-500/50 p-4 rounded text-red-300 text-sm flex gap-2 items-start">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <div>{error}</div>
            </div>
          )}

          <Input label="Exam Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input 
            label="Duration (Minutes)" 
            type="number" 
            min="1" 
            max="180"
            value={duration} 
            onChange={(e) => setDuration(parseInt(e.target.value) || 10)} 
          />
          <Button onClick={handleGenerate} isLoading={loading} className="w-full" disabled={!title}>
            Generate Questions from {selectedItems.length} File{selectedItems.length !== 1 ? 's' : ''}
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'review') {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
         <div className="flex justify-between items-center">
            <h2 className="text-2xl font-bold">Review ({questions.length} Questions)</h2>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setStep('generate')}>Back</Button>
              <Button onClick={handleCreateLobby} isLoading={loading}>Create Lobby</Button>
            </div>
         </div>
         
         {error && (
            <div className="bg-red-900/20 border border-red-500/50 p-4 rounded text-red-300 text-sm flex gap-2 items-start">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <div>
                <strong>Error Creating Lobby:</strong> {error}
              </div>
            </div>
          )}

         <div className="space-y-4">
            {questions.map((q, idx) => (
              <div key={q.id} className="bg-slate-800 p-6 rounded-lg border border-slate-700 shadow-sm">
                <p className="mb-4 font-medium text-lg text-white">
                  <span className="text-slate-400 mr-2">{idx+1}.</span>{q.text}
                </p>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                  {q.options.map((opt, optIdx) => (
                     <div key={optIdx} className={`px-4 py-3 rounded-lg border text-sm flex items-center gap-3 transition-colors ${optIdx === q.correctAnswerIndex ? 'bg-emerald-900/20 border-emerald-500/50 text-emerald-300' : 'bg-slate-700/30 border-slate-600 text-slate-400'}`}>
                        <span className={`w-6 h-6 flex shrink-0 items-center justify-center rounded-full text-xs font-bold ${optIdx === q.correctAnswerIndex ? 'bg-emerald-500 text-slate-900' : 'bg-slate-600 text-slate-300'}`}>
                           {String.fromCharCode(65 + optIdx)}
                        </span>
                        <span>{opt}</span>
                     </div>
                  ))}
                </div>

                <div className="mt-3 text-xs text-slate-400 bg-slate-900/50 p-3 rounded border border-slate-700/50">
                   <span className="font-bold text-indigo-400 uppercase tracking-wider mr-2">Explanation:</span> 
                   {q.explanation}
                </div>
              </div>
            ))}
         </div>
      </div>
    );
  }

  if (step === 'lobby') {
    const isWaiting = session?.status === QuizStatus.WAITING;
    const isActive = session?.status === QuizStatus.ACTIVE;
    const isFinished = session?.status === QuizStatus.FINISHED;

    // Leaderboard Sort
    const participants = session?.participants || [];
    const sortedParticipants = [...participants].sort((a, b) => {
       if (b.score !== a.score) return b.score - a.score; // Higher score first
       return a.timeTaken - b.timeTaken; // Lower time first
    });

    return (
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Header Section */}
        <div className="bg-gradient-to-r from-indigo-900 to-slate-900 p-8 rounded-2xl border border-indigo-500/30 text-center relative shadow-lg">
          <h1 className="text-4xl font-bold text-white mb-2">{title}</h1>
          
          {isWaiting && (
            <div className="mt-6 space-y-8">
                
                 {/* 3-Column Grid for Join Options */}
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
                     
                     {/* 1. Code */}
                     <div className="flex flex-col items-center gap-2">
                        <p className="text-sm text-indigo-300 uppercase tracking-wide font-bold">Method 1: Code</p>
                        <div className="bg-black/40 px-6 py-4 rounded-xl font-mono text-2xl border border-white/10 select-all cursor-pointer hover:bg-black/50 transition-colors shadow-inner w-full break-all" onClick={copyCode}>
                            {session?.id}
                        </div>
                        <p className="text-[10px] text-slate-500">Requires manual DB connection</p>
                     </div>

                     {/* 2. QR Code (Center Stage) */}
                     <div className="flex flex-col items-center gap-2 order-first md:order-none">
                        <p className="text-sm text-white uppercase tracking-wide font-bold flex items-center gap-2">
                            <QrCode className="w-4 h-4" /> Scan to Join
                        </p>
                        <div className="p-2 bg-white rounded-xl shadow-xl shadow-black/50">
                            {/* Using a reliable public API for QR generation to avoid heavy dependencies */}
                            <img 
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(getFullShareLink())}&bgcolor=ffffff&color=000000&margin=2`}
                                alt="Scan to Join"
                                className="w-[160px] h-[160px] object-contain"
                            />
                        </div>
                        <p className="text-[10px] text-emerald-400 font-medium">Auto-connects to DB</p>
                     </div>

                     {/* 3. Link */}
                     <div className="flex flex-col items-center gap-2">
                         <p className="text-sm text-indigo-300 uppercase tracking-wide font-bold">Method 2: Link</p>
                         <div className="w-full space-y-2">
                            <div className="flex gap-2 w-full">
                                {isEditingLink ? (
                                <div className="flex-1 flex gap-2">
                                    <Input 
                                    value={baseUrl} 
                                    onChange={(e) => setBaseUrl(e.target.value)}
                                    placeholder="https://..."
                                    className="font-mono text-xs"
                                    autoFocus
                                    />
                                    <Button size="sm" onClick={() => setIsEditingLink(false)}><Check className="w-3 h-3" /></Button>
                                </div>
                                ) : (
                                <div className="flex-1 bg-slate-950/50 border border-slate-700/50 rounded-lg px-3 py-2 flex items-center justify-between gap-2 overflow-hidden cursor-pointer" onClick={() => setIsEditingLink(true)}>
                                    <span className="font-mono text-[10px] text-slate-300 truncate max-w-[120px] opacity-70">
                                        {getFullShareLink()}
                                    </span>
                                    <Edit2 className="w-3 h-3 text-slate-500" />
                                </div>
                                )}
                                <Button size="sm" variant="secondary" onClick={copyLink}>
                                    <Share2 className="w-3 h-3" />
                                </Button>
                            </div>
                            <p className="text-[10px] text-slate-500">Click link text to edit base URL</p>
                         </div>
                     </div>
                 </div>
            </div>
          )}

          {isActive && (
            <div className="mt-4 flex flex-col items-center">
               <div className="text-6xl font-mono font-bold text-white tracking-widest">{formatTime(liveTimer)}</div>
               <span className="text-indigo-400 text-sm uppercase tracking-wider mt-1 animate-pulse">Exam in Progress</span>
            </div>
          )}

          {isFinished && (
             <div className="mt-4">
                <div className="inline-flex items-center gap-2 px-4 py-2 bg-yellow-500/20 text-yellow-300 rounded-full border border-yellow-500/50">
                   <Trophy className="w-5 h-5" /> Exam Finished
                </div>
             </div>
          )}
        </div>

        {/* Status & Participants Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 bg-slate-800 rounded-xl border border-slate-700 p-4 min-h-[300px]">
             <h3 className="font-semibold mb-4 flex items-center gap-2">
               <Users className="w-4 h-4"/> 
               {isFinished ? 'Leaderboard' : `Participants (${participants.length})`}
             </h3>
             
             {isFinished ? (
                // LEADERBOARD VIEW
                <div className="space-y-2">
                   {sortedParticipants.map((p, idx) => (
                     <div key={p.id} className="p-4 bg-slate-700/50 rounded-lg flex items-center justify-between border border-slate-700 hover:border-slate-600 transition-colors">
                        <div className="flex items-center gap-4">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${idx === 0 ? 'bg-yellow-500 text-black' : idx === 1 ? 'bg-slate-300 text-black' : idx === 2 ? 'bg-amber-700 text-white' : 'bg-slate-600 text-slate-300'}`}>
                              {idx + 1}
                            </div>
                            <div>
                               <div className="font-medium text-white">{p.name}</div>
                               <div className="text-xs text-slate-400">#{p.rollNumber}</div>
                            </div>
                        </div>
                        <div className="text-right">
                           <div className="text-lg font-bold text-emerald-400">{p.score} pts</div>
                           <div className="text-xs text-slate-500">{formatTime(p.timeTaken)} taken</div>
                        </div>
                     </div>
                   ))}
                </div>
             ) : (
                // WAITING/ACTIVE VIEW
                <div className="grid grid-cols-2 gap-3">
                  {participants.map(p => (
                    <div key={p.id} className="p-3 bg-slate-700/50 rounded flex justify-between items-center border border-transparent">
                      <div className="flex flex-col">
                        <span className="font-medium">{p.name}</span>
                        <span className="text-xs text-slate-400">#{p.rollNumber}</span>
                      </div>
                      {isActive && (
                        <span className={`text-xs px-2 py-1 rounded-full ${p.score > 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-indigo-500/20 text-indigo-400'}`}>
                          {p.score > 0 ? 'Submitted' : 'Solving'}
                        </span>
                      )}
                    </div>
                  ))}
                  {participants.length === 0 && (
                      <div className="col-span-2 flex flex-col items-center justify-center h-40 text-slate-500">
                          <Users className="w-8 h-8 mb-2 opacity-50" />
                          <p>Waiting for students to join...</p>
                      </div>
                  )}
                </div>
             )}
          </div>

          {/* Controls Section */}
          <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 h-fit">
             <h3 className="font-semibold mb-4">Controls</h3>
             {isWaiting && (
                <Button className="w-full bg-green-600 hover:bg-green-700" onClick={() => setShowConfirmStart(true)} disabled={participants.length === 0}>
                   <Play className="w-4 h-4" /> Start Exam
                </Button>
             )}
             {isActive && (
                <Button className="w-full" variant="danger" onClick={handleEndExam}>
                   <StopCircle className="w-4 h-4" /> End Exam
                </Button>
             )}
             {isFinished && (
                <div className="text-center text-slate-400 text-sm p-2">
                   Exam has ended. Results are final.
                </div>
             )}
          </div>
        </div>

        {/* Confirmation Modal */}
        {showConfirmStart && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-md w-full shadow-2xl relative animate-in fade-in zoom-in duration-200">
               <div className="flex flex-col items-center text-center space-y-4">
                   <div className="w-16 h-16 bg-amber-500/10 rounded-full flex items-center justify-center mb-2">
                       <AlertTriangle className="w-8 h-8 text-amber-500" />
                   </div>
                   <h3 className="text-xl font-bold text-white">Start the Exam?</h3>
                   <p className="text-slate-400">
                       You are about to start the exam for <strong className="text-white">{participants.length}</strong> waiting participants.
                       <br/>
                       Duration: <span className="text-white">{duration} minutes</span>
                       <br/>
                       <span className="text-xs text-slate-500 mt-2 block">This action syncs all devices immediately.</span>
                   </p>
                   
                   <div className="grid grid-cols-2 gap-3 w-full mt-4">
                       <Button variant="secondary" onClick={() => setShowConfirmStart(false)}>
                           Cancel
                       </Button>
                       <Button 
                           className="bg-amber-600 hover:bg-amber-700 text-white border-none" 
                           onClick={onConfirmStart}
                       >
                           Confirm Start
                       </Button>
                   </div>
               </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
};
