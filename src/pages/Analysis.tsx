import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Github, AlertCircle, Loader2, Sparkles, Code2, Layers, FileCode2, CheckCircle, LayoutPanelLeft, Code, GitMerge } from 'lucide-react';
import { parseGithubUrl, fetchRepoTree, fetchFileContent, FileNode } from '../lib/github';
import { FileTree } from '../components/FileTree';
import { CodeViewer } from '../components/CodeViewer';
import { analyzeRepoFiles, analyzeEntryFile, analyzeSubFunctions, AIAnalysisResult, SubFunctionAnalysisResult } from '../lib/ai';
import { ActivityLog, LogEntry } from '../components/ActivityLog';
import { Panorama } from '../components/Panorama';

export const Analysis: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const urlParam = searchParams.get('url') || '';

  const [inputUrl, setInputUrl] = useState(urlParam);
  const [nodes, setNodes] = useState<FileNode[]>([]);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [treeError, setTreeError] = useState('');

  const [selectedFile, setSelectedFile] = useState<FileNode | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [fileError, setFileError] = useState('');

  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');

  const [confirmedEntryFile, setConfirmedEntryFile] = useState<{path: string, reason: string} | null>(null);
  const [isAnalyzingEntry, setIsAnalyzingEntry] = useState(false);

  const [subFunctionAnalysis, setSubFunctionAnalysis] = useState<SubFunctionAnalysisResult | null>(null);
  const [isAnalyzingSubFunctions, setIsAnalyzingSubFunctions] = useState(false);

  const [showFileTree, setShowFileTree] = useState(true);
  const [showCodeViewer, setShowCodeViewer] = useState(true);
  const [showPanorama, setShowPanorama] = useState(true);

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const initializedUrl = useRef<string | null>(null);

  const addLog = (title: string, message: string, details?: any, type: LogEntry['type'] = 'info') => {
    setLogs(prev => [...prev, {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date(),
      title,
      message,
      details,
      type
    }]);
  };

  useEffect(() => {
    if (urlParam && urlParam !== initializedUrl.current) {
      initializedUrl.current = urlParam;
      setInputUrl(urlParam);
      loadRepo(urlParam);
    }
  }, [urlParam]);

  const loadRepo = async (url: string) => {
    setTreeError('');
    setNodes([]);
    setSelectedFile(null);
    setFileContent('');
    setLogs([]);

    addLog('GitHub 校验', '正在校验 URL...', { url }, 'info');
    const repoInfo = parseGithubUrl(url);
    if (!repoInfo) {
      setTreeError('Invalid GitHub URL');
      addLog('GitHub 校验', 'URL 格式无效', { url }, 'error');
      return;
    }
    addLog('GitHub 校验', 'URL 校验通过', repoInfo, 'success');

    setIsLoadingTree(true);
    addLog('获取仓库', '正在获取文件树...', { owner: repoInfo.owner, repo: repoInfo.repo }, 'info');
    try {
      const tree = await fetchRepoTree(repoInfo.owner, repoInfo.repo);
      setNodes(tree);
      addLog('获取仓库', '成功获取文件树', null, 'success');
      analyzeTree(tree, repoInfo);
    } catch (err: any) {
      setTreeError(err.message || 'Failed to load repository');
      addLog('获取仓库', '获取文件树失败', { error: err.message }, 'error');
    } finally {
      setIsLoadingTree(false);
    }
  };

  const analyzeTree = async (tree: FileNode[], repoInfo: any) => {
    const extractFilePaths = (nodes: FileNode[], paths: string[] = []): string[] => {
      for (const node of nodes) {
        if (node.type === 'blob') {
          paths.push(node.path);
        } else if (node.children) {
          extractFilePaths(node.children, paths);
        }
      }
      return paths;
    };

    const allPaths = extractFilePaths(tree);
    addLog('文件过滤', '已提取所有文件路径', { totalFiles: allPaths.length }, 'info');

    const codeExtensions = ['.js', '.jsx', '.ts', '.tsx', '.py', '.go', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.rs', '.rb', '.php', '.swift', '.kt', '.json', '.yml', '.yaml', '.toml', '.xml', '.gradle', '.sql', '.sh', '.bat', '.ps1', '.html', '.css', '.scss', '.less', '.vue', '.svelte'];

    const codeFiles = allPaths.filter(p => {
      const lower = p.toLowerCase();
      if (lower.includes('dockerfile') || lower.includes('makefile') || lower.includes('cmakelists')) return true;
      return codeExtensions.some(ext => lower.endsWith(ext));
    });

    addLog('文件过滤', '已过滤出代码文件', { totalCodeFiles: codeFiles.length, files: codeFiles }, 'success');

    const filesToAnalyze = codeFiles.slice(0, 1000); // Limit to 1000 files

    if (filesToAnalyze.length === 0) {
      setAiError('未找到代码文件。');
      addLog('AI 分析', '未找到代码文件', null, 'error');
      return;
    }

    setIsAnalyzing(true);
    setAiError('');
    setAiAnalysis(null);
    addLog('AI 分析', '开始分析仓库结构，提取主要语言和技术栈...', { filesToAnalyzeCount: filesToAnalyze.length }, 'info');

    try {
      const analysis = await analyzeRepoFiles(filesToAnalyze);
      setAiAnalysis(analysis.result);
      
      let parsedResponse = analysis.rawResponse;
      try { parsedResponse = JSON.parse(analysis.rawResponse); } catch(e) {}
      
      addLog('AI 分析', '仓库结构分析完成', { 
        mainLanguages: analysis.result.mainLanguages,
        techStackTags: analysis.result.techStackTags,
        potentialEntryFiles: analysis.result.potentialEntryFiles
      }, 'success');
      addLog('AI 分析', 'AI 请求与响应详情', { request: analysis.rawRequest, response: parsedResponse }, 'ai');

      await verifyEntryFiles(repoInfo, analysis.result.potentialEntryFiles, analysis.result, allPaths);
    } catch (err: any) {
      console.error("AI Analysis error:", err);
      setAiError('AI 分析失败。' + (err.message || ''));
      addLog('AI 分析', 'AI 分析失败', { error: err.message }, 'error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const verifyEntryFiles = async (repoInfo: any, potentialFiles: string[], analysisResult: AIAnalysisResult, allPaths: string[]) => {
    setIsAnalyzingEntry(true);
    setConfirmedEntryFile(null);
    setSubFunctionAnalysis(null);
    
    let foundEntryPath = null;
    let foundEntryContent = null;

    for (const filePath of potentialFiles) {
      addLog('入口研判', `开始获取文件内容: ${filePath}`, null, 'info');
      try {
        const content = await fetchFileContent(repoInfo.owner, repoInfo.repo, filePath);
        
        const lines = content.split('\n');
        let contentToSend = content;
        if (lines.length > 4000) {
          const first2000 = lines.slice(0, 2000).join('\n');
          const last2000 = lines.slice(-2000).join('\n');
          contentToSend = `${first2000}\n\n... [TRUNCATED ${lines.length - 4000} LINES] ...\n\n${last2000}`;
          addLog('入口研判', `文件过长，已截取首尾2000行: ${filePath}`, { originalLines: lines.length }, 'info');
        }

        addLog('入口研判', `正在验证文件是否为入口: ${filePath}`, null, 'info');
        
        const entryAnalysis = await analyzeEntryFile(
          inputUrl,
          analysisResult.summary,
          analysisResult.mainLanguages,
          filePath,
          contentToSend
        );

        let parsedResponse = entryAnalysis.rawResponse;
        try { parsedResponse = JSON.parse(entryAnalysis.rawResponse); } catch(e) {}
        
        addLog('入口研判', `AI 研判完成: ${filePath}`, {
          isEntryFile: entryAnalysis.result.isEntryFile,
          reason: entryAnalysis.result.reason,
          request: entryAnalysis.rawRequest,
          response: parsedResponse
        }, entryAnalysis.result.isEntryFile ? 'success' : 'info');

        if (entryAnalysis.result.isEntryFile) {
          setConfirmedEntryFile({ path: filePath, reason: entryAnalysis.result.reason });
          addLog('入口研判', `已确认真实入口文件: ${filePath}`, null, 'success');
          foundEntryPath = filePath;
          foundEntryContent = contentToSend;
          break;
        }

      } catch (err: any) {
        addLog('入口研判', `研判文件失败: ${filePath}`, { error: err.message }, 'error');
      }
    }
    
    setIsAnalyzingEntry(false);

    if (foundEntryPath && foundEntryContent) {
      await performSubFunctionAnalysis(foundEntryPath, foundEntryContent, analysisResult.summary, allPaths);
    }
  };

  const performSubFunctionAnalysis = async (filePath: string, fileContent: string, summary: string, allPaths: string[]) => {
    setIsAnalyzingSubFunctions(true);
    addLog('子函数分析', `开始提取入口函数的关键子函数调用链路: ${filePath}`, null, 'info');

    try {
      const subAnalysis = await analyzeSubFunctions(
        inputUrl,
        summary,
        filePath,
        fileContent,
        allPaths
      );

      setSubFunctionAnalysis(subAnalysis.result);
      
      let parsedResponse = subAnalysis.rawResponse;
      try { parsedResponse = JSON.parse(subAnalysis.rawResponse); } catch(e) {}
      
      addLog('子函数分析', `子函数分析完成，共发现 ${subAnalysis.result.subFunctions.length} 个关键子函数`, {
        entryFunction: subAnalysis.result.entryFunction,
        subFunctionsCount: subAnalysis.result.subFunctions.length,
        request: subAnalysis.rawRequest,
        response: parsedResponse
      }, 'success');

    } catch (err: any) {
      addLog('子函数分析', `子函数分析失败`, { error: err.message }, 'error');
    } finally {
      setIsAnalyzingSubFunctions(false);
    }
  };

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUrl.trim()) {
      navigate(`/analyze?url=${encodeURIComponent(inputUrl)}`);
    }
  };

  const handleSelectFile = async (node: FileNode) => {
    if (node.type === 'tree') return;
    
    setSelectedFile(node);
    setFileError('');
    setIsLoadingFile(true);
    setFileContent('');

    const repoInfo = parseGithubUrl(urlParam);
    if (!repoInfo) return;

    try {
      const content = await fetchFileContent(repoInfo.owner, repoInfo.repo, node.path);
      setFileContent(content);
    } catch (err: any) {
      setFileError(err.message || 'Failed to load file content');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const getLanguage = (filename: string) => {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    const map: Record<string, string> = {
      js: 'javascript',
      jsx: 'jsx',
      ts: 'typescript',
      tsx: 'tsx',
      json: 'json',
      html: 'html',
      css: 'css',
      md: 'markdown',
      py: 'python',
      go: 'go',
      java: 'java',
      c: 'c',
      cpp: 'cpp',
      rs: 'rust',
      sh: 'bash',
      yml: 'yaml',
      yaml: 'yaml',
    };
    return map[ext] || 'text';
  };

  return (
    <div className="h-screen bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden">
      {/* Header */}
      <header className="h-14 border-b border-zinc-800 bg-zinc-900/50 flex items-center px-4 shrink-0">
        <button
          onClick={() => navigate('/')}
          className="mr-4 p-2 hover:bg-zinc-800 rounded-lg transition-colors text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft size={20} />
        </button>
        <div className="flex items-center space-x-2 font-semibold text-lg">
          <Github size={24} />
          <span>RepoLens</span>
        </div>
        
        <div className="ml-auto flex items-center space-x-3 text-sm">
          <button 
            onClick={() => setShowFileTree(!showFileTree)} 
            className={`flex items-center px-3 py-1.5 rounded-md transition-colors ${showFileTree ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            <LayoutPanelLeft size={16} className="mr-1.5" />
            文件列表
          </button>
          <button 
            onClick={() => setShowCodeViewer(!showCodeViewer)} 
            className={`flex items-center px-3 py-1.5 rounded-md transition-colors ${showCodeViewer ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            <Code size={16} className="mr-1.5" />
            源码
          </button>
          <button 
            onClick={() => setShowPanorama(!showPanorama)} 
            className={`flex items-center px-3 py-1.5 rounded-md transition-colors ${showPanorama ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            <GitMerge size={16} className="mr-1.5" />
            全景图
          </button>
        </div>
      </header>

      {/* Main Content - Columns */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Column 1: Input & Info */}
        <div className="w-80 border-r border-zinc-800 bg-zinc-900/30 flex flex-col p-4 shrink-0 overflow-y-auto">
          <form onSubmit={handleAnalyze} className="mb-6">
            <label className="block text-sm font-medium text-zinc-400 mb-2">
              分析仓库
            </label>
            <div className="relative">
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="https://github.com/..."
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg py-2.5 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all"
              />
              <Search size={16} className="absolute left-3 top-3 text-zinc-500" />
            </div>
            <button
              type="submit"
              className="w-full mt-3 bg-blue-600 hover:bg-blue-500 text-white py-2 rounded-lg text-sm font-medium transition-colors shrink-0"
            >
              分析
            </button>
          </form>

          <ActivityLog logs={logs} />

          {/* AI Analysis Section */}
          <div className="flex-1 flex flex-col overflow-y-auto mt-4 border-t border-zinc-800/50 pt-4">
            <div className="flex items-center space-x-2 mb-4 text-zinc-300">
              <Sparkles size={18} className="text-purple-400" />
              <h2 className="font-semibold text-sm uppercase tracking-wider">AI 洞察</h2>
            </div>

            {isAnalyzing ? (
              <div className="flex flex-col items-center justify-center py-8 text-zinc-500">
                <Loader2 size={24} className="animate-spin mb-3 text-purple-500" />
                <span className="text-sm text-center">正在分析仓库结构...<br/>这可能需要几秒钟时间。</span>
              </div>
            ) : aiError ? (
              <div className="bg-red-500/10 text-red-400 p-3 rounded-lg text-sm border border-red-500/20 flex items-start">
                <AlertCircle size={16} className="mr-2 mt-0.5 shrink-0" />
                <span>{aiError}</span>
              </div>
            ) : aiAnalysis ? (
              <div className="space-y-5 text-sm pb-4">
                {/* Summary */}
                <div className="bg-purple-500/10 border border-purple-500/20 p-3 rounded-lg text-purple-200 leading-relaxed">
                  {aiAnalysis.summary}
                </div>

                {/* Languages */}
                <div>
                  <div className="flex items-center text-zinc-400 mb-2">
                    <Code2 size={14} className="mr-1.5" />
                    <span className="font-medium">主要语言</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {aiAnalysis.mainLanguages.map(lang => (
                      <span key={lang} className="px-2 py-1 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-md text-xs">
                        {lang}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Tech Stack */}
                <div>
                  <div className="flex items-center text-zinc-400 mb-2">
                    <Layers size={14} className="mr-1.5" />
                    <span className="font-medium">技术栈</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {aiAnalysis.techStackTags.map(tag => (
                      <span key={tag} className="px-2 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-md text-xs">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Entry Files */}
                <div>
                  <div className="flex items-center text-zinc-400 mb-2">
                    <FileCode2 size={14} className="mr-1.5" />
                    <span className="font-medium">入口文件分析</span>
                  </div>
                  
                  {confirmedEntryFile ? (
                    <div className="bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-lg">
                      <div className="flex items-center text-emerald-400 mb-1">
                        <CheckCircle size={14} className="mr-1.5" />
                        <span className="font-mono text-xs font-semibold">{confirmedEntryFile.path}</span>
                      </div>
                      <p className="text-emerald-200/80 text-xs leading-relaxed mt-2">
                        {confirmedEntryFile.reason}
                      </p>
                    </div>
                  ) : isAnalyzingEntry ? (
                    <div className="flex items-center text-zinc-500 text-xs py-2">
                      <Loader2 size={14} className="animate-spin mr-2 text-purple-500" />
                      正在逐个研判可能的入口文件...
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {aiAnalysis.potentialEntryFiles.map(file => (
                        <li key={file} className="flex items-start text-zinc-300 bg-zinc-800/50 px-2 py-1.5 rounded-md border border-zinc-700/50">
                          <span className="truncate text-xs font-mono">{file}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 border border-dashed border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center text-zinc-500 text-sm text-center">
                <div className="w-12 h-12 bg-zinc-800/50 rounded-full flex items-center justify-center mb-3">
                  <Sparkles size={20} className="text-zinc-400" />
                </div>
                <p>AI 分析结果将在此处显示。</p>
              </div>
            )}
          </div>
        </div>

        {/* Column 2: File Tree */}
        {showFileTree && (
          <div className="w-72 border-r border-zinc-800 bg-[#1e1e1e] flex flex-col shrink-0">
            <div className="px-4 py-3 border-b border-zinc-800 text-xs font-semibold text-zinc-400 uppercase tracking-wider">
              文件
            </div>
            <div className="flex-1 overflow-hidden">
              {isLoadingTree ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-500">
                  <Loader2 size={24} className="animate-spin mb-2" />
                  <span className="text-sm">正在加载文件树...</span>
                </div>
              ) : treeError ? (
                <div className="p-4 text-red-400 text-sm flex items-start">
                  <AlertCircle size={16} className="mr-2 mt-0.5 shrink-0" />
                  <span>{treeError}</span>
                </div>
              ) : nodes.length > 0 ? (
                <FileTree
                  nodes={nodes}
                  onSelectFile={handleSelectFile}
                  selectedPath={selectedFile?.path}
                />
              ) : (
                <div className="h-full flex items-center justify-center text-zinc-500 text-sm p-4 text-center">
                  输入有效的 GitHub URL 以查看文件
                </div>
              )}
            </div>
          </div>
        )}

        {/* Column 3: Code Viewer */}
        {showCodeViewer && (
          <div className={`${showPanorama ? 'w-1/3 border-r' : 'flex-1'} border-zinc-800 bg-zinc-950 p-4 overflow-hidden shrink-0`}>
            {fileError ? (
              <div className="h-full flex items-center justify-center">
                <div className="bg-red-500/10 text-red-400 px-4 py-3 rounded-lg flex items-center border border-red-500/20">
                  <AlertCircle size={20} className="mr-2" />
                  {fileError}
                </div>
              </div>
            ) : (
              <CodeViewer
                code={fileContent}
                language={selectedFile ? getLanguage(selectedFile.name) : 'text'}
                filename={selectedFile?.path || ''}
                isLoading={isLoadingFile}
              />
            )}
          </div>
        )}

        {/* Column 4: Panorama */}
        {showPanorama && (
          <div className="flex-1 bg-zinc-900 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-10 bg-zinc-900/80 backdrop-blur-sm border-b border-zinc-800 z-10 flex items-center px-4">
              <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                全景图
              </span>
              {isAnalyzingSubFunctions && (
                <div className="ml-3 flex items-center text-purple-400 text-xs">
                  <Loader2 size={12} className="animate-spin mr-1.5" />
                  正在分析子函数...
                </div>
              )}
            </div>
            <div className="pt-10 h-full">
              <Panorama data={subFunctionAnalysis} entryFilePath={confirmedEntryFile?.path || ''} />
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
