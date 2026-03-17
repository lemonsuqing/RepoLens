/**
 * 框架桥接器索引
 * 
 * 统一导入和注册所有框架桥接器
 */

// 导入 Java Spring Boot 桥接器（会自动注册）
import './springboot';

// 导入 Python 框架桥接器（会自动注册）
import './flask';
import './fastapi';
import './django';
import './wsgi';  // 通用 WSGI 项目桥接器

// 导出所有桥接器类型
export type { 
  FrameworkDetector, 
  FrameworkBridge,
  FrameworkType,
  FrameworkInfo,
  BusinessEntryPoint,
  RouteInfo,
  HttpMethod,
  BridgeAnalysisResult,
  BridgedAnalysisNode,
} from '../frameworkBridge';

export {
  detectFramework,
  needsBridging,
  performBridgeAnalysis,
  getBridge,
  getFrameworkDisplayInfo,
  registerDetector,
  registerBridge,
} from '../frameworkBridge';
