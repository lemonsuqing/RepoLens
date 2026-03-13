import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Github, Search, AlertCircle } from 'lucide-react';
import { parseGithubUrl } from '../lib/github';

export const Home: React.FC = () => {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!url.trim()) {
      setError('Please enter a GitHub repository URL');
      return;
    }

    const repoInfo = parseGithubUrl(url);
    if (!repoInfo) {
      setError('Invalid GitHub URL. Please use format: https://github.com/owner/repo');
      return;
    }

    navigate(`/analyze?url=${encodeURIComponent(url)}`);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-xl w-full space-y-8 text-center">
        {/* Logo & Title */}
        <div className="flex flex-col items-center justify-center space-y-4">
          <div className="w-20 h-20 bg-zinc-900 rounded-2xl flex items-center justify-center border border-zinc-800 shadow-2xl">
            <Github size={40} className="text-zinc-100" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-white">
            RepoLens
          </h1>
          <p className="text-lg text-zinc-400 max-w-md mx-auto">
            Visualize and analyze GitHub repositories instantly. Paste a link to explore the codebase.
          </p>
        </div>

        {/* Input Form */}
        <form onSubmit={handleAnalyze} className="mt-10 relative">
          <div className="relative flex items-center">
            <div className="absolute left-4 text-zinc-500">
              <Search size={20} />
            </div>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/facebook/react"
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl py-4 pl-12 pr-32 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all shadow-lg"
            />
            <button
              type="submit"
              className="absolute right-2 top-2 bottom-2 bg-blue-600 hover:bg-blue-500 text-white px-6 rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-zinc-900"
            >
              Analyze
            </button>
          </div>
          
          {/* Error Message */}
          {error && (
            <div className="absolute -bottom-8 left-0 right-0 flex items-center justify-center text-red-400 text-sm mt-2">
              <AlertCircle size={14} className="mr-1.5" />
              {error}
            </div>
          )}
        </form>

        {/* Features Preview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-16 text-left">
          <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/50">
            <div className="w-10 h-10 bg-blue-500/10 text-blue-400 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
              </svg>
            </div>
            <h3 className="font-semibold text-zinc-200 mb-2">Tree Visualization</h3>
            <p className="text-sm text-zinc-500">Explore complex repository structures with an intuitive file tree.</p>
          </div>
          <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/50">
            <div className="w-10 h-10 bg-emerald-500/10 text-emerald-400 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
              </svg>
            </div>
            <h3 className="font-semibold text-zinc-200 mb-2">Syntax Highlighting</h3>
            <p className="text-sm text-zinc-500">Read code comfortably with beautiful, Mac-inspired syntax highlighting.</p>
          </div>
          <div className="bg-zinc-900/50 p-6 rounded-xl border border-zinc-800/50">
            <div className="w-10 h-10 bg-purple-500/10 text-purple-400 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h3 className="font-semibold text-zinc-200 mb-2">Instant Analysis</h3>
            <p className="text-sm text-zinc-500">No cloning required. View and analyze any public repository instantly.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
