/**
 * Python Flask 框架桥接器
 * 
 * 用于检测和分析 Flask 项目，从路由函数开始追踪调用链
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

// ============ Flask 检测器 ============

const flaskDetector: FrameworkDetector = {
  frameworkType: 'python-flask',
  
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
    const flaskTags = techStackTags.filter(tag => 
      tag.toLowerCase().includes('flask')
    );
    
    if (flaskTags.length > 0) {
      detectedBy.push(`技术栈包含: ${flaskTags.join(', ')}`);
      confidence += 0.5;
    }
    
    // 检查文件路径中的 Flask 特征
    const flaskFiles = filePaths.filter(path => 
      /app\.py$/i.test(path) ||
      /main\.py$/i.test(path) ||
      /routes?\.py$/i.test(path) ||
      /views?\.py$/i.test(path) ||
      /wsgi\.py$/i.test(path)
    );
    
    if (flaskFiles.length > 0) {
      detectedBy.push(`发现 ${flaskFiles.length} 个 Flask 相关文件`);
      confidence += 0.2;
    }
    
    // 检查 requirements.txt 或 pyproject.toml
    if (fileContentFetcher) {
      const reqFile = filePaths.find(p => 
        p.endsWith('requirements.txt') || 
        p.endsWith('pyproject.toml') ||
        p.endsWith('setup.py')
      );
      if (reqFile) {
        try {
          const content = await fileContentFetcher(reqFile);
          if (content.toLowerCase().includes('flask')) {
            detectedBy.push(`依赖文件包含 Flask`);
            confidence += 0.4;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 检查是否有 Flask 路由装饰器
    if (fileContentFetcher) {
      const appFile = filePaths.find(p => 
        p.endsWith('app.py') || 
        p.endsWith('main.py')
      );
      if (appFile) {
        try {
          const content = await fileContentFetcher(appFile);
          if (content.includes('@app.route') || 
              content.includes('@bp.route') ||
              content.includes('Flask(')) {
            detectedBy.push('发现 Flask 路由装饰器或应用初始化');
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
        type: 'python-flask',
        name: 'flask',
        displayName: 'Flask',
        confidence: Math.min(confidence, 1),
        detectedBy,
      };
    }
    
    return null;
  }
};

// ============ Flask 桥接器 ============

const flaskBridge: FrameworkBridge = {
  frameworkType: 'python-flask',
  
  async discoverEntryPoints(
    filePaths: string[],
    fetchFileContent: (path: string) => Promise<string>
  ): Promise<BusinessEntryPoint[]> {
    const entryPoints: BusinessEntryPoint[] = [];
    
    // 筛选可能的路由文件
    const routeFiles = filePaths.filter(path => 
      isFrameworkRelatedFile(path, 'python-flask') ||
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
    
    // Flask 路由装饰器模式
    // @app.route('/path', methods=['GET', 'POST'])
    // @bp.route('/path')
    // @app.get('/path')
    // @app.post('/path')
    
    const routePattern = /@(?:app|bp|[\w]+)\.(?:route|get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/g;
    let match;
    
    while ((match = routePattern.exec(fileContent)) !== null) {
      const path = match[1];
      
      // 尝试确定 HTTP 方法
      let httpMethod: HttpMethod = 'ALL';
      const decoratorText = match[0];
      
      if (decoratorText.includes('.get(')) {
        httpMethod = 'GET';
      } else if (decoratorText.includes('.post(')) {
        httpMethod = 'POST';
      } else if (decoratorText.includes('.put(')) {
        httpMethod = 'PUT';
      } else if (decoratorText.includes('.delete(')) {
        httpMethod = 'DELETE';
      } else if (decoratorText.includes('.patch(')) {
        httpMethod = 'PATCH';
      } else if (decoratorText.includes('.route(')) {
        // 检查 methods 参数
        const methodsMatch = fileContent.substring(match.index, match.index + 300).match(
          /methods\s*=\s*\[([^\]]+)\]/
        );
        if (methodsMatch) {
          const methods = methodsMatch[1].match(/['"](\w+)['"]/g);
          if (methods && methods.length > 0) {
            httpMethod = methods[0].replace(/['"]/g, '').toUpperCase() as HttpMethod;
          }
        }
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
    
    // 提取蓝图前缀（如果有）
    let blueprintPrefix = '';
    const blueprintMatch = fileContent.match(/Blueprint\s*\(\s*['"]\w+['"]\s*,\s*__name__\s*,\s*url_prefix\s*=\s*['"]([^'"]+)['"]/);
    if (blueprintMatch) {
      blueprintPrefix = blueprintMatch[1];
    }
    
    // Flask 路由装饰器模式
    // 匹配 @app.route('/path') def func(): 或 @app.get('/path') def func():
    const routePatterns = [
      // @app.route('/path', methods=['GET'])
      /@(app|bp|[\w]+)\.route\s*\(\s*['"]([^'"]+)['"]([^)]*)\)\s*\n\s*def\s+(\w+)\s*\(/g,
      // @app.get('/path')
      /@(app|bp|[\w]+)\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]\s*\)\s*\n\s*def\s+(\w+)\s*\(/g,
    ];
    
    // 模式1: @app.route('/path')
    let match;
    const routeRegex = /@(?:app|bp|[\w]+)\.route\s*\(\s*['"]([^'"]+)['"]([^)]*)\)\s*\n\s*def\s+(\w+)\s*\(/g;
    
    while ((match = routeRegex.exec(fileContent)) !== null) {
      const routePath = match[1];
      const methodsPart = match[2];
      const functionName = match[3];
      
      // 计算 startLine
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      
      // 确定 HTTP 方法
      let httpMethod: HttpMethod = 'GET'; // Flask 默认是 GET
      const methodsMatch = methodsPart.match(/methods\s*=\s*\[([^\]]+)\]/);
      if (methodsMatch) {
        const methodMatch = methodsMatch[1].match(/['"](\w+)['"]/);
        if (methodMatch) {
          httpMethod = methodMatch[1].toUpperCase() as HttpMethod;
        }
      }
      
      const fullPath = combineRoutePath(blueprintPrefix, routePath);
      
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
          // 检查是否是同级或更低缩进的代码（表示函数结束）
          const currentIndent = line.search(/\S/);
          if (line.trim() !== '' && currentIndent <= indent && !line.trim().startsWith('#')) {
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
        description: `Flask route: ${functionName}`,
        bridgeType: 'route',
      });
    }
    
    // 模式2: @app.get('/path'), @app.post('/path') 等
    const methodRegex = /@(?:app|bp|[\w]+)\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]\s*\)\s*\n\s*def\s+(\w+)\s*\(/gi;
    
    while ((match = methodRegex.exec(fileContent)) !== null) {
      const httpMethod = match[1].toUpperCase() as HttpMethod;
      const routePath = match[2];
      const functionName = match[3];
      
      // 计算 startLine
      const beforeMatch = fileContent.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      
      const fullPath = combineRoutePath(blueprintPrefix, routePath);
      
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
          if (line.trim() !== '' && currentIndent <= indent && !line.trim().startsWith('#')) {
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
        description: `Flask route: ${functionName}`,
        bridgeType: 'route',
      });
    }
    
    return entryPoints;
  }
};

// ============ 注册检测器和桥接器 ============

registerDetector(flaskDetector);
registerBridge(flaskBridge);

// 导出供其他模块使用
export { flaskDetector, flaskBridge };
