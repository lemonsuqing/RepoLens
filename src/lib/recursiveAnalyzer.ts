import {
  RecursiveAnalysisNode,
  RecursiveAnalysisConfig as AIRecursiveAnalysisConfig,
  FunctionLocationResult,
  analyzeFunctionCalls,
  guessFunctionFile,
  findFunctionInContent,
  isSystemFunction,
  getMaxRecursionDepth,
  SubFunctionInfo,
  BusinessEntryPoint,
  FrameworkInfo,
} from './ai';

// 重新导出类型
export type RecursiveAnalysisConfig = AIRecursiveAnalysisConfig;
export type { RecursiveAnalysisNode, FunctionLocationResult, SubFunctionInfo, BusinessEntryPoint, FrameworkInfo } from './ai';

/**
 * 生成唯一ID
 */
function generateId(): string {
  return Math.random().toString(36).substring(2, 9);
}

/**
 * 获取文件的语言类型
 */
function getLanguageFromPath(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const languageMap: Record<string, string> = {
    'js': 'javascript',
    'jsx': 'javascript',
    'ts': 'typescript',
    'tsx': 'typescript',
    'py': 'python',
    'go': 'go',
    'java': 'java',
    'kt': 'kotlin',
    'rs': 'rust',
    'php': 'php',
    'rb': 'ruby',
    'c': 'c',
    'cpp': 'cpp',
    'h': 'c',
    'hpp': 'cpp',
    'cs': 'csharp',
    'swift': 'swift',
  };
  return languageMap[ext] || ext;
}

/**
 * 三阶段函数定位策略
 */
async function locateFunction(
  functionName: string,
  guessedFile: string,
  parentFilePath: string,
  config: RecursiveAnalysisConfig,
  allFilePaths: string[],
  mainLanguages: string[],
  githubUrl: string,
  summary: string
): Promise<FunctionLocationResult> {
  const language = getLanguageFromPath(parentFilePath);
  
  // 阶段1: 在上级调用函数所在文件中搜索
  try {
    const parentContent = await config.fetchFileContent(parentFilePath);
    const found = findFunctionInContent(parentContent, functionName, language);
    if (found) {
      return {
        found: true,
        filePath: parentFilePath,
        content: found.content,
        startLine: found.startLine,
        endLine: found.endLine,
        method: 'same_file',
      };
    }
  } catch (e) {
    // 忽略错误，继续下一阶段
  }

  // 阶段2: 使用 AI 猜测文件位置
  let targetFile = guessedFile;
  if (!targetFile || targetFile === 'unknown') {
    targetFile = await guessFunctionFile(functionName, allFilePaths, mainLanguages);
  }

  if (targetFile) {
    try {
      const fileContent = await config.fetchFileContent(targetFile);
      const language = getLanguageFromPath(targetFile);
      const found = findFunctionInContent(fileContent, functionName, language);
      if (found) {
        return {
          found: true,
          filePath: targetFile,
          content: found.content,
          startLine: found.startLine,
          endLine: found.endLine,
          method: 'ai_guess',
        };
      }
    } catch (e) {
      // 忽略错误，继续下一阶段
    }
  }

  // 阶段3: 在项目中搜索
  if (config.searchInRepo) {
    try {
      // 生成搜索模式
      const patterns = generateSearchPatterns(functionName, mainLanguages);
      
      for (const pattern of patterns) {
        const matchingFiles = await config.searchInRepo(pattern);
        
        for (const file of matchingFiles.slice(0, 5)) { // 限制搜索文件数
          try {
            const fileContent = await config.fetchFileContent(file);
            const language = getLanguageFromPath(file);
            const found = findFunctionInContent(fileContent, functionName, language);
            if (found) {
              return {
                found: true,
                filePath: file,
                content: found.content,
                startLine: found.startLine,
                endLine: found.endLine,
                method: 'search',
              };
            }
          } catch (e) {
            continue;
          }
        }
      }
    } catch (e) {
      // 忽略搜索错误
    }
  }

  return {
    found: false,
    method: 'not_found',
  };
}

/**
 * 生成用于搜索的正则表达式模式字符串
 */
function generateSearchPatterns(functionName: string, languages: string[]): string[] {
  const patterns: string[] = [];
  const escapedName = functionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  
  // 处理 ClassName::FunctionName 格式
  const classMethodMatch = functionName.match(/^(.+)::(.+)$/);
  const className = classMethodMatch ? classMethodMatch[1] : null;
  const methodName = classMethodMatch ? classMethodMatch[2] : functionName;
  const escapedMethodName = methodName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  
  if (languages.some(l => ['javascript', 'typescript', 'jsx', 'tsx'].includes(l.toLowerCase()))) {
    patterns.push(`function\\s+${escapedName}\\s*\\(`);
    patterns.push(`const\\s+${escapedName}\\s*=`);
    patterns.push(`${escapedName}\\s*=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[a-zA-Z_$][\\w$]*)\\s*=>`);
  }
  
  if (languages.some(l => l.toLowerCase() === 'python')) {
    patterns.push(`def\\s+${escapedName}\\s*\\(`);
  }
  
  if (languages.some(l => l.toLowerCase() === 'go')) {
    patterns.push(`func\\s+(?:\\([^)]+\\)\\s*)?${escapedName}\\s*\\(`);
  }
  
  if (languages.some(l => ['java', 'kotlin'].includes(l.toLowerCase()))) {
    // Java 类方法搜索
    if (className) {
      patterns.push(`class\\s+${className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      patterns.push(`${escapedMethodName}\\s*\\([^)]*\\)\\s*\\{`);
    } else {
      patterns.push(`(?:public|private|protected)?\\s*(?:static\\s+)?(?:[a-zA-Z<>]+\\s+)?${escapedName}\\s*\\(`);
    }
  }
  
  // 通用模式
  patterns.push(`${escapedName}\\s*\\([^)]*\\)\\s*{`);
  
  return patterns;
}

/**
 * 递归分析函数调用链
 */
export async function recursiveAnalyze(
  functionName: string,
  filePath: string,
  fileContent: string,
  depth: number,
  config: RecursiveAnalysisConfig,
  allFilePaths: string[],
  mainLanguages: string[],
  githubUrl: string,
  summary: string,
  parentNodeId?: string
): Promise<RecursiveAnalysisNode> {
  const nodeId = generateId();
  const maxDepth = config.maxDepth || getMaxRecursionDepth();
  
  // 创建当前节点
  const node: RecursiveAnalysisNode = {
    id: nodeId,
    functionName,
    filePath,
    description: '',
    drillDown: depth === 0 ? 1 : 0,
    depth,
    status: 'pending',
    children: [],
  };

  // 检查是否超过最大深度
  if (depth > maxDepth) {
    node.status = 'skipped';
    node.statusReason = `已达到最大递归深度 ${maxDepth}`;
    config.onProgress?.(node, 'skipped_max_depth');
    return node;
  }

  // 检查是否为系统函数
  if (isSystemFunction(functionName)) {
    node.status = 'skipped';
    node.statusReason = '系统函数或库函数';
    config.onProgress?.(node, 'skipped_system_function');
    return node;
  }

  node.status = 'analyzing';
  config.onProgress?.(node, 'start_analyzing');

  try {
    // 分析当前函数的子函数调用
    const analysisResult = await analyzeFunctionCalls(
      githubUrl,
      summary,
      functionName,
      filePath,
      fileContent,
      allFilePaths
    );

    // 检测是否是 AI 响应解析失败
    const isParseFailed = analysisResult.result.entryFunction.description === 'AI 响应解析失败' ||
                          analysisResult.result.entryFunction.description.includes('解析失败');
    
    if (isParseFailed) {
      node.description = 'AI 响应解析失败，请查看控制台了解详情';
      node.status = 'error';
      node.statusReason = 'AI 返回的 JSON 格式无法解析，可能是响应被截断或格式错误';
      config.onProgress?.(node, 'error');
      console.warn('AI 响应解析失败，原始响应:', analysisResult.rawResponse?.substring(0, 500));
      return node;
    }

    node.description = analysisResult.result.entryFunction.description;
    node.status = 'completed';
    config.onProgress?.(node, 'analysis_complete');

    // 处理子函数（跳过 drillDown === -1 的函数以节省 token）
    const subFunctions = analysisResult.result.subFunctions;
    
    for (const subFn of subFunctions) {
      // 跳过无需分析的函数，不添加到结果中
      if (subFn.drillDown === -1) {
        continue;
      }

      // 检查是否为系统函数
      if (isSystemFunction(subFn.name)) {
        const childNode: RecursiveAnalysisNode = {
          id: generateId(),
          functionName: subFn.name,
          filePath: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
          depth: depth + 1,
          status: 'skipped',
          statusReason: '系统函数或库函数',
          children: [],
        };
        node.children.push(childNode);
        config.onProgress?.(childNode, 'skipped_system_function');
        continue;
      }

      // 定位子函数
      const locationResult = await locateFunction(
        subFn.name,
        subFn.file,
        filePath,
        config,
        allFilePaths,
        mainLanguages,
        githubUrl,
        summary
      );

      if (!locationResult.found) {
        const childNode: RecursiveAnalysisNode = {
          id: generateId(),
          functionName: subFn.name,
          filePath: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
          depth: depth + 1,
          status: 'skipped',
          statusReason: '无法找到函数定义位置',
          children: [],
        };
        node.children.push(childNode);
        config.onProgress?.(childNode, 'skipped_not_found');
        continue;
      }

      // 递归分析子函数
      const childNode = await recursiveAnalyze(
        subFn.name,
        locationResult.filePath!,
        locationResult.content!,
        depth + 1,
        config,
        allFilePaths,
        mainLanguages,
        githubUrl,
        summary,
        nodeId
      );
      
      childNode.filePath = locationResult.filePath!;
      childNode.description = subFn.description;
      childNode.drillDown = subFn.drillDown;
      
      node.children.push(childNode);
    }

  } catch (error: any) {
    node.status = 'error';
    node.statusReason = error.message || '分析失败';
    config.onProgress?.(node, 'error');
  }

  return node;
}

/**
 * 桥接模式递归分析配置
 */
export interface BridgeAnalysisConfig extends RecursiveAnalysisConfig {
  frameworkInfo: FrameworkInfo;
}

/**
 * 执行桥接模式的递归分析
 * 从框架的入口点（如 Controller）开始追踪调用链
 */
export async function bridgedRecursiveAnalyze(
  entryPoints: BusinessEntryPoint[],
  config: BridgeAnalysisConfig,
  allFilePaths: string[],
  mainLanguages: string[],
  githubUrl: string,
  summary: string
): Promise<RecursiveAnalysisNode> {
  const maxDepth = config.maxDepth || getMaxRecursionDepth();
  
  // 创建虚拟根节点，代表框架入口
  const rootNode: RecursiveAnalysisNode = {
    id: 'bridge-root',
    functionName: config.frameworkInfo.displayName,
    filePath: '',
    description: `通过框架桥接发现 ${entryPoints.length} 个业务入口点`,
    drillDown: 1,
    depth: 0,
    status: 'completed',
    children: [],
    isBridgedEntry: true,
    bridgeType: 'controller',
  };

  // 处理每个入口点（限制并发数）
  const batchSize = 3;
  
  for (let i = 0; i < entryPoints.length; i += batchSize) {
    const batch = entryPoints.slice(i, i + batchSize);
    
    const batchResults = await Promise.all(
      batch.map(async (entryPoint) => {
        return analyzeBridgeEntryPoint(
          entryPoint,
          config,
          allFilePaths,
          mainLanguages,
          githubUrl,
          summary,
          maxDepth
        );
      })
    );

    rootNode.children.push(...batchResults);
  }

  return rootNode;
}

/**
 * 分析单个桥接入口点
 */
async function analyzeBridgeEntryPoint(
  entryPoint: BusinessEntryPoint,
  config: RecursiveAnalysisConfig,
  allFilePaths: string[],
  mainLanguages: string[],
  githubUrl: string,
  summary: string,
  maxDepth: number
): Promise<RecursiveAnalysisNode> {
  try {
    // 获取入口点所在文件的内容
    const fileContent = await config.fetchFileContent(entryPoint.filePath);
    const language = getLanguageFromPath(entryPoint.filePath);
    
    // 创建入口节点
    const entryNode: RecursiveAnalysisNode = {
      id: entryPoint.id,
      functionName: entryPoint.functionName,
      filePath: entryPoint.filePath,
      description: entryPoint.description || entryPoint.functionName,
      drillDown: 1,
      depth: 1,
      status: 'analyzing',
      children: [],
      startLine: entryPoint.startLine,
      endLine: entryPoint.endLine,
      route: entryPoint.route,
      isBridgedEntry: true,
      bridgeType: entryPoint.bridgeType || 'controller',
      className: entryPoint.className,
    };

    config.onProgress?.(entryNode, 'start_analyzing');

    // 提取函数体内容
    let functionContent = fileContent;
    
    if (entryPoint.startLine && entryPoint.endLine) {
      // 使用行号提取函数体
      const lines = fileContent.split('\n');
      const startIdx = Math.max(0, entryPoint.startLine - 1);
      const endIdx = Math.min(lines.length, entryPoint.endLine);
      functionContent = lines.slice(startIdx, endIdx).join('\n');
    } else {
      // 尝试在文件中定位函数
      const found = findFunctionInContent(fileContent, entryPoint.functionName, language);
      if (found) {
        functionContent = found.content;
        entryNode.startLine = found.startLine;
        entryNode.endLine = found.endLine;
      }
    }

    // 分析函数调用
    const analysisResult = await analyzeFunctionCalls(
      githubUrl,
      summary,
      entryPoint.functionName,
      entryPoint.filePath,
      functionContent,
      allFilePaths
    );

    // 检测是否是 AI 响应解析失败
    const isParseFailed = analysisResult.result.entryFunction.description === 'AI 响应解析失败' ||
                          analysisResult.result.entryFunction.description.includes('解析失败');
    
    if (isParseFailed) {
      entryNode.description = 'AI 响应解析失败，请查看控制台了解详情';
      entryNode.status = 'error';
      entryNode.statusReason = 'AI 返回的 JSON 格式无法解析，可能是响应被截断或格式错误';
      config.onProgress?.(entryNode, 'error');
      console.warn('AI 响应解析失败，原始响应:', analysisResult.rawResponse?.substring(0, 500));
      return entryNode;
    }

    entryNode.description = analysisResult.result.entryFunction.description || entryNode.description;
    entryNode.status = 'completed';
    config.onProgress?.(entryNode, 'analysis_complete');

    // 递归分析子函数
    for (const subFn of analysisResult.result.subFunctions) {
      // 跳过无需分析的函数
      if (subFn.drillDown === -1) {
        continue;
      }

      // 检查深度限制
      if (maxDepth < 1) {
        entryNode.children.push({
          id: generateId(),
          functionName: subFn.name,
          filePath: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
          depth: 2,
          status: 'skipped',
          statusReason: '已达到最大递归深度',
          children: [],
        });
        continue;
      }

      // 检查是否为系统函数
      if (isSystemFunction(subFn.name)) {
        entryNode.children.push({
          id: generateId(),
          functionName: subFn.name,
          filePath: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
          depth: 2,
          status: 'skipped',
          statusReason: '系统函数或库函数',
          children: [],
        });
        continue;
      }

      // 定位并递归分析子函数
      const locationResult = await locateFunction(
        subFn.name,
        subFn.file,
        entryPoint.filePath,
        config,
        allFilePaths,
        mainLanguages,
        githubUrl,
        summary
      );

      if (!locationResult.found) {
        entryNode.children.push({
          id: generateId(),
          functionName: subFn.name,
          filePath: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
          depth: 2,
          status: 'skipped',
          statusReason: '无法找到函数定义位置',
          children: [],
        });
        continue;
      }

      // 递归分析
      const childNode = await recursiveAnalyze(
        subFn.name,
        locationResult.filePath!,
        locationResult.content!,
        2,
        config,
        allFilePaths,
        mainLanguages,
        githubUrl,
        summary,
        entryPoint.id
      );

      childNode.filePath = locationResult.filePath!;
      childNode.description = subFn.description;
      childNode.drillDown = subFn.drillDown;
      childNode.startLine = locationResult.startLine;
      childNode.endLine = locationResult.endLine;

      entryNode.children.push(childNode);
    }

    return entryNode;
  } catch (error: any) {
    return {
      id: entryPoint.id,
      functionName: entryPoint.functionName,
      filePath: entryPoint.filePath,
      description: entryPoint.description || '分析失败',
      drillDown: 0,
      depth: 1,
      status: 'error',
      statusReason: error.message || '分析失败',
      children: [],
      route: entryPoint.route,
      isBridgedEntry: true,
      bridgeType: entryPoint.bridgeType || 'controller',
      className: entryPoint.className,
    };
  }
}

/**
 * 将递归分析节点转换为扁平化的子函数列表（用于兼容现有界面）
 */
export function flattenAnalysisTree(
  node: RecursiveAnalysisNode,
  result: SubFunctionInfo[] = []
): SubFunctionInfo[] {
  for (const child of node.children) {
    result.push({
      name: child.functionName,
      file: child.filePath,
      description: child.description,
      drillDown: child.drillDown,
    });
    
    if (child.children.length > 0) {
      flattenAnalysisTree(child, result);
    }
  }
  return result;
}

/**
 * 统计分析结果
 */
export function getAnalysisStats(rootNode: RecursiveAnalysisNode): {
  totalNodes: number;
  analyzedNodes: number;
  skippedNodes: number;
  errorNodes: number;
  maxDepthReached: number;
} {
  let totalNodes = 0;
  let analyzedNodes = 0;
  let skippedNodes = 0;
  let errorNodes = 0;
  let maxDepthReached = 0;

  function traverse(node: RecursiveAnalysisNode) {
    totalNodes++;
    maxDepthReached = Math.max(maxDepthReached, node.depth);
    
    if (node.status === 'completed') analyzedNodes++;
    else if (node.status === 'skipped') skippedNodes++;
    else if (node.status === 'error') errorNodes++;
    
    for (const child of node.children) {
      traverse(child);
    }
  }

  traverse(rootNode);

  return {
    totalNodes,
    analyzedNodes,
    skippedNodes,
    errorNodes,
    maxDepthReached,
  };
}