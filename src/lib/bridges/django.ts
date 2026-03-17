/**
 * Python Django 框架桥接器
 * 
 * 用于检测和分析 Django 项目，从视图函数开始追踪调用链
 * Django 的路由定义在 urls.py，视图函数定义在 views.py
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

// ============ Django 检测器 ============

const djangoDetector: FrameworkDetector = {
  frameworkType: 'python-django',
  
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
    const djangoTags = techStackTags.filter(tag => 
      tag.toLowerCase().includes('django')
    );
    
    if (djangoTags.length > 0) {
      detectedBy.push(`技术栈包含: ${djangoTags.join(', ')}`);
      confidence += 0.5;
    }
    
    // 检查文件路径中的 Django 特征
    const djangoFiles = filePaths.filter(path => 
      /views\.py$/i.test(path) ||
      /urls\.py$/i.test(path) ||
      /settings\.py$/i.test(path) ||
      /models\.py$/i.test(path) ||
      /wsgi\.py$/i.test(path) ||
      /asgi\.py$/i.test(path) ||
      /manage\.py$/i.test(path)
    );
    
    if (djangoFiles.length > 0) {
      detectedBy.push(`发现 ${djangoFiles.length} 个 Django 相关文件`);
      confidence += 0.3;
    }
    
    // 检查是否有 Django 项目结构
    const hasSettings = filePaths.some(p => p.endsWith('settings.py'));
    const hasUrls = filePaths.some(p => p.endsWith('urls.py'));
    const hasViews = filePaths.some(p => p.endsWith('views.py'));
    const hasManage = filePaths.some(p => p.endsWith('manage.py'));
    
    if (hasSettings && hasUrls) {
      detectedBy.push('发现 Django 项目结构 (settings.py + urls.py)');
      confidence += 0.3;
    }
    
    if (hasManage) {
      detectedBy.push('发现 manage.py');
      confidence += 0.2;
    }
    
    // 检查依赖文件
    if (fileContentFetcher) {
      const reqFile = filePaths.find(p => 
        p.endsWith('requirements.txt') || 
        p.endsWith('pyproject.toml')
      );
      if (reqFile) {
        try {
          const content = await fileContentFetcher(reqFile);
          if (content.toLowerCase().includes('django')) {
            detectedBy.push(`依赖文件包含 Django`);
            confidence += 0.3;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 检查 settings.py 内容
    if (fileContentFetcher && hasSettings) {
      const settingsFile = filePaths.find(p => p.endsWith('settings.py'));
      if (settingsFile) {
        try {
          const content = await fileContentFetcher(settingsFile);
          if (content.includes('INSTALLED_APPS') || 
              content.includes('MIDDLEWARE') ||
              content.includes('DJANGO')) {
            detectedBy.push('settings.py 包含 Django 配置');
            confidence += 0.3;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 置信度阈值
    if (confidence >= 0.5) {
      return {
        type: 'python-django',
        name: 'django',
        displayName: 'Django',
        confidence: Math.min(confidence, 1),
        detectedBy,
      };
    }
    
    return null;
  }
};

/**
 * 解析 urls.py 中的路由配置（辅助函数）
 */
function parseDjangoUrlPatterns(content: string, _urlFile: string): Array<{
  path: string;
  viewName: string;
  viewFile?: string;
}> {
  const routes: Array<{ path: string; viewName: string; viewFile?: string }> = [];
  
  // path('articles/', views.article_list, name='article-list')
  // url(r'^articles/$', views.article_list)
  // path('articles/', include('blog.urls'))
  
  const pathRegex = /(?:path|url|re_path)\s*\(\s*['"]([^'"]+)['"]\s*,\s*(\w+(?:\.\w+)?)\s*[,\)]/g;
  let match;
  
  while ((match = pathRegex.exec(content)) !== null) {
    const pathPattern = match[1];
    const viewRef = match[2];
    
    // 清理路径模式
    let cleanPath = pathPattern
      .replace(/\^/g, '')
      .replace(/\$/g, '')
      .replace(/\.\*/g, '*')
      .replace(/\(\?P<\w+>[\w\\]+\)/g, ':param');
    
    // 提取视图名称
    let viewName = viewRef;
    if (viewRef.includes('.')) {
      viewName = viewRef.split('.').pop() || viewRef;
    }
    
    routes.push({
      path: cleanPath,
      viewName,
    });
  }
  
  return routes;
}

// ============ Django 桥接器 ============

const djangoBridge: FrameworkBridge = {
  frameworkType: 'python-django',
  
  async discoverEntryPoints(
    filePaths: string[],
    fetchFileContent: (path: string) => Promise<string>
  ): Promise<BusinessEntryPoint[]> {
    const entryPoints: BusinessEntryPoint[] = [];
    
    // 首先解析 urls.py 获取路由映射
    const urlFiles = filePaths.filter(p => p.endsWith('urls.py'));
    const viewFiles = filePaths.filter(p => p.endsWith('views.py'));
    
    // 构建路由到视图函数的映射
    const routeViewMap: Map<string, { path: string; viewName: string; viewFile: string }> = new Map();
    
    for (const urlFile of urlFiles) {
      try {
        const content = await fetchFileContent(urlFile);
        const routes = parseDjangoUrlPatterns(content, urlFile);
        
        for (const route of routes) {
          if (route.viewName) {
            routeViewMap.set(route.viewName, {
              path: route.path,
              viewName: route.viewName,
              viewFile: route.viewFile || '',
            });
          }
        }
      } catch {
        // 忽略错误
      }
    }
    
    // 从 views.py 提取视图函数
    for (const viewFile of viewFiles) {
      try {
        const content = await fetchFileContent(viewFile);
        const functions = this.extractEntryFunctions(content, viewFile);
        
        // 尝试匹配路由
        for (const func of functions) {
          const viewKey = func.functionName;
          const routeInfo = routeViewMap.get(viewKey);
          
          if (routeInfo) {
            func.route = {
              httpMethod: 'ALL', // Django 视图可能处理多种方法
              path: routeInfo.path,
            };
          }
          
          entryPoints.push(func);
        }
      } catch {
        // 忽略错误
      }
    }
    
    return entryPoints;
  },
  
  parseRouteInfo(fileContent: string, _filePath: string): RouteInfo[] {
    const routes: RouteInfo[] = [];
    
    // Django url() 或 path() 模式
    // path('articles/', views.article_list, name='article-list')
    // url(r'^articles/$', views.article_list)
    // re_path(r'^articles/$', views.article_list)
    
    const pathRegex = /(?:path|url|re_path)\s*\(\s*['"]([^'"]+)['"]\s*,\s*(\w+(?:\.\w+)?)\s*[,\)]/g;
    let match;
    
    while ((match = pathRegex.exec(fileContent)) !== null) {
      const path = match[1];
      // path 可能包含正则表达式，进行简化
      const cleanPath = path.replace(/\^/g, '').replace(/\$/g, '').replace(/\.\*/g, '*');
      
      routes.push({
        httpMethod: 'ALL',
        path: cleanPath,
      });
    }
    
    return routes;
  },
  
  extractEntryFunctions(fileContent: string, filePath: string): BusinessEntryPoint[] {
    const entryPoints: BusinessEntryPoint[] = [];
    const lines = fileContent.split('\n');
    
    // Django 视图函数模式
    // def my_view(request):
    // class MyView(View):
    //   def get(self, request):
    
    // 函数视图
    const funcRegex = /^def\s+(\w+)\s*\(\s*request/gm;
    let match;
    
    while ((match = funcRegex.exec(fileContent)) !== null) {
      const functionName = match[1];
      
      // 计算 startLine
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      
      // 尝试找到函数结束位置
      let endLine = startLine;
      let indent = 0;
      let foundStart = false;
      
      for (let i = startLine - 1; i < lines.length; i++) {
        const line = lines[i];
        
        if (line.trim().startsWith('def ') && !foundStart) {
          indent = line.search(/\S/);
          foundStart = true;
          continue;
        }
        
        if (foundStart) {
          const currentIndent = line.search(/\S/);
          if (line.trim() !== '' && currentIndent <= indent && 
              !line.trim().startsWith('#')) {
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
        description: `Django view: ${functionName}`,
        bridgeType: 'view',
      });
    }
    
    // 类视图 - 提取 HTTP 方法处理函数
    const classRegex = /class\s+(\w+)\s*\([^)]*(?:View|APIView)[^)]*\):/g;
    let classMatch;
    
    while ((classMatch = classRegex.exec(fileContent)) !== null) {
      const className = classMatch[1];
      
      // 计算类开始行
      const beforeClass = fileContent.substring(0, classMatch.index);
      const classStartLine = beforeClass.split('\n').length;
      
      // 查找类内的 HTTP 方法
      const classEnd = fileContent.indexOf('\nclass ', classMatch.index + 1);
      const classContent = classEnd > 0 
        ? fileContent.substring(classMatch.index, classEnd)
        : fileContent.substring(classMatch.index);
      
      const methodRegex = /def\s+(get|post|put|delete|patch)\s*\(\s*self\s*,\s*request/gi;
      let methodMatch;
      
      while ((methodMatch = methodRegex.exec(classContent)) !== null) {
        const methodName = methodMatch[1];
        const httpMethod = methodName.toUpperCase() as HttpMethod;
        
        // 计算方法在原文件中的行号
        const beforeMethod = classContent.substring(0, methodMatch.index);
        const methodOffset = beforeMethod.split('\n').length - 1;
        const startLine = classStartLine + methodOffset;
        
        const functionName = `${className}.${methodName}`;
        
        entryPoints.push({
          id: generateEntryPointId(),
          functionName,
          className,
          filePath,
          startLine,
          route: {
            httpMethod,
            path: '', // 路径需要从 urls.py 匹配
          },
          description: `Django class view: ${functionName}`,
          bridgeType: 'view',
        });
      }
    }
    
    return entryPoints;
  }
};

// ============ 注册检测器和桥接器 ============

registerDetector(djangoDetector);
registerBridge(djangoBridge);

// 导出供其他模块使用
export { djangoDetector, djangoBridge };
