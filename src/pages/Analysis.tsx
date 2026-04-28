import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Github, AlertCircle, Loader2, Sparkles, Code2, Layers, FileCode2, CheckCircle, LayoutPanelLeft, Code, GitMerge, BarChart3, Save, History, Trash2, Package, Zap, FolderOpen, Settings } from 'lucide-react';
import { 
  IDataSource, 
  FileNode, 
  DataSourceMeta,
  GitHubDataSource,
  LocalDataSource,
  restoreDataSource,
} from '../lib/datasource';
import { FileTree } from '../components/FileTree';
import { CodeViewer } from '../components/CodeViewer';
import { 
  analyzeRepoFiles, 
  analyzeEntryFile, 
  analyzeSubFunctions, 
  analyzeFunctionModules,
  analyzeFunctionCalls,
  extractFunctionsFromTree,
  AIAnalysisResult, 
  RecursiveAnalysisNode, 
  FunctionModule,
  MODULE_COLORS,
  getMaxRecursionDepth,
  getAIStatistics,
  resetAIStatistics,
  getCacheSize,
  AIStatistics,
  detectFramework,
  needsBridging,
  performBridgeAnalysis,
  FrameworkInfo,
  BusinessEntryPoint,
} from '../lib/ai';
import { recursiveAnalyze, getAnalysisStats, RecursiveAnalysisConfig, bridgedRecursiveAnalyze, BridgeAnalysisConfig } from '../lib/recursiveAnalyzer';
import { ActivityLog, LogEntry, AIStats } from '../components/ActivityLog';
import { Panorama } from '../components/Panorama';
import { 
  saveProject, 
  getProjectByUrl, 
  deleteProject,
  extractFilePaths,
  generateMarkdownReport,
  ProjectRecord 
} from '../lib/storage';
import { SettingsModal } from '../components/SettingsModal';
import { AppSettings, getSettings } from '../lib/settings';

// 工作流状态
type WorkflowStatus = 'idle' | 'loading_tree' | 'analyzing_structure' | 'verifying_entry' | 'analyzing_functions' | 'analyzing_modules' | 'completed' | 'error';

const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  idle: '等待开始',
  loading_tree: '正在获取仓库文件树',
  analyzing_structure: '正在分析项目结构',
  verifying_entry: '正在验证入口文件',
  analyzing_functions: '正在分析函数调用链',
  analyzing_modules: '正在划分功能模块',
  completed: '分析完成',
  error: '分析出错',
};

export const Analysis: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const dsParam = searchParams.get('ds') || '';

  // 数据源
  const [dataSource, setDataSource] = useState<IDataSource | null>(null);
  const [dsMeta, setDsMeta] = useState<DataSourceMeta | null>(null);
  
  const [inputUrl, setInputUrl] = useState('');
  const [nodes, setNodes] = useState<FileNode[]>([]);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [treeError, setTreeError] = useState('');

  const [selectedFile, setSelectedFile] = useState<FileNode | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [highlightLine, setHighlightLine] = useState<number | undefined>();
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [fileError, setFileError] = useState('');

  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');

  const [confirmedEntryFile, setConfirmedEntryFile] = useState<{path: string, reason: string} | null>(null);
  const [isAnalyzingEntry, setIsAnalyzingEntry] = useState(false);

  const [subFunctionAnalysis, setSubFunctionAnalysis] = useState<RecursiveAnalysisNode | null>(null);
  const [isAnalyzingSubFunctions, setIsAnalyzingSubFunctions] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<{current: string, count: number} | null>(null);

  // 模块分析状态
  const [modules, setModules] = useState<FunctionModule[]>([]);
  const [functionModuleMap, setFunctionModuleMap] = useState<Record<string, string>>({});
  const [isAnalyzingModules, setIsAnalyzingModules] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  
  // 框架桥接状态
  const [frameworkInfo, setFrameworkInfo] = useState<FrameworkInfo | null>(null);
  const [bridgeEntryPoints, setBridgeEntryPoints] = useState<BusinessEntryPoint[]>([]);
  const [isBridged, setIsBridged] = useState(false);
  
  // 工作流状态
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>('idle');

  const [showFileTree, setShowFileTree] = useState(true);
  const [showCodeViewer, setShowCodeViewer] = useState(true);
  const [showPanorama, setShowPanorama] = useState(true);

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [aiStats, setAiStats] = useState<AIStats>({ totalCalls: 0, totalInputTokens: 0, totalOutputTokens: 0 });
  const [cacheHits, setCacheHits] = useState(0);
  const initializedDs = useRef<string | null>(null);
  const [isLoadingFromHistory, setIsLoadingFromHistory] = useState(false);
  const [historyRecord, setHistoryRecord] = useState<ProjectRecord | null>(null);
  
  // 缓存文件内容
  const fileContentCache = useRef<Map<string, string>>(new Map());
  const allFilePathsRef = useRef<string[]>([]);
  const dataSourceRef = useRef<IDataSource | null>(null);
  
  // 设置弹窗
  const [showSettings, setShowSettings] = useState(false);
  const [currentSettings, setCurrentSettings] = useState<AppSettings>(getSettings());
  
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

  // 从数据源获取文件内容（带缓存）
  const fetchFileContentWithCache = async (path: string): Promise<string> => {
    const cacheKey = path;
    if (fileContentCache.current.has(cacheKey)) {
      return fileContentCache.current.get(cacheKey)!;
    }
    
    const ds = dataSourceRef.current;
    if (!ds) {
      throw new Error('数据源未初始化');
    }
    
    const content = await ds.fetchFileContent(path);
    fileContentCache.current.set(cacheKey, content);
    return content;
  };

  useEffect(() => {
    if (dsParam && dsParam !== initializedDs.current) {
      initializedDs.current = dsParam;
      initDataSource(dsParam);
    }
  }, [dsParam]);

  const initDataSource = async (serializedDs: string) => {
    try {
      // 尝试解析数据源配置
      let ds: IDataSource | null = null;
      
      try {
        const config = JSON.parse(decodeURIComponent(serializedDs));
        
        if (config.type === 'github') {
          ds = new GitHubDataSource({
            owner: config.owner,
            repo: config.repo,
            githubUrl: config.githubUrl,
          });
          setInputUrl(config.githubUrl);
        } else if (config.type === 'local') {
          ds = new LocalDataSource({
            sessionId: config.sessionId,
            projectName: config.projectName,
            basePath: config.basePath,
          });
          setInputUrl(config.basePath);
          
          // 检查是否需要从历史记录加载（本地项目暂不支持历史记录）
          const fromHistory = searchParams.get('fromHistory');
          if (fromHistory === 'true') {
            addLog('提示', '本地项目暂不支持从历史记录加载', null, 'info');
          }
        }
      } catch (e) {
        console.error('Failed to parse data source config:', e);
        setTreeError('无效的数据源配置');
        return;
      }
      
      if (!ds) {
        setTreeError('无法创建数据源');
        return;
      }
      
      dataSourceRef.current = ds;
      setDataSource(ds);
      setDsMeta(ds.getMeta());
      
      // 加载文件树
      await loadTree(ds);
      
    } catch (error: any) {
      console.error('Init data source error:', error);
      setTreeError(error.message || '初始化数据源失败');
    }
  };

  const loadTree = async (ds: IDataSource) => {
    setTreeError('');
    setNodes([]);
    setSelectedFile(null);
    setFileContent('');
    setLogs([]);
    setAiAnalysis(null);
    setConfirmedEntryFile(null);
    setSubFunctionAnalysis(null);
    setHistoryRecord(null);
    fileContentCache.current.clear();

    const meta = ds.getMeta();
    addLog('数据源', `正在连接: ${meta.displayName}`, { type: meta.type }, 'info');

    setIsLoadingTree(true);
    setWorkflowStatus('loading_tree');
    
    try {
      const tree = await ds.fetchTree();
      setNodes(tree);
      addLog('数据源', '成功获取文件树', null, 'success');
      
      // 获取所有文件路径
      const paths = await ds.getAllFilePaths();
      allFilePathsRef.current = paths;
      
      // 开始分析
      analyzeTree(tree, ds, paths);
    } catch (err: any) {
      setTreeError(err.message || 'Failed to load repository');
      addLog('数据源', '获取文件树失败', { error: err.message }, 'error');
      setWorkflowStatus('error');
    } finally {
      setIsLoadingTree(false);
    }
  };

  const analyzeTree = async (tree: FileNode[], ds: IDataSource, allPaths: string[]) => {
    const meta = ds.getMeta();
    
    addLog('文件过滤', '已提取所有文件路径', { totalFiles: allPaths.length }, 'info');

    const codeExtensions = ['.js', '.jsx', '.ts', '.tsx', '.py', '.go', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.rs', '.rb', '.php', '.swift', '.kt', '.json', '.yml', '.yaml', '.toml', '.xml', '.gradle', '.sql', '.sh', '.bat', '.ps1', '.html', '.css', '.scss', '.less', '.vue', '.svelte'];

    const codeFiles = allPaths.filter(p => {
      const lower = p.toLowerCase();
      if (lower.includes('dockerfile') || lower.includes('makefile') || lower.includes('cmakelists')) return true;
      return codeExtensions.some(ext => lower.endsWith(ext));
    });

    addLog('文件过滤', '已过滤出代码文件', { totalCodeFiles: codeFiles.length }, 'success');

    const filesToAnalyze = codeFiles.slice(0, 1000);

    if (filesToAnalyze.length === 0) {
      setAiError('未找到代码文件。');
      addLog('AI 分析', '未找到代码文件', null, 'error');
      setWorkflowStatus('error');
      return;
    }

    setIsAnalyzing(true);
    setAiError('');
    setAiAnalysis(null);
    setWorkflowStatus('analyzing_structure');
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

      await verifyEntryFiles(ds, analysis.result.potentialEntryFiles, analysis.result, allPaths);
    } catch (err: any) {
      console.error("AI Analysis error:", err);
      setAiError('AI 分析失败。' + (err.message || ''));
      addLog('AI 分析', 'AI 分析失败', { error: err.message }, 'error');
      setWorkflowStatus('error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const verifyEntryFiles = async (ds: IDataSource, potentialFiles: string[], analysisResult: AIAnalysisResult, allPaths: string[]) => {
    setIsAnalyzingEntry(true);
    setConfirmedEntryFile(null);
    setSubFunctionAnalysis(null);
    setWorkflowStatus('verifying_entry');
    
    const meta = ds.getMeta();
    let foundEntryPath = null;
    let foundEntryContent = null;

    for (const filePath of potentialFiles) {
      addLog('入口研判', `开始获取文件内容: ${filePath}`, null, 'info');
      try {
        const content = await fetchFileContentWithCache(filePath);
        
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
      // 检测框架类型
      addLog('框架检测', '正在检测项目框架类型...', null, 'info');
      
      const detectedFramework = await detectFramework(
        allPaths,
        analysisResult.techStackTags,
        analysisResult.mainLanguages,
        async (path: string) => fetchFileContentWithCache(path)
      );
      
      if (detectedFramework) {
        setFrameworkInfo(detectedFramework);
        addLog('框架检测', `检测到框架: ${detectedFramework.displayName}`, { 
          type: detectedFramework.type, 
          confidence: detectedFramework.confidence,
          detectedBy: detectedFramework.detectedBy 
        }, 'success');
        
        // 检查是否需要桥接
        if (needsBridging(detectedFramework)) {
          addLog('框架桥接', `框架需要桥接分析，正在发现业务入口点...`, null, 'info');
          
          const bridgeResult = await performBridgeAnalysis(
            detectedFramework,
            allPaths,
            async (path: string) => fetchFileContentWithCache(path)
          );
          
          if (bridgeResult.entryPoints.length > 0) {
            setBridgeEntryPoints(bridgeResult.entryPoints);
            setIsBridged(true);
            
            addLog('框架桥接', bridgeResult.bridgeReason, { 
              entryPointsCount: bridgeResult.entryPoints.length,
              entryPoints: bridgeResult.entryPoints.map(ep => ({
                name: ep.functionName,
                file: ep.filePath,
                route: ep.route ? `${ep.route.httpMethod} ${ep.route.path}` : undefined
              }))
            }, 'success');
            
            // 使用桥接入口点进行递归分析
            await performBridgedRecursiveAnalysis(bridgeResult.entryPoints, analysisResult, detectedFramework);
            return;
          } else {
            addLog('框架桥接', '未找到业务入口点，使用传统分析模式', null, 'info');
          }
        }
      } else {
        addLog('框架检测', '未检测到需要桥接的框架，使用传统分析模式', null, 'info');
      }
      
      // 传统分析模式
      await performRecursiveAnalysis(foundEntryPath, foundEntryContent, analysisResult);
    }
  };

  // 执行递归分析
  const performRecursiveAnalysis = async (
    filePath: string,
    fileContent: string,
    analysisResult: AIAnalysisResult
  ) => {
    setIsAnalyzingSubFunctions(true);
    setAnalysisProgress(null);
    setWorkflowStatus('analyzing_functions');
    
    const maxDepth = getMaxRecursionDepth();
    addLog('递归分析', `开始递归分析函数调用链，最大深度: ${maxDepth}`, { filePath, maxDepth }, 'info');

    let analyzedCount = 0;

    const config: RecursiveAnalysisConfig = {
      maxDepth,
      onProgress: (node, action) => {
        if (action === 'analysis_complete' || action === 'skipped_max_depth' || action === 'skipped_system_function' || action === 'skipped_drill_down' || action === 'skipped_not_found') {
          analyzedCount++;
        }
        
        setAnalysisProgress({
          current: node.functionName,
          count: analyzedCount,
        });
      },
      fetchFileContent: async (path: string) => fetchFileContentWithCache(path),
    };

    try {
      // 首先获取入口函数
      const initialAnalysis = await analyzeSubFunctions(
        inputUrl,
        analysisResult.summary,
        filePath,
        fileContent,
        allFilePathsRef.current
      );

      // 更新 AI 统计
      const currentStats = getAIStatistics();
      setAiStats({
        totalCalls: currentStats.totalCalls,
        totalInputTokens: currentStats.totalInputTokens,
        totalOutputTokens: currentStats.totalOutputTokens,
        cacheHits: cacheHits,
      });

      addLog('递归分析', `入口函数分析完成: ${initialAnalysis.result.entryFunction.name}`, {
        subFunctionsCount: initialAnalysis.result.subFunctions.length,
        入口函数描述: initialAnalysis.result.entryFunction.description,
      }, 'success');

      // 创建根节点
      const rootNode: RecursiveAnalysisNode = {
        id: 'root',
        functionName: initialAnalysis.result.entryFunction.name,
        filePath,
        description: initialAnalysis.result.entryFunction.description,
        drillDown: 1,
        depth: 0,
        status: 'completed',
        children: [],
      };

      // 递归分析每个子函数
      for (const subFn of initialAnalysis.result.subFunctions) {
        if (subFn.drillDown === -1) {
          continue;
        }

        try {
          const childNode = await analyzeSubFunctionRecursively(
            subFn,
            filePath,
            1,
            config,
            analysisResult
          );
          rootNode.children.push(childNode);
        } catch (err: any) {
          rootNode.children.push({
            id: Math.random().toString(36).substring(2, 9),
            functionName: subFn.name,
            filePath: subFn.file,
            description: subFn.description,
            drillDown: subFn.drillDown,
            depth: 1,
            status: 'error',
            statusReason: err.message,
            children: [],
          });
        }
      }

      setSubFunctionAnalysis(rootNode);
      
      const stats = getAnalysisStats(rootNode);
      addLog('递归分析', `递归分析完成`, {
        总节点数: stats.totalNodes,
        已分析: stats.analyzedNodes,
        已跳过: stats.skippedNodes,
        错误: stats.errorNodes,
        最大深度: stats.maxDepthReached,
      }, 'success');
      
      // 开始模块分析
      setWorkflowStatus('analyzing_modules');
      setIsAnalyzingModules(true);
      addLog('模块划分', '开始分析功能模块划分...', null, 'info');
      
      let currentModules: FunctionModule[] = [];
      let currentFunctionModuleMap: Record<string, string> = {};
      
      try {
        const functions = extractFunctionsFromTree(rootNode);
        
        if (functions.length > 0) {
          const moduleResult = await analyzeFunctionModules(
            inputUrl,
            analysisResult.summary,
            analysisResult.mainLanguages,
            analysisResult.techStackTags,
            functions
          );
          
          currentModules = moduleResult.result.modules;
          currentFunctionModuleMap = moduleResult.result.functionModuleMap;
          
          setModules(currentModules);
          setFunctionModuleMap(currentFunctionModuleMap);
          
          addLog('模块划分', `功能模块划分完成`, {
            模块数量: currentModules.length,
            模块列表: currentModules.map(m => m.name),
          }, 'success');
        } else {
          addLog('模块划分', '没有足够的函数进行模块划分', null, 'info');
        }
      } catch (err: any) {
        addLog('模块划分', '模块划分失败', { error: err.message }, 'error');
      } finally {
        setIsAnalyzingModules(false);
      }
      
      // 保存分析结果到本地
      if (analysisResult) {
        try {
          // 从数据源获取最新的元信息（避免状态更新延迟问题）
          const meta = dataSourceRef.current?.getMeta();
          
          const record = {
            type: meta?.type || dsMeta?.type || 'github',
            // GitHub 项目字段
            githubUrl: meta?.type === 'github' ? inputUrl : dsMeta?.type === 'github' ? inputUrl : undefined,
            owner: meta?.owner || dsMeta?.owner,
            repo: meta?.repo || dsMeta?.repo,
            // 本地项目字段
            localPath: meta?.type === 'local' ? meta.localPath : dsMeta?.type === 'local' ? dsMeta.localPath : undefined,
            projectName: meta?.type === 'local' ? meta.displayName : dsMeta?.type === 'local' ? dsMeta.displayName : undefined,
            // 公共字段
            summary: analysisResult.summary,
            mainLanguages: analysisResult.mainLanguages,
            techStackTags: analysisResult.techStackTags,
            confirmedEntryFile,
            filePaths: allFilePathsRef.current,
            callChainTree: rootNode,
            modules: currentModules,
            functionModuleMap: currentFunctionModuleMap,
            logs,
            markdownReport: generateMarkdownReport({
              githubUrl: meta?.type === 'github' || dsMeta?.type === 'github' ? inputUrl : '',
              owner: meta?.owner || dsMeta?.owner || '',
              repo: meta?.repo || dsMeta?.repo || '',
              summary: analysisResult.summary,
              mainLanguages: analysisResult.mainLanguages,
              techStackTags: analysisResult.techStackTags,
              confirmedEntryFile,
              filePaths: allFilePathsRef.current,
              callChainTree: rootNode,
              modules: currentModules,
              functionModuleMap: currentFunctionModuleMap,
              logs,
            }),
          };
          saveProject(record);
          addLog('保存记录', '分析结果已保存到本地', null, 'success');
        } catch (e: any) {
          addLog('保存记录', '保存失败', { error: e.message }, 'error');
        }
      }
      
      setWorkflowStatus('completed');

    } catch (err: any) {
      addLog('递归分析', `递归分析失败`, { error: err.message }, 'error');
      setWorkflowStatus('error');
    } finally {
      setIsAnalyzingSubFunctions(false);
      setAnalysisProgress(null);
    }
  };

  // 执行桥接模式的递归分析
  const performBridgedRecursiveAnalysis = async (
    entryPoints: BusinessEntryPoint[],
    analysisResult: AIAnalysisResult,
    framework: FrameworkInfo
  ) => {
    setIsAnalyzingSubFunctions(true);
    setAnalysisProgress(null);
    setWorkflowStatus('analyzing_functions');
    
    const maxDepth = getMaxRecursionDepth();
    addLog('桥接分析', `开始桥接模式递归分析，发现 ${entryPoints.length} 个入口点`, { maxDepth }, 'info');

    let analyzedCount = 0;

    const config: BridgeAnalysisConfig = {
      maxDepth,
      frameworkInfo: framework,
      onProgress: (node, action) => {
        if (action === 'analysis_complete' || action === 'skipped_max_depth' || 
            action === 'skipped_system_function' || action === 'skipped_not_found') {
          analyzedCount++;
        }
        
        setAnalysisProgress({
          current: node.functionName,
          count: analyzedCount,
        });
      },
      fetchFileContent: async (path: string) => fetchFileContentWithCache(path),
    };

    try {
      const rootNode = await bridgedRecursiveAnalyze(
        entryPoints,
        config,
        allFilePathsRef.current,
        analysisResult.mainLanguages,
        inputUrl,
        analysisResult.summary
      );

      setSubFunctionAnalysis(rootNode);
      
      const stats = getAnalysisStats(rootNode);
      addLog('桥接分析', `桥接分析完成`, {
        总节点数: stats.totalNodes,
        已分析: stats.analyzedNodes,
        已跳过: stats.skippedNodes,
        错误: stats.errorNodes,
        最大深度: stats.maxDepthReached,
      }, 'success');
      
      // 模块分析
      setWorkflowStatus('analyzing_modules');
      setIsAnalyzingModules(true);
      addLog('模块划分', '开始分析功能模块划分...', null, 'info');
      
      try {
        const functions = extractFunctionsFromTree(rootNode);
        
        if (functions.length > 0) {
          const moduleResult = await analyzeFunctionModules(
            inputUrl,
            analysisResult.summary,
            analysisResult.mainLanguages,
            analysisResult.techStackTags,
            functions
          );
          
          setModules(moduleResult.result.modules);
          setFunctionModuleMap(moduleResult.result.functionModuleMap);
          
          addLog('模块划分', `功能模块划分完成`, {
            模块数量: moduleResult.result.modules.length,
            模块列表: moduleResult.result.modules.map(m => m.name),
          }, 'success');
        }
      } catch (err: any) {
        addLog('模块划分', '模块划分失败', { error: err.message }, 'error');
      } finally {
        setIsAnalyzingModules(false);
      }
      
      setWorkflowStatus('completed');

    } catch (err: any) {
      addLog('桥接分析', `桥接分析失败`, { error: err.message }, 'error');
      setWorkflowStatus('error');
    } finally {
      setIsAnalyzingSubFunctions(false);
      setAnalysisProgress(null);
    }
  };

  // 递归分析子函数
  const analyzeSubFunctionRecursively = async (
    subFn: { name: string; file: string; description: string; drillDown: number },
    parentFilePath: string,
    depth: number,
    config: RecursiveAnalysisConfig,
    analysisResult: AIAnalysisResult
  ): Promise<RecursiveAnalysisNode> => {
    const maxDepth = getMaxRecursionDepth();
    
    if (depth > maxDepth) {
      return {
        id: Math.random().toString(36).substring(2, 9),
        functionName: subFn.name,
        filePath: subFn.file,
        description: subFn.description,
        drillDown: subFn.drillDown,
        depth,
        status: 'skipped',
        statusReason: `已达到最大递归深度 ${maxDepth}`,
        children: [],
      };
    }

    let foundContent: string | null = null;
    let foundFile: string = subFn.file;
    let foundStartLine: number | undefined = undefined;
    
    // 在父文件中搜索
    try {
      const parentContent = await config.fetchFileContent(parentFilePath);
      const lines = parentContent.split('\n');
      
      const functionPatterns = [
        new RegExp(`(?:function|const|let|var)\\s+${subFn.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[=(]`, 'm'),
        new RegExp(`${subFn.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\([^)]*\\)\\s*{`, 'm'),
      ];
      
      for (const pattern of functionPatterns) {
        const match = parentContent.match(pattern);
        if (match && match.index !== undefined) {
          const beforeMatch = parentContent.substring(0, match.index);
          const startLine = beforeMatch.split('\n').length;
          
          let braceCount = 0;
          let endLine = startLine;
          let foundStart = false;
          
          for (let i = startLine - 1; i < Math.min(lines.length, startLine + 200); i++) {
            for (const char of lines[i]) {
              if (char === '{') { braceCount++; foundStart = true; }
              else if (char === '}') {
                braceCount--;
                if (foundStart && braceCount === 0) {
                  endLine = i + 1;
                  break;
                }
              }
            }
            if (foundStart && braceCount === 0) break;
          }
          
          foundContent = lines.slice(startLine - 1, Math.min(endLine, startLine + 100)).join('\n');
          foundFile = parentFilePath;
          foundStartLine = startLine;
          break;
        }
      }
    } catch (e) {
      // 继续
    }

    // 尝试猜测的文件
    if (!foundContent && subFn.file && subFn.file !== 'unknown') {
      try {
        const fileContent = await config.fetchFileContent(subFn.file);
        const lines = fileContent.split('\n');
        
        const functionPatterns = [
          new RegExp(`(?:function|const|let|var|def)\\s+${subFn.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[=(]`, 'm'),
          new RegExp(`${subFn.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\([^)]*\\)\\s*{`, 'm'),
        ];
        
        for (const pattern of functionPatterns) {
          const match = fileContent.match(pattern);
          if (match && match.index !== undefined) {
            const beforeMatch = fileContent.substring(0, match.index);
            const startLine = beforeMatch.split('\n').length;
            
            let braceCount = 0;
            let endLine = startLine;
            let foundStart = false;
            
            for (let i = startLine - 1; i < Math.min(lines.length, startLine + 200); i++) {
              for (const char of lines[i]) {
                if (char === '{') { braceCount++; foundStart = true; }
                else if (char === '}') {
                  braceCount--;
                  if (foundStart && braceCount === 0) {
                    endLine = i + 1;
                    break;
                  }
                }
              }
              if (foundStart && braceCount === 0) break;
            }
            
            foundContent = lines.slice(startLine - 1, Math.min(endLine, startLine + 100)).join('\n');
            foundFile = subFn.file;
            foundStartLine = startLine;
            break;
          }
        }
      } catch (e) {
        // 继续
      }
    }

    if (!foundContent) {
      return {
        id: Math.random().toString(36).substring(2, 9),
        functionName: subFn.name,
        filePath: subFn.file,
        description: subFn.description,
        drillDown: subFn.drillDown,
        depth,
        status: 'skipped',
        statusReason: '无法找到函数定义位置',
        children: [],
      };
    }

    config.onProgress?.({
      id: Math.random().toString(36).substring(2, 9),
      functionName: subFn.name,
      filePath: foundFile,
      description: '',
      drillDown: subFn.drillDown,
      depth,
      status: 'analyzing',
      children: [],
    }, 'start_analyzing');

    try {
      const analysis = await analyzeSubFunctions(
        inputUrl,
        analysisResult.summary,
        foundFile,
        foundContent,
        allFilePathsRef.current
      );

      const node: RecursiveAnalysisNode = {
        id: Math.random().toString(36).substring(2, 9),
        functionName: subFn.name,
        filePath: foundFile,
        description: subFn.description,
        drillDown: subFn.drillDown,
        depth,
        status: 'completed',
        children: [],
        startLine: foundStartLine,
      };

      config.onProgress?.(node, 'analysis_complete');

      for (const childFn of analysis.result.subFunctions) {
        if (childFn.drillDown === -1) {
          continue;
        }
        
        if (depth >= maxDepth) {
          node.children.push({
            id: Math.random().toString(36).substring(2, 9),
            functionName: childFn.name,
            filePath: childFn.file,
            description: childFn.description,
            drillDown: childFn.drillDown,
            depth: depth + 1,
            status: 'skipped',
            statusReason: '已达到最大递归深度',
            children: [],
          });
          continue;
        }

        const childNode = await analyzeSubFunctionRecursively(
          childFn,
          foundFile,
          depth + 1,
          config,
          analysisResult
        );
        node.children.push(childNode);
      }

      return node;
    } catch (err: any) {
      return {
        id: Math.random().toString(36).substring(2, 9),
        functionName: subFn.name,
        filePath: foundFile,
        description: subFn.description,
        drillDown: subFn.drillDown,
        depth,
        status: 'error',
        statusReason: err.message,
        children: [],
      };
    }
  };

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUrl.trim()) {
      // 判断是 GitHub URL 还是本地路径
      if (inputUrl.includes('github.com')) {
        const config = encodeURIComponent(JSON.stringify({
          type: 'github',
          githubUrl: inputUrl,
          owner: inputUrl.split('/').slice(-2)[0],
          repo: inputUrl.split('/').slice(-1)[0],
        }));
        navigate(`/analyze?ds=${config}`);
      } else {
        // 本地路径需要先通过 API 创建会话
        addLog('错误', '请从首页选择本地项目目录', null, 'error');
      }
    }
  };

  const handleSelectFile = async (node: FileNode, lineToHighlight?: number) => {
    if (node.type === 'tree') return;
    if (!dataSource) return;
    
    setSelectedFile(node);
    setFileError('');
    setIsLoadingFile(true);
    setFileContent('');
    setHighlightLine(undefined);

    try {
      const content = await fetchFileContentWithCache(node.path);
      setFileContent(content);
      if (lineToHighlight) {
        setTimeout(() => setHighlightLine(lineToHighlight), 100);
      }
    } catch (err: any) {
      setFileError(err.message || 'Failed to load file content');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handlePanoramaNodeClick = async (filePath: string, functionName: string, startLine?: number) => {
    if (!filePath || filePath === 'unknown') return;
    
    const findFileInNodes = (nodes: FileNode[], path: string): FileNode | null => {
      for (const node of nodes) {
        if (node.path === path && node.type === 'blob') return node;
        if (node.children) {
          const found = findFileInNodes(node.children, path);
          if (found) return found;
        }
      }
      return null;
    };
    
    const fileNode = findFileInNodes(nodes, filePath);
    if (fileNode) {
      await handleSelectFile(fileNode, startLine);
    } else {
      const tempNode: FileNode = {
        path: filePath,
        name: filePath.split('/').pop() || filePath,
        type: 'blob',
        sha: '',
        url: '',
      };
      await handleSelectFile(tempNode, startLine);
    }
    
    addLog('源码定位', `已打开文件并定位: ${filePath}${startLine ? `:${startLine}` : ''}`, { functionName, startLine }, 'info');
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
      h: 'c',
      cpp: 'cpp',
      hpp: 'cpp',
      rs: 'rust',
      sh: 'bash',
      yml: 'yaml',
      yaml: 'yaml',
    };
    return map[ext] || 'text';
  };

  // 保存分析结果
  const saveAnalysisResult = useCallback(() => {
    if (!aiAnalysis) return;
    
    // 优先从数据源获取元信息，备用使用状态
    const meta = dataSourceRef.current?.getMeta() || dsMeta;
    if (!meta) return;
    
    const record = {
      type: meta.type,
      // GitHub 项目字段
      githubUrl: meta.type === 'github' ? inputUrl : undefined,
      owner: meta.owner,
      repo: meta.repo,
      // 本地项目字段
      localPath: meta.type === 'local' ? meta.localPath : undefined,
      projectName: meta.type === 'local' ? meta.displayName : undefined,
      // 公共字段
      summary: aiAnalysis.summary,
      mainLanguages: aiAnalysis.mainLanguages,
      techStackTags: aiAnalysis.techStackTags,
      confirmedEntryFile,
      filePaths: allFilePathsRef.current,
      callChainTree: subFunctionAnalysis,
      modules,
      functionModuleMap,
      logs,
      markdownReport: generateMarkdownReport({
        githubUrl: meta.type === 'github' ? inputUrl : '',
        owner: meta.owner || '',
        repo: meta.repo || '',
        summary: aiAnalysis.summary,
        mainLanguages: aiAnalysis.mainLanguages,
        techStackTags: aiAnalysis.techStackTags,
        confirmedEntryFile,
        filePaths: allFilePathsRef.current,
        callChainTree: subFunctionAnalysis,
        modules,
        functionModuleMap,
        logs,
      }),
    };
    
    saveProject(record);
    addLog('保存记录', '分析结果已保存到本地', null, 'success');
  }, [aiAnalysis, confirmedEntryFile, subFunctionAnalysis, modules, functionModuleMap, logs, inputUrl, dsMeta]);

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
          {dsMeta?.type === 'local' ? (
            <FolderOpen size={24} className="text-emerald-400" />
          ) : (
            <Github size={24} />
          )}
          <span>RepoLens</span>
          {dsMeta && (
            <span className="ml-2 text-sm text-zinc-400 font-normal">
              {dsMeta.displayName}
            </span>
          )}
          {historyRecord && (
            <span className="ml-2 px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-xs rounded-full border border-emerald-500/20 flex items-center">
              <History size={10} className="mr-1" />
              历史记录
            </span>
          )}
          {dsMeta?.type === 'local' && (
            <span className="ml-2 px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-xs rounded-full border border-emerald-500/20 flex items-center">
              <FolderOpen size={10} className="mr-1" />
              本地
            </span>
          )}
        </div>
        
        <div className="ml-auto flex items-center space-x-3 text-sm">
          {aiAnalysis && dsMeta?.type === 'github' && !historyRecord && (
            <button 
              onClick={saveAnalysisResult}
              className="flex items-center px-3 py-1.5 rounded-md transition-colors text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              title="保存分析结果"
            >
              <Save size={16} className="mr-1.5" />
              保存
            </button>
          )}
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
          <button 
            onClick={() => setShowSettings(true)} 
            className="flex items-center px-3 py-1.5 rounded-md transition-colors text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800"
            title="设置"
          >
            <Settings size={16} className="mr-1.5" />
            设置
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
                placeholder={dsMeta?.type === 'local' ? '本地项目路径' : 'https://github.com/...'}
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

          <ActivityLog logs={logs} aiStats={aiStats} />
          
          {/* Workflow Status */}
          {(workflowStatus !== 'idle' || isAnalyzingModules) && (
            <div className="mt-4 p-3 bg-zinc-900/50 border border-zinc-800/50 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">工作流状态</span>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                  workflowStatus === 'completed' ? 'bg-emerald-500/10 text-emerald-400' :
                  workflowStatus === 'error' ? 'bg-red-500/10 text-red-400' :
                  'bg-blue-500/10 text-blue-400'
                }`}>
                  {isAnalyzingModules ? '正在划分模块' : WORKFLOW_STATUS_LABELS[workflowStatus]}
                </span>
              </div>
              
              {workflowStatus !== 'completed' && workflowStatus !== 'error' && (
                <div className="flex items-center space-x-2 text-xs text-zinc-500">
                  <Loader2 size={12} className="animate-spin" />
                  <span>处理中...</span>
                </div>
              )}
              
              <div className="mt-2 flex flex-wrap gap-1">
                {['loading_tree', 'analyzing_structure', 'verifying_entry', 'analyzing_functions', 'analyzing_modules'].map((step, index) => {
                  const stepLabels: Record<string, string> = {
                    loading_tree: '文件树',
                    analyzing_structure: '结构分析',
                    verifying_entry: '入口验证',
                    analyzing_functions: '函数分析',
                    analyzing_modules: '模块划分',
                  };
                  const isActive = workflowStatus === step;
                  const isCompleted = [
                    'loading_tree', 'analyzing_structure', 'verifying_entry', 'analyzing_functions', 'analyzing_modules'
                  ].indexOf(step) < [
                    'loading_tree', 'analyzing_structure', 'verifying_entry', 'analyzing_functions', 'analyzing_modules'
                  ].indexOf(workflowStatus);
                  
                  return (
                    <span
                      key={step}
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        isCompleted ? 'bg-emerald-500/10 text-emerald-400' :
                        isActive ? 'bg-blue-500/10 text-blue-400' :
                        'bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {stepLabels[step]}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
          
          {/* Module List */}
          {modules.length > 0 && (
            <div className="mt-4 border-t border-zinc-800/50 pt-4">
              <div className="flex items-center space-x-2 mb-3 text-zinc-300">
                <Package size={16} className="text-cyan-400" />
                <h2 className="font-semibold text-sm uppercase tracking-wider">功能模块</h2>
                <span className="text-xs text-zinc-500">({modules.length})</span>
              </div>
              
              <div className="space-y-2">
                <button
                  onClick={() => setSelectedModuleId(null)}
                  className={`w-full text-left p-2 rounded-lg transition-colors text-sm ${
                    selectedModuleId === null 
                      ? 'bg-zinc-800 border border-zinc-700' 
                      : 'hover:bg-zinc-900/50 border border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-300">全部模块</span>
                    <span className="text-xs text-zinc-500">
                      {modules.reduce((sum, m) => sum + m.functionIds.length, 0)} 个函数
                    </span>
                  </div>
                </button>
                
                {modules.map((module) => {
                  const colorInfo = MODULE_COLORS.find(c => c.name === module.color) || MODULE_COLORS[0];
                  const isSelected = selectedModuleId === module.id;
                  
                  return (
                    <button
                      key={module.id}
                      onClick={() => setSelectedModuleId(isSelected ? null : module.id)}
                      className={`w-full text-left p-2 rounded-lg transition-colors text-sm ${
                        isSelected 
                          ? 'bg-zinc-800 border border-zinc-700' 
                          : 'hover:bg-zinc-900/50 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className={`w-3 h-3 rounded ${colorInfo.bg} ${colorInfo.border} border`}></span>
                          <span className="text-zinc-200">{module.name}</span>
                        </div>
                        <span className={`text-xs ${colorInfo.text}`}>
                          {module.functionIds.length} 个函数
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-1 line-clamp-1">{module.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* AI Analysis Section */}
          <div className="mt-4 border-t border-zinc-800/50 pt-4">
            <div className="flex items-center space-x-2 mb-4 text-zinc-300">
              <Sparkles size={18} className="text-purple-400" />
              <h2 className="font-semibold text-sm uppercase tracking-wider">AI 洞察</h2>
            </div>

            {isAnalyzing ? (
              <div className="flex flex-col items-center justify-center py-8 text-zinc-500">
                <Loader2 size={24} className="animate-spin mb-3 text-purple-500" />
                <span className="text-sm text-center">正在分析仓库结构...<br/>这可能需要较长时间。</span>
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

                {/* Framework Bridge Info */}
                {frameworkInfo && (
                  <div>
                    <div className="flex items-center text-zinc-400 mb-2">
                      <Zap size={14} className="mr-1.5 text-purple-400" />
                      <span className="font-medium">框架检测</span>
                    </div>
                    <div className="bg-purple-500/10 border border-purple-500/20 p-3 rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-purple-300 font-medium text-sm">{frameworkInfo.displayName}</span>
                        {isBridged && (
                          <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-xs">
                            桥接模式
                          </span>
                        )}
                      </div>
                      {isBridged && bridgeEntryPoints.length > 0 && (
                        <div className="text-xs text-zinc-400">
                          发现 {bridgeEntryPoints.length} 个业务入口点
                          <div className="mt-2 flex flex-wrap gap-1">
                            {bridgeEntryPoints.slice(0, 5).map(ep => (
                              ep.route && (
                                <span key={ep.id} className="px-1.5 py-0.5 bg-zinc-700/50 rounded text-[10px] font-mono">
                                  {ep.route.httpMethod} {ep.route.path}
                                </span>
                              )
                            ))}
                            {bridgeEntryPoints.length > 5 && (
                              <span className="text-[10px] text-zinc-500">
                                +{bridgeEntryPoints.length - 5} 更多
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="text-[10px] text-zinc-500 mt-2">
                        置信度: {Math.round(frameworkInfo.confidence * 100)}%
                      </div>
                    </div>
                  </div>
                )}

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

                {/* Analysis Progress */}
                {(isAnalyzingSubFunctions || subFunctionAnalysis) && (
                  <div>
                    <div className="flex items-center text-zinc-400 mb-2">
                      <BarChart3 size={14} className="mr-1.5" />
                      <span className="font-medium">函数调用链分析</span>
                    </div>
                    
                    {isAnalyzingSubFunctions ? (
                      <div className="bg-blue-500/10 border border-blue-500/20 p-3 rounded-lg">
                        <div className="flex items-center text-blue-400 mb-2">
                          <Loader2 size={14} className="animate-spin mr-2" />
                          <span className="text-xs">正在递归分析...</span>
                        </div>
                        {analysisProgress && (
                          <div className="text-xs text-zinc-400">
                            已分析: {analysisProgress.count} 个函数
                            <br />
                            当前: {analysisProgress.current}
                          </div>
                        )}
                      </div>
                    ) : subFunctionAnalysis && (
                      <div className="bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-lg">
                        <div className="flex items-center text-emerald-400 mb-2">
                          <CheckCircle size={14} className="mr-1.5" />
                          <span className="text-xs font-semibold">递归分析完成</span>
                        </div>
                        <div className="text-xs text-zinc-400">
                          总节点数: {getAnalysisStats(subFunctionAnalysis).totalNodes}
                          <br />
                          最大深度: {getAnalysisStats(subFunctionAnalysis).maxDepthReached}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-dashed border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center text-zinc-500 text-sm text-center">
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
                  输入有效的项目路径以查看文件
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
                highlightLine={highlightLine}
              />
            )}
          </div>
        )}

        {/* Column 4: Panorama */}
        {showPanorama && (
          <div className="flex-1 bg-zinc-900 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-10 bg-zinc-900/80 backdrop-blur-sm border-b border-zinc-800 z-10 flex items-center px-4">
              <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                函数调用链全景图
              </span>
              {isAnalyzingSubFunctions && analysisProgress && (
                <div className="ml-3 flex items-center text-blue-400 text-xs">
                  <Loader2 size={12} className="animate-spin mr-1.5" />
                  已分析 {analysisProgress.count} 个函数
                </div>
              )}
            </div>
            <div className="pt-10 h-full">
              <Panorama 
                data={subFunctionAnalysis} 
                entryFilePath={confirmedEntryFile?.path || ''} 
                modules={modules}
                functionModuleMap={functionModuleMap}
                selectedModuleId={selectedModuleId}
                onNodeClick={handlePanoramaNodeClick}
              />
            </div>
          </div>
        )}

      </div>
      
      {/* Settings Modal */}
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        onSettingsChange={(settings) => setCurrentSettings(settings)}
      />
    </div>
  );
};
