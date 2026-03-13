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
} from './ai';

// 重新导出类型
export type RecursiveAnalysisConfig = AIRecursiveAnalysisConfig;
export type { RecursiveAnalysisNode, FunctionLocationResult, SubFunctionInfo } from './ai';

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
    patterns.push(`(?:public|private|protected)?\\s*(?:static\\s+)?(?:[a-zA-Z<>]+\\s+)?${escapedName}\\s*\\(`);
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

    node.description = analysisResult.result.entryFunction.description;
    node.status = 'completed';
    config.onProgress?.(node, 'analysis_complete');

    // 处理子函数
    const subFunctions = analysisResult.result.subFunctions;
    
    for (const subFn of subFunctions) {
      // 跳过 drillDown = -1 的函数
      if (subFn.drillDown === -1) {
        const childNode: RecursiveAnalysisNode = {
          id: generateId(),
          functionName: subFn.name,
          filePath: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
          depth: depth + 1,
          status: 'skipped',
          statusReason: '标记为无需下钻分析的函数',
          children: [],
        };
        node.children.push(childNode);
        config.onProgress?.(childNode, 'skipped_drill_down');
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
