/**
 * Java Spring Boot 框架桥接器
 * 
 * 用于检测和分析 Spring Boot 项目，从 Controller 方法开始追踪调用链
 * 支持提取路由信息和完整的函数体内容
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

// ============ 辅助函数 ============

/**
 * 提取 Java 方法体内容
 */
function extractJavaMethodBody(
  content: string, 
  startIndex: number
): { body: string; endLine: number } | null {
  const lines = content.split('\n');
  let braceCount = 0;
  let inMethod = false;
  let methodBody = '';
  let currentPos = startIndex;
  
  // 找到方法开始的 {
  while (currentPos < content.length) {
    if (content[currentPos] === '{') {
      braceCount++;
      inMethod = true;
      methodBody += content[currentPos];
      currentPos++;
      break;
    }
    methodBody += content[currentPos];
    currentPos++;
  }
  
  if (!inMethod) return null;
  
  // 继续匹配括号直到方法结束
  while (currentPos < content.length && braceCount > 0) {
    const char = content[currentPos];
    methodBody += char;
    
    if (char === '{') {
      braceCount++;
    } else if (char === '}') {
      braceCount--;
    }
    currentPos++;
  }
  
  // 计算结束行号
  const beforeEnd = content.substring(0, currentPos);
  const endLine = beforeEnd.split('\n').length;
  
  return { body: methodBody, endLine };
}

/**
 * 提取类名
 */
function extractClassName(content: string): string | null {
  const classMatch = content.match(/class\s+(\w+)\s*(?:extends|implements|\{)/);
  return classMatch ? classMatch[1] : null;
}

/**
 * 检查文件是否是 Controller
 */
function isControllerFile(content: string): boolean {
  return content.includes('@Controller') || content.includes('@RestController');
}

/**
 * 解析 Java 方法参数列表
 */
function parseMethodParams(paramsStr: string): string[] {
  if (!paramsStr || paramsStr.trim() === '') return [];
  
  const params: string[] = [];
  let depth = 0;
  let current = '';
  
  for (const char of paramsStr) {
    if (char === '<' || char === '(' || char === '[') {
      depth++;
      current += char;
    } else if (char === '>' || char === ')' || char === ']') {
      depth--;
      current += char;
    } else if (char === ',' && depth === 0) {
      params.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  
  if (current.trim()) {
    params.push(current.trim());
  }
  
  return params;
}

// ============ Spring Boot 检测器 ============

const springBootDetector: FrameworkDetector = {
  frameworkType: 'java-springboot',
  
  async detect(
    filePaths: string[],
    techStackTags: string[],
    mainLanguages: string[],
    fileContentFetcher?: (path: string) => Promise<string>
  ): Promise<FrameworkInfo | null> {
    const detectedBy: string[] = [];
    let confidence = 0;
    
    // 检查是否为 Java 项目
    const isJavaProject = mainLanguages.some(
      lang => lang.toLowerCase() === 'java'
    );
    
    if (!isJavaProject) {
      return null;
    }
    
    // 检查技术栈标签
    const springTags = techStackTags.filter(tag => 
      tag.toLowerCase().includes('spring') || 
      tag.toLowerCase().includes('springboot') ||
      tag.toLowerCase().includes('spring-boot')
    );
    
    if (springTags.length > 0) {
      detectedBy.push(`技术栈包含: ${springTags.join(', ')}`);
      confidence += 0.4;
    }
    
    // 检查文件路径中的 Spring Boot 特征
    const springbootFiles = filePaths.filter(path => 
      path.includes('Application.java') ||
      path.includes('Controller.java') ||
      path.includes('RestController.java') ||
      path.includes('Service.java') ||
      path.includes('Repository.java') ||
      path.includes('SpringBootApplication') ||
      /controller/i.test(path) ||
      /service/i.test(path)
    );
    
    if (springbootFiles.length > 0) {
      detectedBy.push(`发现 ${springbootFiles.length} 个 Spring Boot 相关文件`);
      confidence += 0.3;
    }
    
    // 检查配置文件
    const configFiles = filePaths.filter(path =>
      path.includes('application.properties') ||
      path.includes('application.yml') ||
      path.includes('application.yaml') ||
      path.includes('pom.xml') ||
      path.includes('build.gradle')
    );
    
    if (configFiles.length > 0) {
      detectedBy.push(`发现配置文件: ${configFiles.slice(0, 3).join(', ')}`);
      confidence += 0.1;
    }
    
    // 如果提供了文件内容获取器，尝试读取 pom.xml 或 build.gradle
    if (fileContentFetcher) {
      const buildFile = filePaths.find(p => p.endsWith('pom.xml') || p.endsWith('build.gradle'));
      if (buildFile) {
        try {
          const content = await fileContentFetcher(buildFile);
          if (content.includes('spring-boot') || 
              content.includes('springframework') ||
              content.includes('org.springframework.boot')) {
            detectedBy.push(`构建文件包含 Spring Boot 依赖`);
            confidence += 0.3;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 检查是否有 @SpringBootApplication 注解
    if (fileContentFetcher) {
      const mainClass = filePaths.find(p => 
        p.endsWith('Application.java') || 
        p.includes('Application.java')
      );
      if (mainClass) {
        try {
          const content = await fileContentFetcher(mainClass);
          if (content.includes('@SpringBootApplication')) {
            detectedBy.push('发现 @SpringBootApplication 注解');
            confidence += 0.5;
          }
        } catch {
          // 忽略读取错误
        }
      }
    }
    
    // 检查是否有 Controller 注解
    if (fileContentFetcher) {
      const controllerFiles = filePaths.filter(p => 
        p.endsWith('Controller.java') || 
        p.includes('Controller.java') ||
        /controller/i.test(p)
      );
      
      if (controllerFiles.length > 0) {
        // 只检查第一个 Controller 文件
        try {
          const content = await fileContentFetcher(controllerFiles[0]);
          if (content.includes('@Controller') || content.includes('@RestController')) {
            detectedBy.push('发现 @Controller 或 @RestController 注解');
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
        type: 'java-springboot',
        name: 'springboot',
        displayName: 'Spring Boot',
        confidence: Math.min(confidence, 1),
        detectedBy,
      };
    }
    
    return null;
  }
};

// ============ Spring Boot 桥接器 ============

const springBootBridge: FrameworkBridge = {
  frameworkType: 'java-springboot',
  
  async discoverEntryPoints(
    filePaths: string[],
    fetchFileContent: (path: string) => Promise<string>
  ): Promise<BusinessEntryPoint[]> {
    const entryPoints: BusinessEntryPoint[] = [];
    
    // 筛选可能的 Controller 文件
    const controllerFiles = filePaths.filter(path => 
      isFrameworkRelatedFile(path, 'java-springboot') ||
      (/\.java$/i.test(path) && (
        /controller/i.test(path) ||
        /resource/i.test(path) ||
        /endpoint/i.test(path)
      ))
    );
    
    // 并行处理文件
    const results = await Promise.all(
      controllerFiles.slice(0, 50).map(async (filePath) => {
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
    
    // 提取类级别的 @RequestMapping
    let classLevelPath = '';
    const classRequestMappingMatch = fileContent.match(
      /@RequestMapping\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']/
    );
    if (classRequestMappingMatch) {
      classLevelPath = classRequestMappingMatch[1];
    }
    
    // 提取方法级别的路由注解
    const methodAnnotations = [
      { annotation: '@GetMapping', method: 'GET' as HttpMethod },
      { annotation: '@PostMapping', method: 'POST' as HttpMethod },
      { annotation: '@PutMapping', method: 'PUT' as HttpMethod },
      { annotation: '@DeleteMapping', method: 'DELETE' as HttpMethod },
      { annotation: '@PatchMapping', method: 'PATCH' as HttpMethod },
      { annotation: '@RequestMapping', method: 'ALL' as HttpMethod },
    ];
    
    for (const { annotation, method } of methodAnnotations) {
      // 匹配 @GetMapping("/path") 或 @GetMapping(value = "/path")
      const regex = new RegExp(
        `${annotation.replace('@', '@')}\\s*\\(\\s*(?:value\\s*=\\s*)?["']([^"']+)["']`,
        'g'
      );
      
      let match;
      while ((match = regex.exec(fileContent)) !== null) {
        const methodPath = match[1];
        const fullPath = combineRoutePath(classLevelPath, methodPath);
        
        // 尝试确定 HTTP 方法
        let httpMethod = method;
        if (annotation === '@RequestMapping') {
          // 检查是否有 method 属性
          const methodMatch = fileContent.substring(match.index, match.index + 200).match(
            /method\s*=\s*(?:RequestMethod\.)?(\w+)/
          );
          if (methodMatch) {
            httpMethod = methodMatch[1].toUpperCase() as HttpMethod;
          }
        }
        
        routes.push({
          httpMethod,
          path: fullPath,
        });
      }
    }
    
    return routes;
  },
  
  extractEntryFunctions(fileContent: string, filePath: string): BusinessEntryPoint[] {
    const entryPoints: BusinessEntryPoint[] = [];
    
    // 检查是否是 Controller 类
    if (!isControllerFile(fileContent)) {
      return [];
    }
    
    // 提取类名
    const className = extractClassName(fileContent) || '';
    
    // 提取类级别的路径前缀
    let classLevelPath = '';
    const classRequestMappingMatch = fileContent.match(
      /@RequestMapping\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']/
    );
    if (classRequestMappingMatch) {
      classLevelPath = classRequestMappingMatch[1];
    }
    
    // 定义路由注解模式
    const routeAnnotations = [
      { annotation: 'GetMapping', method: 'GET' as HttpMethod },
      { annotation: 'PostMapping', method: 'POST' as HttpMethod },
      { annotation: 'PutMapping', method: 'PUT' as HttpMethod },
      { annotation: 'DeleteMapping', method: 'DELETE' as HttpMethod },
      { annotation: 'PatchMapping', method: 'PATCH' as HttpMethod },
      { annotation: 'RequestMapping', method: 'ALL' as HttpMethod },
    ];
    
    // 解析每个带路由注解的方法
    for (const { annotation, method } of routeAnnotations) {
      // 更精确的匹配模式：匹配注解 + 修饰符 + 返回类型 + 方法名 + 参数列表
      const annotationPattern = new RegExp(
        `@${annotation}\\s*\\([^)]*\\)\\s*` +
        `(?:@\\w+\\s*)*` + // 其他注解
        `(?:public|protected|private)?\\s*` +
        `(?:static\\s*)?` +
        `(?:final\\s*)?` +
        `(?:[\\w<>\\[\\],\\s.?]+\\s+)?` + // 返回类型
        `(\\w+)\\s*` + // 方法名
        `\\(([^)]*)\\)`, // 参数列表
        'g'
      );
      
      let match;
      while ((match = annotationPattern.exec(fileContent)) !== null) {
        const functionName = match[1];
        const paramsStr = match[2];
        
        // 跳过常见的非业务方法
        if (['toString', 'hashCode', 'equals', 'clone', 'getClass'].includes(functionName)) {
          continue;
        }
        
        // 计算行号
        const beforeMatch = fileContent.substring(0, match.index);
        const startLine = beforeMatch.split('\n').length;
        
        // 提取路径
        const annotationText = match[0];
        const pathMatch = annotationText.match(
          new RegExp(`@${annotation}\\s*\\(\\s*(?:value\\s*=\\s*)?["']([^"']+)["']`)
        );
        
        let routePath = pathMatch ? pathMatch[1] : '';
        routePath = combineRoutePath(classLevelPath, routePath);
        
        // 确定 HTTP 方法
        let httpMethod = method;
        if (annotation === 'RequestMapping') {
          const methodAttrMatch = annotationText.match(/method\s*=\s*(?:RequestMethod\.)?(\w+)/);
          if (methodAttrMatch) {
            httpMethod = methodAttrMatch[1].toUpperCase() as HttpMethod;
          }
        }
        
        // 提取方法体
        const methodBodyResult = extractJavaMethodBody(fileContent, match.index + match[0].length);
        const endLine = methodBodyResult?.endLine || startLine;
        
        // 解析参数
        const params = parseMethodParams(paramsStr);
        const paramsDescription = params.length > 0 
          ? `参数: ${params.map(p => p.split(/\s+/).pop()).join(', ')}`
          : '';
        
        entryPoints.push({
          id: generateEntryPointId(),
          functionName,
          className,
          filePath,
          startLine,
          endLine,
          route: {
            httpMethod,
            path: routePath || '/',
            description: paramsDescription,
          },
          description: `${className}::${functionName}`,
          bridgeType: 'controller',
        });
      }
    }
    
    return entryPoints;
  }
};

// ============ 注册检测器和桥接器 ============

registerDetector(springBootDetector);
registerBridge(springBootBridge);

// 导出供其他模块使用
export { springBootDetector, springBootBridge };