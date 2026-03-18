import OpenAI from 'openai';

// 导入框架桥接模块（确保桥接器被注册）
import './bridges';

// 导入设置模块
import { getSettings, AppSettings, hasApiKey } from './settings';

// 导出框架桥接相关的类型和函数（不导出 RouteInfo 和 HttpMethod，因为在此文件中已定义）
export type { FrameworkType, FrameworkInfo, BusinessEntryPoint, BridgeAnalysisResult } from './frameworkBridge';
export { 
  detectFramework, 
  needsBridging, 
  performBridgeAnalysis, 
  getBridge,
  getFrameworkDisplayInfo 
} from './frameworkBridge';

// 获取 OpenAI 客户端（延迟初始化，每次调用时获取最新设置）
let cachedClient: OpenAI | null = null;
let lastSettings: { apiKey: string; baseURL: string } | null = null;

function getOpenAIClient(): OpenAI {
  const settings = getSettings();
  const currentConfig = { 
    apiKey: settings.aiApiKey, 
    baseURL: settings.aiBaseUrl 
  };
  
  // 如果配置变化，重新创建客户端
  if (!cachedClient || !lastSettings || 
      lastSettings.apiKey !== currentConfig.apiKey || 
      lastSettings.baseURL !== currentConfig.baseURL) {
    cachedClient = new OpenAI({
      apiKey: currentConfig.apiKey || '',
      baseURL: currentConfig.baseURL || 'https://api.longcat.chat/openai',
      dangerouslyAllowBrowser: true,
    });
    lastSettings = currentConfig;
  }
  
  return cachedClient;
}

/**
 * 检查 API Key 是否已配置
 */
export function checkApiKeyConfigured(): { configured: boolean; message: string } {
  const settings = getSettings();
  
  if (!settings.aiApiKey || settings.aiApiKey.trim() === '') {
    return {
      configured: false,
      message: '未配置 AI API Key。请点击右上角"设置"按钮配置 API Key。',
    };
  }
  
  return { configured: true, message: '' };
}

// 获取当前模型名称
function getModel(): string {
  const settings = getSettings();
  return settings.aiModel || 'LongCat-Flash-Chat';
}

// 获取最大递归深度
function getMaxRecursionDepthFromSettings(): number {
  const settings = getSettings();
  return settings.maxRecursionDepth || 2;
}

// 为了向后兼容，保留原有的导出函数
export function getMaxRecursionDepth(): number {
  return getMaxRecursionDepthFromSettings();
}

/**
 * 处理 API 调用错误，提供更友好的错误信息
 */
function handleApiError(error: any, context: string): never {
  console.error(`AI API Error in ${context}:`, error);
  
  // 处理 401 认证错误
  if (error?.status === 401 || error?.error?.status === 401 || 
      error?.message?.includes('401') || error?.message?.includes('Bearer')) {
    throw new Error('API Key 无效或未配置。请检查设置中的 API Key 是否正确。');
  }
  
  // 处理 403 权限错误
  if (error?.status === 403 || error?.error?.status === 403) {
    throw new Error('API 访问被拒绝。请检查 API Key 是否有正确的权限。');
  }
  
  // 处理 429 限流错误
  if (error?.status === 429 || error?.error?.status === 429) {
    throw new Error('API 请求频率超限，请稍后重试。');
  }
  
  // 处理网络错误
  if (error?.code === 'ECONNREFUSED' || error?.code === 'ENOTFOUND' || 
      error?.message?.includes('fetch failed') || error?.message?.includes('network')) {
    throw new Error('网络连接失败，请检查网络或 API Base URL 是否正确。');
  }
  
  // 其他错误
  throw new Error(error?.message || `AI 分析失败: ${context}`);
}

/**
 * 安全执行 API 调用
 */
async function safeApiCall<T>(apiCall: () => Promise<T>, context: string): Promise<T> {
  try {
    return await apiCall();
  } catch (error: any) {
    handleApiError(error, context);
  }
}

// ============ AI 调用统计 ============
export interface AIStatistics {
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  calls: Array<{
    timestamp: Date;
    functionName: string;
    inputTokens: number;
    outputTokens: number;
  }>;
}

// 全局统计对象
let aiStatistics: AIStatistics = {
  totalCalls: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  calls: [],
};

/**
 * 获取 AI 统计信息
 */
export function getAIStatistics(): AIStatistics {
  return { ...aiStatistics };
}

/**
 * 重置 AI 统计信息
 */
export function resetAIStatistics(): void {
  aiStatistics = {
    totalCalls: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    calls: [],
  };
}

/**
 * 记录 AI 调用统计
 */
function recordAICall(functionName: string, inputTokens: number, outputTokens: number): void {
  aiStatistics.totalCalls++;
  aiStatistics.totalInputTokens += inputTokens;
  aiStatistics.totalOutputTokens += outputTokens;
  aiStatistics.calls.push({
    timestamp: new Date(),
    functionName,
    inputTokens,
    outputTokens,
  });
}

/**
 * 估算 token 数量（简单估算：英文约 4 字符 = 1 token，中文约 2 字符 = 1 token）
 */
function estimateTokens(text: string): number {
  if (!text) return 0;
  const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const otherChars = text.length - chineseChars;
  return Math.ceil(chineseChars / 2 + otherChars / 4);
}

// ============ 函数分析缓存 ============
interface CachedAnalysis {
  functionName: string;
  filePath: string;
  content: string;
  result: SubFunctionAnalysisResult;
  timestamp: number;
}

// 函数分析缓存（使用函数名+文件路径作为key）
const analysisCache = new Map<string, CachedAnalysis>();

/**
 * 生成缓存键
 */
function getCacheKey(functionName: string, filePath: string): string {
  return `${functionName}@${filePath}`;
}

/**
 * 获取缓存的分析结果
 */
export function getCachedAnalysis(functionName: string, filePath: string): SubFunctionAnalysisResult | null {
  const key = getCacheKey(functionName, filePath);
  const cached = analysisCache.get(key);
  if (cached) {
    return cached.result;
  }
  return null;
}

/**
 * 缓存分析结果
 */
function cacheAnalysis(functionName: string, filePath: string, content: string, result: SubFunctionAnalysisResult): void {
  const key = getCacheKey(functionName, filePath);
  analysisCache.set(key, {
    functionName,
    filePath,
    content,
    result,
    timestamp: Date.now(),
  });
}

/**
 * 获取缓存大小
 */
export function getCacheSize(): number {
  return analysisCache.size;
}

/**
 * 清空缓存
 */
export function clearAnalysisCache(): void {
  analysisCache.clear();
}

/**
 * 健壮的 JSON 解析函数
 * 支持多种容错策略：
 * 1. 直接解析
 * 2. 提取 Markdown 代码块中的 JSON
 * 3. 提取第一个完整的 JSON 对象
 * 4. 修复常见的 JSON 格式问题
 */
function parseJsonRobust<T>(text: string): { success: boolean; data: T | null; error?: string } {
  if (!text || typeof text !== 'string') {
    return { success: false, data: null, error: 'Empty or invalid input' };
  }

  // 预处理：移除 BOM 和不可见字符
  let processedText = text.replace(/^\uFEFF/, '').trim();

  // 策略1: 直接解析
  try {
    return { success: true, data: JSON.parse(processedText) as T };
  } catch (e) {
    // 继续尝试其他策略
  }

  // 策略2: 提取 Markdown 代码块中的 JSON
  const codeBlockPatterns = [
    /```json\s*([\s\S]*?)\s*```/i,
    /```\s*([\s\S]*?)\s*```/i,
  ];
  
  for (const pattern of codeBlockPatterns) {
    const match = processedText.match(pattern);
    if (match && match[1]) {
      try {
        return { success: true, data: JSON.parse(match[1].trim()) as T };
      } catch (e) {
        // 继续尝试
      }
    }
  }

  // 策略3: 提取第一个完整的 JSON 对象
  const jsonPatterns = [
    // 匹配 {...} 格式的对象
    /\{[\s\S]*\}/,
    // 匹配 [...] 格式的数组
    /\[[\s\S]*\]/,
  ];
  
  for (const pattern of jsonPatterns) {
    const matches = processedText.match(new RegExp(pattern.source, 'g'));
    if (matches) {
      // 从后往前尝试，因为最后一个可能是最完整的
      for (let i = matches.length - 1; i >= 0; i--) {
        const candidate = matches[i];
        try {
          return { success: true, data: JSON.parse(candidate) as T };
        } catch (e) {
          // 继续尝试下一个
        }
      }
    }
  }

  // 策略4: 修复常见的 JSON 格式问题
  let cleanedText = processedText;
  
  // 移除 JSON 前后的文字说明
  const jsonStart = cleanedText.indexOf('{');
  const jsonEnd = cleanedText.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
    cleanedText = cleanedText.substring(jsonStart, jsonEnd + 1);
  }
  
  // 修复尾部逗号问题 (trailing comma)
  cleanedText = cleanedText.replace(/,(\s*[}\]])/g, '$1');
  
  // 修复单引号问题（尝试转换为双引号）
  // 注意：这只处理简单情况，复杂的嵌套单引号可能仍有问题
  cleanedText = cleanedText.replace(/:\s*'([^']*)'/g, ': "$1"');
  
  // 修复未引用的属性名
  cleanedText = cleanedText.replace(/(\{|,)\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g, '$1"$2":');
  
  try {
    return { success: true, data: JSON.parse(cleanedText) as T };
  } catch (e) {
    // 继续尝试修复截断的 JSON
  }

  // 策略5: 尝试修复截断的 JSON（常见于 AI 响应被截断）
  // 检查是否是截断的 JSON（以 { 开头但没有正确闭合）
  if (cleanedText.startsWith('{') && !cleanedText.endsWith('}')) {
    // 尝试补全 JSON
    const repairAttempts = repairTruncatedJson(cleanedText);
    for (const attempt of repairAttempts) {
      try {
        return { success: true, data: JSON.parse(attempt) as T };
      } catch (e) {
        continue;
      }
    }
  }

  // 策略6: 使用正则提取关键字段（最后手段）
  // 这个策略在 JSON 完全无法解析时，尝试提取关键信息
  return { 
    success: false, 
    data: null, 
    error: 'Failed to parse JSON after all recovery attempts' 
  };
}

/**
 * 尝试修复截断的 JSON
 */
function repairTruncatedJson(json: string): string[] {
  const attempts: string[] = [];
  
  // 计算未闭合的括号数量
  let braceCount = 0;
  let bracketCount = 0;
  let inString = false;
  let escapeNext = false;
  
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    
    if (char === '\\') {
      escapeNext = true;
      continue;
    }
    
    if (char === '"' && !escapeNext) {
      inString = !inString;
      continue;
    }
    
    if (!inString) {
      if (char === '{') braceCount++;
      else if (char === '}') braceCount--;
      else if (char === '[') bracketCount++;
      else if (char === ']') bracketCount--;
    }
  }
  
  // 尝试1: 简单地闭合所有未闭合的括号
  let repaired = json;
  
  // 如果在字符串中被截断，先闭合字符串
  if (inString) {
    repaired += '"';
  }
  
  // 移除尾部逗号后闭合
  repaired = repaired.replace(/,\s*$/, '');
  
  // 闭合括号
  for (let i = 0; i < bracketCount; i++) {
    repaired += ']';
  }
  for (let i = 0; i < braceCount; i++) {
    repaired += '}';
  }
  
  attempts.push(repaired);
  
  // 尝试2: 找到最后一个完整的键值对，截断后面的内容
  const lastCompleteMatch = json.lastIndexOf('",');
  if (lastCompleteMatch > 0) {
    let truncated = json.substring(0, lastCompleteMatch + 1);
    // 重新计算需要闭合的括号
    let bc = 0, brc = 0, is = false, en = false;
    for (let i = 0; i < truncated.length; i++) {
      const c = truncated[i];
      if (en) { en = false; continue; }
      if (c === '\\') { en = true; continue; }
      if (c === '"') { is = !is; continue; }
      if (!is) {
        if (c === '{') bc++;
        else if (c === '}') bc--;
        else if (c === '[') brc++;
        else if (c === ']') brc--;
      }
    }
    if (is) truncated += '"';
    truncated = truncated.replace(/,\s*$/, '');
    for (let i = 0; i < brc; i++) truncated += ']';
    for (let i = 0; i < bc; i++) truncated += '}';
    attempts.push(truncated);
  }
  
  return attempts;
}

/**
 * 安全解析 AI 响应并返回结果
 */
function safeParseAIResponse<T>(
  text: string, 
  defaultValue: T,
  context?: string
): T {
  const result = parseJsonRobust<T>(text);
  
  if (result.success && result.data !== null) {
    return result.data;
  }
  
  // 解析失败，记录错误并返回默认值
  console.warn(`JSON parsing failed${context ? ` in ${context}` : ''}:`, result.error);
  console.warn('Original response (first 1000 chars):', text.substring(0, 1000));
  
  // 尝试记录响应的一些特征信息
  console.warn('Response stats:', {
    length: text.length,
    firstChar: text.charAt(0),
    lastChar: text.charAt(text.length - 1),
    hasBraces: text.includes('{') && text.includes('}'),
    hasBrackets: text.includes('[') && text.includes(']'),
  });
  
  return defaultValue;
}

export interface AIAnalysisResult {
  mainLanguages: string[];
  techStackTags: string[];
  potentialEntryFiles: string[];
  summary: string;
}

export interface AIAnalysisResponse {
  result: AIAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

export async function analyzeRepoFiles(filePaths: string[]): Promise<AIAnalysisResponse> {
  // 检查 API Key 是否配置
  const apiKeyCheck = checkApiKeyConfigured();
  if (!apiKeyCheck.configured) {
    throw new Error(apiKeyCheck.message);
  }
  
  const prompt = `Analyze the following list of file paths from a GitHub repository.
Identify the main programming languages, the technology stack (frameworks, libraries, tools), and potential main entry files (e.g., index.js, main.go, App.tsx, etc.).
Provide a brief 1-2 sentence summary of what this project likely does based on the file names.
IMPORTANT: Please provide the summary and all other text in Simplified Chinese (简体中文).

Files:
${filePaths.join('\n')}

Respond with a JSON object in this exact format:
{
  "mainLanguages": ["language1", "language2"],
  "techStackTags": ["tag1", "tag2"],
  "potentialEntryFiles": ["path/to/entry1", "path/to/entry2"],
  "summary": "Brief summary in Simplified Chinese"
}
`;

  const requestConfig = {
    model: getModel(),
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await getOpenAIClient().chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  
  // 记录 AI 统计
  const usage = response.usage;
  if (usage) {
    recordAICall('analyzeRepoFiles', usage.prompt_tokens, usage.completion_tokens);
  } else {
    // 如果没有 usage 信息，估算 token 数量
    const estimatedInput = estimateTokens(prompt);
    const estimatedOutput = estimateTokens(text);
    recordAICall('analyzeRepoFiles', estimatedInput, estimatedOutput);
  }
  
  const result = safeParseAIResponse<AIAnalysisResult>(
    text,
    {
      mainLanguages: [],
      techStackTags: [],
      potentialEntryFiles: [],
      summary: 'AI 响应解析失败，请重试'
    },
    'analyzeRepoFiles'
  );
  
  return {
    result,
    rawRequest: requestConfig,
    rawResponse: text
  };
}

export interface EntryFileAnalysisResult {
  isEntryFile: boolean;
  reason: string;
}

export interface EntryFileAnalysisResponse {
  result: EntryFileAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

export async function analyzeEntryFile(
  githubUrl: string,
  summary: string,
  languages: string[],
  filePath: string,
  fileContent: string
): Promise<EntryFileAnalysisResponse> {
  const prompt = `Analyze the following file from a GitHub repository to determine if it is the main entry point of the project.

Project URL: ${githubUrl}
Project Summary: ${summary}
Main Languages: ${languages.join(', ')}

File Path: ${filePath}

File Content:
\`\`\`
${fileContent}
\`\`\`

Based on the file content and project context, is this file the main entry point of the application? Provide your reasoning.
IMPORTANT: Please provide the reasoning and all other text in Simplified Chinese (简体中文).

Respond with a JSON object in this exact format:
{
  "isEntryFile": true or false,
  "reason": "Your reasoning in Simplified Chinese"
}
`;

  const requestConfig = {
    model: getModel(),
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await getOpenAIClient().chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  
  // 记录 AI 统计
  const usage = response.usage;
  if (usage) {
    recordAICall('analyzeEntryFile', usage.prompt_tokens, usage.completion_tokens);
  } else {
    // 如果没有 usage 信息，估算 token 数量
    const estimatedInput = estimateTokens(prompt);
    const estimatedOutput = estimateTokens(text);
    recordAICall('analyzeEntryFile', estimatedInput, estimatedOutput);
  }
  
  const result = safeParseAIResponse<EntryFileAnalysisResult>(
    text,
    {
      isEntryFile: false,
      reason: 'AI 响应解析失败'
    },
    'analyzeEntryFile'
  );
  
  return {
    result,
    rawRequest: requestConfig,
    rawResponse: text
  };
}

export interface SubFunctionInfo {
  name: string;
  file: string;
  description: string;
  drillDown: number;
}

export interface SubFunctionAnalysisResult {
  entryFunction: {
    name: string;
    description: string;
  };
  subFunctions: SubFunctionInfo[];
}

export interface SubFunctionAnalysisResponse {
  result: SubFunctionAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

export async function analyzeSubFunctions(
  githubUrl: string,
  summary: string,
  filePath: string,
  fileContent: string,
  allFilePaths: string[]
): Promise<SubFunctionAnalysisResponse> {
  const prompt = `Analyze the following entry file from a GitHub repository to identify its main entry function and the key sub-functions it calls.

Project URL: ${githubUrl}
Project Summary: ${summary}

Entry File Path: ${filePath}

Entry File Content:
\`\`\`
${fileContent}
\`\`\`

All Project File Paths (for guessing where sub-functions are defined):
\`\`\`
${allFilePaths.slice(0, 500).join('\n')}
${allFilePaths.length > 500 ? '... (truncated)' : ''}
\`\`\`

Tasks:
1. Identify the main entry function in the provided file.
2. Identify up to 20 key sub-functions called by this entry function.
3. For each sub-function, determine if it's worth further drill-down analysis (-1 = no, 0 = unsure, 1 = yes).
4. Guess which file each sub-function might be defined in based on the provided list of all project file paths.
5. Provide a brief description of what each function likely does.

IMPORTANT: Please provide all descriptions and text in Simplified Chinese (简体中文).

Respond with a JSON object in this exact format:
{
  "entryFunction": {
    "name": "function name",
    "description": "description in Simplified Chinese"
  },
  "subFunctions": [
    {
      "name": "sub-function name",
      "file": "guessed file path",
      "description": "description in Simplified Chinese",
      "drillDown": 1
    }
  ]
}
`;

  const requestConfig = {
    model: getModel(),
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await getOpenAIClient().chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  
  const result = safeParseAIResponse<SubFunctionAnalysisResult>(
    text,
    {
      entryFunction: {
        name: '',
        description: 'AI 响应解析失败'
      },
      subFunctions: []
    },
    'analyzeSubFunctions'
  );
  
  return {
    result,
    rawRequest: requestConfig,
    rawResponse: text
  };
}

// ============ 递归分析相关接口和函数 ============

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
 * 桥接入口类型
 */
export type BridgeEntryType = 'controller' | 'route' | 'handler' | 'endpoint' | 'view';

/**
 * 递归分析节点 - 表示函数调用链中的一个节点
 */
export interface RecursiveAnalysisNode {
  id: string;
  functionName: string;
  filePath: string;
  description: string;
  drillDown: number;
  depth: number;
  status: 'pending' | 'analyzing' | 'completed' | 'skipped' | 'error';
  statusReason?: string;
  children: RecursiveAnalysisNode[];
  startLine?: number;
  endLine?: number;
  
  // 框架桥接扩展字段
  route?: RouteInfo;
  isBridgedEntry?: boolean;
  bridgeType?: BridgeEntryType;
  className?: string;
}

/**
 * 函数定位结果
 */
export interface FunctionLocationResult {
  found: boolean;
  filePath?: string;
  content?: string;
  startLine?: number;
  endLine?: number;
  method: 'same_file' | 'ai_guess' | 'search' | 'not_found';
}

/**
 * 分析一个函数的子函数调用
 */
export async function analyzeFunctionCalls(
  githubUrl: string,
  summary: string,
  functionName: string,
  filePath: string,
  fileContent: string,
  allFilePaths: string[]
): Promise<SubFunctionAnalysisResponse & { cacheHit?: boolean }> {
  // 检查缓存
  const cachedResult = getCachedAnalysis(functionName, filePath);
  if (cachedResult) {
    return {
      result: cachedResult,
      rawRequest: null,
      rawResponse: '[FROM CACHE]',
      cacheHit: true,
    };
  }
  
  const prompt = `Analyze the following function from a GitHub repository to identify the key sub-functions it calls that are related to core business logic flow.

Project URL: ${githubUrl}
Project Summary: ${summary}

Function Name: ${functionName}
File Path: ${filePath}

Function/Code Content:
\`\`\`
${fileContent}
\`\`\`

All Project File Paths (for guessing where sub-functions are defined):
\`\`\`
${allFilePaths.slice(0, 500).join('\n')}
${allFilePaths.length > 500 ? '... (truncated)' : ''}
\`\`\`

Tasks:
1. Identify up to 10 key sub-functions called by this function that are related to CORE BUSINESS LOGIC FLOW.
2. For each sub-function, determine if it's worth further drill-down analysis:
   - drillDown = 1: Core business logic function, worth analyzing deeper
   - drillDown = -1: Utility/helper functions - NOT worth analyzing
3. Guess which file each sub-function might be defined in.
4. Provide a brief description of what each function likely does.

CRITICAL FILTERING RULES - DO NOT include functions that are:
- Data structure operations: array operations (push, pop, map, filter, reduce, forEach, find, indexOf, etc.), object operations (Object.keys, Object.values, JSON.parse/stringify, etc.)
- String operations: string manipulation (split, join, replace, substring, trim, toLowerCase, toUpperCase, concat, etc.)
- Type conversions: parseInt, parseFloat, toString, Number, String, Boolean
- Memory operations: malloc, free, new, delete, realloc
- Standard I/O: printf, scanf, cout, cin, print, input, read, write
- Math operations: Math.*, arithmetic operations
- Simple getters/setters or property accessors
- Callback or event handler registration functions

ONLY INCLUDE functions that:
- Implement core business logic or algorithmic flow
- Perform meaningful data transformations specific to the project
- Coordinate multiple operations in the business flow
- Are part of the main processing pipeline

For Object-Oriented languages (C++, Java, C#, etc.):
- Return function names in ClassName::FunctionName format for class member functions
- Example: Parser::parseExpression, Lexer::getNextToken

For non-OO languages (C, Go, etc.):
- Return plain function names

Provide all descriptions in Simplified Chinese (简体中文).

Respond with a JSON object in this exact format:
{
  "entryFunction": {
    "name": "${functionName}",
    "description": "description in Simplified Chinese"
  },
  "subFunctions": [
    {
      "name": "sub-function name (use ClassName::FunctionName for OO languages)",
      "file": "guessed file path",
      "description": "description in Simplified Chinese",
      "drillDown": 1
    }
  ]
}
`;

  const requestConfig = {
    model: getModel(),
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文). Focus ONLY on core business logic functions. Skip all utility, data structure, string manipulation, and standard library functions. For OO languages, use ClassName::FunctionName format.'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await getOpenAIClient().chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  
  // 记录 AI 统计
  const usage = response.usage;
  if (usage) {
    recordAICall(`analyzeFunctionCalls(${functionName})`, usage.prompt_tokens, usage.completion_tokens);
  } else {
    // 如果 API 不返回 token 统计，使用估算
    const estimatedInput = estimateTokens(JSON.stringify(requestConfig));
    const estimatedOutput = estimateTokens(text);
    recordAICall(`analyzeFunctionCalls(${functionName})`, estimatedInput, estimatedOutput);
  }
  
  const result = safeParseAIResponse<SubFunctionAnalysisResult>(
    text,
    {
      entryFunction: {
        name: functionName,
        description: 'AI 响应解析失败'
      },
      subFunctions: []
    },
    'analyzeFunctionCalls'
  );
  
  // 缓存结果
  cacheAnalysis(functionName, filePath, fileContent, result);
  
  return {
    result,
    rawRequest: requestConfig,
    rawResponse: text,
    cacheHit: false,
  };
}

/**
 * 使用 AI 猜测函数可能存在的文件
 */
export async function guessFunctionFile(
  functionName: string,
  allFilePaths: string[],
  mainLanguages: string[]
): Promise<string | null> {
  const prompt = `Given a function named "${functionName}" in a project with the following main languages: ${mainLanguages.join(', ')}

And the following project file paths:
\`\`\`
${allFilePaths.slice(0, 300).join('\n')}
\`\`\`

Which file is most likely to contain the definition of this function?
Consider:
1. File naming conventions (e.g., functionName.ts, functionName.tsx, function_name.py)
2. Directory structure (e.g., src/utils, src/services, src/components)
3. Common patterns in ${mainLanguages.join(' and ')} projects

Respond with a JSON object:
{
  "filePath": "path/to/most/likely/file" or null if unsure,
  "confidence": 0.0 to 1.0,
  "reasoning": "brief explanation in Simplified Chinese"
}
`;

  const requestConfig = {
    model: getModel(),
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide reasoning in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  try {
    const response = await getOpenAIClient().chat.completions.create(requestConfig);
    const text = response.choices[0]?.message?.content;
    if (!text) return null;
    
    const parseResult = parseJsonRobust<{ filePath: string | null; confidence: number }>(text);
    if (parseResult.success && parseResult.data) {
      const result = parseResult.data;
      if (result.filePath && result.confidence > 0.3) {
        return result.filePath;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 生成函数定义的正则表达式模式
 * 支持普通函数名和 ClassName::FunctionName 格式
 */
export function generateFunctionPatterns(functionName: string, language: string): RegExp[] {
  const patterns: RegExp[] = [];
  const escapedName = functionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  
  // 检查是否是 ClassName::FunctionName 格式
  const classMethodMatch = functionName.match(/^(.+)::(.+)$/);
  const className = classMethodMatch ? classMethodMatch[1] : null;
  const methodName = classMethodMatch ? classMethodMatch[2] : functionName;
  const escapedMethodName = methodName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedClassName = className ? className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : null;
  
  switch (language.toLowerCase()) {
    case 'typescript':
    case 'javascript':
    case 'tsx':
    case 'jsx':
      // 箭头函数: const funcName = 
      patterns.push(new RegExp(`(?:const|let|var)\\s+${escapedName}\\s*=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[a-zA-Z_$][\\w$]*)\\s*=>`, 'm'));
      // 函数声明: function funcName
      patterns.push(new RegExp(`(?:async\\s+)?function\\s+${escapedName}\\s*\\([^)]*\\)`, 'm'));
      // 方法定义: funcName(
      patterns.push(new RegExp(`(?:^|[^.])${escapedName}\\s*\\([^)]*\\)\\s*{`, 'm'));
      // 导出函数: export function funcName
      patterns.push(new RegExp(`export\\s+(?:async\\s+)?function\\s+${escapedName}`, 'm'));
      // 导出常量: export const funcName
      patterns.push(new RegExp(`export\\s+(?:const|let|var)\\s+${escapedName}\\s*=`, 'm'));
      break;
      
    case 'python':
      // def funcName(
      patterns.push(new RegExp(`def\\s+${escapedName}\\s*\\([^)]*\\)`, 'm'));
      // async def funcName(
      patterns.push(new RegExp(`async\\s+def\\s+${escapedName}\\s*\\([^)]*\\)`, 'm'));
      // class method: def methodName(self, ...
      if (className) {
        patterns.push(new RegExp(`def\\s+${escapedMethodName}\\s*\\(self`, 'm'));
      }
      break;
      
    case 'go':
      // func funcName(
      patterns.push(new RegExp(`func\\s+(?:\\([^)]+\\)\\s*)?${escapedName}\\s*\\(`, 'm'));
      break;
      
    case 'c':
    case 'cpp':
    case 'csharp':
      if (className) {
        // C++ 类成员函数: ClassName::methodName
        patterns.push(new RegExp(`${escapedClassName}\\s*::\\s*${escapedMethodName}\\s*\\(`, 'm'));
        // C++ 类内定义: returnType ClassName::methodName(
        patterns.push(new RegExp(`(?:virtual\\s+)?(?:static\\s+)?[a-zA-Z_][\\w:<>\\s*&]*\\s+${escapedClassName}\\s*::\\s*${escapedMethodName}\\s*\\(`, 'm'));
        // 类内部定义的成员函数
        patterns.push(new RegExp(`(?:virtual\\s+)?(?:static\\s+)?[a-zA-Z_][\\w:<>\\s*&]*\\s+${escapedMethodName}\\s*\\([^)]*\\)\\s*(?:const\\s*)?(?:override\\s*)?\\{`, 'm'));
      } else {
        // 普通 C 函数
        patterns.push(new RegExp(`[a-zA-Z_][\\w]*\\s+${escapedName}\\s*\\(`, 'm'));
        patterns.push(new RegExp(`${escapedName}\\s*\\([^)]*\\)\\s*\\{`, 'm'));
      }
      break;
      
    case 'java':
    case 'kotlin':
      if (className) {
        // Java/Kotlin 类成员函数
        patterns.push(new RegExp(`(?:public|private|protected)?\\s*(?:static\\s+)?(?:[a-zA-Z<>]+\\s+)?${escapedMethodName}\\s*\\([^)]*\\)`, 'm'));
      } else {
        patterns.push(new RegExp(`(?:public|private|protected)?\\s*(?:static\\s+)?(?:[a-zA-Z<>]+\\s+)?${escapedName}\\s*\\([^)]*\\)`, 'm'));
      }
      break;
      
    case 'rust':
      // fn funcName(
      patterns.push(new RegExp(`(?:pub\\s+)?fn\\s+${escapedName}\\s*[<(]`, 'm'));
      // impl block method
      if (className) {
        patterns.push(new RegExp(`fn\\s+${escapedMethodName}\\s*\\(`, 'm'));
      }
      break;
      
    case 'php':
      // function funcName(
      patterns.push(new RegExp(`(?:public|private|protected)?\\s*function\\s+${escapedName}\\s*\\(`, 'm'));
      break;
      
    default:
      // 通用模式
      patterns.push(new RegExp(`(?:function|def|fn|func)\\s+${escapedName}\\s*[\\(\\{]`, 'm'));
      patterns.push(new RegExp(`${escapedName}\\s*\\([^)]*\\)\\s*{`, 'm'));
      // 类成员函数通用模式
      if (className) {
        patterns.push(new RegExp(`${escapedClassName}\\s*::\\s*${escapedMethodName}`, 'm'));
      }
  }
  
  return patterns;
}

/**
 * 在文件内容中搜索函数定义
 */
export function findFunctionInContent(
  content: string,
  functionName: string,
  language: string
): { startLine: number; endLine: number; content: string } | null {
  const patterns = generateFunctionPatterns(functionName, language);
  const lines = content.split('\n');
  
  for (const pattern of patterns) {
    const match = content.match(pattern);
    if (match && match.index !== undefined) {
      // 找到匹配，计算行号
      const beforeMatch = content.substring(0, match.index);
      const startLine = beforeMatch.split('\n').length;
      
      // 尝试找到函数结束位置（简单的括号匹配）
      let braceCount = 0;
      let endLine = startLine;
      let foundStart = false;
      
      for (let i = startLine - 1; i < lines.length; i++) {
        const line = lines[i];
        for (const char of line) {
          if (char === '{') {
            braceCount++;
            foundStart = true;
          } else if (char === '}') {
            braceCount--;
            if (foundStart && braceCount === 0) {
              endLine = i + 1;
              break;
            }
          }
        }
        if (foundStart && braceCount === 0) break;
      }
      
      // 提取函数内容
      const functionContent = lines.slice(startLine - 1, endLine).join('\n');
      
      // 如果函数内容太长，截取合理长度
      const maxLines = 500;
      const finalContent = functionContent.split('\n').slice(0, maxLines).join('\n');
      
      return {
        startLine,
        endLine,
        content: finalContent
      };
    }
  }
  
  return null;
}

/**
 * 系统函数和库函数黑名单
 */
const SYSTEM_FUNCTION_PATTERNS = [
  // JavaScript/TypeScript
  /^console\./,
  /^Math\./,
  /^JSON\./,
  /^Object\./,
  /^Array\./,
  /^String\./,
  /^Number\./,
  /^Date\./,
  /^Promise\./,
  /^fetch$/,
  /^setTimeout$/,
  /^setInterval$/,
  /^clearTimeout$/,
  /^clearInterval$/,
  /^parseInt$/,
  /^parseFloat$/,
  /^isNaN$/,
  /^isFinite$/,
  /^encodeURI/,
  /^decodeURI/,
  
  // React
  /^React\./,
  /^useState$/,
  /^useEffect$/,
  /^useCallback$/,
  /^useMemo$/,
  /^useRef$/,
  /^useContext$/,
  /^useReducer$/,
  
  // Common utilities
  /^log$/,
  /^debug$/,
  /^info$/,
  /^warn$/,
  /^error$/,
  /^trace$/,
  
  // Python
  /^print$/,
  /^len$/,
  /^range$/,
  /^str$/,
  /^int$/,
  /^float$/,
  /^list$/,
  /^dict$/,
  /^set$/,
  /^tuple$/,
  /^open$/,
  /^input$/,
  
  // Go
  /^fmt\./,
  /^os\./,
  /^io\./,
  /^strings\./,
  /^strconv\./,
];

/**
 * 检查是否为系统函数或库函数
 */
export function isSystemFunction(functionName: string): boolean {
  return SYSTEM_FUNCTION_PATTERNS.some(pattern => pattern.test(functionName));
}

/**
 * 递归分析配置
 */
export interface RecursiveAnalysisConfig {
  maxDepth: number;
  onProgress?: (node: RecursiveAnalysisNode, action: string) => void;
  fetchFileContent: (filePath: string) => Promise<string>;
  searchInRepo?: (pattern: string) => Promise<string[]>;
}


// ============ 模块划分分析相关接口和函数 ============

/**
 * 功能模块定义
 */
export interface FunctionModule {
  id: string;              // 模块唯一标识
  name: string;            // 模块名称
  description: string;     // 模块描述
  color: string;           // 模块颜色（Tailwind 类名）
  functionIds: string[];   // 属于该模块的函数节点ID列表
}

/**
 * 模块划分分析结果
 */
export interface ModuleAnalysisResult {
  modules: FunctionModule[];
  functionModuleMap: Record<string, string>; // 函数ID -> 模块ID 的映射
}

/**
 * 模块划分分析响应
 */
export interface ModuleAnalysisResponse {
  result: ModuleAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

/**
 * 预定义的模块颜色
 */
export const MODULE_COLORS = [
  { name: 'blue', bg: 'bg-blue-500/20', border: 'border-blue-500', text: 'text-blue-400', solid: '#3b82f6' },
  { name: 'emerald', bg: 'bg-emerald-500/20', border: 'border-emerald-500', text: 'text-emerald-400', solid: '#10b981' },
  { name: 'purple', bg: 'bg-purple-500/20', border: 'border-purple-500', text: 'text-purple-400', solid: '#a855f7' },
  { name: 'amber', bg: 'bg-amber-500/20', border: 'border-amber-500', text: 'text-amber-400', solid: '#f59e0b' },
  { name: 'rose', bg: 'bg-rose-500/20', border: 'border-rose-500', text: 'text-rose-400', solid: '#f43f5e' },
  { name: 'cyan', bg: 'bg-cyan-500/20', border: 'border-cyan-500', text: 'text-cyan-400', solid: '#06b6d4' },
  { name: 'orange', bg: 'bg-orange-500/20', border: 'border-orange-500', text: 'text-orange-400', solid: '#f97316' },
  { name: 'violet', bg: 'bg-violet-500/20', border: 'border-violet-500', text: 'text-violet-400', solid: '#8b5cf6' },
  { name: 'teal', bg: 'bg-teal-500/20', border: 'border-teal-500', text: 'text-teal-400', solid: '#14b8a6' },
  { name: 'pink', bg: 'bg-pink-500/20', border: 'border-pink-500', text: 'text-pink-400', solid: '#ec4899' },
];

/**
 * 从递归分析节点树中提取所有函数信息
 */
export function extractFunctionsFromTree(node: RecursiveAnalysisNode): {
  id: string;
  name: string;
  description: string;
  filePath: string;
}[] {
  const functions: { id: string; name: string; description: string; filePath: string }[] = [];
  
  function traverse(n: RecursiveAnalysisNode) {
    if (n.status === 'completed') {
      functions.push({
        id: n.id,
        name: n.functionName,
        description: n.description,
        filePath: n.filePath,
      });
    }
    for (const child of n.children) {
      traverse(child);
    }
  }
  
  traverse(node);
  return functions;
}

/**
 * 分析函数节点并划分功能模块
 */
export async function analyzeFunctionModules(
  githubUrl: string,
  projectSummary: string,
  mainLanguages: string[],
  techStackTags: string[],
  functions: { id: string; name: string; description: string; filePath: string }[]
): Promise<ModuleAnalysisResponse> {
  const prompt = `Based on the following project information and function list, categorize the functions into logical functional modules (maximum 10 modules).

Project URL: ${githubUrl}
Project Summary: ${projectSummary}
Main Languages: ${mainLanguages.join(', ')}
Tech Stack: ${techStackTags.join(', ')}

Functions to categorize:
${functions.map((f, i) => `${i + 1}. [ID: ${f.id}] ${f.name} - ${f.description} (${f.filePath})`).join('\n')}

Tasks:
1. Analyze the functions and identify logical groupings based on their functionality
2. Create functional modules (maximum 10, aim for 3-7 for best results)
3. Each module should represent a distinct feature or concern
4. Assign each function to exactly one module
5. Provide clear module names and descriptions in Simplified Chinese

IMPORTANT: Provide all text in Simplified Chinese (简体中文).

Respond with a JSON object in this exact format:
{
  "modules": [
    {
      "name": "模块名称",
      "description": "模块功能描述",
      "functionIds": ["function-id-1", "function-id-2"]
    }
  ]
}

Note: 
- Use the exact function IDs provided above (e.g., "${functions[0]?.id || 'example-id'}")
- Every function should be assigned to exactly one module
- Module names should be concise (2-4 Chinese characters)
`;

  const requestConfig = {
    model: getModel(),
    messages: [
      {
        role: 'system' as const,
        content: 'You are a software architecture analyst. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文). Group functions logically based on their purpose and relationships.'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await getOpenAIClient().chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  
  // 记录 AI 统计
  const usage = response.usage;
  if (usage) {
    recordAICall('analyzeFunctionModules', usage.prompt_tokens, usage.completion_tokens);
  } else {
    // 如果没有 usage 信息，估算 token 数量
    const estimatedInput = estimateTokens(prompt);
    const estimatedOutput = estimateTokens(text);
    recordAICall('analyzeFunctionModules', estimatedInput, estimatedOutput);
  }
  
  const parsedResult = safeParseAIResponse<{ modules: { name: string; description: string; functionIds: string[] }[] }>(
    text,
    { modules: [] },
    'analyzeFunctionModules'
  );
  
  // 添加颜色和ID
  const modules: FunctionModule[] = parsedResult.modules.map((m, index) => ({
    id: `module-${index}`,
    name: m.name,
    description: m.description,
    color: MODULE_COLORS[index % MODULE_COLORS.length].name,
    functionIds: m.functionIds,
  }));
  
  // 构建函数到模块的映射
  const functionModuleMap: Record<string, string> = {};
  for (const module of modules) {
    for (const funcId of module.functionIds) {
      functionModuleMap[funcId] = module.id;
    }
  }
  
  return {
    result: {
      modules,
      functionModuleMap,
    },
    rawRequest: requestConfig,
    rawResponse: text,
  };
}
