
import React, { useState } from 'react';
import { HostDashboard } from './components/HostDashboard';
import { ParticipantView } from './components/ParticipantView';
import { HashRouter, Routes, Route, Link, useParams, useNavigate } from 'react-router-dom';
import { BrainCircuit, ArrowRight } from 'lucide-react';

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="min-h-screen flex flex-col bg-[#0f172a] text-slate-200">
      <nav className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-xl text-white hover:text-indigo-400 transition-colors">
            <BrainCircuit className="w-8 h-8 text-indigo-500" />
            <span>QuizMaster<span className="text-indigo-500">AI</span></span>
          </Link>
          <div className="flex items-center gap-4">
             <div className="text-xs text-indigo-400 border border-indigo-500/30 px-2 py-1 rounded bg-indigo-500/10">
               Gemini 2.5 Powered
             </div>
          </div>
        </div>
      </nav>
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-8">
        {children}
      </main>
      <footer className="border-t border-slate-800 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 text-center text-slate-500 text-sm">
          <p>© 2024 QuizMaster AI. Serverless P2P Edition.</p>
        </div>
      </footer>
    </div>
  );
};

const Landing: React.FC = () => {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-8 animate-fade-in-up">
      <div className="space-y-4 max-w-2xl">
        <h1 className="text-5xl md:text-6xl font-bold text-white tracking-tight">
          AI-Powered Exams <br/>
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-cyan-400">
            in Real-Time
          </span>
        </h1>
        <p className="text-lg text-slate-400 leading-relaxed">
          Upload any PDF. Our AI generates hard questions. <br/>Host live exams instantly via P2P (No login required).
        </p>
      </div>
      
      <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
        <Link to="/host" className="flex-1">
          <button className="w-full px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold shadow-lg shadow-indigo-500/25 transition-all transform hover:-translate-y-1">
            Host an Exam
          </button>
        </Link>
        <Link to="/join" className="flex-1">
          <button className="w-full px-8 py-4 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-xl font-semibold transition-all transform hover:-translate-y-1">
            Join as Student
          </button>
        </Link>
      </div>
    </div>
  );
};

const JoinRoute: React.FC = () => {
  const navigate = useNavigate();
  const [inputVal, setInputVal] = useState('');

  const handleJoin = () => {
    const raw = inputVal.trim();
    if (!raw) return;

    // 1. Try to extract UUID (e.g. if they pasted the full URL)
    const uuidMatch = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const quizId = uuidMatch ? uuidMatch[0] : raw;

    // 2. Try to extract Query Params (e.g. ?cfg=...)
    let search = '';
    try {
        if (raw.includes('?')) {
            // Create a dummy URL to parse parameters if raw is just a path or code
            const urlStr = raw.startsWith('http') ? raw : `http://dummy.com/${raw}`;
            const urlObj = new URL(urlStr);
            search = urlObj.search;
        }
    } catch(e) {
        // ignore parsing errors
    }

    // 3. Navigate
    navigate(`/quiz/${quizId}${search}`);
  };

  return (
    <div className="flex flex-col items-center justify-center h-[50vh] space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-white">Enter Quiz Code</h2>
        <p className="text-slate-400 text-sm mt-1">Or paste the full share link below</p>
      </div>
      
      <div className="relative w-full max-w-sm">
        <input 
            type="text" 
            placeholder="Paste Code or Link..." 
            className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 pr-12 text-white w-full focus:ring-2 focus:ring-indigo-500 outline-none shadow-lg"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
                if(e.key === 'Enter') handleJoin();
            }}
        />
        <button 
          onClick={handleJoin}
          className="absolute right-2 top-2 p-1.5 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-white transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

const QuizRoute: React.FC = () => {
  const { id } = useParams();

  if (!id) return <JoinRoute />;

  return <ParticipantView quizId={id} />;
};

const App: React.FC = () => {
  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/host" element={<HostDashboard onJoinSession={() => {}} />} />
          <Route path="/join" element={<JoinRoute />} />
          <Route path="/quiz/:id" element={<QuizRoute />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
};

export default App;
