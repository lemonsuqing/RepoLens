/**
 * Python FastAPI 框架桥接器
 * 
 * 用于检测和分析 FastAPI 项目，从路由函数开始追踪调用链
 */

import {
  FrameworkDetector,
  FrameworkBridge,
  FrameworkInfo,
  FrameworkType,
  BusinessEntryPoint,
  RouteInfo,
  HttpMethod,
  registerDetector,
  registerBridge,
  generateEntryPointId,
  combineRoutePath,
  isFrameworkRelatedFile,
} from '../frameworkBridge';

// ============ FastAPI 检测器 ============

const fastapiDetector: FrameworkDetector = {
  frameworkType: 'python-fastapi',
  
  async detect(
    filePaths: string[],
    techStackTags: string[],
    mainLanguages: string[],
    fileContentFetcher?: (path: string) => Promise<string>
  ): Promise<FrameworkInfo | null> {
    const detectedBy: string[] = [];
    let confidence = 0;
    
    // 检查是否为 Python 项目
    const isPythonProject = mainLanguages.some(
      lang => lang.toLowerCase() === 'python'
    );
    
    if (!isPythonProject) {
      return null;
    }
    
    // 检查技术栈标签
    const fastapiTags = techStackTags.filter(tag => 
      tag.toLowerCase().includes('fastapi')
    );
    
    if (fastapiTags.length > 0) {
      detectedBy.push(`技术栈包含: ${fastapiTags.join(', ')}`);
      confidence += 0.5;
    }
    
    // 检查文件路径中的 FastAPI 特征
    const fastapiFiles = filePaths.filter(path => 
      /main\.py$/i.test(path) ||
      /api\.py$/i.test(path) ||
      /routes?\.py$/i.test(path) ||
      /endpoints?\.py$/i.test(path) ||
      /routers?\//i.test(path)
    );
    
    if (fastapiFiles.length > 0) {
      detectedBy.push(`发现 ${fastapiFiles.length} 个 FastAPI 相关文件`);
      confidence += 0.2;
    }
    
    // 检查依赖文件
    if (fileContentFetcher) {
      const reqFile = filePaths.find(p => 
        p.endsWith('requirements.txt') || 
        p.endsWith('pyproject.toml') ||
        p.endsWith('setup.py') ||
        p.endsWith('poetry.lock')
      );
      if (reqFile) {
        try {
          const content = await fileContentFetcher(reqFile);
          if (content.toLowerCase().includes('fastapi')) {
            detectedBy.push(`依赖文件包含 FastAPI`);
            confidence += 0.4;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 检查是否有 FastAPI 路由装饰器
    if (fileContentFetcher) {
      const mainFile = filePaths.find(p => 
        p.endsWith('main.py') || 
        p.endsWith('api.py')
      );
      if (mainFile) {
        try {
          const content = await fileContentFetcher(mainFile);
          if (content.includes('@router.') || 
              content.includes('@app.') ||
              content.includes('FastAPI(') ||
              content.includes('APIRouter(')) {
            detectedBy.push('发现 FastAPI 路由装饰器或应用初始化');
            confidence += 0.4;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 置信度阈值
    if (confidence >= 0.5) {
      return {
        type: 'python-fastapi',
        name: 'fastapi',
        displayName: 'FastAPI',
        confidence: Math.min(confidence, 1),
        detectedBy,
      };
    }
    
    return null;
  }
};

// ============ FastAPI 桥接器 ============

const fastapiBridge: FrameworkBridge = {
  frameworkType: 'python-fastapi',
  
  async discoverEntryPoints(
    filePaths: string[],
    fetchFileContent: (path: string) => Promise<string>
  ): Promise<BusinessEntryPoint[]> {
    const entryPoints: BusinessEntryPoint[] = [];
    
    // 筛选可能的路由文件
    const routeFiles = filePaths.filter(path => 
      isFrameworkRelatedFile(path, 'python-fastapi') ||
      /\.py$/i.test(path)
    );
    
    // 并行处理文件
    const results = await Promise.all(
      routeFiles.slice(0, 50).map(async (filePath) => {
        try {
          const content = await fetchFileContent(filePath);
          const functions = this.extractEntryFunctions(content, filePath);
          return functions;
        } catch {
          return [];
        }
      })
    );
    
    for (const functions of results) {
      entryPoints.push(...functions);
    }
    
    return entryPoints;
  },
  
  parseRouteInfo(fileContent: string, _filePath: string): RouteInfo[] {
    const routes: RouteInfo[] = [];
    
    // FastAPI 路由装饰器模式
    // @router.get('/path')
    // @app.post('/path')
    // @router.api_route('/path', methods=['GET', 'POST'])
    
    const methodRegex = /@(?:router|app|[\w]+)\.(get|post|put|delete|patch|api_route)\s*\(\s*['"]([^'"]+)['"]/gi;
    let match;
    
    while ((match = methodRegex.exec(fileContent)) !== null) {
      const methodStr = match[1].toLowerCase();
      const path = match[2];
      
      let httpMethod: HttpMethod = 'GET';
      if (methodStr === 'api_route') {
        // 检查 methods 参数
        const contextAfter = fileContent.substring(match.index, match.index + 300);
        const methodsMatch = contextAfter.match(/methods\s*=\s*\[([^\]]+)\]/);
        if (methodsMatch) {
          const m = methodsMatch[1].match(/['"](\w+)['"]/);
          if (m) {
            httpMethod = m[1].toUpperCase() as HttpMethod;
          }
        }
      } else {
        httpMethod = methodStr.toUpperCase() as HttpMethod;
      }
      
      routes.push({
        httpMethod,
        path,
      });
    }
    
    return routes;
  },
  
  extractEntryFunctions(fileContent: string, filePath: string): BusinessEntryPoint[] {
    const entryPoints: BusinessEntryPoint[] = [];
    const lines = fileContent.split('\n');
    
    // 提取路由器前缀（如果有）
    let routerPrefix = '';
    const routerMatch = fileContent.match(/APIRouter\s*\([^)]*prefix\s*=\s*['"]([^'"]+)['"]/);
    if (routerMatch) {
      routerPrefix = routerMatch[1];
    }
    
    // FastAPI 路由装饰器模式
    // @router.get('/path') 或 @app.post('/path')
    const methodRegex = /@(router|app|[\w]+)\.(get|post|put|delete|patch|api_route)\s*\(\s*['"]([^'"]+)['"]([^)]*)\)\s*\n\s*(?:async\s+)?def\s+(\w+)\s*\(/gi;
    
    let match;
    while ((match = methodRegex.exec(fileContent)) !== null) {
      const decoratorName = match[1];
      const methodStr = match[2].toLowerCase();
      const routePath = match[3];
      const additionalParams = match[4];
      const functionName = match[5];
      
      // 计算 startLine
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      
      // 确定 HTTP 方法
      let httpMethod: HttpMethod = 'GET';
      if (methodStr === 'api_route') {
        const methodsMatch = additionalParams.match(/methods\s*=\s*\[([^\]]+)\]/);
        if (methodsMatch) {
          const m = methodsMatch[1].match(/['"](\w+)['"]/);
          if (m) {
            httpMethod = m[1].toUpperCase() as HttpMethod;
          }
        }
      } else {
        httpMethod = methodStr.toUpperCase() as HttpMethod;
      }
      
      const fullPath = combineRoutePath(routerPrefix, routePath);
      
      // 尝试找到函数结束位置
      let endLine = startLine;
      let indent = 0;
      let foundStart = false;
      
      for (let i = startLine - 1; i < lines.length; i++) {
        const line = lines[i];
        
        if (line.trim().match(/^(async\s+)?def\s+/) && !foundStart) {
          indent = line.search(/\S/);
          foundStart = true;
          continue;
        }
        
        if (foundStart) {
          const currentIndent = line.search(/\S/);
          if (line.trim() !== '' && currentIndent <= indent && 
              !line.trim().startsWith('#') &&
              !line.trim().match(/^(async\s+)?def\s+/)) {
            endLine = i;
            break;
          }
          endLine = i + 1;
        }
      }
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        route: {
          httpMethod,
          path: fullPath,
        },
        description: `FastAPI endpoint: ${functionName}`,
        bridgeType: 'endpoint',
      });
    }
    
    return entryPoints;
  }
};

// ============ 注册检测器和桥接器 ============

registerDetector(fastapiDetector);
registerBridge(fastapiBridge);

// 导出供其他模块使用
export { fastapiDetector, fastapiBridge };
