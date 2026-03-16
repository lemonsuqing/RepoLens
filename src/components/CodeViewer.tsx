import React, { useEffect, useRef, useState } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

interface CodeViewerProps {
  code: string;
  language: string;
  filename: string;
  isLoading?: boolean;
  highlightLine?: number;
}

export const CodeViewer: React.FC<CodeViewerProps> = ({ code, language, filename, isLoading, highlightLine }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [prevHighlightLine, setPrevHighlightLine] = useState<number | undefined>();

  // 滚动到高亮行
  useEffect(() => {
    if (highlightLine && highlightLine !== prevHighlightLine && containerRef.current) {
      // 等待渲染完成后滚动
      const timer = setTimeout(() => {
        const lineElement = containerRef.current?.querySelector(`[data-line-number="${highlightLine}"]`);
        if (lineElement) {
          lineElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          // 备用方案：使用行号计算位置
          const lineHeight = 21; // 14px font * 1.5 line-height
          const scrollTop = (highlightLine - 1) * lineHeight - containerRef.current!.clientHeight / 2;
          containerRef.current.scrollTop = Math.max(0, scrollTop);
        }
      }, 100);
      setPrevHighlightLine(highlightLine);
      return () => clearTimeout(timer);
    }
  }, [highlightLine, prevHighlightLine]);

  // 自定义行号样式，高亮当前行
  const customLineNumberStyle = (lineNumber: number) => {
    const baseStyle = { 
      minWidth: '3em', 
      paddingRight: '1em', 
      color: '#6e7681', 
      textAlign: 'right' as const,
      userSelect: 'none' as const,
    };
    
    if (highlightLine && lineNumber === highlightLine) {
      return {
        ...baseStyle,
        color: '#fbbf24',
        fontWeight: 'bold',
      };
    }
    return baseStyle;
  };

  // 包装代码行以支持高亮
  const wrappedCode = React.useMemo(() => {
    if (!code) return '';
    return code;
  }, [code]);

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
          {highlightLine && <span className="text-yellow-400 ml-2">:{highlightLine}</span>}
        </div>
        <div className="w-12"></div> {/* Spacer for balance */}
      </div>

      {/* Code Area */}
      <div ref={containerRef} className="flex-1 overflow-auto relative">
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1e1e1e]/80 backdrop-blur-sm z-10">
            <div className="flex flex-col items-center">
              <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              <span className="mt-4 text-sm text-zinc-400">Loading file content...</span>
            </div>
          </div>
        ) : null}
        
        {wrappedCode ? (
          <div className="relative">
            {/* 高亮行背景 */}
            {highlightLine && highlightLine > 0 && (
              <div 
                className="absolute left-0 right-0 bg-yellow-500/10 border-l-2 border-yellow-400 pointer-events-none"
                style={{
                  top: `${(highlightLine - 1) * 21 + 24}px`, // padding-top + line offset
                  height: '21px',
                }}
              />
            )}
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
              lineNumberStyle={customLineNumberStyle}
              wrapLines={true}
              lineProps={(lineNumber) => ({
                'data-line-number': lineNumber,
                style: highlightLine && lineNumber === highlightLine 
                  ? { 
                      display: 'block',
                      backgroundColor: 'rgba(251, 191, 36, 0.1)',
                    }
                  : { display: 'block' },
              })}
            >
              {wrappedCode}
            </SyntaxHighlighter>
          </div>
        ) : (
          <div className="flex items-center justify-center h-full text-zinc-500 text-sm">
            {!isLoading && 'Select a file from the sidebar to view its content'}
          </div>
        )}
      </div>
    </div>
  );
};