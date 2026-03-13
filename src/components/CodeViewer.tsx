import React from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

interface CodeViewerProps {
  code: string;
  language: string;
  filename: string;
  isLoading?: boolean;
}

export const CodeViewer: React.FC<CodeViewerProps> = ({ code, language, filename, isLoading }) => {
  return (
    <div className="flex flex-col h-full bg-[#1e1e1e] rounded-xl overflow-hidden border border-zinc-800 shadow-2xl">
      {/* Mac-like Window Header */}
      <div className="flex items-center px-4 py-3 bg-[#252526] border-b border-zinc-800 shrink-0">
        <div className="flex space-x-2 mr-4">
          <div className="w-3 h-3 rounded-full bg-red-500 border border-red-600"></div>
          <div className="w-3 h-3 rounded-full bg-yellow-500 border border-yellow-600"></div>
          <div className="w-3 h-3 rounded-full bg-green-500 border border-green-600"></div>
        </div>
        <div className="flex-1 text-center text-xs font-medium text-zinc-400 font-mono truncate px-4">
          {filename || 'No file selected'}
        </div>
        <div className="w-12"></div> {/* Spacer for balance */}
      </div>

      {/* Code Area */}
      <div className="flex-1 overflow-auto relative">
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1e1e1e]/80 backdrop-blur-sm z-10">
            <div className="flex flex-col items-center">
              <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              <span className="mt-4 text-sm text-zinc-400">Loading file content...</span>
            </div>
          </div>
        ) : null}
        
        {code ? (
          <SyntaxHighlighter
            language={language}
            style={vscDarkPlus}
            customStyle={{
              margin: 0,
              padding: '1.5rem',
              background: 'transparent',
              fontSize: '14px',
              lineHeight: '1.5',
            }}
            showLineNumbers={true}
            lineNumberStyle={{ minWidth: '3em', paddingRight: '1em', color: '#6e7681', textAlign: 'right' }}
          >
            {code}
          </SyntaxHighlighter>
        ) : (
          <div className="flex items-center justify-center h-full text-zinc-500 text-sm">
            {!isLoading && 'Select a file from the sidebar to view its content'}
          </div>
        )}
      </div>
    </div>
  );
};
