/**
 * 通用 Python WSGI 框架桥接器
 * 
 * 用于检测和分析通过 WSGI 方式启动的 Python 项目
 * 支持 Flask、Django、FastAPI 等 WSGI/ASGI 框架的通用路由发现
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

/**
 * 从装饰器文本中提取 HTTP 方法
 */
function extractHttpMethodFromDecorator(decoratorText: string): HttpMethod {
  if (decoratorText.includes('.get(')) return 'GET';
  if (decoratorText.includes('.post(')) return 'POST';
  if (decoratorText.includes('.put(')) return 'PUT';
  if (decoratorText.includes('.delete(')) return 'DELETE';
  if (decoratorText.includes('.patch(')) return 'PATCH';
  return 'ALL';
}

/**
 * 找到 Python 函数的结束行
 */
function findPythonFunctionEndLine(lines: string[], startLine: number): number {
  let indent = 0;
  let foundStart = false;
  let endLine = startLine;
  
  for (let i = startLine - 1; i < lines.length; i++) {
    const line = lines[i];
    
    // 找到函数定义行
    if (line.trim().match(/^(async\s+)?def\s+/) && !foundStart) {
      indent = line.search(/\S/);
      foundStart = true;
      continue;
    }
    
    if (foundStart) {
      const currentIndent = line.search(/\S/);
      // 空行继续
      if (line.trim() === '' || line.trim().startsWith('#')) {
        endLine = i + 1;
        continue;
      }
      // 检查是否是同级或更低缩进的代码（表示函数结束）
      if (currentIndent <= indent) {
        endLine = i;
        break;
      }
      endLine = i + 1;
    }
  }
  
  return endLine;
}

// ============ WSGI 检测器 ============

const wsgiDetector: FrameworkDetector = {
  frameworkType: 'python-wsgi',
  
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
    
    // 检查 WSGI 配置文件
    const wsgiConfigFiles = filePaths.filter(p => 
      /wsgi\.py$/i.test(p) ||
      /gunicorn\.conf/i.test(p) ||
      /uwsgi\./i.test(p)
    );
    
    if (wsgiConfigFiles.length > 0) {
      detectedBy.push(`发现 WSGI 配置文件: ${wsgiConfigFiles.join(', ')}`);
      confidence += 0.4;
    }
    
    // 检查依赖文件中的 WSGI 服务器
    if (fileContentFetcher) {
      const reqFile = filePaths.find(p => 
        p.endsWith('requirements.txt') || 
        p.endsWith('pyproject.toml') ||
        p.endsWith('setup.py')
      );
      if (reqFile) {
        try {
          const content = await fileContentFetcher(reqFile);
          const wsgiServers = ['gunicorn', 'uwsgi', 'gevent', 'waitress', 'cheroot'];
          const foundServers = wsgiServers.filter(s => 
            content.toLowerCase().includes(s)
          );
          if (foundServers.length > 0) {
            detectedBy.push(`依赖文件包含 WSGI 服务器: ${foundServers.join(', ')}`);
            confidence += 0.3;
          }
        } catch {
          // 忽略读取错误
        }
      }
      
      // 检查 app.py/main.py 中的 application 定义
      const appFiles = filePaths.filter(p => 
        p.endsWith('app.py') || p.endsWith('main.py')
      );
      
      for (const appFile of appFiles.slice(0, 2)) {
        try {
          const content = await fileContentFetcher(appFile);
          // 检查 WSGI application 对象定义
          if (content.includes('application = ') || 
              content.includes('def application(') ||
              (content.includes('app = ') && (
                content.includes('Flask') || 
                content.includes('FastAPI') || 
                content.includes('APIRouter')
              ))) {
            detectedBy.push(`${appFile} 包含 WSGI application 定义`);
            confidence += 0.3;
          }
        } catch {
          // 忽略读取错误
        }
      }
      
      // 检查 wsgi.py 内容
      const wsgiFile = filePaths.find(p => p.endsWith('wsgi.py'));
      if (wsgiFile) {
        try {
          const content = await fileContentFetcher(wsgiFile);
          if (content.includes('application') || content.includes('WSGI')) {
            detectedBy.push('wsgi.py 定义了 WSGI application');
            confidence += 0.3;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 如果检测到具体的框架，降低 WSGI 通用检测的优先级
    const hasSpecificFramework = techStackTags.some(tag => 
      tag.toLowerCase().includes('flask') ||
      tag.toLowerCase().includes('django') ||
      tag.toLowerCase().includes('fastapi')
    );
    
    if (hasSpecificFramework) {
      confidence *= 0.5; // 降低置信度，让具体框架检测器优先
    }
    
    // 置信度阈值
    if (confidence >= 0.4) {
      return {
        type: 'python-wsgi',
        name: 'wsgi',
        displayName: 'WSGI Application',
        confidence: Math.min(confidence, 1),
        detectedBy,
        wsgiEnabled: true,
      };
    }
    
    return null;
  }
};

// ============ WSGI 桥接器 ============

const wsgiBridge: FrameworkBridge = {
  frameworkType: 'python-wsgi',
  
  async discoverEntryPoints(
    filePaths: string[],
    fetchFileContent: (path: string) => Promise<string>
  ): Promise<BusinessEntryPoint[]> {
    const entryPoints: BusinessEntryPoint[] = [];
    
    // 筛选可能的路由文件
    const routeFiles = filePaths.filter(path => 
      isFrameworkRelatedFile(path, 'python-wsgi') ||
      /\.py$/i.test(path)
    );
    
    // 并行处理文件
    const results = await Promise.all(
      routeFiles.slice(0, 80).map(async (filePath) => {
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
    
    // Flask 风格路由
    const flaskPattern = /@(?:app|bp|[\w]+)\.(?:route|get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/g;
    let match;
    
    while ((match = flaskPattern.exec(fileContent)) !== null) {
      routes.push({
        httpMethod: extractHttpMethodFromDecorator(match[0]),
        path: match[1],
      });
    }
    
    // FastAPI 风格路由
    const fastapiPattern = /@(?:router|app|[\w]+)\.(get|post|put|delete|patch|api_route)\s*\(\s*['"]([^'"]+)['"]/gi;
    
    while ((match = fastapiPattern.exec(fileContent)) !== null) {
      const methodStr = match[1].toLowerCase();
      let httpMethod: HttpMethod = 'GET';
      if (methodStr !== 'api_route') {
        httpMethod = methodStr.toUpperCase() as HttpMethod;
      }
      
      routes.push({
        httpMethod,
        path: match[2],
      });
    }
    
    // Django 风格路由
    const djangoPattern = /(?:path|url|re_path)\s*\(\s*['"]([^'"]+)['"]/g;
    
    while ((match = djangoPattern.exec(fileContent)) !== null) {
      routes.push({
        httpMethod: 'ALL',
        path: match[1].replace(/\^/g, '').replace(/\$/g, ''),
      });
    }
    
    // Bottle 风格路由
    const bottlePattern = /@route\s*\(\s*['"]([^'"]+)['"]\s*,\s*(?:method\s*=\s*)?['"](\w+)['"]/gi;
    
    while ((match = bottlePattern.exec(fileContent)) !== null) {
      routes.push({
        httpMethod: match[2].toUpperCase() as HttpMethod,
        path: match[1],
      });
    }
    
    return routes;
  },
  
  extractEntryFunctions(fileContent: string, filePath: string): BusinessEntryPoint[] {
    const entryPoints: BusinessEntryPoint[] = [];
    const lines = fileContent.split('\n');
    
    // ========== Flask 风格路由 ==========
    
    // 提取蓝图前缀
    let blueprintPrefix = '';
    const blueprintMatch = fileContent.match(/Blueprint\s*\([^)]*url_prefix\s*=\s*['"]([^'"]+)['"]/);
    if (blueprintMatch) {
      blueprintPrefix = blueprintMatch[1];
    }
    
    // @app.route('/path') def func():
    const flaskRouteRegex = /@(?:app|bp|[\w]+)\.route\s*\(\s*['"]([^'"]+)['"]([^)]*)\)\s*(?:\n\s*)*(?:async\s+)?def\s+(\w+)\s*\(/g;
    let match;
    
    while ((match = flaskRouteRegex.exec(fileContent)) !== null) {
      const routePath = match[1];
      const methodsPart = match[2];
      const functionName = match[3];
      
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      
      let httpMethod: HttpMethod = 'GET';
      const methodsMatch = methodsPart.match(/methods\s*=\s*\[([^\]]+)\]/);
      if (methodsMatch) {
        const m = methodsMatch[1].match(/['"](\w+)['"]/);
        if (m) httpMethod = m[1].toUpperCase() as HttpMethod;
      }
      
      const endLine = findPythonFunctionEndLine(lines, startLine);
      const fullPath = combineRoutePath(blueprintPrefix, routePath);
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        route: { httpMethod, path: fullPath },
        description: `Flask route: ${functionName}`,
        bridgeType: 'route',
      });
    }
    
    // @app.get('/path') def func():
    const flaskMethodRegex = /@(?:app|bp|[\w]+)\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]\s*\)\s*(?:\n\s*)*(?:async\s+)?def\s+(\w+)\s*\(/gi;
    
    while ((match = flaskMethodRegex.exec(fileContent)) !== null) {
      const httpMethod = match[1].toUpperCase() as HttpMethod;
      const routePath = match[2];
      const functionName = match[3];
      
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      const endLine = findPythonFunctionEndLine(lines, startLine);
      const fullPath = combineRoutePath(blueprintPrefix, routePath);
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        route: { httpMethod, path: fullPath },
        description: `Flask route: ${functionName}`,
        bridgeType: 'route',
      });
    }
    
    // ========== FastAPI 风格路由 ==========
    
    // 提取路由器前缀
    let routerPrefix = '';
    const routerMatch = fileContent.match(/APIRouter\s*\([^)]*prefix\s*=\s*['"]([^'"]+)['"]/);
    if (routerMatch) {
      routerPrefix = routerMatch[1];
    }
    
    // @router.get('/path') async def func():
    const fastapiRegex = /@(?:router|app|[\w]+)\.(get|post|put|delete|patch|api_route)\s*\(\s*['"]([^'"]+)['"]([^)]*)\)\s*(?:\n\s*)*(?:async\s+)?def\s+(\w+)\s*\(/gi;
    
    while ((match = fastapiRegex.exec(fileContent)) !== null) {
      const methodStr = match[1].toLowerCase();
      const routePath = match[2];
      const additionalParams = match[3];
      const functionName = match[4];
      
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      const endLine = findPythonFunctionEndLine(lines, startLine);
      
      let httpMethod: HttpMethod = 'GET';
      if (methodStr === 'api_route') {
        const methodsMatch = additionalParams.match(/methods\s*=\s*\[([^\]]+)\]/);
        if (methodsMatch) {
          const m = methodsMatch[1].match(/['"](\w+)['"]/);
          if (m) httpMethod = m[1].toUpperCase() as HttpMethod;
        }
      } else {
        httpMethod = methodStr.toUpperCase() as HttpMethod;
      }
      
      const fullPath = combineRoutePath(routerPrefix, routePath);
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        route: { httpMethod, path: fullPath },
        description: `FastAPI endpoint: ${functionName}`,
        bridgeType: 'endpoint',
      });
    }
    
    // ========== Django 风格视图 ==========
    
    // 函数视图: def my_view(request):
    const djangoViewRegex = /^def\s+(\w+)\s*\(\s*request(?:\s*,|)\s*\)/gm;
    
    while ((match = djangoViewRegex.exec(fileContent)) !== null) {
      const functionName = match[1];
      
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      const endLine = findPythonFunctionEndLine(lines, startLine);
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        description: `Django view: ${functionName}`,
        bridgeType: 'view',
      });
    }
    
    // 类视图: class MyView(View):
    const djangoClassRegex = /class\s+(\w+)\s*\([^)]*(?:View|APIView)[^)]*\):/g;
    let classMatch;
    
    while ((classMatch = djangoClassRegex.exec(fileContent)) !== null) {
      const className = classMatch[1];
      const beforeClass = fileContent.substring(0, classMatch.index);
      const classStartLine = beforeClass.split('\n').length;
      
      // 查找类内容
      const classEnd = fileContent.indexOf('\nclass ', classMatch.index + 1);
      const classContent = classEnd > 0 
        ? fileContent.substring(classMatch.index, classEnd)
        : fileContent.substring(classMatch.index);
      
      // 提取 HTTP 方法处理函数
      const methodRegex = /def\s+(get|post|put|delete|patch)\s*\(\s*self\s*,\s*request/gi;
      let methodMatch;
      
      while ((methodMatch = methodRegex.exec(classContent)) !== null) {
        const methodName = methodMatch[1];
        const httpMethod = methodName.toUpperCase() as HttpMethod;
        
        const beforeMethod = classContent.substring(0, methodMatch.index);
        const methodOffset = beforeMethod.split('\n').length - 1;
        const startLine = classStartLine + methodOffset;
        
        entryPoints.push({
          id: generateEntryPointId(),
          functionName: `${className}.${methodName}`,
          className,
          filePath,
          startLine,
          route: { httpMethod, path: '' },
          description: `Django class view: ${className}.${methodName}`,
          bridgeType: 'view',
        });
      }
    }
    
    // ========== Bottle 风格路由 ==========
    
    const bottleRegex = /@route\s*\(\s*['"]([^'"]+)['"]\s*,\s*(?:method\s*=\s*)?['"](\w+)['"]\s*\)\s*(?:\n\s*)*(?:async\s+)?def\s+(\w+)\s*\(/gi;
    
    while ((match = bottleRegex.exec(fileContent)) !== null) {
      const routePath = match[1];
      const httpMethod = match[2].toUpperCase() as HttpMethod;
      const functionName = match[3];
      
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      const endLine = findPythonFunctionEndLine(lines, startLine);
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        route: { httpMethod, path: routePath },
        description: `Bottle route: ${functionName}`,
        bridgeType: 'route',
      });
    }
    
    // ========== Pyramid 风格路由 ==========
    
    // @view_config(route_name='...')
    const pyramidRegex = /@view_config\s*\([^)]*route_name\s*=\s*['"]([^'"]+)['"][^)]*\)\s*(?:\n\s*)*(?:async\s+)?def\s+(\w+)\s*\(/g;
    
    while ((match = pyramidRegex.exec(fileContent)) !== null) {
      const routeName = match[1];
      const functionName = match[2];
      
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      const endLine = findPythonFunctionEndLine(lines, startLine);
      
      entryPoints.push({
        id: generateEntryPointId(),
        functionName,
        filePath,
        startLine,
        endLine,
        route: { httpMethod: 'ALL', path: `route:${routeName}` },
        description: `Pyramid view: ${functionName}`,
        bridgeType: 'view',
      });
    }
    
    return entryPoints;
  },
};

// ============ 注册检测器和桥接器 ============

registerDetector(wsgiDetector);
registerBridge(wsgiBridge);

// 导出供其他模块使用
export { wsgiDetector, wsgiBridge };