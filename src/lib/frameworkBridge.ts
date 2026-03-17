/**
 * 框架桥接模块
 * 
 * 用于处理框架型项目（如 Java Springboot、Python Flask、Node Express 等）
 * 这类项目的业务代码和主入口之间通过框架封装连接，关系链会中断。
 * 桥接模式可以跳过框架层，直接从业务入口（如 Controller）开始追踪调用链。
 */

import { RecursiveAnalysisNode } from './ai';

// ============ 类型定义 ============

/**
 * 支持的框架类型
 */
export type FrameworkType = 
  | 'java-springboot'
  | 'java-springmvc'
  | 'python-flask'
  | 'python-django'
  | 'python-fastapi'
  | 'python-wsgi'        // 通用 WSGI 项目
  | 'node-express'
  | 'node-nestjs'
  | 'go-gin'
  | 'go-echo'
  | 'dotnet-aspnetcore'
  | 'php-laravel'
  | 'ruby-rails';

/**
 * 框架信息
 */
export interface FrameworkInfo {
  type: FrameworkType;
  name: string;
  displayName: string;
  confidence: number; // 0-1 检测置信度
  detectedBy: string[]; // 检测依据（文件名、依赖等）
  wsgiEnabled?: boolean; // 是否通过 WSGI 方式启动
}

/**
 * HTTP 方法
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS' | 'ALL';

/**
 * 路由信息
 */
export interface RouteInfo {
  httpMethod: HttpMethod;
  path: string;
  consumes?: string;
  produces?: string;
  description?: string;
}

/**
 * 业务入口点
 */
export interface BusinessEntryPoint {
  id: string;
  functionName: string;
  className?: string;
  filePath: string;
  startLine?: number;
  endLine?: number;
  route?: RouteInfo;
  description?: string;
  bridgeType?: 'controller' | 'route' | 'handler' | 'endpoint' | 'view';
}

/**
 * 桥接分析结果
 */
export interface BridgeAnalysisResult {
  framework: FrameworkInfo;
  entryPoints: BusinessEntryPoint[];
  bridgeReason: string;
}

/**
 * 框架检测器接口
 */
export interface FrameworkDetector {
  readonly frameworkType: FrameworkType;
  
  /**
   * 检测项目是否使用该框架
   */
  detect(
    filePaths: string[],
    techStackTags: string[],
    mainLanguages: string[],
    fileContentFetcher?: (path: string) => Promise<string>
  ): Promise<FrameworkInfo | null>;
}

/**
 * 框架桥接器接口
 */
export interface FrameworkBridge {
  readonly frameworkType: FrameworkType;
  
  /**
   * 发现业务入口点
   */
  discoverEntryPoints(
    filePaths: string[],
    fetchFileContent: (path: string) => Promise<string>
  ): Promise<BusinessEntryPoint[]>;
  
  /**
   * 从文件内容中解析路由信息
   */
  parseRouteInfo(fileContent: string, filePath: string): RouteInfo[];
  
  /**
   * 从文件内容中提取入口函数
   */
  extractEntryFunctions(fileContent: string, filePath: string): BusinessEntryPoint[];
}

/**
 * 桥接节点扩展
 */
export interface BridgedAnalysisNode extends RecursiveAnalysisNode {
  route?: RouteInfo;
  isBridgedEntry?: boolean;
  bridgeType?: 'controller' | 'route' | 'handler' | 'endpoint';
}

// ============ WSGI 检测工具函数 ============

/**
 * WSGI 配置文件模式
 */
const WSGI_CONFIG_FILES = [
  /wsgi\.py$/i,
  /gunicorn\.conf\.py$/i,
  /gunicorn\.conf$/i,
  /uwsgi\.ini$/i,
  /uwsgi\.yaml$/i,
  /uwsgi\.json$/i,
];

/**
 * 检测是否为 WSGI 项目
 */
export function detectWSGIProject(
  filePaths: string[],
  fileContentFetcher?: (path: string) => Promise<string>
): { isWSGI: boolean; evidence: string[] } {
  const evidence: string[] = [];
  
  // 1. 检查 WSGI 配置文件
  const wsgiConfigFiles = filePaths.filter(p => 
    WSGI_CONFIG_FILES.some(pattern => pattern.test(p))
  );
  
  if (wsgiConfigFiles.length > 0) {
    evidence.push(`发现 WSGI 配置文件: ${wsgiConfigFiles.join(', ')}`);
  }
  
  // 2. 检查 wsgi.py 内容
  if (fileContentFetcher) {
    const wsgiFile = filePaths.find(p => p.endsWith('wsgi.py'));
    if (wsgiFile) {
      // 异步检查内容，但这里我们同步返回，所以只是标记
      evidence.push(`发现 wsgi.py 文件: ${wsgiFile}`);
    }
    
    // 检查 gunicorn 配置
    const gunicornConfig = filePaths.find(p => 
      p.includes('gunicorn.conf')
    );
    if (gunicornConfig) {
      evidence.push(`发现 Gunicorn 配置: ${gunicornConfig}`);
    }
    
    // 检查 uWSGI 配置
    const uwsgiConfig = filePaths.find(p => 
      p.includes('uwsgi.')
    );
    if (uwsgiConfig) {
      evidence.push(`发现 uWSGI 配置: ${uwsgiConfig}`);
    }
  }
  
  return {
    isWSGI: evidence.length > 0,
    evidence,
  };
}

/**
 * 异步检测 WSGI 项目（读取文件内容）
 */
export async function detectWSGIProjectAsync(
  filePaths: string[],
  fileContentFetcher: (path: string) => Promise<string>
): Promise<{ isWSGI: boolean; evidence: string[] }> {
  const evidence: string[] = [];
  
  // 1. 检查 WSGI 配置文件
  const wsgiConfigFiles = filePaths.filter(p => 
    WSGI_CONFIG_FILES.some(pattern => pattern.test(p))
  );
  
  if (wsgiConfigFiles.length > 0) {
    evidence.push(`发现 WSGI 配置文件: ${wsgiConfigFiles.join(', ')}`);
  }
  
  // 2. 检查 wsgi.py 内容中的 application 对象
  const wsgiFile = filePaths.find(p => p.endsWith('wsgi.py'));
  if (wsgiFile) {
    try {
      const content = await fileContentFetcher(wsgiFile);
      if (content.includes('application') || 
          content.includes('WSGI') ||
          content.includes('from') && content.includes('import')) {
        evidence.push(`wsgi.py 定义了 WSGI application`);
      }
    } catch {
      // 忽略错误
    }
  }
  
  // 3. 检查 requirements.txt 中的 WSGI 服务器依赖
  const reqFile = filePaths.find(p => 
    p.endsWith('requirements.txt') || p.endsWith('pyproject.toml')
  );
  if (reqFile) {
    try {
      const content = await fileContentFetcher(reqFile);
      const wsgiServers = ['gunicorn', 'uwsgi', 'gevent', 'waitress', 'cheroot'];
      const found = wsgiServers.filter(s => 
        content.toLowerCase().includes(s)
      );
      if (found.length > 0) {
        evidence.push(`依赖文件包含 WSGI 服务器: ${found.join(', ')}`);
      }
    } catch {
      // 忽略错误
    }
  }
  
  // 4. 检查 app.py/main.py 中的 WSGI application 定义
  const appFiles = filePaths.filter(p => 
    p.endsWith('app.py') || p.endsWith('main.py')
  );
  for (const appFile of appFiles.slice(0, 3)) {
    try {
      const content = await fileContentFetcher(appFile);
      // 检查 WSGI application 定义
      if (content.includes('application = ') || 
          content.includes('app = Flask') ||
          content.includes('app = FastAPI') ||
          content.includes('app = Django') ||
          content.includes('APIRouter') ||
          content.includes('@app.route')) {
        evidence.push(`${appFile} 包含 WSGI application 定义`);
      }
    } catch {
      // 忽略错误
    }
  }
  
  return {
    isWSGI: evidence.length > 0,
    evidence,
  };
}

// ============ 框架检测器注册表 ============

const detectorRegistry = new Map<FrameworkType, FrameworkDetector>();
const bridgeRegistry = new Map<FrameworkType, FrameworkBridge>();

/**
 * 注册框架检测器
 */
export function registerDetector(detector: FrameworkDetector): void {
  detectorRegistry.set(detector.frameworkType, detector);
}

/**
 * 注册框架桥接器
 */
export function registerBridge(bridge: FrameworkBridge): void {
  bridgeRegistry.set(bridge.frameworkType, bridge);
}

/**
 * 获取框架桥接器
 */
export function getBridge(frameworkType: FrameworkType): FrameworkBridge | undefined {
  return bridgeRegistry.get(frameworkType);
}

// ============ 框架检测函数 ============

/**
 * 检测项目使用的框架
 */
export async function detectFramework(
  filePaths: string[],
  techStackTags: string[],
  mainLanguages: string[],
  fileContentFetcher?: (path: string) => Promise<string>
): Promise<FrameworkInfo | null> {
  const detectionPromises: Promise<FrameworkInfo | null>[] = [];
  
  for (const detector of detectorRegistry.values()) {
    detectionPromises.push(
      detector.detect(filePaths, techStackTags, mainLanguages, fileContentFetcher)
        .catch(() => null)
    );
  }
  
  const results = await Promise.all(detectionPromises);
  const validResults = results.filter((r): r is FrameworkInfo => r !== null);
  
  if (validResults.length === 0) {
    return null;
  }
  
  // 返回置信度最高的结果
  const bestMatch = validResults.sort((a, b) => b.confidence - a.confidence)[0];
  
  // 如果有文件内容获取器，检测是否为 WSGI 模式
  if (fileContentFetcher && bestMatch.type.startsWith('python-')) {
    const wsgiDetection = await detectWSGIProjectAsync(filePaths, fileContentFetcher);
    if (wsgiDetection.isWSGI) {
      bestMatch.wsgiEnabled = true;
      bestMatch.detectedBy.push(...wsgiDetection.evidence);
      bestMatch.displayName = `${bestMatch.displayName} (WSGI)`;
    }
  }
  
  return bestMatch;
}

/**
 * 检查是否需要桥接
 */
export function needsBridging(frameworkInfo: FrameworkInfo | null): boolean {
  if (!frameworkInfo) return false;
  
  const bridgableTypes: FrameworkType[] = [
    'java-springboot',
    'java-springmvc',
    'python-flask',
    'python-django',
    'python-fastapi',
    'python-wsgi',
    'node-express',
    'node-nestjs',
    'go-gin',
    'go-echo',
    'dotnet-aspnetcore',
    'php-laravel',
    'ruby-rails',
  ];
  
  return bridgableTypes.includes(frameworkInfo.type);
}

// ============ 桥接分析函数 ============

/**
 * 执行桥接分析
 */
export async function performBridgeAnalysis(
  frameworkInfo: FrameworkInfo,
  filePaths: string[],
  fetchFileContent: (path: string) => Promise<string>
): Promise<BridgeAnalysisResult> {
  const bridge = getBridge(frameworkInfo.type);
  
  if (!bridge) {
    return {
      framework: frameworkInfo,
      entryPoints: [],
      bridgeReason: `框架 ${frameworkInfo.displayName} 暂不支持桥接分析`,
    };
  }
  
  const entryPoints = await bridge.discoverEntryPoints(filePaths, fetchFileContent);
  
  let bridgeReason = `检测到 ${frameworkInfo.displayName} 框架，已桥接到 ${entryPoints.length} 个业务入口点`;
  if (frameworkInfo.wsgiEnabled) {
    bridgeReason += `（WSGI 模式）`;
  }
  
  return {
    framework: frameworkInfo,
    entryPoints,
    bridgeReason,
  };
}

// ============ 工具函数 ============

/**
 * 生成唯一ID
 */
export function generateEntryPointId(): string {
  return `ep-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * 合并路由前缀
 */
export function combineRoutePath(basePath: string, methodPath: string): string {
  if (!basePath && !methodPath) return '/';
  if (!basePath) return methodPath;
  if (!methodPath) return basePath;
  
  const base = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
  const method = methodPath.startsWith('/') ? methodPath : `/${methodPath}`;
  
  return `${base}${method}`;
}

/**
 * 判断文件是否为框架相关文件
 */
export function isFrameworkRelatedFile(filePath: string, frameworkType: FrameworkType): boolean {
  const patterns: Record<FrameworkType, RegExp[]> = {
    'java-springboot': [
      /Controller\.java$/i,
      /RestController\.java$/i,
      /controller\//i,
    ],
    'java-springmvc': [
      /Controller\.java$/i,
      /controller\//i,
    ],
    'python-flask': [
      /routes?\.py$/i,
      /views?\.py$/i,
      /app\.py$/i,
    ],
    'python-django': [
      /views?\.py$/i,
      /urls?\.py$/i,
    ],
    'python-fastapi': [
      /routes?\.py$/i,
      /main\.py$/i,
      /api\.py$/i,
      /routers?\//i,
    ],
    'python-wsgi': [
      /routes?\.py$/i,
      /views?\.py$/i,
      /app\.py$/i,
      /main\.py$/i,
      /api\.py$/i,
    ],
    'node-express': [
      /routes?\//i,
      /controllers?\//i,
      /index\.js$/i,
      /app\.js$/i,
    ],
    'node-nestjs': [
      /\.controller\.ts$/i,
      /\.controller\.js$/i,
    ],
    'go-gin': [
      /handler.*\.go$/i,
      /route.*\.go$/i,
      /controller.*\.go$/i,
    ],
    'go-echo': [
      /handler.*\.go$/i,
      /route.*\.go$/i,
    ],
    'dotnet-aspnetcore': [
      /Controller.*\.cs$/i,
    ],
    'php-laravel': [
      /Controllers?\//i,
      /routes?\//i,
    ],
    'ruby-rails': [
      /controllers?\//i,
      /routes?\.rb$/i,
    ],
  };
  
  const frameworkPatterns = patterns[frameworkType] || [];
  return frameworkPatterns.some(pattern => pattern.test(filePath));
}

/**
 * 获取框架显示信息
 */
export function getFrameworkDisplayInfo(frameworkType: FrameworkType): {
  name: string;
  entryPointType: string;
  routeAnnotation: string;
} {
  const info: Record<FrameworkType, { name: string; entryPointType: string; routeAnnotation: string }> = {
    'java-springboot': {
      name: 'Spring Boot',
      entryPointType: 'Controller',
      routeAnnotation: '@RequestMapping',
    },
    'java-springmvc': {
      name: 'Spring MVC',
      entryPointType: 'Controller',
      routeAnnotation: '@RequestMapping',
    },
    'python-flask': {
      name: 'Flask',
      entryPointType: 'Route',
      routeAnnotation: '@app.route',
    },
    'python-django': {
      name: 'Django',
      entryPointType: 'View',
      routeAnnotation: 'url()',
    },
    'python-fastapi': {
      name: 'FastAPI',
      entryPointType: 'Router',
      routeAnnotation: '@router',
    },
    'python-wsgi': {
      name: 'WSGI Application',
      entryPointType: 'Route/View',
      routeAnnotation: '@app.route / def view',
    },
    'node-express': {
      name: 'Express',
      entryPointType: 'Router',
      routeAnnotation: 'app.METHOD()',
    },
    'node-nestjs': {
      name: 'NestJS',
      entryPointType: 'Controller',
      routeAnnotation: '@Get, @Post',
    },
    'go-gin': {
      name: 'Gin',
      entryPointType: 'Handler',
      routeAnnotation: 'router.METHOD()',
    },
    'go-echo': {
      name: 'Echo',
      entryPointType: 'Handler',
      routeAnnotation: 'e.METHOD()',
    },
    'dotnet-aspnetcore': {
      name: 'ASP.NET Core',
      entryPointType: 'Controller',
      routeAnnotation: '[HttpGet], [HttpPost]',
    },
    'php-laravel': {
      name: 'Laravel',
      entryPointType: 'Controller',
      routeAnnotation: 'Route::',
    },
    'ruby-rails': {
      name: 'Ruby on Rails',
      entryPointType: 'Controller',
      routeAnnotation: 'routes.rb',
    },
  };
  
  return info[frameworkType] || {
    name: frameworkType,
    entryPointType: 'Entry Point',
    routeAnnotation: 'Unknown',
  };
}