import React, { useEffect, useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  NodeProps,
  Edge,
  Node,
  NodeMouseHandler
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { RecursiveAnalysisNode, FunctionModule, MODULE_COLORS, RouteInfo, HttpMethod } from '../lib/ai';
import { Globe, Zap } from 'lucide-react';

// Custom Node Component
const FunctionNode = ({ data }: NodeProps) => {
  const statusColors = {
    pending: 'bg-zinc-100 border-zinc-400',
    analyzing: 'bg-blue-50 border-blue-400',
    completed: 'bg-emerald-50 border-emerald-400',
    skipped: 'bg-amber-50 border-amber-400',
    error: 'bg-red-50 border-red-400',
  };

  const statusTextColors = {
    pending: 'text-zinc-600',
    analyzing: 'text-blue-600',
    completed: 'text-emerald-600',
    skipped: 'text-amber-600',
    error: 'text-red-600',
  };

  // HTTP 方法颜色映射
  const httpMethodColors: Record<HttpMethod, { bg: string; text: string }> = {
    'GET': { bg: 'bg-emerald-500', text: 'text-white' },
    'POST': { bg: 'bg-blue-500', text: 'text-white' },
    'PUT': { bg: 'bg-amber-500', text: 'text-white' },
    'DELETE': { bg: 'bg-red-500', text: 'text-white' },
    'PATCH': { bg: 'bg-purple-500', text: 'text-white' },
    'HEAD': { bg: 'bg-zinc-500', text: 'text-white' },
    'OPTIONS': { bg: 'bg-zinc-500', text: 'text-white' },
    'ALL': { bg: 'bg-gradient-to-r from-emerald-500 to-blue-500', text: 'text-white' },
  };

  const status = (data.status as string) || 'completed';
  const depth = (data.depth as number) || 0;
  const statusReason = data.statusReason as string | undefined;
  const moduleColor = data.moduleColor as string | undefined;
  const isHighlighted = data.isHighlighted as boolean;
  const isDimmed = data.isDimmed as boolean;
  const route = data.route as RouteInfo | undefined;
  const isBridgedEntry = data.isBridgedEntry as boolean | undefined;
  const bridgeType = data.bridgeType as string | undefined;
  
  // 获取模块颜色信息
  const colorInfo = MODULE_COLORS.find(c => c.name === moduleColor) || MODULE_COLORS[0];
  
  // 根据高亮状态调整样式
  const opacity = isDimmed ? 'opacity-30' : 'opacity-100';
  const highlightRing = isHighlighted && !isDimmed ? 'ring-2 ring-offset-2 ring-offset-zinc-50' : '';
  
  return (
    <div 
      className={`bg-white text-zinc-900 rounded-xl border-2 shadow-sm w-72 overflow-hidden font-sans ${statusColors[status as keyof typeof statusColors] || statusColors.completed} ${opacity} ${highlightRing} transition-all duration-200 cursor-pointer hover:shadow-lg`}
      title="点击查看源代码"
    >
      <Handle type="target" position={Position.Left} id="left" className="w-2 h-2 bg-zinc-800 !-ml-1" />
      
      {/* Header with module color */}
      <div 
        className="px-3 py-1.5 border-b-2 border-zinc-800 font-mono text-xs font-semibold truncate flex items-center justify-between"
        style={{ backgroundColor: moduleColor ? `${colorInfo.solid}20` : undefined }}
      >
        <span className="truncate flex-1">{data.file as string}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {isBridgedEntry && (
            <span className="flex items-center gap-0.5 px-1.5 py-0.5 bg-purple-500/10 text-purple-600 rounded text-[10px]" title="框架桥接入口">
              <Zap size={10} />
              {bridgeType || 'Controller'}
            </span>
          )}
          {depth > 0 && (
            <span className="text-[10px] text-zinc-500">L{depth}</span>
          )}
          {moduleColor && (
            <span 
              className="w-2 h-2 rounded-full" 
              style={{ backgroundColor: colorInfo.solid }}
            />
          )}
        </div>
      </div>
      
      <div className="p-3">
        {/* Route info for Controller/bridge entries */}
        {route && (
          <div className="mb-2 p-2 bg-zinc-50 rounded-lg border border-zinc-200">
            <div className="flex items-center gap-2 mb-1">
              <Globe size={14} className="text-zinc-400 shrink-0" />
              <span 
                className={`px-2 py-0.5 rounded text-xs font-bold ${httpMethodColors[route.httpMethod]?.bg || 'bg-zinc-500'} ${httpMethodColors[route.httpMethod]?.text || 'text-white'}`}
              >
                {route.httpMethod}
              </span>
            </div>
            <code className="text-sm font-mono text-blue-600 bg-blue-50 px-2 py-0.5 rounded block truncate">
              {route.path}
            </code>
          </div>
        )}
        
        <div className="font-bold text-sm mb-1 truncate">{data.name as string}</div>
        <div className="text-xs text-zinc-600 line-clamp-2">{data.description as string}</div>
        
        {/* Module tag */}
        {data.moduleName && (
          <div className="mt-2">
            <span 
              className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
              style={{ 
                backgroundColor: `${colorInfo.solid}20`,
                color: colorInfo.solid 
              }}
            >
              {data.moduleName as string}
            </span>
          </div>
        )}
        
        {/* Status and drillDown info */}
        <div className="mt-2 flex items-center flex-wrap gap-1">
          {status !== 'completed' && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${statusTextColors[status as keyof typeof statusTextColors]}`}>
              {status === 'skipped' ? '已跳过' : status === 'error' ? '错误' : status === 'analyzing' ? '分析中' : '待处理'}
            </span>
          )}
          
          {data.drillDown !== undefined && status === 'completed' && (
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
              data.drillDown === 1 ? 'bg-emerald-100 text-emerald-700' :
              data.drillDown === -1 ? 'bg-zinc-200 text-zinc-600' :
              'bg-amber-100 text-amber-700'
            }`}>
              {data.drillDown === 1 ? '需要下钻' : data.drillDown === -1 ? '无需下钻' : '不确定'}
            </span>
          )}
          
          {data.childCount !== undefined && (data.childCount as number) > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
              {(data.childCount as number)} 个子函数
            </span>
          )}
        </div>
        
        {/* Status reason */}
        {statusReason && (
          <div className="mt-2 text-[10px] text-zinc-500 italic truncate" title={statusReason}>
            {statusReason}
          </div>
        )}
      </div>
      
      <Handle type="source" position={Position.Bottom} id="bottom" className="w-2 h-2 bg-zinc-800 !-mb-1" />
    </div>
  );
};

const nodeTypes = {
  functionNode: FunctionNode,
};

interface PanoramaProps {
  data: RecursiveAnalysisNode | null;
  entryFilePath?: string;
  modules?: FunctionModule[];
  functionModuleMap?: Record<string, string>;
  selectedModuleId?: string | null;
  onNodeClick?: (filePath: string, functionName: string, startLine?: number) => void;
}

export const Panorama: React.FC<PanoramaProps> = ({ 
  data, 
  entryFilePath, 
  modules = [], 
  functionModuleMap = {},
  selectedModuleId = null,
  onNodeClick
}) => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  // 处理节点点击事件
  const handleNodeClick: NodeMouseHandler = useCallback((event, node) => {
    if (onNodeClick && node.data.filePath) {
      onNodeClick(
        node.data.filePath as string,
        node.data.name as string,
        node.data.startLine as number | undefined
      );
    }
  }, [onNodeClick]);

  // 将树形结构转换为扁平化的节点和边
  const { flatNodes, flatEdges } = useMemo(() => {
    if (!data) {
      return { flatNodes: [], flatEdges: [] };
    }

    const newNodes: Node[] = [];
    const newEdges: Edge[] = [];
    
    // 计算每个深度的节点数量，用于布局
    const depthCounts: Record<number, number> = {};
    
    function countByDepth(node: RecursiveAnalysisNode, depth: number) {
      depthCounts[depth] = (depthCounts[depth] || 0) + 1;
      for (const child of node.children) {
        countByDepth(child, depth + 1);
      }
    }
    countByDepth(data, 0);
    
    // 跟踪每个深度的当前Y位置
    const depthYPos: Record<number, number> = {};
    const baseX = 50;
    const xSpacing = 300;
    const ySpacing = 180;
    
    function traverseTree(node: RecursiveAnalysisNode, parentId: string | null, depth: number) {
      const nodeId = node.id;
      
      // 获取模块信息
      const moduleId = functionModuleMap[nodeId];
      const module = modules.find(m => m.id === moduleId);
      const colorInfo = module ? MODULE_COLORS.find(c => c.name === module.color) || MODULE_COLORS[0] : null;
      
      // 计算位置
      const x = baseX + depth * xSpacing;
      if (!depthYPos[depth]) depthYPos[depth] = 50;
      const y = depthYPos[depth];
      depthYPos[depth] += ySpacing;
      
      // 判断是否高亮/置灰
      const isHighlighted = selectedModuleId === null || moduleId === selectedModuleId;
      const isDimmed = selectedModuleId !== null && moduleId !== selectedModuleId;
      
      // 创建节点
      newNodes.push({
        id: nodeId,
        type: 'functionNode',
        position: { x, y },
        data: {
          name: node.functionName,
          file: node.filePath,
          filePath: node.filePath,
          description: node.description,
          drillDown: node.drillDown,
          depth: node.depth,
          status: node.status,
          statusReason: node.statusReason,
          childCount: node.children.length,
          moduleColor: colorInfo?.name,
          moduleName: module?.name,
          isHighlighted,
          isDimmed,
          startLine: node.startLine,
          // 框架桥接扩展
          route: node.route,
          isBridgedEntry: node.isBridgedEntry,
          bridgeType: node.bridgeType,
          className: node.className,
        },
      });
      
      // 创建边
      if (parentId) {
        newEdges.push({
          id: `e-${parentId}-${nodeId}`,
          source: parentId,
          target: nodeId,
          type: 'step',
          sourceHandle: 'bottom',
          targetHandle: 'left',
          animated: node.status === 'analyzing',
          style: { 
            stroke: isDimmed ? '#d4d4d8' : 
                    node.status === 'skipped' ? '#d4d4d8' : 
                    node.status === 'error' ? '#ef4444' : 
                    colorInfo ? colorInfo.solid : '#52525b', 
            strokeWidth: isDimmed ? 1 : 2,
            strokeDasharray: node.status === 'skipped' ? '5 5' : undefined,
            opacity: isDimmed ? 0.3 : 1,
          },
        });
      }
      
      // 递归处理子节点
      for (const child of node.children) {
        traverseTree(child, nodeId, depth + 1);
      }
    }
    
    traverseTree(data, null, 0);

    return { flatNodes: newNodes, flatEdges: newNodes };
  }, [data, modules, functionModuleMap, selectedModuleId]);

  // 重新计算边，因为它们依赖于节点
  const computedEdges = useMemo(() => {
    if (!data) return [];
    
    const newEdges: Edge[] = [];
    
    function traverseTree(node: RecursiveAnalysisNode, parentId: string | null) {
      const nodeId = node.id;
      
      // 获取模块信息
      const moduleId = functionModuleMap[nodeId];
      const module = modules.find(m => m.id === moduleId);
      const colorInfo = module ? MODULE_COLORS.find(c => c.name === module.color) || MODULE_COLORS[0] : null;
      
      // 判断是否高亮/置灰
      const isDimmed = selectedModuleId !== null && moduleId !== selectedModuleId;
      
      // 创建边
      if (parentId) {
        newEdges.push({
          id: `e-${parentId}-${nodeId}`,
          source: parentId,
          target: nodeId,
          type: 'step',
          sourceHandle: 'bottom',
          targetHandle: 'left',
          animated: node.status === 'analyzing',
          style: { 
            stroke: isDimmed ? '#d4d4d8' : 
                    node.status === 'skipped' ? '#d4d4d8' : 
                    node.status === 'error' ? '#ef4444' : 
                    colorInfo ? colorInfo.solid : '#52525b', 
            strokeWidth: isDimmed ? 1 : 2,
            strokeDasharray: node.status === 'skipped' ? '5 5' : undefined,
            opacity: isDimmed ? 0.3 : 1,
          },
        });
      }
      
      // 递归处理子节点
      for (const child of node.children) {
        traverseTree(child, nodeId);
      }
    }
    
    traverseTree(data, null);
    return newEdges;
  }, [data, modules, functionModuleMap, selectedModuleId]);

  useEffect(() => {
    if (flatNodes.length > 0) {
      setNodes(flatNodes);
      setEdges(computedEdges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [flatNodes, computedEdges, setNodes, setEdges]);

  if (!data) {
    return (
      <div className="h-full w-full flex items-center justify-center text-zinc-500 bg-zinc-950/50">
        <p className="text-sm">等待分析结果以生成全景图...</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-zinc-50">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.1}
        maxZoom={2}
        className="bg-zinc-100"
      >
        <Background color="#d4d4d8" gap={16} />
        <Controls className="bg-white border-zinc-200 fill-zinc-600" />
      </ReactFlow>
    </div>
  );
};
